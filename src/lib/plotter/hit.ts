import { orientedBox, placeObject, rotatePoint } from "./transform";
import type { PlotObject, Point } from "./types";

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Topmost object whose strokes are within `tol` mm of the point. When no stroke is
 * close, falls back to the smallest object whose oriented box contains the point.
 */
export function hitTest(objects: PlotObject[], p: Point, tol: number): string | null {
  let fallback: { id: string; area: number } | null = null;

  for (let i = objects.length - 1; i >= 0; i--) {
    const obj = objects[i];
    if (!obj.visible || obj.locked || !obj.rawPaths.length) continue;
    const box = orientedBox(obj);
    const rel = rotatePoint(
      { x: p.x - box.center.x, y: p.y - box.center.y },
      -box.rotationDeg,
    );
    if (Math.abs(rel.x) > box.hw + tol || Math.abs(rel.y) > box.hh + tol) continue;

    for (const path of placeObject(obj)) {
      for (let k = 1; k < path.length; k++) {
        if (distToSegment(p, path[k - 1], path[k]) <= tol) return obj.id;
      }
    }
    const area = Math.max(box.hw, 0.5) * Math.max(box.hh, 0.5);
    if (!fallback || area < fallback.area) fallback = { id: obj.id, area };
  }

  return fallback?.id ?? null;
}
