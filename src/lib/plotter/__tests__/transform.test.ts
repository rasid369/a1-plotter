import { describe, expect, it } from "vitest";
import { createAlignedSvgObjects } from "@/lib/plotter/document";
import { DEFAULT_MACHINE } from "@/lib/plotter/machine-defaults";
import {
  DEFAULT_OBJECT_TRANSFORM,
  boxBounds,
  orientedBox,
  placeObject,
  scaleTransformAroundPivot,
} from "@/lib/plotter/transform";

describe("scaleTransformAroundPivot", () => {
  it("scales multiple aligned SVG layers uniformly while preserving exact alignment", () => {
    const layers = [
      {
        name: "Frame",
        paths: [
          [
            { x: 0, y: 0 },
            { x: 100, y: 0 },
            { x: 100, y: 60 },
            { x: 0, y: 60 },
            { x: 0, y: 0 },
          ],
        ],
      },
      {
        name: "Corner",
        paths: [
          [
            { x: 0, y: 0 },
            { x: 20, y: 0 },
            { x: 20, y: 20 },
          ],
        ],
      },
    ];

    const objs = createAlignedSvgObjects("art", layers, DEFAULT_MACHINE);
    const frameBounds0 = boxBounds(orientedBox(objs[0]));
    const cornerPts0 = placeObject(objs[1])[0];
    const pivot = { x: frameBounds0.minX, y: frameBounds0.minY };

    const scaled = objs.map((o) => ({
      ...o,
      transform: scaleTransformAroundPivot(o.transform, pivot, 1.5, 1.5),
    }));

    const frameBounds1 = boxBounds(orientedBox(scaled[0]));
    const cornerPts1 = placeObject(scaled[1])[0];

    expect(frameBounds1.minX).toBeCloseTo(frameBounds0.minX, 6);
    expect(frameBounds1.minY).toBeCloseTo(frameBounds0.minY, 6);
    expect(frameBounds1.maxX - frameBounds1.minX).toBeCloseTo(
      (frameBounds0.maxX - frameBounds0.minX) * 1.5,
      5,
    );
    expect(frameBounds1.maxY - frameBounds1.minY).toBeCloseTo(
      (frameBounds0.maxY - frameBounds0.minY) * 1.5,
      5,
    );

    // Corner layer stays registered to the exact same relative corner of the frame
    expect(cornerPts1[0].x - frameBounds1.minX).toBeCloseTo(
      (cornerPts0[0].x - frameBounds0.minX) * 1.5,
      5,
    );
    expect(cornerPts1[0].y - frameBounds1.minY).toBeCloseTo(
      (cornerPts0[0].y - frameBounds0.minY) * 1.5,
      5,
    );
  });

  it("maps non-uniform bed scaling onto 90-degree rotated objects cleanly", () => {
    const t = {
      ...DEFAULT_OBJECT_TRANSFORM,
      x: 120,
      y: 100,
      scaleX: 100,
      scaleY: 100,
      rotationDeg: 90,
    };
    const next = scaleTransformAroundPivot(t, { x: 100, y: 100 }, 2, 0.5);
    expect(next.x).toBeCloseTo(140, 6);
    expect(next.y).toBeCloseTo(100, 6);
    expect(next.scaleX).toBeCloseTo(50, 6);
    expect(next.scaleY).toBeCloseTo(200, 6);
  });

  it("clamps object scale at 0.1 minimum and ignores invalid factors", () => {
    const t = { ...DEFAULT_OBJECT_TRANSFORM, x: 50, y: 50, scaleX: 10, scaleY: 10 };
    const tiny = scaleTransformAroundPivot(t, { x: 50, y: 50 }, 0.001, 0.001);
    expect(tiny.scaleX).toBe(0.1);
    expect(tiny.scaleY).toBe(0.1);

    const invalid = scaleTransformAroundPivot(t, { x: 50, y: 50 }, Number.NaN, -2);
    expect(invalid.scaleX).toBe(10);
    expect(invalid.scaleY).toBe(10);
  });
});
