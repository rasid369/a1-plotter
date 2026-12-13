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

  const length = (strokes: { x: number; y: number }[][]) =>
    strokes.reduce((sum, st) => {
      let l = 0;
      for (let i = 1; i < st.length; i++) l += Math.hypot(st[i].x - st[i - 1].x, st[i].y - st[i - 1].y);
      return sum + l;
    }, 0);

  const frame = (a: number, b: number) => [
    { x: a, y: a },
    { x: b, y: a },
    { x: b, y: b },
    { x: a, y: b },
    { x: a, y: a },
  ];

  it("covers the area of a shape with a hole at any angle", () => {
    const rings = [frame(0, 20).slice(0, -1), frame(5, 15).slice(0, -1)];
    const area = 20 * 20 - 10 * 10;
    for (const angle of [0, 30, 45, 90]) {
      const res = fillRings(rings, { ...base, spacing: 0.25, angle, connect: false });
      expect(res).toBeTruthy();
      expect(length(res!) / (area / 0.25)).toBeCloseTo(1, 1);
    }
  });

  it("never draws across the hole when joining strokes into zigzags", () => {
    const rings = [frame(0, 20).slice(0, -1), frame(5, 15).slice(0, -1)];
    const res = fillRings(rings, { ...base, spacing: 0.5, angle: 0, connect: true });
    for (const st of res!) {
      for (let i = 1; i < st.length; i++) {
        const mx = (st[i].x + st[i - 1].x) / 2;
        const my = (st[i].y + st[i - 1].y) / 2;
        expect(mx > 5.01 && mx < 14.99 && my > 5.01 && my < 14.99).toBe(false);
      }
    }
  });

  it("accepts a large area at 0.2 mm spacing", () => {
    const big = [
      [
        { x: 0, y: 0 },
        { x: 150, y: 0 },
        { x: 150, y: 230 },
        { x: 0, y: 230 },
      ],
    ];
    const res = fillRings(big, { ...base, spacing: 0.2, angle: 45, connect: true });
    expect(res).not.toBeNull();
    expect(res!.length).toBeGreaterThan(0);
  });
});
