import { describe, expect, it } from "vitest";
import { solidFillSpacing } from "../pens";
import { fillRings, MIN_FILL_SPACING, type FillOptions } from "../shape-ops";

const square = [
  [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
    { x: 0, y: 0 },
  ],
];

const base: FillOptions = {
  kind: "lines",
  spacing: 1,
  angle: 0,
  connect: false,
  autoAngle: false,
};

describe("fill spacing", () => {
  it("honours spacing below the old 0.2 mm floor", () => {
    const coarse = fillRings(square, { ...base, spacing: 0.2 });
    const fine = fillRings(square, { ...base, spacing: 0.1 });
    expect(coarse && fine).toBeTruthy();
    expect(fine!.length).toBeGreaterThan(coarse!.length * 1.8);
  });

  it("never goes below the minimum spacing", () => {
    const tiny = fillRings(square, { ...base, spacing: 0.01 });
    const floor = fillRings(square, { ...base, spacing: MIN_FILL_SPACING });
    expect(tiny?.length).toBe(floor?.length);
  });

  it("overlaps neighbouring strokes slightly relative to the pen tip", () => {
    expect(solidFillSpacing(0.2)).toBe(0.18);
    expect(solidFillSpacing(0.4)).toBe(0.36);
    expect(solidFillSpacing(0.1)).toBeLessThan(0.1);
  });
});
