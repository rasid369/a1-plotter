import { describe, expect, it } from "vitest";
import { boundsOf, pathLength } from "../geometry";
import { DEFAULT_MODIFIER_PARAMS as D, maskPaths, runModifier } from "../modifiers";
import type { Polyline } from "../types";

const square: Polyline = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
  { x: 0, y: 0 },
];
const line: Polyline = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
];

describe("array modifiers", () => {
  it("linear array has the expected count and extent", () => {
    const lin = runModifier("linear", [square], D.linear)!;
    expect(lin).toHaveLength(9);
    const lb = boundsOf(lin);
    expect(lb.maxX - lb.minX).toBeCloseTo(3 * 10 + 2 * 5, 9);
  });

  it("radial and spiral arrays have the expected count", () => {
    expect(runModifier("radial", [square], D.radial)!).toHaveLength(8);
    expect(runModifier("spiral", [square], D.spiral)!).toHaveLength(24);
  });

  it("mirror supports plain, kaleidoscope and both-axis modes", () => {
    expect(runModifier("mirror", [square], D.mirror)!).toHaveLength(2);
    expect(
      runModifier("mirror", [square], { ...D.mirror, mode: "kaleidoscope", slices: 5 })!,
    ).toHaveLength(10);
    expect(runModifier("mirror", [square], { ...D.mirror, axis: "both" })!).toHaveLength(4);
  });

  it("rejects arrays that would be too large", () => {
    expect(runModifier("linear", [square], { ...D.linear, countX: 100, countY: 100 })).toBeNull();
  });
});

describe("dashes", () => {
  it("splits a line into dashes of the requested length", () => {
    const dsh = runModifier("dashes", [line], { dash: 3, gap: 2, offset: 0, start: "start" })!;
    expect(dsh).toHaveLength(20);
    expect(pathLength(dsh[0])).toBeCloseTo(3, 9);
  });

  it("symmetric mode starts and ends at the line ends", () => {
    const sym = runModifier("dashes", [line], { dash: 3, gap: 2, offset: 0, start: "symmetric" })!;
    expect(sym[0][0].x).toBe(0);
    const last = sym[sym.length - 1];
    expect(last[last.length - 1].x).toBeCloseTo(100, 6);
  });

  it("center mode places a dash in the middle", () => {
    const ctr = runModifier("dashes", [line], { dash: 4, gap: 4, offset: 0, start: "center" })!;
    expect(ctr.some((d) => d[0].x <= 48 + 1e-6 && d[d.length - 1].x >= 52 - 1e-6)).toBe(true);
  });
});

describe("mask", () => {
  const bigSquare: Polyline = [
    { x: 4, y: -5 },
    { x: 14, y: -5 },
    { x: 14, y: 5 },
    { x: 4, y: 5 },
  ];

  it("keeps only the part of a line inside the mask", () => {
    const inside = maskPaths([line], [bigSquare], { keep: "inside" });
    expect(pathLength(inside[0])).toBeCloseTo(10, 6);
  });

  it("splits a line in two when keeping the outside", () => {
    expect(maskPaths([line], [bigSquare], { keep: "outside" })).toHaveLength(2);
  });
});

describe("distortions", () => {
  it("bow bends a straight line", () => {
    expect(boundsOf(runModifier("bow", [line], D.bow)!).maxY).toBeGreaterThan(14.9);
  });

  it("bulge and swirl add points", () => {
    expect(runModifier("bulge", [square], D.bulge)![0].length).toBeGreaterThan(5);
    expect(runModifier("swirl", [square], D.swirl)![0].length).toBeGreaterThan(5);
  });

  it("ripple works in linear and radial modes", () => {
    expect(boundsOf(runModifier("ripple", [line], D.ripple)!).maxY).toBeCloseTo(2, 1);
    expect(
      runModifier("ripple", [square], { ...D.ripple, kind: "radial" })![0].length,
    ).toBeGreaterThan(5);
  });
});
