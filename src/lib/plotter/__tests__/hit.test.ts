import { describe, expect, it } from "vitest";
import { hitTest } from "../hit";
import { placeObject } from "../transform";
import type { PlotObject, Point } from "../types";

function makeObj(
  id: string,
  overrides: Partial<PlotObject> = {},
): PlotObject {
  return {
    id,
    name: id,
    source: { type: "svg" },
    rawPaths: [
      [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
        { x: 40, y: 20 },
        { x: 0, y: 20 },
        { x: 0, y: 0 },
      ],
    ],
    transform: {
      x: 100,
      y: 120,
      scaleX: 100,
      scaleY: 100,
      rotationDeg: 0,
      flipX: false,
      flipY: false,
    },
    visible: true,
    locked: false,
    ...overrides,
  };
}

describe("zero-allocation hitTest", () => {
  it("matches exact strokes under rotation, flip, and non-uniform scale", () => {
    const obj = makeObj("skewed", {
      transform: {
        x: 130,
        y: 90,
        scaleX: 180,
        scaleY: 60,
        rotationDeg: 37,
        flipX: true,
        flipY: false,
      },
    });
    const placed = placeObject(obj);
    // Test midpoint of every placed segment (guaranteed on stroke)
    for (const path of placed) {
      for (let i = 1; i < path.length; i++) {
        const mid: Point = {
          x: (path[i - 1].x + path[i].x) / 2,
          y: (path[i - 1].y + path[i].y) / 2,
        };
        expect(hitTest([obj], mid, 1.5)).toBe("skewed");
      }
    }
    // Point well outside the rotated bounding box misses
    expect(hitTest([obj], { x: 10, y: 10 }, 2)).toBeNull();
  });

  it("prefers topmost stroke hit and falls back to smallest enclosing box", () => {
    const large = makeObj("large", {
      transform: {
        x: 100,
        y: 100,
        scaleX: 300,
        scaleY: 300,
        rotationDeg: 0,
        flipX: false,
        flipY: false,
      },
    });
    const small = makeObj("small", {
      transform: {
        x: 100,
        y: 100,
        scaleX: 50,
        scaleY: 50,
        rotationDeg: 0,
        flipX: false,
        flipY: false,
      },
    });
    // Center point is inside both boxes (not near either border) -> smallest box wins
    expect(hitTest([large, small], { x: 100, y: 100 }, 1)).toBe("small");
    // Hidden or locked objects are ignored
    expect(hitTest([{ ...small, locked: true }], { x: 100, y: 100 }, 1)).toBeNull();
    expect(hitTest([{ ...small, visible: false }], { x: 100, y: 100 }, 1)).toBeNull();
  });
});
