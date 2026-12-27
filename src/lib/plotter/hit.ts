import { orientedBox, rawCenter, rotatePoint } from "./transform";
import type { PlotObject, Point } from "./types";

function distSqToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const ex = px - (ax + t * dx);
  const ey = py - (ay + t * dy);
  return ex * ex + ey * ey;
}

/**
 * Topmost object whose strokes are within `tol` mm of the point. When no stroke is
 * close, falls back to the smallest object whose oriented box contains the point.
 *
 * Evaluates distances in each object's unrotated scaled-local frame (isometric to
 * world mm) so zero temporary Point/Polyline objects are allocated per click.
 */
export function hitTest(objects: PlotObject[], p: Point, tol: number): string | null {
  let fallback: { id: string; area: number } | null = null;
  const tol2 = tol * tol;

  for (let i = objects.length - 1; i >= 0; i--) {
    const obj = objects[i];
    if (!obj.visible || obj.locked || !obj.rawPaths.length) continue;
    const box = orientedBox(obj);
    const rel = rotatePoint(
      { x: p.x - box.center.x, y: p.y - box.center.y },
      -box.rotationDeg,
    );
    if (Math.abs(rel.x) > box.hw + tol || Math.abs(rel.y) > box.hh + tol) continue;

    const c = rawCenter(obj.rawPaths);
    const tr = obj.transform;
    const sx = (tr.scaleX / 100) * (tr.flipX ? -1 : 1);
    const sy = (tr.scaleY / 100) * (tr.flipY ? -1 : 1);
    const rx = rel.x;
    const ry = rel.y;

    for (let pi = 0; pi < obj.rawPaths.length; pi++) {
      const path = obj.rawPaths[pi];
      if (path.length < 2) continue;
      let ax = (path[0].x - c.x) * sx;
      let ay = (path[0].y - c.y) * sy;
      for (let k = 1; k < path.length; k++) {
        const bx = (path[k].x - c.x) * sx;
        const by = (path[k].y - c.y) * sy;
        // Fast segment AABB rejection before computing squared distance
        if (
          rx >= (ax < bx ? ax : bx) - tol &&
          rx <= (ax > bx ? ax : bx) + tol &&
          ry >= (ay < by ? ay : by) - tol &&
          ry <= (ay > by ? ay : by) + tol &&
          distSqToSegment(rx, ry, ax, ay, bx, by) <= tol2
        ) {
          return obj.id;
        }
        ax = bx;
        ay = by;
      }
    }
    const area = Math.max(box.hw, 0.5) * Math.max(box.hh, 0.5);
    if (!fallback || area < fallback.area) fallback = { id: obj.id, area };
  }

  return fallback?.id ?? null;
}
