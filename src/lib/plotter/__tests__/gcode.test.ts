import { describe, expect, it } from "vitest";
import { computeStats, generatePlotterGcode, validatePathsOnBed } from "../gcode";
import { DEFAULT_MACHINE } from "../machine-defaults";
import type { PlotterMachineSettings, Polyline } from "../types";

const machine: PlotterMachineSettings = {
  ...DEFAULT_MACHINE,
  penUpZ: 5,
  penDownZ: 0.2,
  drawSpeed: 100,
  travelSpeed: 500,
  zHopSpeed: 30,
};

const pathA: Polyline = [
  { x: 10, y: 20 },
  { x: 30, y: 20 },
  { x: 30, y: 40 },
];
const pathB: Polyline = [
  { x: 100, y: 100 },
  { x: 120, y: 100 },
];

function body(gcode: string): string[] {
  return gcode.split("\n");
}

describe("validatePathsOnBed", () => {
  it("accepts paths inside the bed", () => {
    expect(validatePathsOnBed([pathA, pathB], machine)).toBeNull();
  });

  it("accepts paths that touch the bed edges", () => {
    const edge: Polyline = [
      { x: 0, y: 0 },
      { x: machine.bedWidth, y: machine.bedHeight },
    ];
    expect(validatePathsOnBed([edge], machine)).toBeNull();
  });

  it("rejects an empty job", () => {
    expect(validatePathsOnBed([], machine)).not.toBeNull();
  });

  it("rejects paths with negative coordinates", () => {
    const out: Polyline = [
      { x: -1, y: 10 },
      { x: 10, y: 10 },
    ];
    expect(validatePathsOnBed([out], machine)).not.toBeNull();
  });

  it("rejects paths beyond the bed size", () => {
    const wide: Polyline = [
      { x: 10, y: 10 },
      { x: machine.bedWidth + 1, y: 10 },
    ];
    const tall: Polyline = [
      { x: 10, y: 10 },
      { x: 10, y: machine.bedHeight + 1 },
    ];
    expect(validatePathsOnBed([wide], machine)).not.toBeNull();
    expect(validatePathsOnBed([tall], machine)).not.toBeNull();
  });
});

describe("computeStats", () => {
  it("counts paths, segments, draw length and travel length", () => {
    const stats = computeStats([pathA, pathB]);
    expect(stats.pathCount).toBe(2);
    expect(stats.segmentCount).toBe(3);
    expect(stats.drawLengthMm).toBeCloseTo(20 + 20 + 20, 9);
    // travel from the end of A (30, 40) to the start of B (100, 100)
    expect(stats.travelLengthMm).toBeCloseTo(Math.hypot(70, 60), 9);
    expect(stats.bounds.minX).toBe(10);
    expect(stats.bounds.maxX).toBe(120);
  });

  it("ignores single-point paths", () => {
    const stats = computeStats([[{ x: 1, y: 1 }], pathB]);
    expect(stats.pathCount).toBe(1);
    expect(stats.segmentCount).toBe(1);
  });
});

describe("generatePlotterGcode", () => {
  const { gcode, stats, warning } = generatePlotterGcode([pathA, pathB], machine, {
    sourceName: "unit-test",
  });
  const lines = body(gcode);

  it("reports no warning and the right stats for a valid job", () => {
    expect(warning).toBeNull();
    expect(stats.pathCount).toBe(2);
  });

  it("returns a warning, but still G-code, for an out-of-bed job", () => {
    const res = generatePlotterGcode(
      [
        [
          { x: 10, y: 10 },
          { x: 999, y: 10 },
        ],
      ],
      machine,
    );
    expect(res.warning).not.toBeNull();
    expect(res.gcode).toContain("G1 X999");
  });

  it("has the Bambu Studio header and executable block markers in order", () => {
    const idx = (s: string) => lines.indexOf(s);
    expect(idx("; HEADER_BLOCK_START")).toBe(0);
    expect(idx("; HEADER_BLOCK_START")).toBeLessThan(idx("; HEADER_BLOCK_END"));
    expect(idx("; HEADER_BLOCK_END")).toBeLessThan(idx("; EXECUTABLE_BLOCK_START"));
    expect(idx("; EXECUTABLE_BLOCK_START")).toBeLessThan(idx("; EXECUTABLE_BLOCK_END"));
    expect(lines.some((l) => l.includes("source: unit-test"))).toBe(true);
  });

  it("wraps the machine start and end G-code", () => {
    const start = lines.indexOf("; MACHINE_START_GCODE_START");
    const startEnd = lines.indexOf("; MACHINE_START_GCODE_END");
    const end = lines.indexOf("; MACHINE_END_GCODE_START");
    const endEnd = lines.indexOf("; MACHINE_END_GCODE_END");
    expect(start).toBeGreaterThan(-1);
    expect(startEnd).toBeGreaterThan(start);
    expect(end).toBeGreaterThan(startEnd);
    expect(endEnd).toBeGreaterThan(end);
    expect(lines.slice(start + 1, startEnd).join("\n")).toBe(machine.startGcode.trimEnd());
    expect(lines.slice(end + 1, endEnd).join("\n")).toContain(machine.endGcode.trimEnd());
  });

  it("emits one PATH block per drawable path, in order", () => {
    const marks = lines.map((l, i) => (l === "; PATH" ? i : -1)).filter((i) => i >= 0);
    expect(marks).toHaveLength(2);
    expect(lines[marks[0] + 2]).toMatch(/^G1 X10 Y20 F30000$/);
    expect(lines[marks[1] + 2]).toMatch(/^G1 X100 Y100 F30000$/);
  });

  it("lifts the pen, travels, then lowers it for every path", () => {
    const marks = lines.map((l, i) => (l === "; PATH" ? i : -1)).filter((i) => i >= 0);
    for (const m of marks) {
      expect(lines[m + 1]).toBe("G1 Z5 F1800");
      expect(lines[m + 2]).toMatch(/^G1 X[\d.]+ Y[\d.]+ F30000$/);
      expect(lines[m + 3]).toBe("G1 Z0.2 F1800");
    }
  });

  it("converts mm/s speeds to mm/min feed rates", () => {
    expect(lines).toContain("G1 F6000");
    expect(gcode).toContain("F30000");
    expect(gcode).toContain("F1800");
  });

  it("draws every segment with a tiny relative E so Bambu Studio shows it", () => {
    const draws = lines.filter((l) => /^G1 X[\d.]+ Y[\d.]+ E[\d.]+$/.test(l));
    expect(draws).toHaveLength(stats.segmentCount);
    for (const d of draws) {
      const e = Number(d.split(" E")[1]);
      expect(e).toBeGreaterThan(0);
      expect(e).toBeLessThan(0.01);
    }
  });

  it("skips paths with fewer than two points", () => {
    const res = generatePlotterGcode([[{ x: 5, y: 5 }], pathB], machine);
    expect(body(res.gcode).filter((l) => l === "; PATH")).toHaveLength(1);
  });

  it("patches live machine values into the embedded config block", () => {
    const custom = { ...machine, travelSpeed: 400, drawSpeed: 80, penUpZ: 7 };
    const res = generatePlotterGcode([pathB], custom).gcode;
    expect(res).toContain("; travel_speed = 400");
    expect(res).toContain("; outer_wall_speed = 80");
    expect(res).toContain("; z_hop = 7");
    expect(res).toContain(`; printable_area = 0x0,${custom.bedWidth}x0,`);
  });

  it("uses the pen-down Z as layer height, with a safe fallback at zero", () => {
    const res = generatePlotterGcode([pathB], { ...machine, penDownZ: 0 }).gcode;
    expect(res).toContain("; layer_height = 0.1");
    expect(res).toContain("; Z_HEIGHT: 0.1");
  });
});
