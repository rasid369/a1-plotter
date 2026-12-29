import type { Point } from "./types";

export type Quad = [Point, Point, Point, Point];

export type RgbaImage = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

const EPS = 1e-10;

function cross(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function dist(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** True when the four points cannot define a stable perspective transform. */
export function isDegenerateQuad(pts: Quad): boolean {
  for (let i = 0; i < 4; i++) {
    if (dist(pts[i], pts[(i + 1) % 4]) < 1e-3) return true;
    if (Math.abs(cross(pts[i], pts[(i + 1) % 4], pts[(i + 2) % 4])) < 1e-4) return true;
  }
  const area =
    Math.abs(cross(pts[0], pts[1], pts[2])) + Math.abs(cross(pts[0], pts[2], pts[3]));
  return area < 1e-3;
}

function solve8(a: number[][], b: number[]): number[] | null {
  const n = 8;
  const m = a.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    }
    if (Math.abs(m[pivot][col]) < EPS) return null;
    if (pivot !== col) {
      const tmp = m[col];
      m[col] = m[pivot];
      m[pivot] = tmp;
    }
    const div = m[col][col];
    for (let c = col; c <= n; c++) m[col][c] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = m[r][col];
      if (f === 0) continue;
      for (let c = col; c <= n; c++) m[r][c] -= f * m[col][c];
    }
  }
  return m.map((row) => row[n]);
}

/**
 * Homography that maps src[i] onto dst[i]. Returns 9 row-major values with h22 = 1,
 * or null when the points are degenerate.
 */
export function homographyFromQuads(src: Quad, dst: Quad): Float64Array | null {
  if (isDegenerateQuad(src) || isDegenerateQuad(dst)) return null;
  const a: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i];
    const { x: u, y: v } = dst[i];
    a.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    a.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solve8(a, b);
  if (!h) return null;
  return new Float64Array([h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1]);
}

function normalization(pts: readonly Point[]): number[] | null {
  let cx = 0;
  let cy = 0;
  for (const p of pts) {
    cx += p.x;
    cy += p.y;
  }
  cx /= pts.length;
  cy /= pts.length;
  let mean = 0;
  for (const p of pts) mean += Math.hypot(p.x - cx, p.y - cy);
  mean /= pts.length;
  if (!(mean > EPS)) return null;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of pts) {
    sxx += (p.x - cx) ** 2;
    syy += (p.y - cy) ** 2;
    sxy += (p.x - cx) * (p.y - cy);
  }
  if (sxx * syy - sxy * sxy < 1e-8 * (sxx + syy) ** 2) return null;
  const s = Math.SQRT2 / mean;
  return [s, 0, -s * cx, 0, s, -s * cy, 0, 0, 1];
}

function multiply3(a: ArrayLike<number>, b: ArrayLike<number>): number[] {
  const out = new Array<number>(9).fill(0);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
    }
  }
  return out;
}

/**
 * Least-squares homography that maps src[i] onto dst[i] for four or more points.
 * Returns 9 row-major values with h22 = 1, or null when the points are degenerate.
 */
export function homographyFromPoints(
  src: readonly Point[],
  dst: readonly Point[],
): Float64Array | null {
  if (src.length < 4 || src.length !== dst.length) return null;
  const ns = normalization(src);
  const nd = normalization(dst);
  if (!ns || !nd) return null;
  const ata = Array.from({ length: 8 }, () => new Array<number>(8).fill(0));
  const atb = new Array<number>(8).fill(0);
  const add = (row: number[], value: number) => {
    for (let i = 0; i < 8; i++) {
      atb[i] += row[i] * value;
      for (let j = 0; j < 8; j++) ata[i][j] += row[i] * row[j];
    }
  };
  for (let i = 0; i < src.length; i++) {
    const x = ns[0] * src[i].x + ns[2];
    const y = ns[4] * src[i].y + ns[5];
    const u = nd[0] * dst[i].x + nd[2];
    const v = nd[4] * dst[i].y + nd[5];
    add([x, y, 1, 0, 0, 0, -u * x, -u * y], u);
    add([0, 0, 0, x, y, 1, -v * x, -v * y], v);
  }
  const h = solve8(ata, atb);
  if (!h) return null;
  const s = nd[0];
  const ndInv = [1 / s, 0, -nd[2] / s, 0, 1 / s, -nd[5] / s, 0, 0, 1];
  const full = multiply3(ndInv, multiply3([...h, 1], ns));
  if (!(Math.abs(full[8]) > EPS)) return null;
  const out = Float64Array.from(full, (v) => v / full[8]);
  return out.every(Number.isFinite) ? out : null;
}

export function applyHomography(h: ArrayLike<number>, p: Point): Point | null {
  const w = h[6] * p.x + h[7] * p.y + h[8];
  if (Math.abs(w) < EPS) return null;
  return {
    x: (h[0] * p.x + h[1] * p.y + h[2]) / w,
    y: (h[3] * p.x + h[4] * p.y + h[5]) / w,
  };
}

export function invertHomography(h: ArrayLike<number>): Float64Array | null {
  const a = h[0];
  const b = h[1];
  const c = h[2];
  const d = h[3];
  const e = h[4];
  const f = h[5];
  const g = h[6];
  const i = h[7];
  const j = h[8];
  const A = e * j - f * i;
  const B = c * i - b * j;
  const C = b * f - c * e;
  const D = f * g - d * j;
  const E = a * j - c * g;
  const F = c * d - a * f;
  const G = d * i - e * g;
  const H = b * g - a * i;
  const I = a * e - b * d;
  const det = a * A + b * D + c * G;
  if (Math.abs(det) < EPS) return null;
  const inv = new Float64Array([A, B, C, D, E, F, G, H, I]);
  for (let k = 0; k < 9; k++) inv[k] /= det;
  return inv;
}

function sampleBilinear(src: RgbaImage, x: number, y: number): [number, number, number, number] {
  if (x < 0 || y < 0 || x > src.width - 1 || y > src.height - 1) {
    return [0, 0, 0, 255];
  }
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(src.width - 1, x0 + 1);
  const y1 = Math.min(src.height - 1, y0 + 1);
  const tx = x - x0;
  const ty = y - y0;
  const idx = (xx: number, yy: number) => (yy * src.width + xx) * 4;
  const out: [number, number, number, number] = [0, 0, 0, 0];
  for (let c = 0; c < 4; c++) {
    const v00 = src.data[idx(x0, y0) + c];
    const v10 = src.data[idx(x1, y0) + c];
    const v01 = src.data[idx(x0, y1) + c];
    const v11 = src.data[idx(x1, y1) + c];
    out[c] = v00 * (1 - tx) * (1 - ty) + v10 * tx * (1 - ty) + v01 * (1 - tx) * ty + v11 * tx * ty;
  }
  return out;
}

/**
 * Flatten a photo of the bed to a top-down rectangle.
 * `srcQuad` is front-left, front-right, back-right, back-left in image pixels (Y down).
 * The destination image is also Y down: row 0 is the back of the bed.
 */
export function warpQuadToRect(
  src: RgbaImage,
  srcQuad: Quad,
  dstW: number,
  dstH: number,
): RgbaImage | null {
  const w = Math.max(2, Math.round(dstW));
  const h = Math.max(2, Math.round(dstH));
  const dstQuad: Quad = [
    { x: 0, y: h },
    { x: w, y: h },
    { x: w, y: 0 },
    { x: 0, y: 0 },
  ];
  const toDst = homographyFromQuads(srcQuad, dstQuad);
  if (!toDst) return null;
  const toSrc = invertHomography(toDst);
  if (!toSrc) return null;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = applyHomography(toSrc, { x: x + 0.5, y: y + 0.5 });
      const rgba = p ? sampleBilinear(src, p.x, p.y) : ([0, 0, 0, 255] as const);
      const i = (y * w + x) * 4;
      data[i] = rgba[0];
      data[i + 1] = rgba[1];
      data[i + 2] = rgba[2];
      data[i + 3] = rgba[3];
    }
  }
  return { width: w, height: h, data };
}
