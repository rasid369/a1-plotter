import ClipperLib from "clipper-lib";
import { boundsOf } from "./geometry";
import type { Point, Polyline } from "./types";

const SCALE = 1000;
const CLOSE_EPS = 0.05;

export type BooleanOp = "union" | "difference" | "intersection" | "xor";
export type FillKind = "lines" | "grid" | "spiral" | "hexagon";
export type JoinKind = "round" | "miter" | "square";

export function isClosed(path: Polyline): boolean {
  if (path.length < 4) return false;
  const a = path[0];
  const b = path[path.length - 1];
  return Math.hypot(a.x - b.x, a.y - b.y) <= CLOSE_EPS;
}

/** Closed paths without the repeated final point. */
export function closedRings(paths: Polyline[]): Polyline[] {
  return paths.filter(isClosed).map((p) => p.slice(0, -1));
}

type IntPath = Array<{ X: number; Y: number }>;

function toInt(ring: Polyline): IntPath {
  return ring.map((p) => ({
    X: Math.round(p.x * SCALE),
    Y: Math.round(p.y * SCALE),
  }));
}

function fromInt(path: IntPath): Polyline {
  const out = path.map((p) => ({ x: p.X / SCALE, y: p.Y / SCALE }));
  out.push({ ...out[0] });
  return out;
}

/** Cleans a set of rings with the even-odd rule so holes get the right orientation. */
function normalize(rings: Polyline[]): IntPath[] {
  const c = new ClipperLib.Clipper();
  c.AddPaths(rings.map(toInt), ClipperLib.PolyType.ptSubject, true);
  const out: IntPath[] = [];
  c.Execute(
    ClipperLib.ClipType.ctUnion,
    out,
    ClipperLib.PolyFillType.pftEvenOdd,
    ClipperLib.PolyFillType.pftEvenOdd,
  );
  return out;
}

/** Combines ring sets (one per object, in stacking order) with a boolean operation. */
export function booleanOp(sets: Polyline[][], op: BooleanOp): Polyline[] {
  const cleaned = sets.map((s) => normalize(s)).filter((s) => s.length > 0);
  if (cleaned.length === 0) return [];
  let acc = cleaned[0];
  for (let i = 1; i < cleaned.length; i++) {
    const c = new ClipperLib.Clipper();
    c.AddPaths(acc, ClipperLib.PolyType.ptSubject, true);
    c.AddPaths(cleaned[i], ClipperLib.PolyType.ptClip, true);
    const next: IntPath[] = [];
    const type =
      op === "union"
        ? ClipperLib.ClipType.ctUnion
        : op === "difference"
          ? ClipperLib.ClipType.ctDifference
          : op === "xor"
            ? ClipperLib.ClipType.ctXor
            : ClipperLib.ClipType.ctIntersection;
    c.Execute(
      type,
      next,
      ClipperLib.PolyFillType.pftNonZero,
      ClipperLib.PolyFillType.pftNonZero,
    );
    acc = next;
    if (acc.length === 0) break;
  }
  return acc.filter((p) => p.length >= 3).map(fromInt);
}

export type OffsetOptions = {
  /** Distance in mm; positive grows, negative shrinks. */
  distance: number;
  /** Number of concentric outlines. */
  count: number;
  join: JoinKind;
};

/** Offset outlines. Closed paths use polygon offset; open paths become round capped outlines. */
export function offsetPaths(
  paths: Polyline[],
  opts: OffsetOptions,
): Polyline[] {
  const rings = closedRings(paths);
  const open = paths.filter((p) => !isClosed(p) && p.length >= 2);
  const joinType =
    opts.join === "round"
      ? ClipperLib.JoinType.jtRound
      : opts.join === "miter"
        ? ClipperLib.JoinType.jtMiter
        : ClipperLib.JoinType.jtSquare;
  const out: Polyline[] = [];
  const count = Math.max(1, Math.min(60, Math.round(opts.count)));

  const run = (input: IntPath[], endType: number, delta: number): IntPath[] => {
    const co = new ClipperLib.ClipperOffset(2, 0.02 * SCALE);
    co.AddPaths(input, joinType, endType);
    const res: IntPath[] = [];
    co.Execute(res, delta * SCALE);
    return res;
  };

  for (let k = 1; k <= count; k++) {
    const delta = opts.distance * k;
    if (rings.length) {
      const base = normalize(rings);
      for (const r of run(base, ClipperLib.EndType.etClosedPolygon, delta)) {
        if (r.length >= 3) out.push(fromInt(r));
      }
    }
    if (open.length && delta > 0) {
      for (const r of run(
        open.map(toInt),
        ClipperLib.EndType.etOpenRound,
        delta,
      )) {
        if (r.length >= 3) out.push(fromInt(r));
      }
    }
  }
  return out;
}

/* ---------------------------------------------------------------- fills */

export type Edge = { ax: number; ay: number; bx: number; by: number };

export function edgesOf(rings: Polyline[]): Edge[] {
  const edges: Edge[] = [];
  for (const r of rings) {
    for (let i = 0; i < r.length; i++) {
      const a = r[i];
      const b = r[(i + 1) % r.length];
      edges.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y });
    }
  }
  return edges;
}

export function insideEvenOdd(edges: Edge[], x: number, y: number): boolean {
  let inside = false;
  for (const e of edges) {
    if (
      e.ay > y !== e.by > y &&
      x < ((e.bx - e.ax) * (y - e.ay)) / (e.by - e.ay) + e.ax
    ) {
      inside = !inside;
    }
  }
  return inside;
}

/** Splits a polyline into the pieces that lie inside the rings (even-odd). */
export function clipPolyline(
  poly: Polyline,
  edges: Edge[],
  invert = false,
): Polyline[] {
  const out: Polyline[] = [];
  let current: Point[] = [];
  const flush = () => {
    if (current.length >= 2) out.push(current);
    current = [];
  };
  for (let i = 1; i < poly.length; i++) {
    const a = poly[i - 1];
    const b = poly[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const ts: number[] = [0, 1];
    const minX = Math.min(a.x, b.x);
    const maxX = Math.max(a.x, b.x);
    const minY = Math.min(a.y, b.y);
    const maxY = Math.max(a.y, b.y);
    for (const e of edges) {
      if (Math.max(e.ax, e.bx) < minX || Math.min(e.ax, e.bx) > maxX) continue;
      if (Math.max(e.ay, e.by) < minY || Math.min(e.ay, e.by) > maxY) continue;
      const ex = e.bx - e.ax;
      const ey = e.by - e.ay;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((e.ax - a.x) * ey - (e.ay - a.y) * ex) / den;
      const u = ((e.ax - a.x) * dy - (e.ay - a.y) * dx) / den;
      if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t);
    }
    ts.sort((p, q) => p - q);
    for (let k = 1; k < ts.length; k++) {
      const t0 = ts[k - 1];
      const t1 = ts[k];
      if (t1 - t0 < 1e-9) continue;
      const tm = (t0 + t1) / 2;
      const p0 = { x: a.x + dx * t0, y: a.y + dy * t0 };
      const p1 = { x: a.x + dx * t1, y: a.y + dy * t1 };
      if (insideEvenOdd(edges, a.x + dx * tm, a.y + dy * tm) !== invert) {
        const last = current[current.length - 1];
        if (!last || Math.hypot(last.x - p0.x, last.y - p0.y) > 1e-6) {
          flush();
          current.push(p0);
        }
        current.push(p1);
      } else {
        flush();
      }
    }
  }
  flush();
  return out;
}

function rotateAbout(p: Point, c: Point, rad: number): Point {
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const x = p.x - c.x;
  const y = p.y - c.y;
  return { x: c.x + x * cos - y * sin, y: c.y + x * sin + y * cos };
}

/**
 * Parallel hatch lines clipped to the rings with the even-odd rule. The rings are rotated so the
 * lines run along x; every edge then adds its crossing to the scanlines it spans, and each
 * scanline pairs its sorted crossings into strokes. Returns null once `budget.left` strokes are
 * exceeded.
 */
function scanlineHatch(
  edges: Edge[],
  box: { minX: number; minY: number; maxX: number; maxY: number },
  spacing: number,
  angleDeg: number,
  budget: { left: number },
): Polyline[] | null {
  const c = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(-rad);
  const sin = Math.sin(-rad);
  const local = edges.map((e) => {
    const ax = e.ax - c.x;
    const ay = e.ay - c.y;
    const bx = e.bx - c.x;
    const by = e.by - c.y;
    return {
      ax: ax * cos - ay * sin,
      ay: ax * sin + ay * cos,
      bx: bx * cos - by * sin,
      by: bx * sin + by * cos,
    };
  });
  let minY = Infinity;
  let maxY = -Infinity;
  for (const e of local) {
    minY = Math.min(minY, e.ay, e.by);
    maxY = Math.max(maxY, e.ay, e.by);
  }
  if (!(maxY > minY)) return [];
  const first = Math.ceil(minY / spacing);
  const last = Math.ceil(maxY / spacing) - 1;
  const lineCount = last - first + 1;
  if (lineCount <= 0) return [];
  if (lineCount > 40000) return null;
  const crossings: number[][] = new Array(lineCount);
  for (let i = 0; i < lineCount; i++) crossings[i] = [];
  for (const e of local) {
    if (e.ay === e.by) continue;
    const lo = Math.min(e.ay, e.by);
    const hi = Math.max(e.ay, e.by);
    const from = Math.max(first, Math.ceil(lo / spacing));
    const to = Math.min(last, Math.ceil(hi / spacing) - 1);
    const slope = (e.bx - e.ax) / (e.by - e.ay);
    for (let i = from; i <= to; i++) {
      crossings[i - first].push(e.ax + (i * spacing - e.ay) * slope);
    }
  }
  const back = (x: number, y: number): Point => {
    const cb = Math.cos(rad);
    const sb = Math.sin(rad);
    return { x: c.x + x * cb - y * sb, y: c.y + x * sb + y * cb };
  };
  const out: Polyline[] = [];
  for (let i = 0; i < lineCount; i++) {
    const xs = crossings[i];
    if (xs.length < 2) continue;
    xs.sort((p, q) => p - q);
    const y = (first + i) * spacing;
    for (let k = 0; k + 1 < xs.length; k += 2) {
      if (xs[k + 1] - xs[k] < 1e-9) continue;
      if (--budget.left < 0) return null;
      out.push([back(xs[k], y), back(xs[k + 1], y)]);
    }
  }
  return out;
}

function spiralLines(
  box: { minX: number; minY: number; maxX: number; maxY: number },
  spacing: number,
): Polyline[] {
  const c = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
  const R = Math.hypot(box.maxX - box.minX, box.maxY - box.minY) / 2 + spacing;
  const pts: Point[] = [];
  let theta = 0;
  while (true) {
    const r = (spacing * theta) / (2 * Math.PI);
    if (r > R) break;
    pts.push({ x: c.x + r * Math.cos(theta), y: c.y + r * Math.sin(theta) });
    theta += Math.max(0.02, 0.8 / Math.max(r, 1));
  }
  return [pts];
}

function hexLines(
  box: { minX: number; minY: number; maxX: number; maxY: number },
  spacing: number,
  angleDeg: number,
): Polyline[] {
  const c = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
  const R =
    Math.hypot(box.maxX - box.minX, box.maxY - box.minY) / 2 + spacing * 2;
  const r = spacing;
  const w = Math.sqrt(3) * r;
  const rad = (angleDeg * Math.PI) / 180;
  const rot = (p: Point) => rotateAbout(p, c, rad);
  const out: Polyline[] = [];
  const rows = Math.ceil(R / (1.5 * r)) + 1;
  const cols = Math.ceil(R / w) + 1;
  for (let j = -rows; j <= rows; j++) {
    const cy = c.y + j * 1.5 * r;
    const shift = (((j % 2) + 2) % 2) * (w / 2);
    const zig: Point[] = [];
    for (let k = -cols * 2; k <= cols * 2; k++) {
      const x = c.x + shift + (k * w) / 2;
      zig.push(rot({ x, y: cy + (((k % 2) + 2) % 2 === 0 ? r : r / 2) }));
      if (((k % 2) + 2) % 2 === 1) {
        out.push([rot({ x, y: cy + r / 2 }), rot({ x, y: cy - r / 2 })]);
      }
    }
    out.push(zig);
  }
  return out;
}

export type FillOptions = {
  kind: FillKind;
  /** Line spacing in mm. */
  spacing: number;
  angle: number;
  /** For lines: join neighbouring strokes into zigzags to reduce pen lifts. */
  connect: boolean;
  /** For lines and grid: try several angles and keep the one with the fewest pen lifts. */
  autoAngle: boolean;
};

export const MAX_FILL_SEGMENTS = 60000;

/** Most hatch strokes one fill may create before it is refused as too heavy. */
export const MAX_FILL_STROKES = 200000;

/** Smallest fill line spacing in mm; fine enough for overlap with a 0.1 mm pen. */
export const MIN_FILL_SPACING = 0.05;

/** Point-in-rings test (even-odd) that only visits the edges near the point's row. */
function insideTester(edges: Edge[]): (x: number, y: number) => boolean {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const e of edges) {
    minY = Math.min(minY, e.ay, e.by);
    maxY = Math.max(maxY, e.ay, e.by);
  }
  const rows = Math.max(1, Math.min(1024, Math.ceil(edges.length / 8)));
  const h = (maxY - minY) / rows || 1;
  const buckets: Edge[][] = Array.from({ length: rows }, () => []);
  const rowOf = (y: number) =>
    Math.min(rows - 1, Math.max(0, Math.floor((y - minY) / h)));
  for (const e of edges) {
    const lo = rowOf(Math.min(e.ay, e.by));
    const hi = rowOf(Math.max(e.ay, e.by));
    for (let r = lo; r <= hi; r++) buckets[r].push(e);
  }
  return (x, y) => {
    if (y < minY || y > maxY) return false;
    return insideEvenOdd(buckets[rowOf(y)], x, y);
  };
}

function connectZigzag(
  strokes: Polyline[],
  spacing: number,
  inside: (x: number, y: number) => boolean,
): Polyline[] {
  const out: Polyline[] = [];
  const maxGap = spacing * 1.8;
  const window = 80;
  const used = new Array(strokes.length).fill(false);
  for (let i = 0; i < strokes.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    let chain = strokes[i].slice();
    for (;;) {
      const tail = chain[chain.length - 1];
      let best = -1;
      let bestReverse = false;
      let bestD = maxGap;
      for (let j = i + 1, seen = 0; j < strokes.length && seen < window; j++) {
        if (used[j]) continue;
        seen++;
        const s = strokes[j];
        const d0 = Math.hypot(s[0].x - tail.x, s[0].y - tail.y);
        const d1 = Math.hypot(
          s[s.length - 1].x - tail.x,
          s[s.length - 1].y - tail.y,
        );
        const d = Math.min(d0, d1);
        if (d < bestD) {
          bestD = d;
          best = j;
          bestReverse = d1 < d0;
        }
      }
      if (best < 0) break;
      const s = bestReverse ? strokes[best].slice().reverse() : strokes[best];
      const mid = { x: (tail.x + s[0].x) / 2, y: (tail.y + s[0].y) / 2 };
      // A hop that leaves the shape would draw outside it, so start a new stroke instead.
      if (!inside(mid.x, mid.y)) break;
      used[best] = true;
      chain = chain.concat(s);
    }
    out.push(chain);
  }
  return out;
}

function fillAt(
  rings: Polyline[],
  edges: Edge[],
  o: FillOptions,
  angle: number,
): Polyline[] | null {
  const box = boundsOf(rings);
  const spacing = Math.max(MIN_FILL_SPACING, o.spacing);
  let clipped: Polyline[] = [];
  if (o.kind === "lines" || o.kind === "grid") {
    const budget = { left: MAX_FILL_STROKES };
    const a = scanlineHatch(edges, box, spacing, angle, budget);
    if (!a) return null;
    clipped = a;
    if (o.kind === "grid") {
      const b = scanlineHatch(edges, box, spacing, angle + 90, budget);
      if (!b) return null;
      clipped = a.concat(b);
    }
  } else {
    const pattern =
      o.kind === "spiral"
        ? spiralLines(box, spacing)
        : hexLines(box, spacing, angle);
    for (const line of pattern) clipped.push(...clipPolyline(line, edges));
  }
  if (o.kind === "lines" && o.connect) {
    return connectZigzag(clipped, spacing, insideTester(edges));
  }
  return clipped;
}

/** Pattern strokes inside the closed rings; returns null when it would be too heavy. */
export function fillRings(
  rings: Polyline[],
  o: FillOptions,
): Polyline[] | null {
  if (!rings.length) return [];
  const box = boundsOf(rings);
  const spacing = Math.max(MIN_FILL_SPACING, o.spacing);
  if (o.kind === "spiral" || o.kind === "hexagon") {
    const estimate =
      ((box.maxX - box.minX) * (box.maxY - box.minY)) / (spacing * spacing) / 10;
    if (estimate > MAX_FILL_SEGMENTS) return null;
  }
  const edges = edgesOf(rings);
  if (!(o.autoAngle && (o.kind === "lines" || o.kind === "grid"))) {
    return fillAt(rings, edges, o, o.angle);
  }
  let best: Polyline[] | null = null;
  let bestScore = Infinity;
  for (let a = 0; a < 180; a += 15) {
    const res = fillAt(rings, edges, o, a);
    if (res === null) return null;
    if (res.length < bestScore) {
      bestScore = res.length;
      best = res;
    }
  }
  return best ?? [];
}
