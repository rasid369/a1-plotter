import type { Bounds, Point, Polyline } from "./types";

export function emptyBounds(): Bounds {
  return { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
}

export function expandBounds(b: Bounds, p: Point): void {
  if (p.x < b.minX) b.minX = p.x;
  if (p.y < b.minY) b.minY = p.y;
  if (p.x > b.maxX) b.maxX = p.x;
  if (p.y > b.maxY) b.maxY = p.y;
}

export function boundsOf(paths: Polyline[]): Bounds {
  const b = emptyBounds();
  for (const path of paths) {
    for (const p of path) expandBounds(b, p);
  }
  if (!Number.isFinite(b.minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }
  return b;
}

export function boundsSize(b: Bounds): { width: number; height: number } {
  return { width: b.maxX - b.minX, height: b.maxY - b.minY };
}

export function dist(a: Point, b: Point): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

export function pathLength(path: Polyline): number {
  let len = 0;
  for (let i = 1; i < path.length; i++) len += dist(path[i - 1], path[i]);
  return len;
}

export function roundCoord(n: number, digits = 3): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

/** Chain unordered segments into polylines. */
export function chainSegments(
  segments: Array<[Point, Point]>,
  joinTol = 0.02,
): Polyline[] {
  type Seg = { a: Point; b: Point; used: boolean };
  const segs: Seg[] = segments
    .filter(([a, b]) => dist(a, b) > 1e-6)
    .map(([a, b]) => ({ a, b, used: false }));

  const paths: Polyline[] = [];

  const near = (p: Point, q: Point) => dist(p, q) <= joinTol;

  for (let i = 0; i < segs.length; i++) {
    if (segs[i].used) continue;
    segs[i].used = true;
    const poly: Polyline = [segs[i].a, segs[i].b];

    let extended = true;
    while (extended) {
      extended = false;
      const head = poly[0];
      const tail = poly[poly.length - 1];
      for (const s of segs) {
        if (s.used) continue;
        if (near(tail, s.a)) {
          poly.push(s.b);
          s.used = true;
          extended = true;
        } else if (near(tail, s.b)) {
          poly.push(s.a);
          s.used = true;
          extended = true;
        } else if (near(head, s.b)) {
          poly.unshift(s.a);
          s.used = true;
          extended = true;
        } else if (near(head, s.a)) {
          poly.unshift(s.b);
          s.used = true;
          extended = true;
        }
      }
    }
    if (poly.length >= 2) paths.push(poly);
  }

  return paths;
}

export function simplifyPath(path: Polyline, epsilon = 0.02): Polyline {
  if (path.length <= 2) return path;
  const sq = epsilon * epsilon;

  const getSqSegDist = (p: Point, a: Point, b: Point) => {
    let x = a.x;
    let y = a.y;
    let dx = b.x - x;
    let dy = b.y - y;
    if (dx !== 0 || dy !== 0) {
      const t = ((p.x - x) * dx + (p.y - y) * dy) / (dx * dx + dy * dy);
      if (t > 1) {
        x = b.x;
        y = b.y;
      } else if (t > 0) {
        x += dx * t;
        y += dy * t;
      }
    }
    dx = p.x - x;
    dy = p.y - y;
    return dx * dx + dy * dy;
  };

  const simplifyDP = (pts: Polyline, first: number, last: number, out: Polyline) => {
    let maxDist = 0;
    let index = 0;
    for (let i = first + 1; i < last; i++) {
      const d = getSqSegDist(pts[i], pts[first], pts[last]);
      if (d > maxDist) {
        index = i;
        maxDist = d;
      }
    }
    if (maxDist > sq) {
      if (index - first > 1) simplifyDP(pts, first, index, out);
      out.push(pts[index]);
      if (last - index > 1) simplifyDP(pts, index, last, out);
    }
  };

  const out: Polyline = [path[0]];
  simplifyDP(path, 0, path.length - 1, out);
  out.push(path[path.length - 1]);
  return out;
}
