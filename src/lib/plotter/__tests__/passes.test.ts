import { describe, expect, it } from "vitest";
import { createImportObject } from "../document";
import { DEFAULT_MACHINE } from "../machine-defaults";
import { applyJobExtras } from "../gcode-extras";
import { generatePlotterGcode } from "../gcode";
import {
  clampPasses,
  effectivePasses,
  expandPasses,
  groupPathsByPasses,
  maxTotalPasses,
  MAX_PASSES,
  sliceJobGroups,
} from "../passes";
import { parseProject, serializeProject } from "../project";
import type { Pen, PlotObject, Polyline } from "../types";

const line = (y: number): Polyline => [
  { x: 20, y },
  { x: 60, y },
];

function obj(name: string, y: number, extra: Partial<PlotObject> = {}): PlotObject {
  return { ...createImportObject(name, "svg", [line(y)], DEFAULT_MACHINE), ...extra };
}

const penA: Pen = { id: "a", name: "A", color: "#000000" };
const penB: Pen = { id: "b", name: "B", color: "#ff0000" };

describe("clampPasses", () => {
  it("keeps whole numbers from 1 to the maximum", () => {
    expect(clampPasses(3)).toBe(3);
    expect(clampPasses(2.6)).toBe(3);
    expect(clampPasses(0)).toBe(1);
    expect(clampPasses(-4)).toBe(1);
    expect(clampPasses(999)).toBe(MAX_PASSES);
  });

  it("treats anything that is not a number as one pass", () => {
    expect(clampPasses(undefined)).toBe(1);
    expect(clampPasses("4")).toBe(1);
    expect(clampPasses(NaN)).toBe(1);
  });
});

describe("effectivePasses", () => {
  it("multiplies the object and pen counts", () => {
    expect(effectivePasses({ passes: 2 }, { passes: 3 })).toBe(6);
    expect(effectivePasses({}, {})).toBe(1);
  });
});

describe("groupPathsByPasses", () => {
  it("splits one pen into buckets by pass count, lowest first", () => {
    const objects = [obj("a", 10, { penId: "a", passes: 3 }), obj("b", 20, { penId: "a" })];
    const buckets = groupPathsByPasses(objects, [penA]);
    expect(buckets.map((b) => b.passes)).toEqual([1, 3]);
    expect(buckets.map((b) => b.paths.length)).toEqual([1, 1]);
  });

  it("skips hidden objects and pens without paths", () => {
    const objects = [obj("a", 10, { penId: "a" }), obj("b", 20, { penId: "b", visible: false })];
    expect(groupPathsByPasses(objects, [penA, penB]).map((b) => b.pen.id)).toEqual(["a"]);
  });
});

describe("expandPasses", () => {
  const bucket = (pen: Pen, passes: number, n = 1) => ({
    pen,
    passes,
    paths: Array.from({ length: n }, (_, i) => line(i)),
  });

  it("returns the buckets once when nothing repeats", () => {
    const groups = expandPasses([bucket(penA, 1, 2), bucket(penB, 1)]);
    expect(groups.map((g) => [g.pen.id, g.paths.length])).toEqual([
      ["a", 2],
      ["b", 1],
    ]);
  });

  it("draws objects with fewer passes only in the first rounds", () => {
    const groups = expandPasses([bucket(penA, 1), bucket(penA, 3)]);
    // Round 1 has both paths, rounds 2 and 3 only the three-pass one.
    expect(groups).toHaveLength(1);
    expect(groups[0].paths).toHaveLength(2 + 1 + 1);
  });

  it("multiplies pen passes by whole-job repeats (2 x 2 = 4)", () => {
    const groups = expandPasses([bucket(penA, 2)], { count: 2, pause: false });
    expect(groups).toHaveLength(1);
    expect(groups[0].paths).toHaveLength(4);
  });

  it("splits the job at each repeat when pausing", () => {
    const groups = expandPasses([bucket(penA, 2)], { count: 3, pause: true });
    expect(groups.map((g) => [g.paths.length, g.pauseBefore ?? false])).toEqual([
      [2, false],
      [2, true],
      [2, true],
    ]);
  });

  it("repeats every pen in order for each job repeat", () => {
    const groups = expandPasses([bucket(penA, 2), bucket(penB, 1)], { count: 2, pause: true });
    expect(groups.map((g) => [g.pen.id, g.paths.length, g.pauseBefore ?? false])).toEqual([
      ["a", 2, false],
      ["b", 1, false],
      ["a", 2, true],
      ["b", 1, false],
    ]);
  });

  it("clamps a count that is out of range", () => {
    const groups = expandPasses([bucket(penA, 1)], { count: 500, pause: false });
    expect(groups[0].paths).toHaveLength(MAX_PASSES);
  });
});

describe("maxTotalPasses", () => {
  it("reports the most-drawn object including whole-job repeats", () => {
    const objects = [obj("a", 10, { penId: "a", passes: 2 }), obj("b", 20, { penId: "b" })];
    const pens = [{ ...penA, passes: 3 }, penB];
    expect(maxTotalPasses(objects, pens)).toBe(6);
    expect(maxTotalPasses(objects, pens, { count: 2, pause: false })).toBe(12);
    expect(maxTotalPasses([], pens)).toBe(1);
  });
});

describe("repeat pauses in the G-code", () => {
  const paths = [line(10), line(20), line(30), line(40)];
  const gcode = generatePlotterGcode(paths, DEFAULT_MACHINE).gcode;
  const count = (text: string, needle: string) => text.split("\n").filter((l) => l.startsWith(needle)).length;
  // The start G-code already pauses once so the pen can be mounted.
  const startPauses = count(gcode, "M400 U1");

  it("pauses once before a repeat and does not ask for a pen change", () => {
    const out = applyJobExtras(gcode, DEFAULT_MACHINE, {
      groups: [
        { pen: penA, pathCount: 2 },
        { pen: penA, pathCount: 2, pauseBefore: true },
      ],
      dryRun: false,
    });
    expect(count(out, "M400 U1")).toBe(startPauses + 1);
    expect(out).toContain("; REPEAT 2 OF 2");
    expect(out).toContain("M117 Repeat 2 of 2");
    expect(out).not.toContain("PEN CHANGE");
  });

  it("does not pause when the repeat has no pause", () => {
    const out = applyJobExtras(gcode, DEFAULT_MACHINE, {
      groups: [{ pen: penA, pathCount: 4 }],
      dryRun: false,
    });
    expect(out).toBe(gcode);
  });

  it("skips the pause in a dry run but keeps a marker", () => {
    const out = applyJobExtras(gcode, DEFAULT_MACHINE, {
      groups: [
        { pen: penA, pathCount: 2 },
        { pen: penA, pathCount: 2, pauseBefore: true },
      ],
      dryRun: true,
    });
    expect(count(out, "M400 U1")).toBe(startPauses);
    expect(out).toContain("; REPEAT 2 OF 2 (pause skipped in dry run)");
  });

  it("combines a repeat and a pen change into one pause", () => {
    const out = applyJobExtras(gcode, DEFAULT_MACHINE, {
      groups: [
        { pen: penA, pathCount: 2 },
        { pen: penB, pathCount: 1 },
        { pen: penA, pathCount: 1, pauseBefore: true },
      ],
      dryRun: false,
    });
    // Pen A to B is a pen change, and B to A starts the repeat and swaps the pen back.
    expect(count(out, "M400 U1")).toBe(startPauses + 2);
    expect(out).toContain("M117 Change pen: B");
    expect(out).toContain("M117 Repeat 2 of 2: change pen A");
  });
});

describe("saving the repeat settings", () => {
  const base = { name: "t", objects: [obj("a", 10)] };

  it("round-trips the repeat settings", () => {
    const text = serializeProject({ ...base, repeat: { count: 3, pause: true } }, DEFAULT_MACHINE);
    expect(parseProject(text).doc.repeat).toEqual({ count: 3, pause: true });
  });

  it("clamps an out-of-range count and ignores a missing repeat", () => {
    const wild = serializeProject({ ...base, repeat: { count: 99, pause: true } }, DEFAULT_MACHINE);
    expect(parseProject(wild).doc.repeat).toEqual({ count: MAX_PASSES, pause: true });
    expect(parseProject(serializeProject(base, DEFAULT_MACHINE)).doc.repeat).toBeUndefined();
  });
});

describe("per-pen pen-down Z", () => {
  it("accepts a negative value and writes it to the G-code", () => {
    const gcode = generatePlotterGcode([line(10), line(20)], DEFAULT_MACHINE).gcode;
    const out = applyJobExtras(gcode, DEFAULT_MACHINE, {
      groups: [{ pen: { ...penA, downZ: -0.3 }, pathCount: 2 }],
      dryRun: false,
    });
    expect(out).toMatch(/^G1 Z-0\.3 F\d+$/m);
  });
});

describe("sliceJobGroups", () => {
  const groups = [
    { pen: penA, paths: [line(10), line(20)] },
    { pen: penB, paths: [line(30), line(40)] },
    { pen: penA, paths: [line(50)], pauseBefore: true },
  ];

  it("returns all groups unchanged when starting at path 0", () => {
    const out = sliceJobGroups(groups, 0);
    expect(out.map((g) => [g.pen.id, g.paths.length, Boolean(g.pauseBefore)])).toEqual([
      ["a", 2, false],
      ["b", 2, false],
      ["a", 1, true],
    ]);
  });

  it("slices mid-group and across pen boundaries while clearing pauseBefore on the first group", () => {
    const mid = sliceJobGroups(groups, 1);
    expect(mid.map((g) => [g.pen.id, g.paths.length, Boolean(g.pauseBefore)])).toEqual([
      ["a", 1, false],
      ["b", 2, false],
      ["a", 1, true],
    ]);
    expect(mid[0].paths[0]).toEqual(line(20));

    const atPenB = sliceJobGroups(groups, 2);
    expect(atPenB.map((g) => [g.pen.id, g.paths.length, Boolean(g.pauseBefore)])).toEqual([
      ["b", 2, false],
      ["a", 1, true],
    ]);

    const atRepeat = sliceJobGroups(groups, 4);
    expect(atRepeat.map((g) => [g.pen.id, g.paths.length, Boolean(g.pauseBefore)])).toEqual([
      ["a", 1, false],
    ]);
  });

  it("returns empty when startPathIndex is past the last path", () => {
    expect(sliceJobGroups(groups, 5)).toEqual([]);
    expect(sliceJobGroups(groups, 99)).toEqual([]);
  });
});
