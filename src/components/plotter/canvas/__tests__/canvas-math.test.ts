import { describe, expect, it } from "vitest";
import { createShapeObject } from "@/lib/plotter/document";
import { EMPTY_UNREACHABLE } from "@/lib/plotter/pens";
import type { PlotObject } from "@/lib/plotter/types";
import {
  findOutOfBounds,
  gizmoGeometry,
  groupGizmoGeometry,
  marqueeHits,
  normalizeDeg,
  resizeFromHandle,
  selectionBounds,
  shapeFromDrag,
  snapMove,
} from "../canvas-math";

const machine = { bedWidth: 256, bedHeight: 256, margin: 5 };

/** A rectangle object centered at (x, y) with the given size in mm. */
const rect = (x: number, y: number, w = 10, h = 10): PlotObject =>
  createShapeObject("rect", { x, y }, w, h, 0);

describe("normalizeDeg", () => {
  it.each([
    [0, 0],
    [90, 90],
    [180, 180],
    [190, -170],
    [-190, 170],
    [360, 0],
    [-180, 180],
    [725, 5],
  ])("%d deg -> %d deg", (input, expected) => {
    expect(normalizeDeg(input)).toBeCloseTo(expected, 9);
  });
});

describe("selectionBounds", () => {
  it("covers every object", () => {
    const b = selectionBounds([rect(10, 10), rect(100, 50, 20, 20)]);
    expect(b.minX).toBeCloseTo(5, 6);
    expect(b.minY).toBeCloseTo(5, 6);
    expect(b.maxX).toBeCloseTo(110, 6);
    expect(b.maxY).toBeCloseTo(60, 6);
  });
});

describe("findOutOfBounds", () => {
  it("flags objects outside the bed, inside the margin, and leaves the rest alone", () => {
    const ok = rect(128, 128);
    const nearEdge = rect(7, 128); // spans x 2..12, inside the 5 mm margin
    const outside = rect(-20, 128);
    const result = findOutOfBounds([ok, nearEdge, outside], machine, EMPTY_UNREACHABLE);
    expect(result.has(ok.id)).toBe(false);
    expect(result.get(nearEdge.id)).toBe("margin");
    expect(result.get(outside.id)).toBe("bed");
  });

  it("treats unreachable strips on all four sides as outside the bed", () => {
    const high = rect(128, 245); // spans y 240..250
    const low = rect(128, 12); // spans y 7..17
    const left = rect(12, 128); // spans x 7..17
    const right = rect(245, 128); // spans x 240..250

    expect(findOutOfBounds([high, low, left, right], machine, EMPTY_UNREACHABLE).size).toBe(0);
    expect(findOutOfBounds([high], machine, { ...EMPTY_UNREACHABLE, top: 20 }).get(high.id)).toBe("bed");
    expect(findOutOfBounds([low], machine, { ...EMPTY_UNREACHABLE, bottom: 20 }).get(low.id)).toBe("bed");
    expect(findOutOfBounds([left], machine, { ...EMPTY_UNREACHABLE, left: 20 }).get(left.id)).toBe("bed");
    expect(findOutOfBounds([right], machine, { ...EMPTY_UNREACHABLE, right: 20 }).get(right.id)).toBe("bed");
  });

  it("ignores hidden objects", () => {
    const hidden = { ...rect(-50, -50), visible: false };
    expect(findOutOfBounds([hidden], machine, EMPTY_UNREACHABLE).size).toBe(0);
  });
});

describe("snapMove", () => {
  const bounds = { minX: 3, minY: 100, maxX: 11, maxY: 110 };

  it("snaps the left edge to the bed edge within the tolerance", () => {
    const r = snapMove(bounds, -2.9, 0, { machine, tol: 1, shift: false, alt: false });
    expect(r.dx).toBeCloseTo(-3, 9);
    expect(r.guides.x).toBe(0);
  });

  it("snaps to the margin line", () => {
    const r = snapMove(bounds, 1.8, 0, { machine, tol: 1, shift: false, alt: false });
    // minX + dx = 4.8, 0.2 away from the 5 mm margin
    expect(r.dx).toBeCloseTo(2, 9);
    expect(r.guides.x).toBe(5);
  });

  it("snaps the center to the bed center", () => {
    const r = snapMove(bounds, 120.5, 0, { machine, tol: 1, shift: false, alt: false });
    // center x = 7 + 120.5 = 127.5, bed center is 128
    expect(r.dx).toBeCloseTo(121, 9);
    expect(r.guides.x).toBe(128);
  });

  it("does not snap outside the tolerance", () => {
    const r = snapMove(bounds, 50, 20, { machine, tol: 1, shift: false, alt: false });
    expect(r).toEqual({ dx: 50, dy: 20, guides: {} });
  });

  it("is disabled by Alt", () => {
    const r = snapMove(bounds, -2.9, 0, { machine, tol: 1, shift: false, alt: true });
    expect(r).toEqual({ dx: -2.9, dy: 0, guides: {} });
  });

  it("does not snap an axis that Shift locked at zero", () => {
    const r = snapMove(bounds, 0, 0.1, { machine, tol: 5, shift: true, alt: false });
    expect(r.guides.x).toBeUndefined();
  });
});

describe("resizeFromHandle", () => {
  const base = { anchor: { x: 0, y: 0 }, rotationDeg: 0, w0: 10, h0: 10, shift: false };

  it("resizes along one axis for an edge handle", () => {
    const r = resizeFromHandle({ ...base, handle: "e", mm: { x: 20, y: 7 } });
    expect(r).toMatchObject({ newW: 20, newH: 10, dx: 1, dy: 0 });
  });

  it("resizes both axes for a corner handle", () => {
    const r = resizeFromHandle({ ...base, handle: "ne", mm: { x: 30, y: 15 } });
    expect(r).toMatchObject({ newW: 30, newH: 15 });
  });

  it("keeps the aspect ratio on corners with Shift", () => {
    const r = resizeFromHandle({ ...base, shift: true, handle: "ne", mm: { x: 20, y: 10 } });
    expect(r.newW).toBeCloseTo(20, 9);
    expect(r.newH).toBeCloseTo(20, 9);
  });

  it("keeps the aspect ratio on corners when the ratio is locked", () => {
    const r = resizeFromHandle({ ...base, lockRatio: true, handle: "ne", mm: { x: 20, y: 10 } });
    expect(r.newW).toBeCloseTo(20, 9);
    expect(r.newH).toBeCloseTo(20, 9);
  });

  it("scales both axes together on an edge handle when locked", () => {
    const r = resizeFromHandle({ ...base, lockRatio: true, handle: "e", mm: { x: 20, y: 0 } });
    expect(r).toMatchObject({ newW: 20, newH: 20 });
    const v = resizeFromHandle({ ...base, lockRatio: true, handle: "s", mm: { x: 0, y: -30 } });
    expect(v).toMatchObject({ newW: 30, newH: 30 });
  });

  it("lets Shift resize freely while the ratio is locked", () => {
    const r = resizeFromHandle({
      ...base,
      lockRatio: true,
      shift: true,
      handle: "ne",
      mm: { x: 30, y: 15 },
    });
    expect(r).toMatchObject({ newW: 30, newH: 15 });
  });

  it("never shrinks below the minimum size", () => {
    const r = resizeFromHandle({ ...base, handle: "e", mm: { x: -5, y: 0 } });
    expect(r.newW).toBe(0.5);
  });

  it("measures in the object's rotated frame", () => {
    // A box rotated 90 degrees: dragging the east handle along world +y grows its width.
    const r = resizeFromHandle({ ...base, rotationDeg: 90, handle: "e", mm: { x: 0, y: 20 } });
    expect(r.newW).toBeCloseTo(20, 9);
  });
});

describe("marqueeHits", () => {
  const a = rect(10, 10);
  const b = rect(100, 100);
  const locked = { ...rect(12, 12), locked: true };
  const hidden = { ...rect(14, 14), visible: false };

  it("returns objects whose box touches the rectangle", () => {
    expect(marqueeHits([a, b], { x: 0, y: 0 }, { x: 30, y: 30 })).toEqual([a.id]);
  });

  it("works regardless of drag direction", () => {
    expect(marqueeHits([a, b], { x: 120, y: 120 }, { x: 90, y: 90 })).toEqual([b.id]);
  });

  it("skips locked and hidden objects", () => {
    expect(marqueeHits([locked, hidden], { x: 0, y: 0 }, { x: 50, y: 50 })).toEqual([]);
  });
});

describe("shapeFromDrag", () => {
  const a = { x: 10, y: 10 };
  const b = { x: 40, y: 30 };

  it("builds a rectangle between the corners", () => {
    expect(shapeFromDrag("rect", a, b, false)).toEqual({
      center: { x: 25, y: 20 },
      width: 30,
      height: 20,
      rotation: 0,
    });
  });

  it("builds a square from the larger side with Shift, in the drag direction", () => {
    const s = shapeFromDrag("rect", a, b, true);
    expect(s.width).toBe(30);
    expect(s.height).toBe(30);
    expect(s.center).toEqual({ x: 25, y: 25 });
    const back = shapeFromDrag("rect", a, { x: -20, y: -10 }, true);
    expect(back.center).toEqual({ x: -5, y: -5 });
  });

  it("builds a rotated line", () => {
    const s = shapeFromDrag("line", { x: 0, y: 0 }, { x: 0, y: 10 }, false);
    expect(s.width).toBe(10);
    expect(s.height).toBe(1);
    expect(s.rotation).toBeCloseTo(90, 9);
  });
});

describe("gizmoGeometry", () => {
  it("lays out four corners, eight handles and a rotation handle above the box", () => {
    const g = gizmoGeometry(rect(50, 50, 20, 10), (p) => p, 2);
    expect(g.corners).toHaveLength(4);
    expect(g.handles.map((h) => h.id).sort()).toEqual(["e", "n", "ne", "nw", "s", "se", "sw", "w"]);
    // 26 px offset at 2 px/mm is 13 mm above the top edge (y = 55)
    expect(g.top.y).toBeCloseTo(55, 6);
    expect(g.rot.y).toBeCloseTo(68, 6);
    expect(g.rot.x).toBeCloseTo(50, 6);
  });

  it("applies the screen transform", () => {
    const g = gizmoGeometry(rect(0, 0, 10, 10), (p) => ({ x: p.x * 3 + 100, y: 200 - p.y * 3 }), 3);
    const e = g.handles.find((h) => h.id === "e")!;
    expect(e.p.x).toBeCloseTo(100 + 5 * 3, 6);
    expect(e.p.y).toBeCloseTo(200, 6);
  });
});

describe("groupGizmoGeometry", () => {
  it("lays out four corners and eight resize handles with no rotation handle", () => {
    const bounds = selectionBounds([rect(20, 20, 20, 10), rect(60, 40, 20, 20)]);
    const g = groupGizmoGeometry(bounds, (p) => p);
    expect(g.corners).toHaveLength(4);
    expect(g.handles.map((h) => h.id).sort()).toEqual(["e", "n", "ne", "nw", "s", "se", "sw", "w"]);
    expect(g.top).toBeNull();
    expect(g.rot).toBeNull();
    const ne = g.handles.find((h) => h.id === "ne")!;
    const sw = g.handles.find((h) => h.id === "sw")!;
    expect(ne.p).toEqual({ x: 70, y: 50 });
    expect(sw.p).toEqual({ x: 10, y: 15 });
  });
});
