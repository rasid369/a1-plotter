import { homographyFromQuads, type Quad, type RgbaImage } from "./homography";
import type { Point } from "./types";

/** OpenCV DICT_4X4_50 ids 0 to 3, row by row from the most significant bit, 1 = white. */
export const ARUCO_CODES: readonly number[] = [0xb532, 0x0f9a, 0x332d, 0x9946];

export type ArucoMarker = {
  id: number;
  /** Top-left, top-right, bottom-right, bottom-left of the upright marker, in image pixels. */
  corners: Quad;
  /** Number of corrected bits. */
  errors: number;
  contrast: number;
};

type Gray = { width: number; height: number; data: Float32Array };
type Line = { x: number; y: number; dx: number; dy: number };

const SEARCH_MAX_DIM = 2800;
const MIN_SIDE = 14;
const MIN_CONTRAST = 22;
const MAX_BIT_ERRORS = 1;
const GRID: Quad = [
  { x: 0, y: 0 },
  { x: 6, y: 0 },
  { x: 6, y: 6 },
  { x: 0, y: 6 },
];

export function arucoBit(code: number, row: number, col: number): number {
  return (code >> (15 - (row * 4 + col))) & 1;
}

function rotateCode(code: number): number {
  let out = 0;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) out = (out << 1) | arucoBit(code, 3 - c, r);
  }
  return out;
}

function hamming(a: number, b: number): number {
  let v = a ^ b;
  let n = 0;
  while (v) {
    v &= v - 1;
    n++;
  }
  return n;
}

/** ROTATED[id][k] is the code as read when the marker's top-left sits on candidate corner k. */
const ROTATED = ARUCO_CODES.map((code) => {
  const out = [code];
  for (let k = 1; k < 4; k++) out.push(rotateCode(out[k - 1]));
  return out;
});

function toGray(img: RgbaImage): Gray {
  const n = img.width * img.height;
  const data = new Float32Array(n);
  const src = img.data;
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    data[i] = 0.299 * src[j] + 0.587 * src[j + 1] + 0.114 * src[j + 2];
  }
  return { width: img.width, height: img.height, data };
}

function downscale(g: Gray, factor: number): Gray {
  if (factor <= 1) return g;
  const width = Math.floor(g.width / factor);
  const height = Math.floor(g.height / factor);
  const data = new Float32Array(width * height);
  const norm = 1 / (factor * factor);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let dy = 0; dy < factor; dy++) {
        const row = (y * factor + dy) * g.width + x * factor;
        for (let dx = 0; dx < factor; dx++) sum += g.data[row + dx];
      }
      data[y * width + x] = sum * norm;
    }
  }
  return { width, height, data };
}

/** Separable [1 2 1] blur that calms the speckle of printed infill. */
function blur(g: Gray): Gray {
  const { width: w, height: h, data } = g;
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const l = data[row + (x > 0 ? x - 1 : x)];
      const r = data[row + (x < w - 1 ? x + 1 : x)];
      tmp[row + x] = (l + 2 * data[row + x] + r) / 4;
    }
  }
  for (let y = 0; y < h; y++) {
    const up = (y > 0 ? y - 1 : y) * w;
    const down = (y < h - 1 ? y + 1 : y) * w;
    const row = y * w;
    for (let x = 0; x < w; x++) out[row + x] = (tmp[up + x] + 2 * tmp[row + x] + tmp[down + x]) / 4;
  }
  return { width: w, height: h, data: out };
}

function integral(g: Gray): Float64Array {
  const { width: w, height: h, data } = g;
  const stride = w + 1;
  const sum = new Float64Array(stride * (h + 1));
  for (let y = 0; y < h; y++) {
    let acc = 0;
    for (let x = 0; x < w; x++) {
      acc += data[y * w + x];
      sum[(y + 1) * stride + x + 1] = sum[y * stride + x + 1] + acc;
    }
  }
  return sum;
}

function adaptiveMask(g: Gray, sum: Float64Array, radius: number, offset: number): Uint8Array {
  const { width: w, height: h, data } = g;
  const stride = w + 1;
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h, y + radius + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w, x + radius + 1);
      const total =
        sum[y1 * stride + x1] - sum[y0 * stride + x1] - sum[y1 * stride + x0] + sum[y0 * stride + x0];
      if (data[y * w + x] < total / ((x1 - x0) * (y1 - y0)) - offset) mask[y * w + x] = 1;
    }
  }
  return mask;
}

function cross(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function dist(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function signedArea(pts: readonly Point[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

function convexHull(points: Point[]): Point[] {
  const pts = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  if (pts.length < 3) return pts;
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(pts), ...half(pts.slice().reverse())];
}

function fitLine(pts: readonly Point[]): Line | null {
  if (pts.length < 2) return null;
  let mx = 0;
  let my = 0;
  for (const p of pts) {
    mx += p.x;
    my += p.y;
  }
  mx /= pts.length;
  my /= pts.length;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of pts) {
    const dx = p.x - mx;
    const dy = p.y - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  if (sxx + syy < 1e-9) return null;
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return { x: mx, y: my, dx: Math.cos(angle), dy: Math.sin(angle) };
}

function lineDistance(l: Line, p: Point): number {
  return Math.abs((p.x - l.x) * l.dy - (p.y - l.y) * l.dx);
}

function intersect(a: Line, b: Line): Point | null {
  const den = a.dx * b.dy - a.dy * b.dx;
  if (Math.abs(den) < 0.15) return null;
  const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / den;
  return { x: a.x + t * a.dx, y: a.y + t * a.dy };
}

function robustLine(pts: Point[], minTolerance: number): Line | null {
  let line = fitLine(pts);
  for (let i = 0; i < 3 && line; i++) {
    const current = line;
    const d = pts.map((p) => lineDistance(current, p));
    const sorted = d.slice().sort((a, b) => a - b);
    const limit = Math.max(minTolerance, 2.5 * sorted[Math.floor(sorted.length / 2)]);
    const kept = pts.filter((_, k) => d[k] <= limit);
    if (kept.length < Math.max(4, pts.length / 2)) break;
    line = fitLine(kept) ?? current;
  }
  return line;
}

function cornersFromLines(lines: (Line | null)[], fallback: Quad, maxShift: number): Quad {
  if (lines.some((l) => !l)) return fallback;
  const out: Point[] = [];
  for (let i = 0; i < 4; i++) {
    const p = intersect(lines[(i + 3) % 4]!, lines[i]!);
    if (!p || dist(p, fallback[i]) > maxShift) return fallback;
    out.push(p);
  }
  return out as Quad;
}

function meanSide(q: Quad): number {
  return (dist(q[0], q[1]) + dist(q[1], q[2]) + dist(q[2], q[3]) + dist(q[3], q[0])) / 4;
}

function plausibleQuad(q: Quad, minSide: number): boolean {
  let lo = Infinity;
  let hi = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    const c = q[(i + 2) % 4];
    const l1 = dist(a, b);
    const l2 = dist(b, c);
    if (l1 < minSide || l2 < minSide || cross(a, b, c) <= 0) return false;
    const cos = ((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)) / (l1 * l2);
    if (Math.abs(cos) > 0.8) return false;
    lo = Math.min(lo, l1);
    hi = Math.max(hi, l1);
  }
  return hi / lo < 3;
}

function quadFromHull(hull: Point[], boundary: Point[]): Quad | null {
  if (hull.length < 4) return null;
  let a = hull[0];
  let b = hull[1];
  let best = -1;
  for (let i = 0; i < hull.length; i++) {
    for (let j = i + 1; j < hull.length; j++) {
      const d = (hull[i].x - hull[j].x) ** 2 + (hull[i].y - hull[j].y) ** 2;
      if (d > best) {
        best = d;
        a = hull[i];
        b = hull[j];
      }
    }
  }
  let c: Point | null = null;
  let d: Point | null = null;
  let pos = 0;
  let neg = 0;
  for (const p of hull) {
    const s = cross(a, b, p);
    if (s > pos) {
      pos = s;
      c = p;
    } else if (s < neg) {
      neg = s;
      d = p;
    }
  }
  if (!c || !d) return null;
  const rough: Quad = [a, d, b, c];
  if (!plausibleQuad(rough, MIN_SIDE * 0.8)) return null;
  const hullArea = Math.abs(signedArea(hull));
  if (signedArea(rough) < 0.82 * hullArea) return null;

  const side = meanSide(rough);
  const reach = Math.max(2, side * 0.08);
  const lines = rough.map((p, i) => {
    const q = rough[(i + 1) % 4];
    const len = dist(p, q);
    const ux = (q.x - p.x) / len;
    const uy = (q.y - p.y) / len;
    const near = boundary.filter((s) => {
      const rx = s.x - p.x;
      const ry = s.y - p.y;
      const t = (rx * ux + ry * uy) / len;
      return t > 0.15 && t < 0.85 && Math.abs(ry * ux - rx * uy) <= reach;
    });
    return near.length >= 4 ? robustLine(near, 1) : null;
  });
  const fitted = cornersFromLines(lines, rough, side * 0.15);
  return plausibleQuad(fitted, MIN_SIDE * 0.8) ? fitted : rough;
}

function findQuads(mask: Uint8Array, w: number, h: number, maxExtent: number): Quad[] {
  const quads: Quad[] = [];
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    let count = 0;
    let minX = w;
    let maxX = 0;
    let minY = h;
    let maxY = 0;
    const edge: number[] = [];
    while (top > 0) {
      const i = stack[--top];
      const x = i % w;
      const y = (i - x) / w;
      count++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      let border = false;
      for (let k = 0; k < 4; k++) {
        let n = -1;
        if (k === 0) n = x > 0 ? i - 1 : -1;
        else if (k === 1) n = x < w - 1 ? i + 1 : -1;
        else if (k === 2) n = y > 0 ? i - w : -1;
        else n = y < h - 1 ? i + w : -1;
        if (n < 0 || !mask[n]) {
          border = true;
        } else if (!seen[n]) {
          seen[n] = 1;
          stack[top++] = n;
        }
      }
      if (border && count < maxExtent * maxExtent) edge.push(i);
    }
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    if (bw < MIN_SIDE || bh < MIN_SIDE || bw > maxExtent || bh > maxExtent) continue;
    if (count < MIN_SIDE * MIN_SIDE * 0.3) continue;
    const left = new Array<number>(bh).fill(w);
    const right = new Array<number>(bh).fill(-1);
    const upper = new Array<number>(bw).fill(h);
    const lower = new Array<number>(bw).fill(-1);
    for (const i of edge) {
      const x = i % w;
      const y = (i - x) / w;
      left[y - minY] = Math.min(left[y - minY], x);
      right[y - minY] = Math.max(right[y - minY], x);
      upper[x - minX] = Math.min(upper[x - minX], y);
      lower[x - minX] = Math.max(lower[x - minX], y);
    }
    const boundary: Point[] = [];
    for (let y = 0; y < bh; y++) {
      if (right[y] < 0) continue;
      boundary.push({ x: left[y], y: y + minY }, { x: right[y], y: y + minY });
    }
    for (let x = 0; x < bw; x++) {
      if (lower[x] < 0) continue;
      boundary.push({ x: x + minX, y: upper[x] }, { x: x + minX, y: lower[x] });
    }
    const hull = convexHull(boundary);
    const hullArea = Math.abs(signedArea(hull));
    if (count < hullArea * 0.3) continue;
    const quad = quadFromHull(hull, boundary);
    if (quad) quads.push(quad);
  }
  return quads;
}

function sample(g: Gray, x: number, y: number): number {
  const cx = Math.min(g.width - 1.001, Math.max(0, x));
  const cy = Math.min(g.height - 1.001, Math.max(0, y));
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const tx = cx - x0;
  const ty = cy - y0;
  const i = y0 * g.width + x0;
  const d = g.data;
  const top = d[i] + (d[i + 1] - d[i]) * tx;
  const bottom = d[i + g.width] + (d[i + g.width + 1] - d[i + g.width]) * tx;
  return top + (bottom - top) * ty;
}

function median(values: number[]): number {
  const s = values.slice().sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function readCells(g: Gray, quad: Quad): number[] | null {
  const h = homographyFromQuads(GRID, quad);
  if (!h) return null;
  const cells: number[] = [];
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      let sum = 0;
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
          const u = c + 0.5 + j * 0.2;
          const v = r + 0.5 + i * 0.2;
          const w = h[6] * u + h[7] * v + h[8];
          sum += sample(g, (h[0] * u + h[1] * v + h[2]) / w, (h[3] * u + h[4] * v + h[5]) / w);
        }
      }
      cells.push(sum / 9);
    }
  }
  return cells;
}

function decode(g: Gray, quad: Quad): ArucoMarker | null {
  const cells = readCells(g, quad);
  if (!cells) return null;
  const border: { u: number; v: number; value: number }[] = [];
  const inner: number[] = [];
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      const value = cells[r * 6 + c];
      if (r === 0 || r === 5 || c === 0 || c === 5) border.push({ u: c - 2.5, v: r - 2.5, value });
      else inner.push(value);
    }
  }
  // The border is all black, so its slope measures the lighting gradient across the marker.
  const dark = median(border.map((b) => b.value));
  const spread = median(border.map((b) => Math.abs(b.value - dark)));
  let su = 0;
  let sv = 0;
  let nu = 0;
  let nv = 0;
  const clip = Math.max(20, spread * 4);
  for (const b of border) {
    const delta = Math.max(-clip, Math.min(clip, b.value - dark));
    su += delta * b.u;
    sv += delta * b.v;
    nu += b.u * b.u;
    nv += b.v * b.v;
  }
  const gu = su / nu;
  const gv = sv / nv;
  const level = inner.map((value, i) => value - gu * ((i % 4) - 1.5) - gv * (Math.floor(i / 4) - 1.5));
  const sorted = level.slice().sort((a, b) => a - b);
  const white = (sorted[12] + sorted[13] + sorted[14]) / 3;
  const contrast = white - dark;
  if (contrast < MIN_CONTRAST) return null;
  const threshold = dark + contrast / 2;
  const brightBorder = border.filter((b) => b.value - gu * b.u - gv * b.v > threshold).length;
  if (brightBorder > 3) return null;

  let code = 0;
  for (const value of level) code = (code << 1) | (value > threshold ? 1 : 0);

  let best: ArucoMarker | null = null;
  let ties = 0;
  for (let id = 0; id < ROTATED.length; id++) {
    for (let k = 0; k < 4; k++) {
      const errors = hamming(code, ROTATED[id][k]);
      if (errors > MAX_BIT_ERRORS) continue;
      if (best && errors === best.errors) ties++;
      if (best && errors >= best.errors) continue;
      ties = 0;
      best = {
        id,
        errors,
        contrast,
        corners: [quad[k], quad[(k + 1) % 4], quad[(k + 2) % 4], quad[(k + 3) % 4]],
      };
    }
  }
  return ties > 0 ? null : best;
}

function refine(g: Gray, quad: Quad, reach: number): Quad {
  const lines = quad.map((p, i) => {
    const q = quad[(i + 1) % 4];
    const len = dist(p, q);
    const ux = (q.x - p.x) / len;
    const uy = (q.y - p.y) / len;
    // Outward normal for a clockwise quad in Y-down pixels.
    const nx = uy;
    const ny = -ux;
    const steps = Math.max(12, Math.min(60, Math.round(len / 2)));
    const step = 0.5;
    const span = Math.ceil(reach / step);
    const pts: Point[] = [];
    for (let s = 0; s < steps; s++) {
      const t = 0.12 + (0.76 * s) / (steps - 1);
      const bx = p.x + (q.x - p.x) * t;
      const by = p.y + (q.y - p.y) * t;
      const grad = (o: number) =>
        sample(g, bx + nx * (o + 1), by + ny * (o + 1)) - sample(g, bx + nx * (o - 1), by + ny * (o - 1));
      let bestO = 0;
      let bestG = 0;
      for (let k = -span; k <= span; k++) {
        const o = k * step;
        const value = grad(o) * (1 - (0.4 * Math.abs(o)) / (reach + 1));
        if (value > bestG) {
          bestG = value;
          bestO = o;
        }
      }
      if (bestG < 6) continue;
      const l = grad(bestO - step);
      const m = grad(bestO);
      const r = grad(bestO + step);
      const den = l - 2 * m + r;
      const shift = den < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (l - r)) / den)) : 0;
      const o = bestO + shift * step;
      pts.push({ x: bx + nx * o, y: by + ny * o });
    }
    return pts.length >= steps / 2 ? robustLine(pts, 0.6) : null;
  });
  return cornersFromLines(lines, quad, Math.max(3, reach * 2));
}

function centre(q: Quad): Point {
  return {
    x: (q[0].x + q[1].x + q[2].x + q[3].x) / 4,
    y: (q[0].y + q[1].y + q[2].y + q[3].y) / 4,
  };
}

function better(a: ArucoMarker, b: ArucoMarker): number {
  return a.errors - b.errors || b.contrast - a.contrast;
}

export type DetectOptions = {
  /** Threshold passes as [radius in pixels, offset]. */
  passes?: readonly (readonly [number, number])[];
  /** Largest marker extent as a fraction of the image. */
  maxExtent?: number;
  retries?: number;
  /** Stop after this many exact matches. */
  enough?: number;
};

/**
 * Follows a known marker near `expected` by matching its pattern, then snapping to its edges.
 * Much cheaper than a full detection.
 */
export function followArucoMarker(img: RgbaImage, id: number, expected: Quad, range: number): ArucoMarker | null {
  if (img.width < 32 || img.height < 32) return null;
  const h = homographyFromQuads(GRID, expected);
  if (!h) return null;
  const { width: w, height: ih, data } = img;
  const xs: number[] = [];
  const ys: number[] = [];
  const white: boolean[] = [];
  const add = (u: number, v: number, on: boolean) => {
    const d = h[6] * u + h[7] * v + h[8];
    xs.push((h[0] * u + h[1] * v + h[2]) / d);
    ys.push((h[3] * u + h[4] * v + h[5]) / d);
    white.push(on);
  };
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      add(c + 0.5, r + 0.5, r > 0 && r < 5 && c > 0 && c < 5 && arucoBit(ARUCO_CODES[id], r - 1, c - 1) === 1);
    }
  }
  for (let i = 0; i < 6; i += 1) {
    add(i + 0.5, -0.3, true);
    add(i + 0.5, 6.3, true);
    add(-0.3, i + 0.5, true);
    add(6.3, i + 0.5, true);
  }
  const nWhite = white.filter(Boolean).length;
  const nBlack = white.length - nWhite;
  const score = (dx: number, dy: number) => {
    let a = 0;
    let b = 0;
    for (let i = 0; i < xs.length; i++) {
      const x = Math.round(xs[i] + dx);
      const y = Math.round(ys[i] + dy);
      if (x < 0 || y < 0 || x >= w || y >= ih) return -Infinity;
      const v = data[(y * w + x) * 4 + 1];
      if (white[i]) a += v;
      else b += v;
    }
    return a / nWhite - b / nBlack;
  };

  const cell = meanSide(expected) / 6;
  let bx = 0;
  let by = 0;
  let best = score(0, 0);
  const sweep = (cx: number, cy: number, span: number, step: number) => {
    for (let dy = -span; dy <= span + 1e-6; dy += step) {
      for (let dx = -span; dx <= span + 1e-6; dx += step) {
        const s = score(cx + dx, cy + dy) - 0.05 * Math.hypot(cx + dx, cy + dy);
        if (s > best) {
          best = s;
          bx = cx + dx;
          by = cy + dy;
        }
      }
    }
  };
  const coarseStep = Math.max(2, cell * 0.6);
  sweep(0, 0, Math.ceil(range / coarseStep) * coarseStep, coarseStep);
  sweep(bx, by, coarseStep, Math.max(1, coarseStep / 3));
  if (best < MIN_CONTRAST) return null;

  const g = blur(toGray(img));
  let quad = expected.map((p) => ({ x: p.x + bx, y: p.y + by })) as Quad;
  for (const reach of [0.9, 0.5, 0.25]) {
    const next = refine(g, quad, Math.max(2, cell * reach));
    if (next === quad || !plausibleQuad(next, MIN_SIDE * 0.8)) return null;
    quad = next;
  }
  const marker = decode(g, quad);
  if (!marker || marker.id !== id || dist(marker.corners[0], quad[0]) > 1e-6) return null;
  return marker;
}

/**
 * Finds markers with ids 0 to 3. The same id can appear more than once at different
 * places; the best candidates come first.
 */
export function detectArucoMarkers(img: RgbaImage, options: DetectOptions = {}): ArucoMarker[] {
  if (img.width < 32 || img.height < 32) return [];
  const full = blur(toGray(img));
  const factor = Math.max(1, Math.ceil(Math.max(img.width, img.height) / SEARCH_MAX_DIM));
  const search = factor > 1 ? blur(downscale(full, factor)) : full;
  const sum = integral(search);
  const scale = options.passes ? 1 : Math.min(1.4, Math.max(search.width, search.height) / 1000);
  const maxExtent = Math.max(search.width, search.height) * (options.maxExtent ?? 0.45);
  const passes: readonly (readonly [number, number])[] = options.passes
    ? options.passes
    : Math.max(search.width, search.height) > 1600
      ? [
          [12, 8],
          [24, 10],
        ]
      : [
          [12, 8],
          [30, 10],
          [70, 14],
          [7, 6],
          [45, 22],
        ];
  const found: ArucoMarker[] = [];
  let retries = options.retries ?? 150;
  for (const [radius, offset] of passes) {
    const mask = adaptiveMask(search, sum, Math.max(4, Math.round(radius * scale)), offset);
    for (const candidate of findQuads(mask, search.width, search.height, maxExtent)) {
      const quad = candidate.map((p) => ({
        x: (p.x + 0.5) * factor - 0.5,
        y: (p.y + 0.5) * factor - 0.5,
      })) as Quad;
      const mid = centre(quad);
      const side = meanSide(quad);
      const known = found.findIndex((m) => dist(centre(m.corners), mid) < side * 0.4);
      if (known >= 0 && found[known].errors === 0) continue;
      let marker = decode(full, quad);
      const cell = side / 6;
      if (!marker && retries-- <= 0) continue;
      const coarse = refine(full, quad, Math.max(3, cell * 0.45));
      const again = coarse === quad ? null : decode(full, coarse);
      if (again && (!marker || better(again, marker) <= 0)) marker = again;
      if (!marker) continue;
      const fine = refine(full, marker.corners, Math.max(2, cell * 0.25));
      marker = { ...marker, corners: plausibleQuad(fine, MIN_SIDE * 0.8) ? fine : marker.corners };
      if (known < 0) found.push(marker);
      else if (better(marker, found[known]) < 0) found[known] = marker;
    }
    const exact = new Set(found.filter((m) => m.errors === 0).map((m) => m.id));
    if (exact.size >= (options.enough ?? ARUCO_CODES.length)) break;
  }
  return found.sort(better);
}
