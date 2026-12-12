import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { crc32 as nodeCrc32 } from "node:zlib";
import { unzipSync, unzlibSync } from "fflate";
import { buildGcode3mf } from "../src/lib/plotter/gcode-3mf";
import { md5Hex } from "../src/lib/plotter/md5";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failed++;
  console.log(`${ok ? "ok" : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`);
}

for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 70001]) {
  const data = new Uint8Array(n).map((_, i) => (i * 31 + 7) & 0xff);
  const want = createHash("md5").update(data).digest("hex").toUpperCase();
  check(`md5 ${n} bytes`, md5Hex(data) === want);
}

const sample = readFileSync("fixtures/strip-bambu-studio.gcode", "utf8");
const gcode = `; HEADER_BLOCK_START\n; EXECUTABLE_BLOCK_START\n${sample}`;
const zip = buildGcode3mf({ gcode, bedSize: 256 });
const files = unzipSync(zip);
const names = Object.keys(files);
for (const want of [
  "[Content_Types].xml",
  "_rels/.rels",
  "3D/3dmodel.model",
  "Metadata/plate_1.gcode",
  "Metadata/plate_1.gcode.md5",
  "Metadata/plate_1.png",
  "Metadata/plate_1_small.png",
  "Metadata/project_settings.config",
]) {
  check(`entry ${want}`, names.includes(want));
}
check(
  "gcode round trip",
  new TextDecoder().decode(files["Metadata/plate_1.gcode"]) === gcode,
);
check(
  "md5 entry matches gcode",
  new TextDecoder().decode(files["Metadata/plate_1.gcode.md5"]) ===
    createHash("md5").update(gcode).digest("hex").toUpperCase(),
);

const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
let at = view.getUint32(zip.length - 22 + 16, true);
let crcOk = true;
for (let i = 0; i < names.length; i++) {
  const crc = view.getUint32(at + 16, true);
  const nameLen = view.getUint16(at + 28, true);
  const localAt = view.getUint32(at + 42, true);
  const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLen));
  if (nodeCrc32(files[name]) !== crc) crcOk = false;
  if (view.getUint32(localAt, true) !== 0x04034b50) crcOk = false;
  at += 46 + nameLen;
}
check("zip CRCs and headers valid", crcOk);

const png = files["Metadata/plate_1.png"];
check("png signature", png[0] === 0x89 && png[1] === 0x50 && png[2] === 0x4e && png[3] === 0x47);
const pv = new DataView(png.buffer, png.byteOffset, png.byteLength);
const width = pv.getUint32(16);
const height = pv.getUint32(20);
check("png size 512", width === 512 && height === 512);
const idatLen = pv.getUint32(33);
const raw = unzlibSync(png.subarray(41, 41 + idatLen));
check("png data length", raw.length === (width * 4 + 1) * height);
let dark = 0;
for (let i = 1; i < raw.length; i += 4) if (raw[i] === 20 && raw[i + 1] === 60) dark++;
check("thumbnail has drawn lines", dark > 0, `(${dark} px)`);

if (failed) {
  console.error(`${failed} check(s) failed`);
  process.exit(1);
}
