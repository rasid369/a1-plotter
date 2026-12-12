import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { crc32 as nodeCrc32 } from "node:zlib";
import { unzipSync, unzlibSync } from "fflate";
import { describe, expect, it } from "vitest";
import { buildGcode3mf } from "../gcode-3mf";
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

  it("embeds a valid thumbnail PNG that contains drawn lines", () => {
    const png = files["Metadata/plate_1.png"];
    expect(Array.from(png.subarray(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
    const pv = new DataView(png.buffer, png.byteOffset, png.byteLength);
    const width = pv.getUint32(16);
    const height = pv.getUint32(20);
    expect([width, height]).toEqual([512, 512]);
    const idatLen = pv.getUint32(33);
    const raw = unzlibSync(png.subarray(41, 41 + idatLen));
    expect(raw.length).toBe((width * 4 + 1) * height);
    let dark = 0;
    for (let i = 1; i < raw.length; i += 4) if (raw[i] === 20 && raw[i + 1] === 60) dark++;
    expect(dark).toBeGreaterThan(0);
  });
});
