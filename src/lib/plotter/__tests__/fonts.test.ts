import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "opentype.js";
import { describe, expect, it } from "vitest";
import { BUILTIN_OUTLINE_FONTS } from "../fonts";
import { generatePlotterGcode } from "../gcode";
import { withResolvedHoming } from "../homing";
import { DEFAULT_MACHINE } from "../machine-defaults";
import { outlineLineWidth, outlineTextPaths } from "../outline-text";

const publicDir = fileURLToPath(new URL("../../../../public", import.meta.url));

const base = {
  font: "x",
  size: 10,
  letterSpacing: 0.2,
  lineSpacing: 1,
  align: "left" as const,
};

describe.each(BUILTIN_OUTLINE_FONTS.map((f) => [f.name, f] as const))(
  "outline font %s",
  (_name, info) => {
    const buf = readFileSync(`${publicDir}${info.file}`);
    const font = parse(
      buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer,
    );

    it("produces valid paths", () => {
      const plain = outlineTextPaths(font, "Hamburg 123", base);
      expect(plain.length).toBeGreaterThan(5);
      for (const p of plain) {
        expect(p.length).toBeGreaterThanOrEqual(4);
        for (const q of p) {
          expect(Number.isFinite(q.x) && Number.isFinite(q.y)).toBe(true);
        }
      }
    });

    it("scales capital letter height to the font size", () => {
      const cap = outlineTextPaths(font, "H", base).flat();
      const top = Math.max(...cap.map((p) => p.y));
      expect(Math.abs(top - 10)).toBeLessThan(1.5);
      expect(outlineLineWidth(font, "Hamburg", base)).toBeGreaterThan(10);
    });

    it("pen compensation never widens text and fill adds hatch lines", () => {
      const plain = outlineTextPaths(font, "Hamburg 123", base);
      const comp = outlineTextPaths(font, "Hamburg", { ...base, penWidth: 0.8 });
      const w0 = Math.max(...plain.flat().map((p) => p.x));
      const w1 = Math.max(...comp.flat().map((p) => p.x));
      expect(comp.length).toBeGreaterThan(0);
      expect(w1).toBeLessThanOrEqual(w0);
      const fill = outlineTextPaths(font, "Hamburg", { ...base, render: "fill", penWidth: 0.5 });
      expect(fill.length).toBeGreaterThan(comp.length);
    });
  },
);

describe("withResolvedHoming", () => {
  const area = { x: 45, y: 55, w: 110, h: 150 };

  it("keeps bed leveling off by default", () => {
    const off = withResolvedHoming(DEFAULT_MACHINE, area);
    expect(off.startGcode).toContain("G29.2 S0");
    expect(off.startGcode).not.toContain("G29 A1");
  });

  it("adds the G29 block for the given area when bed leveling is on", () => {
    const on = withResolvedHoming({ ...DEFAULT_MACHINE, bedLeveling: true }, area);
    expect(on.startGcode).toContain("G29.2 S1");
    expect(on.startGcode).toContain("G29 A1 X45 Y55 I110 J150");
  });

  it("raises Z to 30 mm after homing and updates the legacy G92 height", () => {
    const resolved = withResolvedHoming(DEFAULT_MACHINE, area);
    expect(resolved.startGcode).toContain("G1 Z30 F3000");
    expect(resolved.startGcode).toContain("G92 Z24.9");
    expect(resolved.startGcode).not.toContain("G1 Z15 F3000");
    expect(resolved.startGcode).not.toContain("G92 Z9.9");
  });

  it("rewrites a saved start G-code that still lifts to 15 mm", () => {
    const legacy = {
      ...DEFAULT_MACHINE,
      startGcode: "G28\nG29.2 S0\nG1 Z15 F3000\nG92 Z9.9",
    };
    const resolved = withResolvedHoming(legacy, area);
    expect(resolved.startGcode).toContain("G1 Z30 F3000");
    expect(resolved.startGcode).toContain("G92 Z24.9");
  });

  it("keeps the safe height after resuming until above the first path", () => {
    const legacy = { ...DEFAULT_MACHINE, startGcode: `${DEFAULT_MACHINE.startGcode}\nG1 Z5 F3000` };
    const resolved = withResolvedHoming(legacy, area);
    expect(resolved.startGcode).toBe(DEFAULT_MACHINE.startGcode);
    const { gcode } = generatePlotterGcode([[{ x: 100, y: 120 }, { x: 150, y: 120 }]], resolved);
    const lines = gcode.split("\n");
    const at = lines.indexOf("; PATH");
    expect(lines[at - 1]).toBe("G1 X100 Y120 F30000");
    expect(lines[at + 1]).toBe("G1 Z5 F1800");
    const custom = generatePlotterGcode([[{ x: 100, y: 120 }, { x: 150, y: 120 }]], {
      ...DEFAULT_MACHINE,
      startGcode: "G28\nG1 Z2 F600",
    }).gcode.split("\n");
    expect(custom[custom.indexOf("; PATH") - 1]).toBe("");
  });

  it("homes XY, moves to the custom point, then probes Z", () => {
    const resolved = withResolvedHoming(
      { ...DEFAULT_MACHINE, customProbe: true, customProbeX: 40, customProbeY: 50 },
      area,
    );
    expect(resolved.startGcode).toContain("G28 X");
    expect(resolved.startGcode).toContain("G0 X40 Y50 F6000");
    expect(resolved.startGcode).toContain("G28 Z P0 T140");
    expect(resolved.startGcode).not.toMatch(/^G28$/m);
    expect(resolved.startGcode).toContain("G1 Z30 F3000");
    const home = resolved.startGcode.indexOf("G28 X");
    const travel = resolved.startGcode.indexOf("G0 X40 Y50 F6000");
    const probe = resolved.startGcode.indexOf("G28 Z P0 T140");
    expect(home).toBeGreaterThanOrEqual(0);
    expect(travel).toBeGreaterThan(home);
    expect(probe).toBeGreaterThan(travel);
    expect(resolved.startGcode.slice(home, travel)).not.toMatch(/G1 Z/);
  });
});
