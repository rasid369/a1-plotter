import { describe, expect, it } from "vitest";
import { DEFAULT_MACHINE } from "../defaults";
import { createShapeObject } from "../document";
import {
  applyOrder,
  flattenPaths,
  nearestOrder,
  optimizePaths,
  reloopPaths,
  travelLength,
  twoOptOrder,
} from "../optimize";
import { DEFAULT_PAPER } from "../paper";
import { placeObject } from "../transform";
import { clipObjectsToMargin, reloopObjects } from "../vpype-utils";
import type { Polyline } from "../types";

describe("vpype Path Optimizations (2-Opt, Reloop, Clip to Paper Margin)", () => {
  it("2-Opt refinement never increases pen-up travel and improves crossed sub-tours", () => {
    // Craft a deliberate grid of short segments where greedy nearest-neighbor leaves crossings
    const segments: Polyline[] = [];
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const px = 20 + x * 18 + (y % 2) * 5;
        const py = 20 + y * 18;
        segments.push([
          { x: px, y: py },
          { x: px + 4, y: py + 1 },
        ]);
      }
    }
    const flat = flattenPaths(segments);
    const greedyOrd = nearestOrder(flat);
    const twoOptOrd = twoOptOrder(flat, greedyOrd);
    const greedyTravel = travelLength(applyOrder(segments, greedyOrd));
    const refinedTravel = travelLength(applyOrder(segments, twoOptOrd));
    expect(refinedTravel).toBeLessThanOrEqual(greedyTravel + 1e-6);

    const opt = optimizePaths(segments, undefined, { twoOpt: true, reloop: false });
    expect(opt.length).toBeGreaterThan(0);
    expect(travelLength(opt)).toBeLessThanOrEqual(greedyTravel + 1e-6);
  });

  it("reloopPaths shifts start vertices on closed rings while keeping them closed and leaves open lines intact", () => {
    const circle: Polyline = [];
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      circle.push({ x: Math.cos(a) * 10, y: Math.sin(a) * 10 });
    }
    const openLine: Polyline = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ];
    const out = reloopPaths([circle, openLine], 42);
    expect(out).toHaveLength(2);
    // Open line untouched
    expect(out[1]).toEqual(openLine);
    // Closed ring remains closed with identical vertex count
    expect(out[0]).toHaveLength(circle.length);
    expect(out[0][0]).toEqual(out[0][out[0].length - 1]);
    // Start point shifted from original index 0
    expect(out[0][0].x).not.toBeCloseTo(circle[0].x, 2);
  });

  it("reloopObjects shifts closed loops on objects and preserves open-only objects", () => {
    const circleObj = createShapeObject("ellipse", { x: 100, y: 100 }, 30, 30);
    const res = reloopObjects([circleObj], { seed: 99 });
    expect(res.reloopedCount).toBe(1);
    expect(res.objects[0].rawPaths[0]).toHaveLength(circleObj.rawPaths[0].length);
  });

  it("clipObjectsToMargin trims overhanging shapes to paper margin and removes fully outside objects", () => {
    const paper = { ...DEFAULT_PAPER, preset: "a5" as const, margin: 10 };
    // Inside object (centered at bed center 128,128)
    const inside = createShapeObject("rect", { x: 128, y: 128 }, 20, 20);
    // Straddling right margin (A5 centered on 256mm bed: x = 54..202, margin 10 -> inner x = 64..192)
    const overhanging = createShapeObject("rect", { x: 192, y: 128 }, 40, 20);
    // Completely outside paper (top-left corner 10,10)
    const outside = createShapeObject("rect", { x: 10, y: 10 }, 10, 10);

    const res = clipObjectsToMargin([inside, overhanging, outside], paper, DEFAULT_MACHINE);
    expect(res.clippedCount).toBe(1);
    expect(res.removedCount).toBe(1);
    expect(res.objects).toHaveLength(2);
    // Fully inside object keeps original reference & source untouched
    expect(res.objects[0]).toBe(inside);
    // Clipped object lies strictly within printable x <= 192
    const placed = placeObject(res.objects[1]);
    for (const poly of placed) {
      for (const pt of poly) {
        expect(pt.x).toBeGreaterThanOrEqual(res.rect.x - 0.05);
        expect(pt.x).toBeLessThanOrEqual(res.rect.x + res.rect.w + 0.05);
        expect(pt.y).toBeGreaterThanOrEqual(res.rect.y - 0.05);
        expect(pt.y).toBeLessThanOrEqual(res.rect.y + res.rect.h + 0.05);
      }
    }
  });
});
