import { describe, expect, it } from "vitest";
import { pathLength } from "../geometry";
import {
  PLOT_START,
  applyOrder,
  flattenPaths,
  nearestOrder,
  optimizePaths,
  travelLength,
} from "../optimize";
import type { Polyline } from "../types";

/** Small deterministic PRNG so the tests are reproducible. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomSegments(count: number, seed: number): Polyline[] {
  const rnd = mulberry32(seed);
  return Array.from({ length: count }, () => {
    const x = rnd() * 240;
    const y = rnd() * 240;
    return [
      { x, y },
      { x: x + 1 + rnd() * 8, y: y + rnd() * 8 },
    ];
  });
}

const key = (p: Polyline) => {
  const a = `${p[0].x},${p[0].y}`;
  const b = `${p[p.length - 1].x},${p[p.length - 1].y}`;
  return a < b ? `${a}|${b}` : `${b}|${a}`;
};

describe("flattenPaths", () => {
  it("packs coordinates and offsets back to back", () => {
    const flat = flattenPaths([
      [
        { x: 1, y: 2 },
        { x: 3, y: 4 },
      ],
      [
        { x: 5, y: 6 },
        { x: 7, y: 8 },
        { x: 9, y: 10 },
      ],
    ]);
    expect(Array.from(flat.coords)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(Array.from(flat.offsets)).toEqual([0, 2, 5]);
  });
});

describe("nearestOrder", () => {
  it("returns an empty order for no paths", () => {
    expect(nearestOrder(flattenPaths([])).length).toBe(0);
  });

  it("visits every path exactly once", () => {
    const paths = randomSegments(300, 1);
    const order = nearestOrder(flattenPaths(paths));
    expect(order).toHaveLength(paths.length);
    const seen = new Set(Array.from(order, (e) => e >> 1));
    expect(seen.size).toBe(paths.length);
  });

  it("starts at the path end point closest to the start position", () => {
    const far: Polyline = [
      { x: 200, y: 200 },
      { x: 210, y: 200 },
    ];
    const near: Polyline = [
      { x: 40, y: 35 },
      { x: 60, y: 35 },
    ];
    const order = nearestOrder(flattenPaths([far, near]), PLOT_START);
    expect(order[0] >> 1).toBe(1);
    expect(order[0] & 1).toBe(0);
  });

  it("reverses a path when its end is the closer one", () => {
    const p: Polyline = [
      { x: 100, y: 35 },
      { x: 40, y: 35 },
    ];
    const order = nearestOrder(flattenPaths([p, [{ x: 150, y: 150 }, { x: 160, y: 150 }]]), PLOT_START);
    expect(order[0] >> 1).toBe(0);
    expect(order[0] & 1).toBe(1);
  });
});

describe("optimizePaths", () => {
  it("returns an empty list for empty input", () => {
    expect(optimizePaths([])).toEqual([]);
  });

  it("drops paths with fewer than two points", () => {
    const out = optimizePaths([[{ x: 1, y: 1 }], [{ x: 2, y: 2 }, { x: 3, y: 3 }]]);
    expect(out).toHaveLength(1);
  });

  it("keeps every path, each at most reversed (no path lost or duplicated)", () => {
    const paths = randomSegments(400, 7);
    const out = optimizePaths(paths);
    expect(out).toHaveLength(paths.length);
    expect(out.map(key).sort()).toEqual(paths.map(key).sort());
  });

  it("does not change the total drawn length", () => {
    const paths = randomSegments(400, 11);
    const total = (ps: Polyline[]) => ps.reduce((s, p) => s + pathLength(p), 0);
    expect(total(optimizePaths(paths))).toBeCloseTo(total(paths), 6);
  });

  it("shortens pen-up travel compared to the input order", () => {
    const paths = randomSegments(400, 42);
    const before = travelLength(paths);
    const after = travelLength(optimizePaths(paths));
    expect(after).toBeLessThan(before * 0.5);
  });

  it("is deterministic", () => {
    const paths = randomSegments(150, 5);
    expect(optimizePaths(paths)).toEqual(optimizePaths(paths));
  });

  it("does not mutate its input", () => {
    const paths = randomSegments(50, 3);
    const copy = JSON.parse(JSON.stringify(paths));
    optimizePaths(paths);
    expect(paths).toEqual(copy);
  });

  it("merges paths whose ends touch into one stroke", () => {
    const a: Polyline = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ];
    const b: Polyline = [
      { x: 20, y: 0 },
      { x: 10, y: 0.01 },
    ];
    const out = optimizePaths([a, b]);
    expect(out).toHaveLength(1);
    const ends = [out[0][0], out[0][out[0].length - 1]].map((p) => p.x).sort((x, y) => x - y);
    expect(ends).toEqual([0, 20]);
  });
});

describe("applyOrder", () => {
  it("reverses paths flagged in the order", () => {
    const a: Polyline = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ];
    const b: Polyline = [
      { x: 50, y: 50 },
      { x: 60, y: 50 },
    ];
    const out = applyOrder([a, b], Int32Array.from([0 * 2 + 1, 1 * 2 + 0]));
    expect(out[0]).toEqual([
      { x: 1, y: 0 },
      { x: 0, y: 0 },
    ]);
    expect(out[1]).toEqual(b);
  });
});

describe("travelLength", () => {
  it("sums the pen-up moves between consecutive paths", () => {
    const paths: Polyline[] = [
      [
        { x: 35, y: 45 },
        { x: 35, y: 55 },
      ],
      [
        { x: 35, y: 65 },
        { x: 35, y: 75 },
      ],
    ];
    // 10 mm from PLOT_START (35,35) to the first start, then 10 mm between paths.
    expect(travelLength(paths)).toBeCloseTo(20, 9);
  });
});
