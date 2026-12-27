import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { crc32 as nodeCrc32 } from "node:zlib";
import { unzipSync, unzlibSync } from "fflate";
import { describe, expect, it } from "vitest";
import { DEFAULT_MACHINE } from "../defaults";
import { generatePlotterGcode } from "../gcode";
import { buildGcode3mf, summarizeGcode } from "../gcode-3mf";
import { zMoveTime } from "../motion-time";
import { md5Hex } from "../md5";

const fixture = fileURLToPath(
  new URL("../../../../fixtures/strip-bambu-studio.gcode", import.meta.url),
);

describe("md5Hex", () => {
  it.each([0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 70001])(
    "matches node:crypto for %i bytes",
    (n) => {
      const data = new Uint8Array(n).map((_, i) => (i * 31 + 7) & 0xff);
      const want = createHash("md5").update(data).digest("hex").toUpperCase();
      expect(md5Hex(data)).toBe(want);
    },
  );
});

describe("buildGcode3mf", () => {
  const sample = readFileSync(fixture, "utf8");
  const gcode = `; HEADER_BLOCK_START\n; EXECUTABLE_BLOCK_START\n${sample}`;
  const zip = buildGcode3mf({ gcode, bedSize: 256 });
  const files = unzipSync(zip);
  const names = Object.keys(files);

  it.each([
    "[Content_Types].xml",
    "_rels/.rels",
    "3D/3dmodel.model",
    "Metadata/plate_1.gcode",
    "Metadata/plate_1.gcode.md5",
    "Metadata/plate_1.png",
    "Metadata/plate_1_small.png",
    "Metadata/project_settings.config",
  ])("contains entry %s", (want) => {
    expect(names).toContain(want);
  });

  it("round-trips the G-code unchanged", () => {
    expect(new TextDecoder().decode(files["Metadata/plate_1.gcode"])).toBe(gcode);
  });

  it("stores an MD5 entry that matches the G-code", () => {
    expect(new TextDecoder().decode(files["Metadata/plate_1.gcode.md5"])).toBe(
      createHash("md5").update(gcode).digest("hex").toUpperCase(),
    );
  });

  it("has valid zip CRCs and local headers", () => {
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    let at = view.getUint32(zip.length - 22 + 16, true);
    for (let i = 0; i < names.length; i++) {
      const crc = view.getUint32(at + 16, true);
      const nameLen = view.getUint16(at + 28, true);
      const localAt = view.getUint32(at + 42, true);
      const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLen));
      expect(nodeCrc32(files[name])).toBe(crc);
      expect(view.getUint32(localAt, true)).toBe(0x04034b50);
      at += 46 + nameLen;
    }
  });

  it("deflates large entries and still reads back identically", () => {
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    let at = view.getUint32(zip.length - 22 + 16, true);
    let gcodeMethod = -1;
    let packed = 0;
    for (let i = 0; i < names.length; i++) {
      const nameLen = view.getUint16(at + 28, true);
      const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLen));
      const method = view.getUint16(at + 10, true);
      const compressed = view.getUint32(at + 20, true);
      const original = view.getUint32(at + 24, true);
      expect(original).toBe(files[name].length);
      if (method === 0) expect(compressed).toBe(original);
      if (name === "Metadata/plate_1.gcode") gcodeMethod = method;
      packed += compressed;
      at += 46 + nameLen;
    }
    expect(gcodeMethod).toBe(8);
    expect(packed).toBeLessThan(Object.values(files).reduce((n, f) => n + f.length, 0));
  });

  it("embeds a valid thumbnail PNG with drawn lines and a transparent bottom A1 HUD zone", () => {
    const png = files["Metadata/plate_1.png"];
    expect(Array.from(png.subarray(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
    const pv = new DataView(png.buffer, png.byteOffset, png.byteLength);
    const width = pv.getUint32(16);
    const height = pv.getUint32(20);
    expect([width, height]).toEqual([512, 512]);
    const idatLen = pv.getUint32(33);
    const raw = unzlibSync(png.subarray(41, 41 + idatLen));
    expect(raw.length).toBe((width * 4 + 1) * height);
    const stride = width * 4 + 1;
    let dark = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const o = y * stride + 1 + x * 4;
        if (raw[o] === 20 && raw[o + 1] === 60) dark++;
      }
    }
    expect(dark).toBeGreaterThan(0);

    // Bottom 25% must remain completely transparent so A1 screen 0% / -XhYm text stays readable
    const bottomStart = Math.ceil(height * 0.75);
    for (let y = bottomStart; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const alpha = raw[y * stride + 1 + x * 4 + 3];
        expect(alpha).toBe(0);
      }
    }
  });

  it("counts Z moves (including G90/G91 and G92) in summarizeGcode and matches slice_info prediction", () => {
    const zOnly = [
      "; EXECUTABLE_BLOCK_START",
      "G90",
      "G1 Z30 F600",
      "G92 Z0",
      "G91",
      "G1 Z60 F600",
      "G90",
      "; EXECUTABLE_BLOCK_END",
    ].join("\n");
    // 30 mm @ 10 mm/s + 60 mm relative @ 10 mm/s with A1 Z acceleration (> 9s nominal)
    const expectedZ = zMoveTime(30, 10) + zMoveTime(60, 10);
    expect(summarizeGcode(zOnly).seconds).toBeCloseTo(expectedZ, 6);
    expect(summarizeGcode(zOnly).seconds).toBeGreaterThan(9);

    const job = generatePlotterGcode(
      [
        [
          { x: 20, y: 20 },
          { x: 180, y: 20 },
          { x: 180, y: 180 },
        ],
      ],
      { ...DEFAULT_MACHINE, drawSpeed: 40, zHopSpeed: 10, penUpZ: 10, penDownZ: 0 },
    ).gcode;
    const summary = summarizeGcode(job);
    const outFiles = unzipSync(buildGcode3mf({ gcode: job, bedSize: 256 }));
    const sliceInfo = new TextDecoder().decode(outFiles["Metadata/slice_info.config"]);
    const predMatch = /<metadata key="prediction" value="(\d+)"\/>/.exec(sliceInfo);
    expect(predMatch).not.toBeNull();
    expect(Number(predMatch![1])).toBe(Math.max(1, Math.round(summary.seconds)));
    expect(summary.seconds).toBeGreaterThan(10);
  });
});

describe("job G-code and 3mf settings", () => {
  const machine = { ...DEFAULT_MACHINE, startGcode: "G28\nM400 U1 ; mount pen\nG92 Z9.9", endGcode: "M84 ; motors off" };
  const { gcode } = generatePlotterGcode(
    [
      [
        { x: 10, y: 10 },
        { x: 20, y: 20 },
      ],
    ],
    machine,
  );
  const settings = JSON.parse(
    new TextDecoder().decode(
      unzipSync(buildGcode3mf({ gcode, bedSize: 256 }))["Metadata/project_settings.config"],
    ),
  ) as Record<string, string>;

  it("writes the job start and end G-code into the CONFIG_BLOCK", () => {
    expect(gcode).toContain("; machine_start_gcode = G28\\nM400 U1 ; mount pen\\nG92 Z9.9\n");
    expect(gcode).toContain("; machine_end_gcode = M84 ; motors off\n");
    expect(gcode).not.toContain("Program Files");
  });

  it("shows the same start and end G-code in project_settings.config", () => {
    expect(settings.machine_start_gcode).toBe(machine.startGcode);
    expect(settings.machine_end_gcode).toBe(machine.endGcode);
    expect(settings.bed_custom_model).toBe("");
  });

  it("writes compact JSON", () => {
    const raw = new TextDecoder().decode(
      unzipSync(buildGcode3mf({ gcode, bedSize: 256 }))["Metadata/project_settings.config"],
    );
    expect(raw).not.toContain("\n");
  });
});
