import { deflateSync, zlibSync } from "fflate";
import { md5Hex } from "./md5";
import { measureGcodeMotion, type GcodeSegment } from "./motion-time";
import projectSettingsTemplate from "./bambu-project-settings.json";

const A1_PRINTER_MODEL_ID = "N2S";
const STUDIO_VERSION = "02.09.02.62";

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

const encoder = new TextEncoder();

function bytes(text: string): Uint8Array {
  return encoder.encode(text);
}

function concat(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function header(size: number): { bytes: Uint8Array; view: DataView } {
  const buf = new Uint8Array(size);
  return { bytes: buf, view: new DataView(buf.buffer) };
}

type ZipEntry = { name: string; data: Uint8Array };

function buildZip(entries: ZipEntry[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = bytes(entry.name);
    const crc = crc32(entry.data);
    const size = entry.data.length;
    // Deflate when it helps (G-code and settings shrink a lot); keep tiny or incompressible entries stored.
    const packed = size > 64 ? deflateSync(entry.data, { level: 9 }) : entry.data;
    const stored = packed.length >= size;
    const body = stored ? entry.data : packed;
    const method = stored ? 0 : 8;

    const local = header(30);
    local.view.setUint32(0, 0x04034b50, true);
    local.view.setUint16(4, 20, true);
    local.view.setUint16(6, 0x0800, true);
    local.view.setUint16(8, method, true);
    local.view.setUint16(10, 0, true);
    local.view.setUint16(12, 0x21, true);
    local.view.setUint32(14, crc, true);
    local.view.setUint32(18, body.length, true);
    local.view.setUint32(22, size, true);
    local.view.setUint16(26, name.length, true);
    local.view.setUint16(28, 0, true);
    chunks.push(local.bytes, name, body);

    const dir = header(46);
    dir.view.setUint32(0, 0x02014b50, true);
    dir.view.setUint16(4, 20, true);
    dir.view.setUint16(6, 20, true);
    dir.view.setUint16(8, 0x0800, true);
    dir.view.setUint16(10, method, true);
    dir.view.setUint16(12, 0, true);
    dir.view.setUint16(14, 0x21, true);
    dir.view.setUint32(16, crc, true);
    dir.view.setUint32(20, body.length, true);
    dir.view.setUint32(24, size, true);
    dir.view.setUint16(28, name.length, true);
    dir.view.setUint32(42, offset, true);
    central.push(dir.bytes, name);

    offset += local.bytes.length + name.length + body.length;
  }

  const centralBuf = concat(central);
  const end = header(22);
  end.view.setUint32(0, 0x06054b50, true);
  end.view.setUint16(8, entries.length, true);
  end.view.setUint16(10, entries.length, true);
  end.view.setUint32(12, centralBuf.length, true);
  end.view.setUint32(16, offset, true);

  return concat([...chunks, centralBuf, end.bytes]);
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const len = header(4);
  len.view.setUint32(0, data.length);
  const typeBuf = bytes(type);
  const crc = header(4);
  crc.view.setUint32(0, crc32(concat([typeBuf, data])));
  return concat([len.bytes, typeBuf, data, crc.bytes]);
}

function encodePng(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const ihdr = header(13);
  ihdr.view.setUint32(0, width);
  ihdr.view.setUint32(4, height);
  ihdr.bytes[8] = 8;
  ihdr.bytes[9] = 6;
  return concat([
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr.bytes),
    pngChunk("IDAT", zlibSync(raw)),
    pngChunk("IEND", new Uint8Array(0)),
  ]);
}

type Segment = GcodeSegment;

type GcodeSummary = {
  segments: Segment[];
  drawLengthMm: number;
  seconds: number;
};

export function summarizeGcode(gcode: string): GcodeSummary {
  const lines = gcode.split("\n");
  const startIdx = lines.indexOf("; EXECUTABLE_BLOCK_START");
  const endIdx = lines.indexOf("; EXECUTABLE_BLOCK_END");
  const from = startIdx >= 0 ? startIdx + 1 : 0;
  const to = endIdx >= 0 ? endIdx : lines.length;
  const { segments, drawLengthMm, seconds } = measureGcodeMotion(lines, from, to, {
    collectSegments: true,
  });
  return { segments, drawLengthMm, seconds };
}

function renderThumbnail(segments: Segment[], bed: number, size = 256): Uint8Array {
  // Transparent outer frame reserves the bottom HUD strip on the A1 screen for 0% / -XhYm text.
  const rgba = new Uint8Array(size * size * 4);
  const cardSize = Math.round(size * 0.64);
  const cardX = Math.round((size - cardSize) / 2);
  const cardY = Math.round(size * 0.08);
  const cardRight = cardX + cardSize;
  const cardBottom = cardY + cardSize;

  for (let py = cardY; py < cardBottom; py++) {
    for (let px = cardX; px < cardRight; px++) {
      const o = (py * size + px) * 4;
      const isBorder =
        px === cardX || px === cardRight - 1 || py === cardY || py === cardBottom - 1;
      if (isBorder) {
        rgba[o] = 210;
        rgba[o + 1] = 208;
        rgba[o + 2] = 198;
        rgba[o + 3] = 255;
      } else {
        rgba[o] = 248;
        rgba[o + 1] = 247;
        rgba[o + 2] = 240;
        rgba[o + 3] = 255;
      }
    }
  }

  const innerPad = Math.max(2, Math.round(cardSize * 0.04));
  const inner = Math.max(1, cardSize - innerPad * 2);
  const scale = inner / bed;
  const brush = size >= 256 ? 1 : 0;

  const plot = (px: number, py: number) => {
    for (let dy = 0; dy <= brush; dy++) {
      for (let dx = 0; dx <= brush; dx++) {
        const ix = Math.round(px) + dx;
        const iy = Math.round(py) + dy;
        if (ix < cardX || iy < cardY || ix >= cardRight || iy >= cardBottom) continue;
        const o = (iy * size + ix) * 4;
        rgba[o] = 20;
        rgba[o + 1] = 60;
        rgba[o + 2] = 40;
        rgba[o + 3] = 255;
      }
    }
  };

  for (const s of segments) {
    const ax = cardX + innerPad + s.x1 * scale;
    const ay = cardY + innerPad + (inner - s.y1 * scale);
    const bx = cardX + innerPad + s.x2 * scale;
    const by = cardY + innerPad + (inner - s.y2 * scale);
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      plot(ax + (bx - ax) * t, ay + (by - ay) * t);
    }
  }
  return encodePng(size, size, rgba);
}

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function readConfigValue(gcode: string, key: string): string | undefined {
  const match = new RegExp(`^; ${key} = (.*)$`, "m").exec(gcode);
  return match ? match[1].trim() : undefined;
}

/** Text between `; NAME_START` and `; NAME_END`, minus the filament comment lines Studio puts there. */
function readGcodeBlock(gcode: string, name: string): string | undefined {
  const lines = gcode.split(/\r?\n/);
  const from = lines.indexOf(`; ${name}_START`);
  const to = lines.indexOf(`; ${name}_END`);
  if (from < 0 || to <= from) return undefined;
  return lines
    .slice(from + 1, to)
    .filter((l) => l !== "; filament start gcode" && l !== "; filament end gcode" && l !== "; FEATURE: Custom")
    .join("\n")
    .trim();
}

export type Build3mfOptions = {
  gcode: string;
  bedSize: number;
};

function arrayOf(value: string): string[] {
  return [value];
}

/** Project settings come from the user's Bambu Studio A1 Plotter export, patched with the job's values. */
function buildProjectSettings(gcode: string): string {
  const cfg: Record<string, unknown> = JSON.parse(JSON.stringify(projectSettingsTemplate));
  const scalar = (key: string) => {
    const v = readConfigValue(gcode, key);
    if (v !== undefined) cfg[key] = v;
  };
  const single = (key: string) => {
    const v = readConfigValue(gcode, key);
    if (v !== undefined) cfg[key] = arrayOf(v);
  };
  scalar("layer_height");
  scalar("initial_layer_print_height");
  scalar("printable_height");
  single("travel_speed");
  single("outer_wall_speed");
  single("z_hop");
  const area = readConfigValue(gcode, "printable_area");
  if (area) cfg.printable_area = area.split(",");
  // Show the real start and end G-code of this job instead of the template's.
  const start = readGcodeBlock(gcode, "MACHINE_START_GCODE");
  if (start !== undefined) cfg.machine_start_gcode = start;
  const end = readGcodeBlock(gcode, "MACHINE_END_GCODE");
  if (end !== undefined) cfg.machine_end_gcode = end;
  return JSON.stringify(cfg);
}

export function buildGcode3mf({ gcode, bedSize }: Build3mfOptions): Uint8Array {
  const summary = summarizeGcode(gcode);
  const gcodeBuf = bytes(gcode);
  const md5 = md5Hex(gcodeBuf);
  const thumbnail = renderThumbnail(summary.segments, bedSize, 512);
  const thumbnailSmall = renderThumbnail(summary.segments, bedSize, 128);

  const filamentType = readConfigValue(gcode, "filament_type") ?? "PLA";
  const filamentId = readConfigValue(gcode, "filament_ids") ?? "GFL99";
  const filamentColour = (
    readConfigValue(gcode, "filament_colour") ?? "#000000"
  ).split(";")[0];
  const nozzle = readConfigValue(gcode, "nozzle_diameter") ?? "0.2";
  const prediction = Math.max(1, Math.round(summary.seconds));

  const today = new Date().toISOString().slice(0, 10);

  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
 <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
 <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
 <Default Extension="png" ContentType="image/png"/>
 <Default Extension="gcode" ContentType="text/x.gcode"/>
</Types>`;

  const rels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
 <Relationship Target="/Metadata/plate_1.png" Id="rel-2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail"/>
 <Relationship Target="/Metadata/plate_1.png" Id="rel-4" Type="http://schemas.bambulab.com/package/2021/cover-thumbnail-middle"/>
 <Relationship Target="/Metadata/plate_1_small.png" Id="rel-5" Type="http://schemas.bambulab.com/package/2021/cover-thumbnail-small"/>
</Relationships>`;

  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">
 <metadata name="Application">BambuStudio-${STUDIO_VERSION}</metadata>
 <metadata name="BambuStudio:3mfVersion">1</metadata>
 <metadata name="Copyright"></metadata>
 <metadata name="CreationDate">${today}</metadata>
 <metadata name="Description"></metadata>
 <metadata name="Designer"></metadata>
 <metadata name="DesignerCover"></metadata>
 <metadata name="DesignerUserId"></metadata>
 <metadata name="License"></metadata>
 <metadata name="ModificationDate">${today}</metadata>
 <metadata name="Origin"></metadata>
 <metadata name="ProfileCover"></metadata>
 <metadata name="ProfileDescription"></metadata>
 <metadata name="ProfileTitle"></metadata>
 <metadata name="Thumbnail_Middle">/Metadata/plate_1.png</metadata>
 <metadata name="Thumbnail_Small">/Metadata/plate_1_small.png</metadata>
 <metadata name="Title"></metadata>
 <resources>
 </resources>
 <build/>
</model>
`;

  const modelSettings = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <plate>
    <metadata key="plater_id" value="1"/>
    <metadata key="plater_name" value=""/>
    <metadata key="locked" value="false"/>
    <metadata key="filament_map_mode" value="Auto For Flush"/>
    <metadata key="filament_maps" value="1"/>
    <metadata key="gcode_file" value="Metadata/plate_1.gcode"/>
    <metadata key="thumbnail_file" value="Metadata/plate_1.png"/>
    <metadata key="thumbnail_no_light_file" value="Metadata/plate_no_light_1.png"/>
    <metadata key="top_file" value="Metadata/top_1.png"/>
    <metadata key="pick_file" value="Metadata/pick_1.png"/>
  </plate>
</config>
`;

  const sliceInfo = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <header>
    <header_item key="X-BBL-Client-Type" value="slicer"/>
    <header_item key="X-BBL-Client-Version" value="${STUDIO_VERSION}"/>
  </header>
  <plate>
    <metadata key="index" value="1"/>
    <metadata key="extruder_type" value="0"/>
    <metadata key="nozzle_volume_type" value="0"/>
    <metadata key="printer_model_id" value="${A1_PRINTER_MODEL_ID}"/>
    <metadata key="nozzle_diameters" value="${xmlEscape(nozzle)}"/>
    <metadata key="timelapse_type" value="0"/>
    <metadata key="prediction" value="${prediction}"/>
    <metadata key="weight" value="0.01"/>
    <metadata key="outside" value="false"/>
    <metadata key="support_used" value="false"/>
    <metadata key="label_object_enabled" value="false"/>
    <metadata key="filament_maps" value="1"/>
    <filament id="1" tray_info_idx="${xmlEscape(filamentId)}" type="${xmlEscape(filamentType)}" color="${xmlEscape(filamentColour)}" used_m="0.01" used_g="0.01" group_id="0" nozzle_diameter="${xmlEscape(nozzle)}" volume_type="Standard" used_for_object="true" used_for_support="false" directly_used="true" total_load_time="0" total_unload_time="0"/>
  </plate>
</config>
`;

  const plateJson = JSON.stringify({
    bbox_all: [0, 0, 0, 0],
    bbox_objects: [],
    bed_type: "textured_plate",
    filament_colors: [filamentColour],
    filament_ids: [0],
    first_extruder: 0,
    first_layer_time: prediction,
    is_seq_print: false,
    nozzle_diameter: Number(nozzle) || 0.2,
    version: 2,
  });

  const cutInformation = `<?xml version="1.0" encoding="utf-8"?>
<objects>
</objects>`;

  const entries: ZipEntry[] = [
    { name: "[Content_Types].xml", data: bytes(contentTypes) },
    { name: "_rels/.rels", data: bytes(rels) },
    { name: "3D/3dmodel.model", data: bytes(model) },
    { name: "Metadata/model_settings.config", data: bytes(modelSettings) },
    { name: "Metadata/project_settings.config", data: bytes(buildProjectSettings(gcode)) },
    { name: "Metadata/slice_info.config", data: bytes(sliceInfo) },
    { name: "Metadata/cut_information.xml", data: bytes(cutInformation) },
    { name: "Metadata/filament_sequence.json", data: bytes('{"plate_1":{"nozzle_sequence":[],"optimal_assignment":[],"sequence":[]}}') },
    { name: "Metadata/plate_1.json", data: bytes(plateJson) },
    { name: "Metadata/plate_1.gcode", data: gcodeBuf },
    { name: "Metadata/plate_1.gcode.md5", data: bytes(md5) },
    { name: "Metadata/plate_1.png", data: thumbnail },
    { name: "Metadata/plate_1_small.png", data: thumbnailSmall },
    { name: "Metadata/plate_no_light_1.png", data: thumbnail },
    { name: "Metadata/top_1.png", data: thumbnail },
    { name: "Metadata/pick_1.png", data: thumbnail },
  ];

  return buildZip(entries);
}
