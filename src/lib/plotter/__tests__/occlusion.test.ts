import { describe, expect, it } from "vitest";
import { createShapeObject } from "../document";
import { extractOccluderRings, occludeLayeredObjects } from "../occlusion";
import { DEFAULT_OBJECT_TRANSFORM, placeObject } from "../transform";
import type { PlotObject, Polyline } from "../types";

function makeLineObject(id: string, paths: Polyline[], penId = "pen-1"): PlotObject {
  return {
    id,
    name: id,
    visible: true,
    locked: false,
    penId,
    source: { type: "svg" },
    rawPaths: paths,
    transform: { ...DEFAULT_OBJECT_TRANSFORM, x: 100, y: 100 },
  };
}

describe("Auto Hidden-Line Occlusion", () => {
  it("clips background lines hidden behind an upper closed square", () => {
    const bgLine = makeLineObject("bg", [
      [
        { x: -40, y: 0 },
        { x: 40, y: 0 },
      ],
    ]);
    const fgSquare = createShapeObject("rect", { x: 100, y: 100 }, 20, 20);

    const res = occludeLayeredObjects([bgLine, fgSquare]);
    expect(res.occluderCount).toBe(1);
    expect(res.clippedCount).toBe(1);
    expect(res.removedCount).toBe(0);
    expect(res.objects).toHaveLength(2);

    expect(res.objects[1].id).toBe(fgSquare.id);
    expect(res.objects[1].rawPaths).toEqual(fgSquare.rawPaths);

    const clipped = placeObject(res.objects[0]);
    expect(clipped).toHaveLength(2);
    const xs = clipped.map((seg) => [
      Math.min(...seg.map((p) => p.x)),
      Math.max(...seg.map((p) => p.x)),
    ]);
    xs.sort((a, b) => a[0] - b[0]);
    expect(xs[0][0]).toBeCloseTo(60, 1);
    expect(xs[0][1]).toBeCloseTo(90, 1);
    expect(xs[1][0]).toBeCloseTo(110, 1);
    expect(xs[1][1]).toBeCloseTo(140, 1);
  });

  it("drops a lower object completely when 100% covered by an upper shape", () => {
    const tinyBg = createShapeObject("rect", { x: 100, y: 100 }, 8, 8);
    const bigFg = createShapeObject("rect", { x: 100, y: 100 }, 40, 40);

    const res = occludeLayeredObjects([tinyBg, bigFg]);
    expect(res.removedCount).toBe(1);
    expect(res.clippedCount).toBe(0);
    expect(res.objects).toHaveLength(1);
    expect(res.objects[0].id).toBe(bigFg.id);
  });

  it("respects halo marginMm so background lines stop short of the foreground shape", () => {
    const bgLine = makeLineObject("bg", [
      [
        { x: -40, y: 0 },
        { x: 40, y: 0 },
      ],
    ]);
    const fgSquare = createShapeObject("rect", { x: 100, y: 100 }, 20, 20);

    const res = occludeLayeredObjects([bgLine, fgSquare], { marginMm: 2 });
    const clipped = placeObject(res.objects[0]);
    expect(clipped).toHaveLength(2);
    const xs = clipped.map((seg) => [
      Math.min(...seg.map((p) => p.x)),
      Math.max(...seg.map((p) => p.x)),
    ]);
    xs.sort((a, b) => a[0] - b[0]);
    expect(xs[0][1]).toBeCloseTo(88, 0);
    expect(xs[1][0]).toBeCloseTo(112, 0);
  });

  it("optionally buffers open strokes when includeOpenStrokes is enabled", () => {
    const openStroke: Polyline[] = [
      [
        { x: 100, y: 80 },
        { x: 100, y: 120 },
      ],
    ];
    expect(extractOccluderRings(openStroke, { includeOpenStrokes: false })).toHaveLength(0);
    const buffered = extractOccluderRings(openStroke, {
      includeOpenStrokes: true,
      strokePaddingMm: 1,
    });
    expect(buffered.length).toBeGreaterThan(0);
  });

  it("preserves penId, role, passes, and unselected objects untouched", () => {
    const untouched = createShapeObject("rect", { x: 100, y: 100 }, 50, 50);
    const bg = {
      ...makeLineObject(
        "bg",
        [
          [
            { x: -40, y: 0 },
            { x: 40, y: 0 },
          ],
        ],
        "pen-custom",
      ),
      passes: 3,
      role: "draw" as const,
    };
    const fg = createShapeObject("rect", { x: 100, y: 100 }, 20, 20);

    const res = occludeLayeredObjects([untouched, bg, fg], {
      targetIds: new Set([bg.id, fg.id]),
    });
    expect(res.objects[0]).toBe(untouched);
    expect(res.objects[1].penId).toBe("pen-custom");
    expect(res.objects[1].passes).toBe(3);
  });
});
