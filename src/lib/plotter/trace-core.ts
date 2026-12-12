import { simplifyPath } from "./geometry";
import type { Point, Polyline, TraceSettings } from "./types";

export type GrayImage = {
  width: number;
  height: number;
  /** 0 (black) .. 255 (white). */
  data: Uint8Array;
};

export const DEFAULT_TRACE_SETTINGS: TraceSettings = {
  mode: "hybrid",
  threshold: 128,
  autoThreshold: true,
  adaptive: false,
  invert: false,
  blur: 0.8,
  contrast: 100,
  despeckle: 6,
  smooth: 1,
  simplify: 0.6,
  minLength: 6,
  spur: 4,
  thickMin: 7,
  fillSpacing: 4,
  hatchSpacing: 4,
  hatchAngle: 45,
  hatchLevels: 3,
};

/** Traced output is scaled so the longest image side is this many mm. */
export const TRACE_BASE_MM = 100;

export function mergeTraceSettings(s: Partial<TraceSettings>): TraceSettings {
  return { ...DEFAULT_TRACE_SETTINGS, ...s };
}

/* ---------- preprocessing ---------- */

function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  if (r <= 0) return Float32Array.from(src);
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let x = -r; x <= r; x++) sum += src[row + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum / (2 * r + 1);
      sum += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) sum += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / (2 * r + 1);
      sum += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

function blurGray(src: Float32Array, w: number, h: number, amount: number): Float32Array {
  if (amount <= 0) return src;
  const r = Math.max(1, Math.round(amount));
  let out = boxBlur(src, w, h, r);
  if (amount >= 1.5) out = boxBlur(out, w, h, r);
  return out;
}

function otsuThreshold(gray: Float32Array): number {
  const hist = new Float64Array(256);
  for (let i = 0; i < gray.length; i++) hist[Math.min(255, Math.max(0, Math.round(gray[i])))]++;
  const total = gray.length;
  let sumAll = 0;
  for (let t = 0; t < 256; t++) sumAll += t * hist[t];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let bestT = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) {
      best = between;
      bestT = t;
    }
  }
  return bestT;
}

/** Positive field values mean "ink". Unit is gray levels. */
function buildField(img: GrayImage, s: TraceSettings): Float32Array {
  const { width: w, height: h } = img;
  const gain = Math.max(0.2, s.contrast / 100);
  const g0 = new Float32Array(w * h);
  for (let i = 0; i < g0.length; i++) {
    g0[i] = Math.min(255, Math.max(0, (img.data[i] - 128) * gain + 128));
  }
  const gray = blurGray(g0, w, h, s.blur);
  const globalT = s.autoThreshold ? otsuThreshold(gray) : s.threshold;
  const field = new Float32Array(w * h);

  if (s.adaptive) {
    const win = Math.max(15, Math.round(Math.min(w, h) / 10)) | 1;
    const half = (win - 1) / 2;
    const iw = w + 1;
    const integral = new Float64Array(iw * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        row += gray[y * w + x];
        integral[(y + 1) * iw + x + 1] = integral[y * iw + x + 1] + row;
      }
    }
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - half);
      const y1 = Math.min(h - 1, y + half);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - half);
        const x1 = Math.min(w - 1, x + half);
        const area = (x1 - x0 + 1) * (y1 - y0 + 1);
        const sum =
          integral[(y1 + 1) * iw + x1 + 1] -
          integral[y0 * iw + x1 + 1] -
          integral[(y1 + 1) * iw + x0] +
          integral[y0 * iw + x0];
        const local = (sum / area) * 0.9;
        const t = Math.min(local, globalT + 25);
        field[y * w + x] = t - gray[y * w + x];
      }
    }
  } else {
    for (let i = 0; i < field.length; i++) field[i] = globalT - gray[i];
  }

  if (s.invert) for (let i = 0; i < field.length; i++) field[i] = -field[i];
  return field;
}

function labelRemove(
  field: Float32Array,
  w: number,
  h: number,
  minArea: number,
  inkValue: boolean,
) {
  if (minArea <= 1) return;
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const comp: number[] = [];
  const is = (i: number) => field[i] > 0 === inkValue;
  for (let start = 0; start < field.length; start++) {
    if (seen[start] || !is(start)) continue;
    stack.length = 0;
    comp.length = 0;
    stack.push(start);
    seen[start] = 1;
    let touchesBorder = false;
    while (stack.length) {
      const i = stack.pop()!;
      comp.push(i);
      const x = i % w;
      const y = (i - x) / w;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touchesBorder = true;
      if (x > 0 && !seen[i - 1] && is(i - 1)) {
        seen[i - 1] = 1;
        stack.push(i - 1);
      }
      if (x < w - 1 && !seen[i + 1] && is(i + 1)) {
        seen[i + 1] = 1;
        stack.push(i + 1);
      }
      if (y > 0 && !seen[i - w] && is(i - w)) {
        seen[i - w] = 1;
        stack.push(i - w);
      }
      if (y < h - 1 && !seen[i + w] && is(i + w)) {
        seen[i + w] = 1;
        stack.push(i + w);
      }
    }
    if (comp.length < minArea && (inkValue || !touchesBorder)) {
      const v = inkValue ? -1 : 1;
      for (const i of comp) field[i] = v;
    }
  }
}

/* ---------- geometry helpers ---------- */

function polyLength(p: Polyline): number {
  let len = 0;
  for (let i = 1; i < p.length; i++) len += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
  return len;
}

function smoothClosed(poly: Polyline, passes: number): Polyline {
  let pts = poly.slice(0, -1);
  if (pts.length < 4) return poly;
  for (let k = 0; k < passes; k++) {
    const src = pts;
    pts = src.map((p, i) => {
      const a = src[(i - 1 + src.length) % src.length];
      const b = src[(i + 1) % src.length];
      return { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4 };
    });
  }
  return [...pts, { ...pts[0] }];
}

function smoothOpen(poly: Polyline, passes: number): Polyline {
  let pts = poly;
  if (pts.length < 4) return pts;
  for (let k = 0; k < passes; k++) {
    const src = pts;
    pts = src.map((p, i) => {
      if (i === 0 || i === src.length - 1) return p;
      const a = src[i - 1];
      const b = src[i + 1];
      return { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4 };
    });
  }
  return pts;
}

function isClosed(p: Polyline): boolean {
  return p.length > 3 && Math.hypot(p[0].x - p[p.length - 1].x, p[0].y - p[p.length - 1].y) < 1e-6;
}

function finishPath(p: Polyline, s: TraceSettings): Polyline {
  const sm = isClosed(p) ? smoothClosed(p, s.smooth) : smoothOpen(p, s.smooth * 2);
  return simplifyPath(sm, Math.max(0.05, s.simplify));
}

/* ---------- contour (marching squares with interpolation) ---------- */

function contoursFromField(field: Float32Array, w: number, h: number): Polyline[] {
  const OUT = -1;
  const val = (x: number, y: number) =>
    x < 0 || y < 0 || x >= w || y >= h ? OUT : field[y * w + x];
  const cols = w + 2;
  const hId = (x: number, y: number) => (((y + 1) * cols + (x + 1)) << 1) | 0;
  const vId = (x: number, y: number) => ((((y + 1) * cols + (x + 1)) << 1) | 1) >>> 0;

  const adj = new Map<number, number[]>();
  const coord = new Map<number, Point>();

  const link = (a: number, b: number) => {
    (adj.get(a) ?? adj.set(a, []).get(a)!).push(b);
    (adj.get(b) ?? adj.set(b, []).get(b)!).push(a);
  };

  for (let y = -1; y < h; y++) {
    for (let x = -1; x < w; x++) {
      const vtl = val(x, y);
      const vtr = val(x + 1, y);
      const vbr = val(x + 1, y + 1);
      const vbl = val(x, y + 1);
      const code = (vtl > 0 ? 8 : 0) | (vtr > 0 ? 4 : 0) | (vbr > 0 ? 2 : 0) | (vbl > 0 ? 1 : 0);
      if (code === 0 || code === 15) continue;

      const top = hId(x, y);
      const bottom = hId(x, y + 1);
      const left = vId(x, y);
      const right = vId(x + 1, y);
      if (!coord.has(top)) coord.set(top, { x: x + vtl / (vtl - vtr), y });
      if (!coord.has(bottom)) coord.set(bottom, { x: x + vbl / (vbl - vbr), y: y + 1 });
      if (!coord.has(left)) coord.set(left, { x, y: y + vtl / (vtl - vbl) });
      if (!coord.has(right)) coord.set(right, { x: x + 1, y: y + vtr / (vtr - vbr) });

      switch (code) {
        case 1:
        case 14:
          link(left, bottom);
          break;
        case 2:
        case 13:
          link(bottom, right);
          break;
        case 3:
        case 12:
          link(left, right);
          break;
        case 4:
        case 11:
          link(top, right);
          break;
        case 6:
        case 9:
          link(top, bottom);
          break;
        case 7:
        case 8:
          link(left, top);
          break;
        case 5: {
          const center = (vtl + vtr + vbr + vbl) / 4 > 0;
          if (center) {
            link(top, right);
            link(left, bottom);
          } else {
            link(left, top);
            link(bottom, right);
          }
          break;
        }
        case 10: {
          const center = (vtl + vtr + vbr + vbl) / 4 > 0;
          if (center) {
            link(left, top);
            link(bottom, right);
          } else {
            link(top, right);
            link(left, bottom);
          }
          break;
        }
      }
    }
  }

  const visited = new Set<number>();
  const loops: Polyline[] = [];
  for (const start of adj.keys()) {
    if (visited.has(start)) continue;
    const poly: Polyline = [];
    let prev = -1;
    let cur = start;
    while (!visited.has(cur)) {
      visited.add(cur);
      poly.push(coord.get(cur)!);
      const next = adj.get(cur)!.find((n) => n !== prev && !visited.has(n));
      if (next === undefined) break;
      prev = cur;
      cur = next;
    }
    if (poly.length >= 3) {
      poly.push({ ...poly[0] });
      loops.push(poly);
    }
  }
  return loops;
}

function traceContours(field: Float32Array, w: number, h: number, s: TraceSettings): Polyline[] {
  return contoursFromField(field, w, h)
    .map((loop) => finishPath(loop, s))
    .filter((loop) => loop.length >= 3 && polyLength(loop) >= s.minLength);
}

/* ---------- distance transform ---------- */

const INF = 1e20;

function edt1d(
  f: Float32Array,
  n: number,
  d: Float32Array,
  v: Int32Array,
  z: Float32Array,
) {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  const cross = (q: number, p: number) => (f[q] + q * q - (f[p] + p * p)) / (2 * q - 2 * p);
  for (let q = 1; q < n; q++) {
    let s = cross(q, v[k]);
    while (s <= z[k]) {
      k--;
      s = cross(q, v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    d[q] = dq * dq + f[v[k]];
  }
}

/** Euclidean distance (px) from every pixel to the nearest pixel where `target` is 1. */
function distanceTo(target: Uint8Array, w: number, h: number): Float32Array {
  const grid = new Float32Array(w * h);
  for (let i = 0; i < grid.length; i++) grid[i] = target[i] ? 0 : INF;
  const n = Math.max(w, h);
  const f = new Float32Array(n);
  const d = new Float32Array(n);
  const v = new Int32Array(n);
  const z = new Float32Array(n + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
    edt1d(f, h, d, v, z);
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = grid[y * w + x];
    edt1d(f, w, d, v, z);
    for (let x = 0; x < w; x++) grid[y * w + x] = d[x];
  }
  for (let i = 0; i < grid.length; i++) grid[i] = Math.sqrt(grid[i]);
  return grid;
}

/* ---------- skeleton (Zhang-Suen on a padded mask) ---------- */

function padMask(field: Float32Array, w: number, h: number): Uint8Array {
  const W = w + 2;
  const out = new Uint8Array(W * (h + 2));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) if (field[y * w + x] > 0) out[(y + 1) * W + x + 1] = 1;
  }
  return out;
}

function thin(mask: Uint8Array, W: number, H: number): Uint8Array {
  const img = Uint8Array.from(mask);
  const nb = [-W, -W + 1, 1, W + 1, W, W - 1, -1, -W - 1];
  const stamp = new Int32Array(img.length);
  let tick = 0;
  let frontier: number[] = [];
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (!img[i]) continue;
      for (let k = 0; k < 8; k++) {
        if (!img[i + nb[k]]) {
          frontier.push(i);
          break;
        }
      }
    }
  }

  for (;;) {
    let changed = false;
    for (let step = 0; step < 2; step++) {
      const del: number[] = [];
      for (const i of frontier) {
        if (!img[i]) continue;
        const p2 = img[i - W];
        const p3 = img[i - W + 1];
        const p4 = img[i + 1];
        const p5 = img[i + W + 1];
        const p6 = img[i + W];
        const p7 = img[i + W - 1];
        const p8 = img[i - 1];
        const p9 = img[i - W - 1];
        const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
        if (B < 2 || B > 6) continue;
        const A =
          (!p2 && p3 ? 1 : 0) +
          (!p3 && p4 ? 1 : 0) +
          (!p4 && p5 ? 1 : 0) +
          (!p5 && p6 ? 1 : 0) +
          (!p6 && p7 ? 1 : 0) +
          (!p7 && p8 ? 1 : 0) +
          (!p8 && p9 ? 1 : 0) +
          (!p9 && p2 ? 1 : 0);
        if (A !== 1) continue;
        if (step === 0) {
          if (p2 * p4 * p6 !== 0 || p4 * p6 * p8 !== 0) continue;
        } else if (p2 * p4 * p8 !== 0 || p2 * p6 * p8 !== 0) continue;
        del.push(i);
      }
      if (del.length) changed = true;
      for (const i of del) img[i] = 0;
      tick++;
      const next: number[] = [];
      for (const i of frontier) {
        if (img[i] && stamp[i] !== tick) {
          stamp[i] = tick;
          next.push(i);
        }
      }
      for (const i of del) {
        for (let k = 0; k < 8; k++) {
          const j = i + nb[k];
          if (img[j] && stamp[j] !== tick) {
            stamp[j] = tick;
            next.push(j);
          }
        }
      }
      frontier = next;
    }
    if (!changed) break;
  }

  // Remove L-shaped staircase corners so junction detection stays clean.
  const dirs = [
    [0, -1],
    [1, -1],
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
  ];
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (!img[i]) continue;
      const n: number[] = [];
      for (let k = 0; k < 8; k++) if (img[i + nb[k]]) n.push(k);
      if (n.length === 2) {
        const da = dirs[n[0]];
        const db = dirs[n[1]];
        if (Math.max(Math.abs(da[0] - db[0]), Math.abs(da[1] - db[1])) <= 1) img[i] = 0;
      }
    }
  }
  return img;
}

function skeletonPaths(skel: Uint8Array, W: number, H: number, s: TraceSettings): Polyline[] {
  const nb = [-W, -W + 1, 1, W + 1, W, W - 1, -1, -W - 1];
  const degree = new Uint8Array(skel.length);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (!skel[i]) continue;
      let t = 0;
      let n = 0;
      for (let k = 0; k < 8; k++) {
        const on = skel[i + nb[k]];
        if (on) n++;
        if (on && !skel[i + nb[(k + 7) & 7]]) t++;
      }
      degree[i] = n === 0 ? 0 : t === 0 ? 2 : t;
    }
  }
  const pt = (i: number): Point => ({ x: (i % W) - 1, y: Math.floor(i / W) - 1 });
  const visited = new Uint8Array(skel.length);
  const results: Array<{ path: Polyline; a: number; b: number }> = [];

  const neighbors = (i: number) => {
    const out: number[] = [];
    for (let k = 0; k < 8; k++) if (skel[i + nb[k]]) out.push(i + nb[k]);
    return out;
  };

  const touches = (a: number, b: number) =>
    b >= 0 && Math.abs((a % W) - (b % W)) <= 1 && Math.abs(Math.floor(a / W) - Math.floor(b / W)) <= 1;

  const pickNext = (cur: number, prev: number): number | undefined => {
    const c = neighbors(cur).filter((n) => n !== prev && !visited[n]);
    if (!c.length) return undefined;
    return c.find((n) => degree[n] !== 2) ?? c.find((n) => !touches(n, prev)) ?? c[0];
  };

  for (let i = 0; i < skel.length; i++) {
    if (!skel[i] || degree[i] === 2) continue;
    for (const m of neighbors(i)) {
      if (degree[m] !== 2 || visited[m]) continue;
      const path: Polyline = [pt(i)];
      let prev = i;
      let cur = m;
      while (degree[cur] === 2 && !visited[cur]) {
        visited[cur] = 1;
        path.push(pt(cur));
        const next = pickNext(cur, prev);
        if (next === undefined) break;
        prev = cur;
        cur = next;
      }
      if (degree[cur] !== 2) path.push(pt(cur));
      results.push({ path, a: degree[i], b: degree[cur] });
    }
  }

  for (let i = 0; i < skel.length; i++) {
    if (!skel[i] || degree[i] !== 2 || visited[i]) continue;
    const path: Polyline = [];
    let prev = -1;
    let cur = i;
    while (!visited[cur]) {
      visited[cur] = 1;
      path.push(pt(cur));
      const next = pickNext(cur, prev);
      if (next === undefined) break;
      prev = cur;
      cur = next;
    }
    if (path.length >= 3) {
      path.push({ ...path[0] });
      results.push({ path, a: 2, b: 2 });
    }
  }

  const spur = Math.max(0, s.spur);
  const out: Polyline[] = [];
  for (const r of results) {
    const len = polyLength(r.path);
    const isSpur = (r.a === 1 && r.b >= 3) || (r.b === 1 && r.a >= 3);
    if (isSpur && len < spur) continue;
    if (len < s.minLength) continue;
    out.push(finishPath(r.path, s));
  }
  return out.filter((p) => p.length >= 2);
}

/* ---------- hatching ---------- */

function scanLines(
  w: number,
  h: number,
  spacing: number,
  angleDeg: number,
  on: (x: number, y: number) => boolean,
  minRun = 1,
): Polyline[] {
  const out: Polyline[] = [];
  const diag = Math.hypot(w, h);
  const cx = w / 2;
  const cy = h / 2;
  const a = (angleDeg * Math.PI) / 180;
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const nx = -dy;
  const ny = dx;
  const step = 0.5;
  const sp = Math.max(0.8, spacing);
  for (let o = -diag / 2 + sp / 2; o < diag / 2; o += sp) {
    let start: Point | null = null;
    let end: Point | null = null;
    let gap = 0;
    const flush = () => {
      if (start && end && Math.hypot(end.x - start.x, end.y - start.y) >= minRun) out.push([start, end]);
      start = null;
      end = null;
      gap = 0;
    };
    for (let t = -diag / 2; t <= diag / 2; t += step) {
      const x = cx + nx * o + dx * t;
      const y = cy + ny * o + dy * t;
      if (on(x, y)) {
        if (!start) start = { x, y };
        end = { x, y };
        gap = 0;
      } else if (start) {
        gap += step;
        if (gap > 1.5) flush();
      }
    }
    flush();
  }
  return out;
}

function traceTonalHatch(img: GrayImage, s: TraceSettings): Polyline[] {
  const { width: w, height: h } = img;
  const gain = Math.max(0.2, s.contrast / 100);
  const g0 = new Float32Array(w * h);
  for (let i = 0; i < g0.length; i++) {
    g0[i] = Math.min(255, Math.max(0, (img.data[i] - 128) * gain + 128));
  }
  const gray = blurGray(g0, w, h, Math.max(0.8, s.blur));
  const darkness = new Float32Array(w * h);
  for (let i = 0; i < darkness.length; i++) {
    const d = 1 - gray[i] / 255;
    darkness[i] = s.invert ? 1 - d : d;
  }
  const sample = (x: number, y: number) => {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (xi < 0 || yi < 0 || xi >= w || yi >= h) return 0;
    return darkness[yi * w + xi];
  };
  const levels = Math.max(1, Math.min(4, Math.round(s.hatchLevels)));
  const angles = [0, 90, 45, 135];
  const out: Polyline[] = [];
  for (let level = 0; level < levels; level++) {
    const cut = (level + 1) / (levels + 1);
    out.push(
      ...scanLines(w, h, s.hatchSpacing, s.hatchAngle + angles[level], (x, y) => sample(x, y) > cut),
    );
  }
  return out;
}

/* ---------- main modes ---------- */

function traceHybrid(field: Float32Array, w: number, h: number, s: TraceSettings): Polyline[] {
  const W = w + 2;
  const H = h + 2;
  const mask = padMask(field, w, h);
  const bg = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) bg[i] = mask[i] ? 0 : 1;
  const inner = distanceTo(bg, W, H);
  const r = Math.max(1.5, s.thickMin / 2);

  const core = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) core[i] = mask[i] && inner[i] >= r ? 1 : 0;
  const hasCore = core.some((v) => v === 1);

  const thick = new Uint8Array(mask.length);
  const thinMask = new Uint8Array(mask.length);
  if (hasCore) {
    const toCore = distanceTo(core, W, H);
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue;
      if (toCore[i] <= r) thick[i] = 1;
      else if (toCore[i] > r + 1.5) thinMask[i] = 1;
    }
  } else {
    thinMask.set(mask);
  }

  const out: Polyline[] = [];

  if (hasCore) {
    const tf = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) tf[y * w + x] = thick[(y + 1) * W + x + 1] ? 1 : -1;
    }
    const smoothField = boxBlur(tf, w, h, 1);
    out.push(
      ...contoursFromField(smoothField, w, h)
        .map((loop) => finishPath(loop, s))
        .filter((loop) => loop.length >= 3 && polyLength(loop) >= s.minLength),
    );
    out.push(
      ...scanLines(
        w,
        h,
        s.fillSpacing,
        s.hatchAngle,
        (x, y) => {
          const xi = Math.round(x);
          const yi = Math.round(y);
          if (xi < 0 || yi < 0 || xi >= w || yi >= h) return false;
          return thick[(yi + 1) * W + xi + 1] === 1;
        },
        1.5,
      ),
    );
  }

  const skel = thin(thinMask, W, H);
  out.push(...skeletonPaths(skel, W, H, s));
  return out;
}

/** Output is in mm, image Y-down (use flipY on the object), longest side = TRACE_BASE_MM. */
export function tracePathsCore(img: GrayImage, partial: Partial<TraceSettings>): Polyline[] {
  const s = mergeTraceSettings(partial);
  const { width: w, height: h } = img;
  let raw: Polyline[];
  if (s.mode === "hatch") {
    raw = traceTonalHatch(img, s);
  } else {
    const field = buildField(img, s);
    labelRemove(field, w, h, s.despeckle, true);
    labelRemove(field, w, h, s.despeckle, false);
    if (s.mode === "contour") raw = traceContours(field, w, h, s);
    else if (s.mode === "centerline") {
      const mask = padMask(field, w, h);
      raw = skeletonPaths(thin(mask, w + 2, h + 2), w + 2, h + 2, s);
    } else raw = traceHybrid(field, w, h, s);
  }
  const k = TRACE_BASE_MM / Math.max(w, h);
  return raw.map((path) => path.map((p) => ({ x: (p.x + 0.5) * k, y: (p.y + 0.5) * k })));
}
