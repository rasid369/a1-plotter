import { chainSegments } from "./geometry";
import type { Point, Polyline } from "./types";

export type Vec3 = { x: number; y: number; z: number };
export type Tri3 = [Vec3, Vec3, Vec3];

export type Camera3D = {
  yaw: number;
  pitch: number;
  roll?: number;
  /** Optional perspective strength (0 = orthographic, 0.15..0.45 = gentle perspective). */
  perspective?: number;
};

const DEG = Math.PI / 180;

export const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
export const add3 = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub3 = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const scale3 = (a: Vec3, s: number): Vec3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const dot3 = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross3 = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
export const len3 = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);
export const norm3 = (a: Vec3): Vec3 => {
  const l = len3(a);
  return l > 1e-9 ? scale3(a, 1 / l) : v3(0, 0, 1);
};
export const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
});

/** Rotates a 3D point by studio Euler angles (yaw around Y, pitch around X, roll around Z). */
export function rotateEuler(p: Vec3, yawDeg: number, pitchDeg: number, rollDeg = 0): Vec3 {
  const cy = Math.cos(yawDeg * DEG);
  const sy = Math.sin(yawDeg * DEG);
  const cp = Math.cos(pitchDeg * DEG);
  const sp = Math.sin(pitchDeg * DEG);
  const cr = Math.cos(rollDeg * DEG);
  const sr = Math.sin(rollDeg * DEG);

  // Yaw around Y
  const x1 = p.x * cy + p.z * sy;
  const y1 = p.y;
  const z1 = -p.x * sy + p.z * cy;

  // Pitch around X
  const x2 = x1;
  const y2 = y1 * cp - z1 * sp;
  const z2 = y1 * sp + z1 * cp;

  // Roll around Z
  if (rollDeg === 0) return { x: x2, y: y2, z: z2 };
  return {
    x: x2 * cr - y2 * sr,
    y: x2 * sr + y2 * cr,
    z: z2,
  };
}

/** Projects a 3D world point into camera screen space (x, y) while keeping depth z (+z = closer). */
export function projectPoint(p: Vec3, cam: Camera3D, focal = 6): Vec3 {
  const r = rotateEuler(p, cam.yaw, cam.pitch, cam.roll ?? 0);
  const persp = cam.perspective ?? 0;
  if (persp <= 0) return r;
  const d = Math.max(0.6, focal / persp - r.z);
  const k = (focal / persp) / d;
  return { x: r.x * k, y: r.y * k, z: r.z };
}

export type ScreenTri = {
  a: Vec3;
  b: Vec3;
  c: Vec3;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  maxZ: number;
  normal: Vec3;
  area2: number;
};

/** Transforms world triangles to view/screen space and computes bounds + normals. */
export function projectTriangles(
  tris: Tri3[],
  cam: Camera3D,
  cullBackface = false,
): ScreenTri[] {
  const out: ScreenTri[] = [];
  for (const [wa, wb, wc] of tris) {
    const a = projectPoint(wa, cam);
    const b = projectPoint(wb, cam);
    const c = projectPoint(wc, cam);
    const ab = sub3(b, a);
    const ac = sub3(c, a);
    const normal = norm3(cross3(ab, ac));
    const area2 = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (Math.abs(area2) < 1e-9) continue;
    if (cullBackface && area2 < 0) continue;
    out.push({
      a,
      b,
      c,
      minX: Math.min(a.x, b.x, c.x),
      maxX: Math.max(a.x, b.x, c.x),
      minY: Math.min(a.y, b.y, c.y),
      maxY: Math.max(a.y, b.y, c.y),
      maxZ: Math.max(a.z, b.z, c.z),
      normal,
      area2,
    });
  }
  return out;
}

class TriGrid {
  private cells: ScreenTri[][];
  private nx: number;
  private ny: number;
  private minX: number;
  private minY: number;
  private invW: number;
  private invH: number;

  constructor(tris: ScreenTri[], resolution = 24) {
    this.nx = resolution;
    this.ny = resolution;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const t of tris) {
      if (t.minX < minX) minX = t.minX;
      if (t.minY < minY) minY = t.minY;
      if (t.maxX > maxX) maxX = t.maxX;
      if (t.maxY > maxY) maxY = t.maxY;
    }
    if (!Number.isFinite(minX)) {
      minX = -1;
      maxX = 1;
      minY = -1;
      maxY = 1;
    }
    const w = Math.max(1e-4, maxX - minX);
    const h = Math.max(1e-4, maxY - minY);
    this.minX = minX;
    this.minY = minY;
    this.invW = this.nx / w;
    this.invH = this.ny / h;
    this.cells = Array.from({ length: this.nx * this.ny }, () => []);

    for (const t of tris) {
      const x0 = Math.max(0, Math.min(this.nx - 1, Math.floor((t.minX - minX) * this.invW)));
      const x1 = Math.max(0, Math.min(this.nx - 1, Math.floor((t.maxX - minX) * this.invW)));
      const y0 = Math.max(0, Math.min(this.ny - 1, Math.floor((t.minY - minY) * this.invH)));
      const y1 = Math.max(0, Math.min(this.ny - 1, Math.floor((t.maxY - minY) * this.invH)));
      for (let iy = y0; iy <= y1; iy++) {
        const row = iy * this.nx;
        for (let ix = x0; ix <= x1; ix++) {
          this.cells[row + ix].push(t);
        }
      }
    }
  }

  isOccluded(x: number, y: number, z: number, eps: number): boolean {
    const ix = Math.floor((x - this.minX) * this.invW);
    const iy = Math.floor((y - this.minY) * this.invH);
    if (ix < 0 || ix >= this.nx || iy < 0 || iy >= this.ny) return false;
    const bucket = this.cells[iy * this.nx + ix];
    for (let i = 0; i < bucket.length; i++) {
      const t = bucket[i];
      if (t.maxZ <= z + eps) continue;
      if (x < t.minX || x > t.maxX || y < t.minY || y > t.maxY) continue;
      // Barycentric coordinates in 2D screen space
      const v0x = t.c.x - t.a.x;
      const v0y = t.c.y - t.a.y;
      const v1x = t.b.x - t.a.x;
      const v1y = t.b.y - t.a.y;
      const v2x = x - t.a.x;
      const v2y = y - t.a.y;
      const denom = v1x * v0y - v0x * v1y;
      if (Math.abs(denom) < 1e-10) continue;
      const inv = 1 / denom;
      const u = (v2x * v0y - v0x * v2y) * inv;
      const v = (v1x * v2y - v2x * v1y) * inv;
      if (u >= -1e-4 && v >= -1e-4 && u + v <= 1 + 1e-4) {
        const tz = t.a.z + u * (t.b.z - t.a.z) + v * (t.c.z - t.a.z);
        if (tz > z + eps) return true;
      }
    }
    return false;
  }
}

/**
 * Projects 3D polylines into 2D and optionally clips segments occluded by `occluders`.
 * Uses a uniform spatial grid so hidden-line removal stays fast even on dense meshes.
 */
export function projectPolylines3D(
  curves: Vec3[][],
  cam: Camera3D,
  opts: {
    occluders?: Tri3[];
    hiddenLines?: boolean;
    sampleStep?: number;
    eps?: number;
    dots?: boolean;
    dotSize?: number;
  } = {},
): Polyline[] {
  const hidden = opts.hiddenLines !== false && Boolean(opts.occluders?.length);
  const projected = curves
    .filter((c) => c.length >= 2)
    .map((c) => c.map((p) => projectPoint(p, cam)));

  if (!hidden) {
    const out = projected.map((c) => c.map((p) => ({ x: p.x, y: p.y })));
    return opts.dots ? toDots(out, opts.dotSize ?? 0.025) : out;
  }

  const screenTris = projectTriangles(opts.occluders!, cam, false);
  if (!screenTris.length) {
    const out = projected.map((c) => c.map((p) => ({ x: p.x, y: p.y })));
    return opts.dots ? toDots(out, opts.dotSize ?? 0.025) : out;
  }

  const grid = new TriGrid(screenTris, 24);
  const step = opts.sampleStep ?? 0.03;
  const eps = opts.eps ?? 0.018;
  const visible: Polyline[] = [];

  for (const curve of projected) {
    let run: Point[] = [];
    for (let i = 0; i < curve.length - 1; i++) {
      const a = curve[i];
      const b = curve[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      const n = Math.max(1, Math.min(48, Math.ceil(segLen / step)));
      for (let s = 0; s < n; s++) {
        const t0 = s / n;
        const t1 = (s + 1) / n;
        const tm = (t0 + t1) * 0.5;
        const mx = a.x + (b.x - a.x) * tm;
        const my = a.y + (b.y - a.y) * tm;
        const mz = a.z + (b.z - a.z) * tm;
        if (!grid.isOccluded(mx, my, mz, eps)) {
          const p0 = { x: a.x + (b.x - a.x) * t0, y: a.y + (b.y - a.y) * t0 };
          const p1 = { x: a.x + (b.x - a.x) * t1, y: a.y + (b.y - a.y) * t1 };
          if (run.length === 0) {
            run.push(p0, p1);
          } else {
            const last = run[run.length - 1];
            if (Math.hypot(last.x - p0.x, last.y - p0.y) > 1e-4) {
              if (run.length >= 2) visible.push(run);
              run = [p0, p1];
            } else {
              run.push(p1);
            }
          }
        } else if (run.length >= 2) {
          visible.push(run);
          run = [];
        } else {
          run = [];
        }
      }
    }
    if (run.length >= 2) visible.push(run);
  }

  return opts.dots ? toDots(visible, opts.dotSize ?? 0.025) : visible;
}

/** Converts polylines into stippled dash-dots along their arc length (for "Dots" line style). */
function toDots(paths: Polyline[], spacing: number): Polyline[] {
  const out: Polyline[] = [];
  const r = Math.max(0.004, spacing * 0.22);
  const pitch = Math.max(0.015, spacing * 1.4);
  for (const path of paths) {
    let acc = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1];
      const b = path[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 1e-9) continue;
      let d = acc;
      while (d <= len) {
        const t = d / len;
        const x = a.x + (b.x - a.x) * t;
        const y = a.y + (b.y - a.y) * t;
        out.push([
          { x: x - r, y },
          { x: x + r, y },
        ]);
        d += pitch;
      }
      acc = d - len;
    }
  }
  return out;
}

/** Extracts unique mesh edges (optionally filtering by crease angle or silhouette). */
export function extractMeshEdges(
  tris: Tri3[],
  cam?: Camera3D,
  opts: { onlyCreases?: boolean; creaseDeg?: number } = {},
): Vec3[][] {
  const keyOf = (p: Vec3) =>
    `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)},${Math.round(p.z * 1000)}`;
  const edgeMap = new Map<
    string,
    { a: Vec3; b: Vec3; normals: Vec3[]; frontCount: number; backCount: number }
  >();

  for (const [a, b, c] of tris) {
    const n = norm3(cross3(sub3(b, a), sub3(c, a)));
    let isFront = true;
    if (cam) {
      const pa = projectPoint(a, cam);
      const pb = projectPoint(b, cam);
      const pc = projectPoint(c, cam);
      const area2 = (pb.x - pa.x) * (pc.y - pa.y) - (pb.y - pa.y) * (pc.x - pa.x);
      isFront = area2 >= 0;
    }
    const pairs: Array<[Vec3, Vec3]> = [
      [a, b],
      [b, c],
      [c, a],
    ];
    for (const [u, v] of pairs) {
      const ku = keyOf(u);
      const kv = keyOf(v);
      const k = ku < kv ? `${ku}|${kv}` : `${kv}|${ku}`;
      const existing = edgeMap.get(k);
      if (existing) {
        existing.normals.push(n);
        if (isFront) existing.frontCount++;
        else existing.backCount++;
      } else {
        edgeMap.set(k, {
          a: u,
          b: v,
          normals: [n],
          frontCount: isFront ? 1 : 0,
          backCount: isFront ? 0 : 1,
        });
      }
    }
  }

  const cosThresh = Math.cos((opts.creaseDeg ?? 28) * DEG);
  const out: Vec3[][] = [];
  for (const e of edgeMap.values()) {
    if (!opts.onlyCreases) {
      out.push([e.a, e.b]);
      continue;
    }
    const isBoundary = e.normals.length === 1;
    const isSilhouette = e.frontCount > 0 && e.backCount > 0;
    const isCrease =
      e.normals.length >= 2 && dot3(e.normals[0], e.normals[1]) < cosThresh;
    if (isBoundary || isSilhouette || isCrease) {
      out.push([e.a, e.b]);
    }
  }
  return out;
}

/**
 * Slices a 3D triangle mesh with parallel planes oriented by `(tiltDeg, rotateDeg)`
 * and returns chained 3D contour polylines.
 */
export function sliceMeshWithPlanes(
  tris: Tri3[],
  sliceCount: number,
  tiltDeg = 0,
  rotateDeg = 0,
): Vec3[][] {
  if (!tris.length || sliceCount < 1) return [];
  // Plane normal starts along +Y and is tilted/rotated
  const n = norm3(rotateEuler(v3(0, 1, 0), rotateDeg, tiltDeg, 0));
  const ref = Math.abs(n.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0);
  const uAxis = norm3(cross3(ref, n));
  const vAxis = norm3(cross3(n, uAxis));

  let minD = Infinity;
  let maxD = -Infinity;
  for (const tri of tris) {
    for (const p of tri) {
      const d = dot3(p, n);
      if (d < minD) minD = d;
      if (d > maxD) maxD = d;
    }
  }
  const span = maxD - minD;
  if (span < 1e-6) return [];

  const result: Vec3[][] = [];
  for (let s = 0; s < sliceCount; s++) {
    const frac = (s + 0.5) / sliceCount;
    const planeD = minD + span * frac;
    const segs2D: Array<[Point, Point]> = [];

    for (const [a, b, c] of tris) {
      const da = dot3(a, n) - planeD;
      const db = dot3(b, n) - planeD;
      const dc = dot3(c, n) - planeD;
      const pts: Vec3[] = [];
      const checkEdge = (p0: Vec3, d0: number, p1: Vec3, d1: number) => {
        if ((d0 > 0 && d1 <= 0) || (d0 <= 0 && d1 > 0)) {
          const t = d0 / (d0 - d1);
          pts.push(lerp3(p0, p1, t));
        }
      };
      checkEdge(a, da, b, db);
      checkEdge(b, db, c, dc);
      checkEdge(c, dc, a, da);
      if (pts.length >= 2) {
        const p0 = { x: dot3(pts[0], uAxis), y: dot3(pts[0], vAxis) };
        const p1 = { x: dot3(pts[1], uAxis), y: dot3(pts[1], vAxis) };
        if (Math.hypot(p1.x - p0.x, p1.y - p0.y) > 1e-5) {
          segs2D.push([p0, p1]);
        }
      }
    }

    if (!segs2D.length) continue;
    const chained = chainSegments(segs2D, 1e-3);
    for (const ring of chained) {
      if (ring.length < 2) continue;
      result.push(
        ring.map((pt) =>
          add3(
            add3(scale3(uAxis, pt.x), scale3(vAxis, pt.y)),
            scale3(n, planeD),
          ),
        ),
      );
    }
  }
  return result;
}

/**
 * Horizon-buffer scanline renderer for height fields (used by Relief and Emboss).
 * Rows are sorted front-to-back in camera space so front ridges cleanly occlude rear lines.
 */
export function renderHeightFieldScanlines(
  grid: number[][],
  opts: {
    width: number;
    depth: number;
    heightScale: number;
    yaw: number;
    pitch: number;
    occlude: boolean;
  },
): Polyline[] {
  const rows = grid.length;
  if (rows < 2) return [];
  const cols = grid[0].length;
  if (cols < 2) return [];
  const cam: Camera3D = { yaw: opts.yaw, pitch: opts.pitch, perspective: 0.14 };

  // Project every row first, keeping average Z so we draw nearest-to-camera first
  const projectedRows: Array<{ zAvg: number; pts: Point[] }> = [];
  let minX = Infinity;
  let maxX = -Infinity;
  for (let r = 0; r < rows; r++) {
    const zWorld = ((r / (rows - 1)) - 0.5) * opts.depth;
    const pts: Point[] = [];
    let zSum = 0;
    for (let c = 0; c < cols; c++) {
      const xWorld = ((c / (cols - 1)) - 0.5) * opts.width;
      const yWorld = grid[r][c] * opts.heightScale;
      const p = projectPoint(v3(xWorld, yWorld, zWorld), cam);
      pts.push({ x: p.x, y: p.y });
      zSum += p.z;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
    }
    projectedRows.push({ zAvg: zSum / cols, pts });
  }

  if (!opts.occlude) {
    return projectedRows.map((r) => r.pts);
  }

  // Front-to-back sorting (larger projected Z = closer to viewer)
  projectedRows.sort((a, b) => b.zAvg - a.zAvg);

  const bins = 900;
  const spanX = Math.max(1e-4, maxX - minX);
  const upper = new Float64Array(bins).fill(-Infinity);
  const out: Polyline[] = [];

  for (const row of projectedRows) {
    // Ensure monotonic left-to-right order for horizon lookup
    const pts =
      row.pts[0].x <= row.pts[row.pts.length - 1].x
        ? row.pts
        : row.pts.slice().reverse();

    let run: Point[] = [];
    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      const bi = Math.max(
        0,
        Math.min(bins - 1, Math.round(((pt.x - minX) / spanX) * (bins - 1))),
      );
      const visible = pt.y > upper[bi] - 1e-4;
      if (visible) {
        run.push(pt);
      } else if (run.length >= 2) {
        out.push(run);
        run = [];
      } else {
        run = [];
      }
      // Update horizon along segment from previous point
      if (i > 0) {
        const prev = pts[i - 1];
        const b0 = Math.max(
          0,
          Math.min(bins - 1, Math.round(((prev.x - minX) / spanX) * (bins - 1))),
        );
        const lo = Math.min(b0, bi);
        const hi = Math.max(b0, bi);
        for (let k = lo; k <= hi; k++) {
          const t = hi === lo ? 0 : (k - b0) / (bi - b0);
          const yInterp = prev.y + (pt.y - prev.y) * t;
          if (yInterp > upper[k]) upper[k] = yInterp;
        }
      } else if (pt.y > upper[bi]) {
        upper[bi] = pt.y;
      }
    }
    if (run.length >= 2) out.push(run);
  }
  return out;
}

/** 2D Marching Squares iso-contour extraction over a [rows][cols] scalar grid. */
export function marchingSquares(
  grid: number[][],
  levels: number[],
  width = 1,
  height = 1,
): Polyline[] {
  const rows = grid.length;
  const cols = rows > 0 ? grid[0].length : 0;
  if (rows < 2 || cols < 2) return [];
  const dx = width / (cols - 1);
  const dy = height / (rows - 1);
  const out: Polyline[] = [];

  for (const iso of levels) {
    const segs: Array<[Point, Point]> = [];
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const v00 = grid[r][c];
        const v10 = grid[r][c + 1];
        const v11 = grid[r + 1][c + 1];
        const v01 = grid[r + 1][c];
        const idx =
          (v00 >= iso ? 1 : 0) |
          (v10 >= iso ? 2 : 0) |
          (v11 >= iso ? 4 : 0) |
          (v01 >= iso ? 8 : 0);
        if (idx === 0 || idx === 15) continue;

        const x0 = c * dx - width * 0.5;
        const y0 = (rows - 1 - r) * dy - height * 0.5;
        const interp = (a: number, b: number) =>
          Math.abs(b - a) < 1e-9 ? 0.5 : Math.max(0, Math.min(1, (iso - a) / (b - a)));

        const top: Point = { x: x0 + interp(v00, v10) * dx, y: y0 };
        const right: Point = { x: x0 + dx, y: y0 - interp(v10, v11) * dy };
        const bottom: Point = { x: x0 + interp(v01, v11) * dx, y: y0 - dy };
        const left: Point = { x: x0, y: y0 - interp(v00, v01) * dy };

        switch (idx) {
          case 1:
          case 14:
            segs.push([left, top]);
            break;
          case 2:
          case 13:
            segs.push([top, right]);
            break;
          case 3:
          case 12:
            segs.push([left, right]);
            break;
          case 4:
          case 11:
            segs.push([right, bottom]);
            break;
          case 5:
            segs.push([left, top], [right, bottom]);
            break;
          case 6:
          case 9:
            segs.push([top, bottom]);
            break;
          case 7:
          case 8:
            segs.push([left, bottom]);
            break;
          case 10:
            segs.push([top, right], [left, bottom]);
            break;
        }
      }
    }
    if (segs.length) {
      out.push(...chainSegments(segs, Math.min(dx, dy) * 0.25));
    }
  }
  return out;
}

function screenTriZ(st: ScreenTri, x: number, y: number): number {
  const v0x = st.c.x - st.a.x;
  const v0y = st.c.y - st.a.y;
  const v1x = st.b.x - st.a.x;
  const v1y = st.b.y - st.a.y;
  const v2x = x - st.a.x;
  const v2y = y - st.a.y;
  const denom = v1x * v0y - v0x * v1y;
  if (Math.abs(denom) < 1e-10) return (st.a.z + st.b.z + st.c.z) / 3;
  const inv = 1 / denom;
  const u = (v2x * v0y - v0x * v2y) * inv;
  const v = (v1x * v2y - v2x * v1y) * inv;
  return st.a.z + u * (st.b.z - st.a.z) + v * (st.c.z - st.a.z);
}

/** Clips a 2D line segment (p0->p1) to the inside of a 2D triangle (a, b, c). */
function clipLineToTriangle(
  p0: Point,
  p1: Point,
  a: Point,
  b: Point,
  c: Point,
): [Point, Point] | null {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  let tMin = 0;
  let tMax = 1;
  const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const sign = area >= 0 ? 1 : -1;
  const edges: Array<[Point, Point]> = [
    [a, b],
    [b, c],
    [c, a],
  ];
  for (const [u, v] of edges) {
    // Inward normal for CCW triangle is (-(vy - uy), vx - ux)
    const nx = -(v.y - u.y) * sign;
    const ny = (v.x - u.x) * sign;
    const num = nx * (u.x - p0.x) + ny * (u.y - p0.y);
    const den = nx * dx + ny * dy;
    if (Math.abs(den) < 1e-12) {
      if (num > 0) return null;
    } else {
      const t = num / den;
      if (den > 0) {
        if (t > tMin) tMin = t;
      } else {
        if (t < tMax) tMax = t;
      }
      if (tMin > tMax) return null;
    }
  }
  if (tMax - tMin < 1e-6) return null;
  return [
    { x: p0.x + dx * tMin, y: p0.y + dy * tMin },
    { x: p0.x + dx * tMax, y: p0.y + dy * tMax },
  ];
}

/** Renders a lit 3D solid with directional tonal hatching, creases, and optional cast shadow. */
export function renderLitMesh(
  tris: Tri3[],
  cam: Camera3D,
  opts: {
    hatching: "none" | "single" | "cross";
    character: "clean" | "pencil";
    lightAzimuth: number;
    lightElevation: number;
    density: number;
    castShadow: boolean;
    creases: boolean;
    rng: () => number;
  },
): Polyline[] {
  const allScreenTris = projectTriangles(tris, cam, false);
  if (!allScreenTris.length) return [];
  const grid = new TriGrid(allScreenTris, 24);
  const screenTris = allScreenTris.filter((st) => {
    const cx = (st.a.x + st.b.x + st.c.x) / 3;
    const cy = (st.a.y + st.b.y + st.c.y) / 3;
    return !grid.isOccluded(cx, cy, screenTriZ(st, cx, cy), 0.02);
  });
  if (!screenTris.length) return [];

  const az = opts.lightAzimuth * DEG;
  const el = opts.lightElevation * DEG;
  const lightWorld = norm3(
    v3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)),
  );
  // Rotate light into camera space to compare with camera-space face normals
  const lightCam = norm3(rotateEuler(lightWorld, cam.yaw, cam.pitch, cam.roll ?? 0));

  const out: Polyline[] = [];

  const jitterSeg = (p0: Point, p1: Point): Polyline => {
    if (opts.character !== "pencil") return [p0, p1];
    const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const steps = Math.max(2, Math.min(8, Math.ceil(dist / 0.06)));
    const amp = Math.min(0.014, dist * 0.045);
    const pts: Point[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const w = i === 0 || i === steps ? 0.35 : 1;
      pts.push({
        x: p0.x + (p1.x - p0.x) * t + (opts.rng() - 0.5) * amp * w,
        y: p0.y + (p1.y - p0.y) * t + (opts.rng() - 0.5) * amp * w,
      });
    }
    return pts;
  };

  // Optional ground cast shadow along the light ray onto y = minY
  if (opts.castShadow && lightWorld.y > 0.08) {
    let minY = Infinity;
    for (const tri of tris) {
      for (const p of tri) if (p.y < minY) minY = p.y;
    }
    const shadowPts: Point[] = [];
    for (const tri of tris) {
      for (const p of tri) {
        const t = (p.y - minY) / lightWorld.y;
        const sp = v3(p.x - lightWorld.x * t, minY, p.z - lightWorld.z * t);
        const proj = projectPoint(sp, cam);
        shadowPts.push({ x: proj.x, y: proj.y });
      }
    }
    const hull = convexHull2D(shadowPts);
    if (hull.length >= 3) {
      // Hatch the cast shadow ellipse/hull, skipping points hidden behind the solid itself
      const baseSpacing = Math.max(0.02, 0.14 / Math.max(0.3, opts.density));
      const shadowTris: Array<[Point, Point, Point]> = [];
      for (let i = 1; i < hull.length - 1; i++) {
        shadowTris.push([hull[0], hull[i], hull[i + 1]]);
      }
      let sMinY = Infinity;
      let sMaxY = -Infinity;
      let sMinX = Infinity;
      let sMaxX = -Infinity;
      for (const p of hull) {
        if (p.x < sMinX) sMinX = p.x;
        if (p.x > sMaxX) sMaxX = p.x;
        if (p.y < sMinY) sMinY = p.y;
        if (p.y > sMaxY) sMaxY = p.y;
      }
      const shadowZ = projectPoint(v3(0, minY, 0), cam).z - 0.05;
      for (let y = sMinY; y <= sMaxY; y += baseSpacing) {
        for (const [ta, tb, tc] of shadowTris) {
          const clipped = clipLineToTriangle(
            { x: sMinX - 0.1, y },
            { x: sMaxX + 0.1, y },
            ta,
            tb,
            tc,
          );
          if (!clipped) continue;
          const midX = (clipped[0].x + clipped[1].x) * 0.5;
          const midY = (clipped[0].y + clipped[1].y) * 0.5;
          if (!grid.isOccluded(midX, midY, shadowZ, 0.01)) {
            out.push(jitterSeg(clipped[0], clipped[1]));
          }
        }
      }
    }
  }

  // Tonal hatching per visible face
  if (opts.hatching !== "none") {
    const baseSpacing = Math.max(0.012, 0.062 / Math.max(0.3, opts.density));
    const angles = opts.hatching === "cross" ? [38 * DEG, -52 * DEG] : [38 * DEG];

    const emitHatch = (clipped: [Point, Point], st: ScreenTri) => {
      const midX = (clipped[0].x + clipped[1].x) * 0.5;
      const midY = (clipped[0].y + clipped[1].y) * 0.5;
      const midZ = screenTriZ(st, midX, midY);
      if (!grid.isOccluded(midX, midY, midZ, 0.03)) {
        out.push(jitterSeg(clipped[0], clipped[1]));
        return true;
      }
      return false;
    };

    for (const st of screenTris) {
      const lit = Math.max(0, dot3(st.normal, lightCam));
      const darkness = 1 - lit;
      if (darkness < 0.1) continue;

      const passCount =
        opts.hatching === "cross" && darkness > 0.42 ? 2 : 1;

      for (let pass = 0; pass < passCount; pass++) {
        const ang = angles[pass];
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        // Darker faces get denser spacing
        const dScale = pass === 0 ? darkness : (darkness - 0.28) * 1.3;
        const spacing = baseSpacing / Math.max(0.35, dScale * 1.8);

        const verts = [st.a, st.b, st.c];
        let uMin = Infinity;
        let uMax = -Infinity;
        let vMin = Infinity;
        let vMax = -Infinity;
        for (const p of verts) {
          const u = p.x * ca + p.y * sa;
          const v = -p.x * sa + p.y * ca;
          if (u < uMin) uMin = u;
          if (u > uMax) uMax = u;
          if (v < vMin) vMin = v;
          if (v > vMax) vMax = v;
        }
        // Align hatch grid globally so adjacent faces connect cleanly
        const vStart = Math.ceil(vMin / spacing) * spacing;
        let emitted = 0;
        for (let v = vStart; v <= vMax; v += spacing) {
          const p0 = { x: (uMin - 0.05) * ca - v * sa, y: (uMin - 0.05) * sa + v * ca };
          const p1 = { x: (uMax + 0.05) * ca - v * sa, y: (uMax + 0.05) * sa + v * ca };
          const clipped = clipLineToTriangle(p0, p1, st.a, st.b, st.c);
          if (!clipped) continue;
          if (emitHatch(clipped, st)) emitted++;
        }
        if (emitted === 0) {
          const cx = (st.a.x + st.b.x + st.c.x) / 3;
          const cy = (st.a.y + st.b.y + st.c.y) / 3;
          const reach = Math.max(uMax - uMin, vMax - vMin, 0.08) + 0.05;
          const clipped = clipLineToTriangle(
            { x: cx - ca * reach, y: cy - sa * reach },
            { x: cx + ca * reach, y: cy + sa * reach },
            st.a,
            st.b,
            st.c,
          );
          if (clipped) emitHatch(clipped, st);
        }
      }
    }
  }

  // Silhouette & crease outlines
  if (opts.creases) {
    const creaseEdges = extractMeshEdges(tris, cam, {
      onlyCreases: true,
      creaseDeg: 26,
    });
    const projectedEdges = projectPolylines3D(creaseEdges, cam, {
      occluders: tris,
      hiddenLines: true,
      sampleStep: 0.035,
      eps: 0.025,
    });
    for (const e of projectedEdges) {
      if (opts.character === "pencil" && e.length === 2) {
        out.push(jitterSeg(e[0], e[1]));
      } else {
        out.push(e);
      }
    }
  }

  return out;
}

function convexHull2D(pts: Point[]): Point[] {
  if (pts.length <= 3) return pts;
  const sorted = pts.slice().sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  const cross = (o: Point, a: Point, b: Point) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Point[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Point[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

// ---------- Parametric Mesh Builders ----------

export function buildParametricMesh(
  uSteps: number,
  vSteps: number,
  evalFn: (u: number, v: number) => Vec3,
  closedU = true,
  closedV = false,
): Tri3[] {
  const grid: Vec3[][] = [];
  for (let j = 0; j <= vSteps; j++) {
    const v = j / vSteps;
    const row: Vec3[] = [];
    for (let i = 0; i <= uSteps; i++) {
      const u = closedU && i === uSteps ? 0 : i / uSteps;
      row.push(evalFn(u, closedV && j === vSteps ? 0 : v));
    }
    grid.push(row);
  }
  const tris: Tri3[] = [];
  for (let j = 0; j < vSteps; j++) {
    for (let i = 0; i < uSteps; i++) {
      const p00 = grid[j][i];
      const p10 = grid[j][i + 1];
      const p11 = grid[j + 1][i + 1];
      const p01 = grid[j + 1][i];
      if (len3(sub3(p10, p00)) > 1e-7 && len3(sub3(p11, p00)) > 1e-7) {
        tris.push([p00, p10, p11]);
      }
      if (len3(sub3(p11, p00)) > 1e-7 && len3(sub3(p01, p00)) > 1e-7) {
        tris.push([p00, p11, p01]);
      }
    }
  }
  return tris;
}

export function buildSphereMesh(uSteps = 24, vSteps = 16, rx = 1, ry = 1, rz = 1): Tri3[] {
  return buildParametricMesh(
    uSteps,
    vSteps,
    (u, v) => {
      const theta = u * Math.PI * 2;
      const phi = (v - 0.5) * Math.PI;
      const cp = Math.cos(phi);
      return v3(rx * cp * Math.cos(theta), ry * Math.sin(phi), rz * cp * Math.sin(theta));
    },
    true,
    false,
  );
}

export function buildTorusMesh(
  uSteps = 28,
  vSteps = 16,
  R = 0.72,
  r = 0.28,
): Tri3[] {
  return buildParametricMesh(
    uSteps,
    vSteps,
    (u, v) => {
      const a = u * Math.PI * 2;
      const b = v * Math.PI * 2;
      const cr = R + r * Math.cos(b);
      return v3(cr * Math.cos(a), r * Math.sin(b), cr * Math.sin(a));
    },
    true,
    true,
  );
}

export function buildCylinderMesh(uSteps = 24, vSteps = 8, rTop = 0.68, rBot = 0.68, h = 1.6): Tri3[] {
  const side = buildParametricMesh(
    uSteps,
    vSteps,
    (u, v) => {
      const a = u * Math.PI * 2;
      const r = rBot + (rTop - rBot) * v;
      return v3(r * Math.cos(a), (v - 0.5) * h, r * Math.sin(a));
    },
    true,
    false,
  );
  // Caps
  const topC = v3(0, h * 0.5, 0);
  const botC = v3(0, -h * 0.5, 0);
  for (let i = 0; i < uSteps; i++) {
    const a0 = (i / uSteps) * Math.PI * 2;
    const a1 = ((i + 1) / uSteps) * Math.PI * 2;
    if (rTop > 1e-5) {
      side.push([
        topC,
        v3(rTop * Math.cos(a1), h * 0.5, rTop * Math.sin(a1)),
        v3(rTop * Math.cos(a0), h * 0.5, rTop * Math.sin(a0)),
      ]);
    }
    if (rBot > 1e-5) {
      side.push([
        botC,
        v3(rBot * Math.cos(a0), -h * 0.5, rBot * Math.sin(a0)),
        v3(rBot * Math.cos(a1), -h * 0.5, rBot * Math.sin(a1)),
      ]);
    }
  }
  return side;
}

export function buildCapsuleMesh(uSteps = 24, vSteps = 18, r = 0.52, bodyH = 0.85): Tri3[] {
  return buildParametricMesh(
    uSteps,
    vSteps,
    (u, v) => {
      const a = u * Math.PI * 2;
      const half = bodyH * 0.5;
      if (v < 0.3) {
        const phi = -Math.PI * 0.5 + (v / 0.3) * (Math.PI * 0.5);
        return v3(r * Math.cos(phi) * Math.cos(a), -half + r * Math.sin(phi), r * Math.cos(phi) * Math.sin(a));
      }
      if (v > 0.7) {
        const phi = ((v - 0.7) / 0.3) * (Math.PI * 0.5);
        return v3(r * Math.cos(phi) * Math.cos(a), half + r * Math.sin(phi), r * Math.cos(phi) * Math.sin(a));
      }
      const t = (v - 0.3) / 0.4;
      return v3(r * Math.cos(a), -half + t * bodyH, r * Math.sin(a));
    },
    true,
    false,
  );
}

export function buildCubeMesh(sx = 1.2, sy = 1.2, sz = 1.2, sub = 4): Tri3[] {
  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;
  const faces: Array<{ o: Vec3; u: Vec3; v: Vec3 }> = [
    { o: v3(-hx, -hy, hz), u: v3(sx, 0, 0), v: v3(0, sy, 0) },
    { o: v3(hx, -hy, -hz), u: v3(-sx, 0, 0), v: v3(0, sy, 0) },
    { o: v3(hx, -hy, hz), u: v3(0, 0, -sz), v: v3(0, sy, 0) },
    { o: v3(-hx, -hy, -hz), u: v3(0, 0, sz), v: v3(0, sy, 0) },
    { o: v3(-hx, hy, hz), u: v3(sx, 0, 0), v: v3(0, 0, -sz) },
    { o: v3(-hx, -hy, -hz), u: v3(sx, 0, 0), v: v3(0, 0, sz) },
  ];
  const tris: Tri3[] = [];
  for (const f of faces) {
    for (let j = 0; j < sub; j++) {
      for (let i = 0; i < sub; i++) {
        const pt = (a: number, b: number) =>
          add3(f.o, add3(scale3(f.u, a / sub), scale3(f.v, b / sub)));
        const p00 = pt(i, j);
        const p10 = pt(i + 1, j);
        const p11 = pt(i + 1, j + 1);
        const p01 = pt(i, j + 1);
        tris.push([p00, p10, p11], [p00, p11, p01]);
      }
    }
  }
  return tris;
}

/** Scales every vertex in a mesh by `(sx, sy, sz)`. */
export function scaleMesh(tris: Tri3[], sx: number, sy: number, sz: number): Tri3[] {
  return tris.map(([a, b, c]) => [
    v3(a.x * sx, a.y * sy, a.z * sz),
    v3(b.x * sx, b.y * sy, b.z * sz),
    v3(c.x * sx, c.y * sy, c.z * sz),
  ]);
}
