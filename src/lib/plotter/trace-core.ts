import {
  traceColorMatchLayers,
  traceCmykLayers,
  type ColorImage,
  type TracePalettePen,
} from "./color-separation";
import { simplifyPath } from "./geometry";
import { traceFlowField, traceSpiralPortrait, traceSquiggleLines } from "./trace-artistic";
import { traceStippleTsp } from "./trace-stipple-tsp";
import type { Point, Polyline, TraceSettings } from "./types";

export type { ColorImage, TracePalettePen };

export type GrayImage = {
  width: number;
  height: number;
  /** 0 (black) .. 255 (white). */
  data: Uint8Array;
};

export type TraceLayerKey = string;

export type TraceLayer = {
  key: TraceLayerKey;
  label: string;
  defaultColor: string;
  /** Optional existing pen id (set by color-match mode). */
  penId?: string;
  paths: Polyline[];
};

export type TraceExtraContext = {
  colorImage?: ColorImage;
  palette?: TracePalettePen[];
};

export type ImageCategory = "illustration" | "ink" | "logo" | "pencil" | "photo";

export const DEFAULT_TRACE_SETTINGS: TraceSettings = {
  mode: "illustration",
  threshold: 115,
  autoThreshold: true,
  adaptive: false,
  invert: false,
  blur: 0.4,
  sharpen: 0.5,
  contrast: 105,
  despeckle: 5,
  smooth: 1,
  cornerAngle: 125,
  simplify: 0.45,
  minLength: 4,
  spur: 4,
  thickMin: 8,
  fillSpacing: 4,
  hatchSpacing: 5.5,
  hatchAngle: 45,
  hatchLevels: 3,
  edgeDetail: 58,
  darkFill: true,
  midtoneShading: true,
  midtoneThreshold: 205,
  midtoneSpacing: 7,
  includeOutlines: true,
  highlightClip: 86,
  spiralSpacing: 6,
  squiggleLines: 60,
  waveAmplitude: 0.75,
  waveFrequency: 1.6,
  squiggleConnect: true,
  stippleCount: 1000,
  relaxSteps: 5,
  tspConnect: true,
  colorSpacing: 4.5,
  colorThreshold: 0.14,
  colorGcr: 0.75,
  topoLevels: 6,
  flowSpacing: 5,
};

/** Traced output is scaled so the longest image side is this many mm. */
export const TRACE_BASE_MM = 100;

/**
 * Reference longest dimension (px) for spacing settings. Images larger than this
 * scale spacing proportionally so hatch/fill density stays consistent in mm on
 * the 100 mm base sheet (avoiding merged solid blobs on 1400–1600 px imports).
 */
const SPACING_REF_DIM = 600;

function resolveSpacingPx(spacing: number, w: number, h: number): number {
  const scale = Math.max(1, Math.max(w, h) / SPACING_REF_DIM);
  return Math.max(1.5, spacing * scale);
}

export function mergeTraceSettings(s: Partial<TraceSettings>): TraceSettings {
  return { ...DEFAULT_TRACE_SETTINGS, ...s };
}

/* ---------- preprocessing (Gaussian, unsharp mask, paper white normalization) ---------- */

function gaussianBlur(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  if (sigma <= 0.15) return Float32Array.from(src);
  const r = Math.max(1, Math.min(12, Math.ceil(sigma * 2.5)));
  const kernel = new Float32Array(2 * r + 1);
  const inv2s2 = 1 / (2 * sigma * sigma);
  let sumK = 0;
  for (let k = -r; k <= r; k++) {
    const v = Math.exp(-k * k * inv2s2);
    kernel[k + r] = v;
    sumK += v;
  }
  for (let k = 0; k < kernel.length; k++) kernel[k] /= sumK;

  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) {
        const xx = x + k < 0 ? 0 : x + k >= w ? w - 1 : x + k;
        acc += src[row + xx] * kernel[k + r];
      }
      tmp[row + x] = acc;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) {
        const yy = y + k < 0 ? 0 : y + k >= h ? h - 1 : y + k;
        acc += tmp[yy * w + x] * kernel[k + r];
      }
      out[y * w + x] = acc;
    }
  }
  return out;
}

let lastPrepCache: {
  data: Uint8Array;
  w: number;
  h: number;
  invert: boolean;
  contrast: number;
  sharpen: number;
  blur: number;
  out: Float32Array;
} | null = null;

/**
 * Remaps cream/off-white paper backgrounds cleanly to 255, applies contrast,
 * optional unsharp sharpening, and separable Gaussian denoising.
 * Cached by input buffer identity + preprocessing parameters so adjusting
 * threshold, edgeDetail, fillSpacing, or smoothing skips convolutions.
 */
function prepareGray(img: GrayImage, s: TraceSettings): Float32Array {
  const { width: w, height: h, data } = img;
  const sharpen = Math.max(0, Math.min(2.5, s.sharpen ?? 0));
  if (
    lastPrepCache &&
    lastPrepCache.data === data &&
    lastPrepCache.w === w &&
    lastPrepCache.h === h &&
    lastPrepCache.invert === s.invert &&
    lastPrepCache.contrast === s.contrast &&
    lastPrepCache.sharpen === sharpen &&
    lastPrepCache.blur === s.blur
  ) {
    return lastPrepCache.out;
  }

  const n = w * h;
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) hist[data[i]]++;

  // Detect bright paper white-point (90th percentile) when image has a light paper background
  let acc = 0;
  let p90 = 255;
  const target90 = n * 0.9;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= target90) {
      p90 = v;
      break;
    }
  }
  const normScale = !s.invert && p90 >= 180 && p90 < 252 ? 255 / p90 : 1;
  const gain = Math.max(0.2, s.contrast / 100);
  const g0 = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const base = Math.min(255, data[i] * normScale);
    const val = (base - 128) * gain + 128;
    g0[i] = val < 0 ? 0 : val > 255 ? 255 : val;
  }

  let cur = g0;
  if (sharpen > 0.02) {
    const low = gaussianBlur(g0, w, h, 1.2);
    const sharp = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = g0[i] + sharpen * (g0[i] - low[i]);
      sharp[i] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
    cur = sharp;
  }
  const out = s.blur > 0.15 ? gaussianBlur(cur, w, h, s.blur) : cur;
  lastPrepCache = {
    data,
    w,
    h,
    invert: s.invert,
    contrast: s.contrast,
    sharpen,
    blur: s.blur,
    out,
  };
  return out;
}

function otsuThreshold(gray: Float32Array): number {
  const hist = new Float64Array(256);
  for (let i = 0; i < gray.length; i++) {
    hist[Math.min(255, Math.max(0, Math.round(gray[i])))]++;
  }
  const total = gray.length;
  let sumAll = 0;
  for (let t = 0; t < 256; t++) sumAll += t * hist[t];
  let sumB = 0;
  let wB = 0;
  let best = -1;
  let bestFirst = 128;
  let bestLast = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best + 1e-6) {
      best = between;
      bestFirst = t;
      bestLast = t;
    } else if (Math.abs(between - best) <= 1e-6) {
      bestLast = t;
    }
  }
  return (bestFirst + bestLast) * 0.5;
}

/**
 * Finds a dark-ink threshold that stays below grey midtones on 3-tone illustrations
 * (cream paper + midtone shading + dark ink).
 */
function smartDarkInkThreshold(gray: Float32Array): number {
  const otsu = otsuThreshold(gray);
  let darkCount = 0;
  let midCount = 0;
  const n = gray.length;
  for (let i = 0; i < n; i++) {
    const v = gray[i];
    if (v <= 90) darkCount++;
    else if (v >= 105 && v <= 215) midCount++;
  }
  // When both strong black ink and substantial midtones exist, keep ink threshold below midtones
  if (darkCount / n >= 0.015 && midCount / n >= 0.04) {
    return Math.min(otsu, 112);
  }
  return Math.min(otsu, 155);
}

/** Positive field values mean "ink". Unit is gray levels. */
function buildField(
  gray: Float32Array,
  w: number,
  h: number,
  s: TraceSettings,
  overrideGlobalT?: number,
): Float32Array {
  const globalT =
    overrideGlobalT !== undefined
      ? overrideGlobalT
      : s.autoThreshold
        ? otsuThreshold(gray)
        : s.threshold;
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

/* ---------- geometry & corner-preserving smoothing ---------- */

function polyLength(p: Polyline): number {
  let len = 0;
  for (let i = 1; i < p.length; i++) {
    len += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
  }
  return len;
}

function isClosed(p: Polyline): boolean {
  return (
    p.length > 3 &&
    Math.hypot(p[0].x - p[p.length - 1].x, p[0].y - p[p.length - 1].y) < 1e-6
  );
}

/**
 * Corner-preserving smoothing: locks vertices whose interior angle is sharper than
 * `cornerAngleDeg` (so hair tips, eyes, and geometric corners stay crisp) while
 * gently smoothing smooth curves.
 */
function smoothCornerSafe(
  poly: Polyline,
  passes: number,
  cornerAngleDeg: number,
): Polyline {
  if (passes <= 0 || poly.length < 4) return poly;
  const closed = isClosed(poly);
  let pts = closed ? poly.slice(0, -1) : poly.slice();
  const n = pts.length;
  if (n < 4) return poly;

  const cosThresh = Math.cos((Math.max(40, Math.min(175, cornerAngleDeg)) * Math.PI) / 180);
  const pinned = new Uint8Array(n);
  if (!closed) {
    pinned[0] = 1;
    pinned[n - 1] = 1;
  }
  const span = Math.min(2, Math.floor((n - 1) / 2));
  for (let i = 0; i < n; i++) {
    if (pinned[i]) continue;
    const prevIdx = closed ? (i - span + n) % n : Math.max(0, i - span);
    const nextIdx = closed ? (i + span) % n : Math.min(n - 1, i + span);
    const ax = pts[prevIdx].x - pts[i].x;
    const ay = pts[prevIdx].y - pts[i].y;
    const bx = pts[nextIdx].x - pts[i].x;
    const by = pts[nextIdx].y - pts[i].y;
    const la = Math.hypot(ax, ay);
    const lb = Math.hypot(bx, by);
    if (la > 1e-5 && lb > 1e-5) {
      const cosA = (ax * bx + ay * by) / (la * lb);
      // Interior angle < cornerAngleDeg <=> cos(angle) > cos(cornerAngleDeg)
      if (cosA > cosThresh) pinned[i] = 1;
    }
  }

  // Taubin-style shrink-free smoothing: forward lambda = +0.42, backward mu = -0.35
  for (let k = 0; k < passes; k++) {
    const step = (src: Polyline, wgt: number) =>
      src.map((p, i) => {
        if (pinned[i]) return p;
        const a = src[(i - 1 + n) % n];
        const b = src[(i + 1) % n];
        const avgX = (a.x + b.x) * 0.5;
        const avgY = (a.y + b.y) * 0.5;
        return {
          x: p.x + wgt * (avgX - p.x),
          y: p.y + wgt * (avgY - p.y),
        };
      });
    pts = step(pts, 0.45);
    pts = step(pts, -0.32);
  }
  return closed ? [...pts, { ...pts[0] }] : pts;
}

function finishPath(p: Polyline, s: TraceSettings): Polyline {
  const passes = isClosed(p) ? s.smooth : Math.min(6, Math.round(s.smooth * 1.5));
  const sm = smoothCornerSafe(p, passes, s.cornerAngle ?? 125);
  return simplifyPath(sm, Math.max(0.05, s.simplify));
}

/* ---------- contour (marching squares with sub-pixel interpolation) ---------- */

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
      const code =
        (vtl > 0 ? 8 : 0) | (vtr > 0 ? 4 : 0) | (vbr > 0 ? 2 : 0) | (vbl > 0 ? 1 : 0);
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

function traceContours(
  field: Float32Array,
  w: number,
  h: number,
  s: TraceSettings,
): Polyline[] {
  return contoursFromField(field, w, h)
    .map((loop) => finishPath(loop, s))
    .filter((loop) => loop.length >= 3 && polyLength(loop) >= s.minLength);
}


function traceTopographic(
  gray: Float32Array,
  w: number,
  h: number,
  s: TraceSettings,
): Polyline[] {
  const n = w * h;
  const invert = Boolean(s.invert);
  let lo = 255;
  let hi = 0;
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = invert ? 255 - gray[i] : gray[i];
    lum[i] = v;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (hi - lo < 10) return [];

  const levels = Math.max(3, Math.min(16, Math.round(s.topoLevels ?? 6)));
  const field = new Float32Array(n);
  const out: Polyline[] = [];
  const minCover = Math.max(8, Math.round(n * 0.004));

  for (let li = 1; li <= levels; li++) {
    const iso = lo + ((hi - lo) * li) / (levels + 1);
    let inside = 0;
    for (let i = 0; i < n; i++) {
      const f = iso - lum[i];
      field[i] = f;
      if (f > 0) inside++;
    }
    if (inside < minCover || n - inside < minCover) continue;
    const loops = contoursFromField(field, w, h)
      .map((loop) => finishPath(loop, s))
      .filter((loop) => loop.length >= 3 && polyLength(loop) >= s.minLength);
    out.push(...loops);
  }
  return out;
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
  const cross = (q: number, p: number) =>
    (f[q] + q * q - (f[p] + p * p)) / (2 * q - 2 * p);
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

/* ---------- skeleton (Zhang-Suen + collinear junction chaining) ---------- */

function padMask(field: Float32Array, w: number, h: number): Uint8Array {
  const W = w + 2;
  const out = new Uint8Array(W * (h + 2));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (field[y * w + x] > 0) out[(y + 1) * W + x + 1] = 1;
    }
  }
  return out;
}

function removeLStaircases(img: Uint8Array, W: number, H: number): Uint8Array {
  const nb = [-W, -W + 1, 1, W + 1, W, W - 1, -1, -W - 1];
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

function thin(mask: Uint8Array, W: number, H: number): Uint8Array {
  const img = Uint8Array.from(mask);
  const total = img.length;
  const nb0 = -W;
  const nb1 = -W + 1;
  const nb2 = 1;
  const nb3 = W + 1;
  const nb4 = W;
  const nb5 = W - 1;
  const nb6 = -1;
  const nb7 = -W - 1;
  const stamp = new Int32Array(total);
  let tick = 0;

  let fgCount = 0;
  for (let y = 1; y < H - 1; y++) {
    const row = y * W;
    for (let x = 1; x < W - 1; x++) {
      if (img[row + x]) fgCount++;
    }
  }
  if (fgCount === 0) return img;

  let frontier = new Int32Array(fgCount);
  let nextBuf = new Int32Array(fgCount);
  const delBuf = new Int32Array(fgCount);
  let frontierLen = 0;

  for (let y = 1; y < H - 1; y++) {
    const row = y * W;
    for (let x = 1; x < W - 1; x++) {
      const i = row + x;
      if (!img[i]) continue;
      if (
        !img[i + nb0] ||
        !img[i + nb1] ||
        !img[i + nb2] ||
        !img[i + nb3] ||
        !img[i + nb4] ||
        !img[i + nb5] ||
        !img[i + nb6] ||
        !img[i + nb7]
      ) {
        frontier[frontierLen++] = i;
      }
    }
  }

  for (;;) {
    let changed = false;
    for (let step = 0; step < 2; step++) {
      let delLen = 0;
      for (let fi = 0; fi < frontierLen; fi++) {
        const i = frontier[fi];
        if (!img[i]) continue;
        const p2 = img[i + nb0];
        const p3 = img[i + nb1];
        const p4 = img[i + nb2];
        const p5 = img[i + nb3];
        const p6 = img[i + nb4];
        const p7 = img[i + nb5];
        const p8 = img[i + nb6];
        const p9 = img[i + nb7];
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
        delBuf[delLen++] = i;
      }
      if (delLen > 0) {
        changed = true;
        for (let di = 0; di < delLen; di++) img[delBuf[di]] = 0;
      }
      tick++;
      let nextLen = 0;
      for (let fi = 0; fi < frontierLen; fi++) {
        const i = frontier[fi];
        if (img[i] && stamp[i] !== tick) {
          stamp[i] = tick;
          nextBuf[nextLen++] = i;
        }
      }
      for (let di = 0; di < delLen; di++) {
        const i = delBuf[di];
        let j = i + nb0;
        if (img[j] && stamp[j] !== tick) { stamp[j] = tick; nextBuf[nextLen++] = j; }
        j = i + nb1;
        if (img[j] && stamp[j] !== tick) { stamp[j] = tick; nextBuf[nextLen++] = j; }
        j = i + nb2;
        if (img[j] && stamp[j] !== tick) { stamp[j] = tick; nextBuf[nextLen++] = j; }
        j = i + nb3;
        if (img[j] && stamp[j] !== tick) { stamp[j] = tick; nextBuf[nextLen++] = j; }
        j = i + nb4;
        if (img[j] && stamp[j] !== tick) { stamp[j] = tick; nextBuf[nextLen++] = j; }
        j = i + nb5;
        if (img[j] && stamp[j] !== tick) { stamp[j] = tick; nextBuf[nextLen++] = j; }
        j = i + nb6;
        if (img[j] && stamp[j] !== tick) { stamp[j] = tick; nextBuf[nextLen++] = j; }
        j = i + nb7;
        if (img[j] && stamp[j] !== tick) { stamp[j] = tick; nextBuf[nextLen++] = j; }
      }
      const tmp = frontier;
      frontier = nextBuf;
      nextBuf = tmp;
      frontierLen = nextLen;
    }
    if (!changed) break;
  }

  return removeLStaircases(img, W, H);
}

type SegRecord = {
  pts: Polyline;
  startNode: number;
  endNode: number;
  degA: number;
  degB: number;
  alive: boolean;
};

/** Unit tangent pointing AWAY from the chosen endpoint of `pts`. */
function endTangent(pts: Polyline, atEnd: boolean): Point {
  const n = pts.length;
  const k = Math.min(5, n - 1);
  const p0 = atEnd ? pts[n - 1] : pts[0];
  const p1 = atEnd ? pts[n - 1 - k] : pts[k];
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

/**
 * Joins open segments across skeleton junctions when two branches are nearly
 * collinear (turning angle < 55 deg), dramatically reducing stroke fragmentation.
 */
function chainCollinearJunctions(segs: SegRecord[]): SegRecord[] {
  const byNode = new Map<number, Array<{ idx: number; atEnd: boolean }>>();
  const addRef = (node: number, idx: number, atEnd: boolean) => {
    let list = byNode.get(node);
    if (!list) {
      list = [];
      byNode.set(node, list);
    }
    list.push({ idx, atEnd });
  };

  for (let i = 0; i < segs.length; i++) {
    if (!segs[i].alive) continue;
    if (segs[i].startNode === segs[i].endNode) continue;
    if (segs[i].degA >= 3) addRef(segs[i].startNode, i, false);
    if (segs[i].degB >= 3) addRef(segs[i].endNode, i, true);
  }

  const maxTurnCos = -Math.cos((55 * Math.PI) / 180); // dot(tA, tB) < -0.573

  for (const [, refs] of byNode) {
    if (refs.length < 2) continue;
    // Build candidate pairs sorted by best straightness (most negative dot product)
    const pairs: Array<{ a: number; b: number; dot: number }> = [];
    for (let i = 0; i < refs.length; i++) {
      const ra = refs[i];
      if (!segs[ra.idx].alive) continue;
      const ta = endTangent(segs[ra.idx].pts, ra.atEnd);
      for (let j = i + 1; j < refs.length; j++) {
        const rb = refs[j];
        if (!segs[rb.idx].alive || ra.idx === rb.idx) continue;
        const tb = endTangent(segs[rb.idx].pts, rb.atEnd);
        const dot = ta.x * tb.x + ta.y * tb.y;
        if (dot <= maxTurnCos) pairs.push({ a: i, b: j, dot });
      }
    }
    pairs.sort((p, q) => p.dot - q.dot);
    const usedRef = new Uint8Array(refs.length);
    for (const pr of pairs) {
      if (usedRef[pr.a] || usedRef[pr.b]) continue;
      const ra = refs[pr.a];
      const rb = refs[pr.b];
      const sa = segs[ra.idx];
      const sb = segs[rb.idx];
      if (!sa.alive || !sb.alive || ra.idx === rb.idx) continue;

      // Orient sa so the shared junction is at its END, and sb so it is at its START
      const ptsA = ra.atEnd ? sa.pts : sa.pts.slice().reverse();
      const ptsB = rb.atEnd ? sb.pts.slice().reverse() : sb.pts;
      const newStartNode = ra.atEnd ? sa.startNode : sa.endNode;
      const newStartDeg = ra.atEnd ? sa.degA : sa.degB;
      const newEndNode = rb.atEnd ? sb.startNode : sb.endNode;
      const newEndDeg = rb.atEnd ? sb.degA : sb.degB;

      sa.pts = [...ptsA, ...ptsB.slice(1)];
      sa.startNode = newStartNode;
      sa.degA = newStartDeg;
      sa.endNode = newEndNode;
      sa.degB = newEndDeg;
      sb.alive = false;

      // Rebind remaining node references pointing to sb -> sa
      const updateNodeList = (nodeId: number, fromIdx: number, toIdx: number, toAtEnd: boolean) => {
        const list = byNode.get(nodeId);
        if (!list) return;
        for (const item of list) {
          if (item.idx === fromIdx) {
            item.idx = toIdx;
            item.atEnd = toAtEnd;
          }
        }
      };
      // If sa was reversed, update its other end's reference atEnd flag
      if (!ra.atEnd) {
        const list = byNode.get(newStartNode);
        if (list) {
          for (const item of list) {
            if (item.idx === ra.idx) item.atEnd = false;
          }
        }
      }
      updateNodeList(newEndNode, rb.idx, ra.idx, true);

      usedRef[pr.a] = 1;
      usedRef[pr.b] = 1;
    }
  }

  return segs.filter((s) => s.alive);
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
  const rawSegs: SegRecord[] = [];
  const seenDirect = new Set<string>();

  const neighbors = (i: number) => {
    const out: number[] = [];
    for (let k = 0; k < 8; k++) if (skel[i + nb[k]]) out.push(i + nb[k]);
    return out;
  };

  const touches = (a: number, b: number) =>
    b >= 0 &&
    Math.abs((a % W) - (b % W)) <= 1 &&
    Math.abs(Math.floor(a / W) - Math.floor(b / W)) <= 1;

  const pickNext = (cur: number, prev: number): number | undefined => {
    const c = neighbors(cur).filter((n) => n !== prev && !visited[n]);
    if (!c.length) return undefined;
    return c.find((n) => degree[n] !== 2) ?? c.find((n) => !touches(n, prev)) ?? c[0];
  };

  for (let i = 0; i < skel.length; i++) {
    if (!skel[i] || degree[i] === 2) continue;
    for (const m of neighbors(i)) {
      if (degree[m] !== 2) {
        // Direct junction-to-junction or 2-px segment
        const key = i < m ? `${i}:${m}` : `${m}:${i}`;
        if (!seenDirect.has(key)) {
          seenDirect.add(key);
          rawSegs.push({
            pts: [pt(i), pt(m)],
            startNode: i,
            endNode: m,
            degA: degree[i],
            degB: degree[m],
            alive: true,
          });
        }
        continue;
      }
      if (visited[m]) continue;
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
      rawSegs.push({
        pts: path,
        startNode: i,
        endNode: cur,
        degA: degree[i],
        degB: degree[cur],
        alive: true,
      });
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
      rawSegs.push({
        pts: path,
        startNode: i,
        endNode: i,
        degA: 2,
        degB: 2,
        alive: true,
      });
    }
  }

  // Prune ONLY dead-end spurs BEFORE collinear chaining so real strokes join cleanly
  const spur = Math.max(0, s.spur);
  for (const r of rawSegs) {
    const isSpur = (r.degA === 1 && r.degB >= 3) || (r.degB === 1 && r.degA >= 3);
    if (isSpur && polyLength(r.pts) < spur) r.alive = false;
  }

  const chained = chainCollinearJunctions(rawSegs);

  const out: Polyline[] = [];
  for (const r of chained) {
    const len = polyLength(r.pts);
    // Keep short interior bridges that connect junctions; apply full minLength to isolated noise
    const connected = r.degA >= 3 || r.degB >= 3;
    const thresholdLen = connected ? Math.min(s.minLength * 0.35, 2.2) : s.minLength;
    if (len < thresholdLen) continue;
    const finished = finishPath(r.pts, s);
    if (finished.length >= 2) out.push(finished);
  }
  return out;
}

/* ---------- Canny edge detector (Sobel + NMS + dual hysteresis) ---------- */

function sobelGradients(gray: Float32Array, w: number, h: number) {
  const n = w * h;
  const mag = new Float32Array(n);
  const dir = new Uint8Array(n); // 0:0deg, 1:45deg, 2:90deg, 3:135deg
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const i = row + x;
      const tl = gray[i - w - 1];
      const tc = gray[i - w];
      const tr = gray[i - w + 1];
      const ml = gray[i - 1];
      const mr = gray[i + 1];
      const bl = gray[i + w - 1];
      const bc = gray[i + w];
      const br = gray[i + w + 1];
      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const m = Math.hypot(gx, gy) * 0.25;
      mag[i] = m;
      if (m > 0.5) {
        let a = (Math.atan2(gy, gx) * 180) / Math.PI;
        if (a < 0) a += 180;
        if (a < 22.5 || a >= 157.5) dir[i] = 0;
        else if (a < 67.5) dir[i] = 1;
        else if (a < 112.5) dir[i] = 2;
        else dir[i] = 3;
      }
    }
  }
  return { mag, dir };
}

function cannyEdgeMask(
  gray: Float32Array,
  w: number,
  h: number,
  detail: number,
  excludeMask?: Uint8Array,
): Uint8Array {
  const W = w + 2;
  const H = h + 2;
  const { mag, dir } = sobelGradients(gray, w, h);

  // Non-maximum suppression
  const nms = new Float32Array(w * h);
  let maxMag = 0;
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const i = row + x;
      const m = mag[i];
      if (m < 4) continue;
      let a = 0;
      let b = 0;
      const d = dir[i];
      if (d === 0) {
        a = mag[i - 1];
        b = mag[i + 1];
      } else if (d === 1) {
        // +x right, +y down: 45deg gradient points along (+1,+1) / (-1,-1)
        a = mag[i - w - 1];
        b = mag[i + w + 1];
      } else if (d === 2) {
        a = mag[i - w];
        b = mag[i + w];
      } else {
        // 135deg gradient points along (-1,+1) / (+1,-1)
        a = mag[i - w + 1];
        b = mag[i + w - 1];
      }
      if (m >= a && m >= b) {
        nms[i] = m;
        if (m > maxMag) maxMag = m;
      }
    }
  }

  const out = new Uint8Array(W * H);
  if (maxMag < 8) return out;

  // Map edgeDetail (0..100) cleanly to dual thresholds (higher detail => lower threshold)
  const sensitivity = Math.max(0, Math.min(100, detail)) / 100;
  const high = Math.max(12, Math.min(maxMag * 0.7, 54 - sensitivity * 38));
  const low = high * 0.42;

  const state = new Uint8Array(w * h); // 2 = strong, 1 = weak
  const queue: number[] = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (excludeMask && excludeMask[(y + 1) * W + x + 1]) continue;
      const m = nms[i];
      if (m >= high) {
        state[i] = 2;
        queue.push(i);
      } else if (m >= low) {
        state[i] = 1;
      }
    }
  }

  // Hysteresis BFS
  let head = 0;
  const dx = [-1, 0, 1, -1, 1, -1, 0, 1];
  const dy = [-1, -1, -1, 0, 0, 1, 1, 1];
  while (head < queue.length) {
    const cur = queue[head++];
    const cx = cur % w;
    const cy = (cur - cx) / w;
    for (let k = 0; k < 8; k++) {
      const nx = cx + dx[k];
      const ny = cy + dy[k];
      if (nx <= 0 || ny <= 0 || nx >= w - 1 || ny >= h - 1) continue;
      const ni = ny * w + nx;
      if (state[ni] === 1) {
        state[ni] = 2;
        queue.push(ni);
      }
    }
  }

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (state[y * w + x] === 2) out[(y + 1) * W + x + 1] = 1;
    }
  }
  return thin(out, W, H);
}

/* ---------- connected zigzag hatching ---------- */

function scanLinesZigzag(
  w: number,
  h: number,
  spacing: number,
  angleDeg: number,
  on: (x: number, y: number) => boolean,
  minRun = 1.5,
): Polyline[] {
  const diag = Math.hypot(w, h);
  const cx = w / 2;
  const cy = h / 2;
  const a = (angleDeg * Math.PI) / 180;
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const nx = -dy;
  const ny = dx;
  const step = 0.6;
  const sp = Math.max(1, spacing);

  const rows: Array<Array<[Point, Point]>> = [];
  for (let o = -diag / 2 + sp / 2; o < diag / 2; o += sp) {
    const segs: Array<[Point, Point]> = [];
    let start: Point | null = null;
    let end: Point | null = null;
    let gap = 0;
    const flush = () => {
      if (start && end && Math.hypot(end.x - start.x, end.y - start.y) >= minRun) {
        segs.push([start, end]);
      }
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
        if (gap > 1.4) flush();
      }
    }
    flush();
    rows.push(segs);
  }

  // Greedily link runs on consecutive rows into continuous zigzag paths when the
  // connector bridge stays inside the shaded region (cutting pen lifts dramatically).
  const maxBridge = Math.max(sp * 2.2, 4.5);
  const finished: Polyline[] = [];
  let active: Polyline[] = [];

  for (const segs of rows) {
    const nextActive: Polyline[] = [];
    const usedPrev = new Uint8Array(active.length);

    for (const [p0, p1] of segs) {
      let bestPrev = -1;
      let bestDist = maxBridge;
      let flip = false;

      for (let j = 0; j < active.length; j++) {
        if (usedPrev[j]) continue;
        const tail = active[j][active[j].length - 1];
        const d0 = Math.hypot(tail.x - p0.x, tail.y - p0.y);
        const d1 = Math.hypot(tail.x - p1.x, tail.y - p1.y);
        if (d0 < bestDist && on((tail.x + p0.x) * 0.5, (tail.y + p0.y) * 0.5)) {
          bestDist = d0;
          bestPrev = j;
          flip = false;
        }
        if (d1 < bestDist && on((tail.x + p1.x) * 0.5, (tail.y + p1.y) * 0.5)) {
          bestDist = d1;
          bestPrev = j;
          flip = true;
        }
      }

      if (bestPrev >= 0) {
        usedPrev[bestPrev] = 1;
        const chain = active[bestPrev];
        if (flip) {
          chain.push(p1, p0);
        } else {
          chain.push(p0, p1);
        }
        nextActive.push(chain);
      } else {
        nextActive.push([p0, p1]);
      }
    }

    for (let j = 0; j < active.length; j++) {
      if (!usedPrev[j]) finished.push(active[j]);
    }
    active = nextActive;
  }

  finished.push(...active);
  return finished;
}

/* ---------- layered mode implementations ---------- */

function traceTonalHatchLayers(gray: Float32Array, w: number, h: number, s: TraceSettings): TraceLayer[] {
  const clipLum = (Math.max(50, Math.min(100, s.highlightClip ?? 86)) / 100) * 255;
  const darkness = new Float32Array(w * h);
  for (let i = 0; i < darkness.length; i++) {
    const v = s.invert ? 255 - gray[i] : gray[i];
    if (v >= clipLum) {
      darkness[i] = 0;
    } else {
      darkness[i] = 1 - v / Math.max(1, clipLum);
    }
  }
  const sample = (x: number, y: number) => {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (xi < 0 || yi < 0 || xi >= w || yi >= h) return 0;
    return darkness[yi * w + xi];
  };

  const layers: TraceLayer[] = [];

  if (s.includeOutlines !== false) {
    const edgeMask = cannyEdgeMask(gray, w, h, Math.max(25, (s.edgeDetail ?? 50) - 8));
    const outlines = skeletonPaths(edgeMask, w + 2, h + 2, {
      ...s,
      minLength: Math.max(s.minLength, 5),
    });
    if (outlines.length) {
      layers.push({
        key: "outlines",
        label: "Outlines",
        defaultColor: "#111111",
        paths: outlines,
      });
    }
  }

  const levels = Math.max(1, Math.min(4, Math.round(s.hatchLevels)));
  const angles = [0, 90, 45, 135];
  const hatchSp = resolveSpacingPx(s.hatchSpacing, w, h);
  const hatchMinRun = Math.max(2, (hatchSp / Math.max(1, s.hatchSpacing)) * 1.8);
  const midPaths: Polyline[] = [];
  const darkPaths: Polyline[] = [];
  for (let level = 0; level < levels; level++) {
    const cut = (level + 1) / (levels + 1);
    const lines = scanLinesZigzag(
      w,
      h,
      hatchSp,
      s.hatchAngle + angles[level],
      (x, y) => sample(x, y) > cut,
      hatchMinRun,
    );
    if (level < Math.ceil(levels / 2)) midPaths.push(...lines);
    else darkPaths.push(...lines);
  }
  if (darkPaths.length) {
    layers.push({
      key: "darkFill",
      label: "Dark shading",
      defaultColor: "#262626",
      paths: darkPaths,
    });
  }
  if (midPaths.length) {
    layers.push({
      key: "midtone",
      label: "Midtone shading",
      defaultColor: "#525252",
      paths: midPaths,
    });
  }
  return layers;
}

function traceHybridLayers(
  field: Float32Array,
  w: number,
  h: number,
  s: TraceSettings,
  includeFill = true,
): { outlines: Polyline[]; darkFill: Polyline[]; inkMask: Uint8Array } {
  const W = w + 2;
  const H = h + 2;
  const mask = padMask(field, w, h);
  const bg = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) bg[i] = mask[i] ? 0 : 1;
  const inner = distanceTo(bg, W, H);
  const r = Math.max(1.5, s.thickMin / 2);

  const core = new Uint8Array(mask.length);
  let hasCore = false;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] && inner[i] >= r) {
      core[i] = 1;
      hasCore = true;
    }
  }

  const thick = new Uint8Array(mask.length);
  const thinMask = new Uint8Array(mask.length);
  let toCore: Float32Array | null = null;
  if (hasCore) {
    toCore = distanceTo(core, W, H);
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue;
      if (toCore[i] <= r) thick[i] = 1;
      // Overlap thin strokes by 1px into the thick boundary so strokes never disconnect!
      if (toCore[i] >= Math.max(0, r - 1)) thinMask[i] = 1;
    }
  } else {
    thinMask.set(mask);
  }

  const outlines: Polyline[] = [];
  const darkFill: Polyline[] = [];

  if (hasCore) {
    const tf = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) tf[y * w + x] = thick[(y + 1) * W + x + 1] ? 1 : -1;
    }
    const smoothField = gaussianBlur(tf, w, h, 0.8);
    outlines.push(
      ...contoursFromField(smoothField, w, h)
        .map((loop) => finishPath(loop, s))
        .filter((loop) => loop.length >= 3 && polyLength(loop) >= s.minLength),
    );
    if (includeFill) {
      const fillSp = resolveSpacingPx(s.fillSpacing, w, h);
      const fillMinRun = Math.max(1.5, (fillSp / Math.max(1, s.fillSpacing)) * 1.5);
      darkFill.push(
        ...scanLinesZigzag(
          w,
          h,
          fillSp,
          s.hatchAngle,
          (x, y) => {
            const xi = Math.round(x);
            const yi = Math.round(y);
            if (xi < 0 || yi < 0 || xi >= w || yi >= h) return false;
            return thick[(yi + 1) * W + xi + 1] === 1;
          },
          fillMinRun,
        ),
      );
    }
  }

  const skel = thin(thinMask, W, H);
  // Suppress skeleton pixels that sit strictly inside the thick core (keep only thin strokes)
  if (toCore) {
    for (let i = 0; i < skel.length; i++) {
      if (skel[i] && toCore[i] < r - 0.8) skel[i] = 0;
    }
  }
  outlines.push(...skeletonPaths(skel, W, H, s));
  return { outlines, darkFill, inkMask: mask };
}

function traceIllustrationLayers(
  gray: Float32Array,
  w: number,
  h: number,
  s: TraceSettings,
): TraceLayer[] {
  const W = w + 2;
  const H = h + 2;
  const darkT = s.autoThreshold ? smartDarkInkThreshold(gray) : s.threshold;
  const field = buildField(gray, w, h, s, darkT);
  labelRemove(field, w, h, s.despeckle, true);
  labelRemove(field, w, h, Math.max(2, Math.round(s.despeckle * 0.7)), false);

  const { outlines, darkFill, inkMask } = traceHybridLayers(
    field,
    w,
    h,
    s,
    s.darkFill !== false,
  );

  const edgeDetail = s.edgeDetail ?? 58;
  const wantEdges = edgeDetail > 5;
  const wantMidtone = s.midtoneShading !== false;
  // Compute distance transform to ink once and share between Canny exclusion and midtone masking
  const distInk = wantEdges || wantMidtone ? distanceTo(inkMask, W, H) : null;

  // Add subtle interior Canny edges OUTSIDE dark ink (catches delicate grey/colored lines
  // like hair boundaries, mouth, nose, and clothing folds without double-tracing ink)
  if (wantEdges && distInk) {
    const exclude = new Uint8Array(W * H);
    for (let i = 0; i < exclude.length; i++) {
      if (distInk[i] <= 2.4) exclude[i] = 1;
    }
    const extraEdges = cannyEdgeMask(gray, w, h, edgeDetail, exclude);
    const edgePaths = skeletonPaths(extraEdges, W, H, {
      ...s,
      minLength: Math.max(s.minLength, 4),
    });
    outlines.push(...edgePaths);
  }

  const layers: TraceLayer[] = [];
  if (outlines.length) {
    layers.push({
      key: "outlines",
      label: "Outlines",
      defaultColor: "#111111",
      paths: outlines,
    });
  }
  if (s.darkFill !== false && darkFill.length) {
    layers.push({
      key: "darkFill",
      label: "Dark fill",
      defaultColor: "#1e293b",
      paths: darkFill,
    });
  }

  // Optional midtone shading band (grey/colored hair, shadows) strictly below paper white
  if (wantMidtone && distInk) {
    const midHigh = Math.max(darkT + 18, Math.min(235, s.midtoneThreshold ?? 205));
    const midField = new Float32Array(w * h);
    for (let i = 0; i < midField.length; i++) {
      const v = s.invert ? 255 - gray[i] : gray[i];
      midField[i] = v > darkT + 8 && v <= midHigh ? 1 : -1;
    }
    labelRemove(midField, w, h, Math.max(18, s.despeckle * 4), true);
    const midAngle = (s.hatchAngle + 90) % 180;
    const midBase = Math.max(2, s.midtoneSpacing ?? 7);
    const midSpacing = resolveSpacingPx(midBase, w, h);
    const midMinRun = Math.max(2.5, (midSpacing / midBase) * 2.5);
    const midPaths = scanLinesZigzag(
      w,
      h,
      midSpacing,
      midAngle,
      (x, y) => {
        const xi = Math.round(x);
        const yi = Math.round(y);
        if (xi < 0 || yi < 0 || xi >= w || yi >= h) return false;
        return midField[yi * w + xi] > 0 && distInk[(yi + 1) * W + xi + 1] > 1.5;
      },
      midMinRun,
    );
    if (midPaths.length) {
      layers.push({
        key: "midtone",
        label: "Midtone shading",
        defaultColor: "#64748b",
        paths: midPaths,
      });
    }
  }

  return layers;
}

/* ---------- smart image auto-detection ---------- */

/**
 * Classifies an imported raster image in < 15 ms so the app automatically picks
 * the clearest vectorization preset (anime/illustration, logo, ink, pencil, or photo).
 */
export function classifyImage(img: GrayImage): ImageCategory {
  const { width: w, height: h, data } = img;
  const n = w * h;
  if (n < 16) return "illustration";

  // Subsample large images for instant classification
  const stride = Math.max(1, Math.floor(Math.max(w, h) / 360));
  const sw = Math.max(2, Math.floor(w / stride));
  const sh = Math.max(2, Math.floor(h / stride));
  const small = new Float32Array(sw * sh);
  const hist = new Uint32Array(256);

  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const v = data[y * stride * w + x * stride];
      small[y * sw + x] = v;
      hist[v]++;
    }
  }

  const total = sw * sh;
  let acc = 0;
  let p90 = 255;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= total * 0.9) {
      p90 = v;
      break;
    }
  }
  const scale = p90 >= 180 && p90 < 252 ? 255 / p90 : 1;

  let paperCount = 0;
  let darkCount = 0;
  let midCount = 0;
  for (let i = 0; i < total; i++) {
    const v = Math.min(255, small[i] * scale);
    small[i] = v;
    if (v >= 230) paperCount++;
    else if (v <= 95) darkCount++;
    else if (v >= 105 && v <= 215) midCount++;
  }

  const { mag } = sobelGradients(small, sw, sh);
  let edgeCount = 0;
  for (let i = 0; i < total; i++) {
    if (mag[i] >= 35) edgeCount++;
  }

  const paperFrac = paperCount / total;
  const darkFrac = darkCount / total;
  const midFrac = midCount / total;
  const edgeFrac = edgeCount / total;

  // Continuous-tone photograph: little pure paper white and lots of midtones
  if (paperFrac < 0.25 && midFrac > 0.32) return "photo";

  // Faint pencil sketch on bright paper: almost no pure black ink, soft grey strokes
  if (paperFrac >= 0.55 && darkFrac < 0.025 && midFrac >= 0.02) return "pencil";

  // Cel-shaded anime / manga / multi-tone illustration: bright paper + black ink + midtone shading
  if (paperFrac >= 0.22 && darkFrac >= 0.025 && midFrac >= 0.035) return "illustration";

  // High-contrast flat logo vs fine ink line art
  if (paperFrac >= 0.3 && darkFrac >= 0.06 && midFrac < 0.04) {
    const edgeToDark = edgeFrac / Math.max(0.001, darkFrac);
    return edgeToDark < 0.5 ? "logo" : "ink";
  }

  return midFrac > 0.2 ? "photo" : "illustration";
}

/* ---------- public entrypoints ---------- */

function scalePathsToMm(raw: Polyline[], w: number, h: number): Polyline[] {
  const k = TRACE_BASE_MM / Math.max(w, h);
  return raw.map((path) =>
    path.map((p) => ({ x: (p.x + 0.5) * k, y: (p.y + 0.5) * k })),
  );
}

function fallbackColorFromGray(img: GrayImage): ColorImage {
  const data = new Uint8ClampedArray(img.width * img.height * 3);
  for (let i = 0; i < img.data.length; i++) {
    const v = img.data[i];
    data[i * 3] = v;
    data[i * 3 + 1] = v;
    data[i * 3 + 2] = v;
  }
  return { width: img.width, height: img.height, data };
}

/**
 * Traces an image into semantic pen layers (e.g., Outlines, Dark fill, Midtone shading,
 * CMYK channels, or matched active pens).
 * Used both for single-object tracing (concatenated) and 1-click multi-pen layer splitting.
 */
export function traceLayeredCore(
  img: GrayImage,
  partial: Partial<TraceSettings>,
  extra?: TraceExtraContext,
): TraceLayer[] {
  const s = mergeTraceSettings(partial);
  const { width: w, height: h } = img;
  let layers: TraceLayer[] = [];

  if (s.mode === "cmyk" || s.mode === "color-match") {
    const color = extra?.colorImage ?? fallbackColorFromGray(img);
    const sp = resolveSpacingPx(s.colorSpacing ?? 4.5, w, h);
    if (s.mode === "cmyk") {
      layers = traceCmykLayers(color, w, h, sp, s, scanLinesZigzag);
    } else {
      layers = traceColorMatchLayers(
        color,
        extra?.palette ?? [],
        w,
        h,
        sp,
        s,
        scanLinesZigzag,
      );
    }
  } else {
    const gray = prepareGray(img, s);
    if (s.mode === "spiral") {
      const sp = resolveSpacingPx(s.spiralSpacing ?? 6, w, h);
      const paths = traceSpiralPortrait(gray, w, h, sp, s);
      if (paths.length) {
        layers = [{ key: "outlines", label: "Spiral portrait", defaultColor: "#111111", paths }];
      }
    } else if (s.mode === "squiggle") {
      const paths = traceSquiggleLines(gray, w, h, s);
      if (paths.length) {
        layers = [{ key: "outlines", label: "Squiggle", defaultColor: "#111111", paths }];
      }
    } else if (s.mode === "stipple-tsp") {
      const paths = traceStippleTsp(gray, w, h, s);
      if (paths.length) {
        layers = [{ key: "outlines", label: "Stipple TSP", defaultColor: "#111111", paths }];
      }
    } else if (s.mode === "topographic") {
      const paths = traceTopographic(gray, w, h, s);
      if (paths.length) {
        layers = [{ key: "outlines", label: "Topographic contours", defaultColor: "#111111", paths }];
      }
    } else if (s.mode === "flow-field") {
      const sp = resolveSpacingPx(s.flowSpacing ?? 5, w, h);
      const paths = traceFlowField(gray, w, h, sp, s);
      if (paths.length) {
        layers = [{ key: "outlines", label: "Flow field", defaultColor: "#111111", paths }];
      }
    } else if (s.mode === "illustration") {
      layers = traceIllustrationLayers(gray, w, h, s);
    } else if (s.mode === "edges") {
      const edgeMask = cannyEdgeMask(gray, w, h, s.edgeDetail ?? 62);
      const paths = skeletonPaths(edgeMask, w + 2, h + 2, s);
      if (paths.length) {
        layers = [{ key: "outlines", label: "Outlines", defaultColor: "#111111", paths }];
      }
    } else if (s.mode === "hatch") {
      layers = traceTonalHatchLayers(gray, w, h, s);
    } else {
      const field = buildField(gray, w, h, s);
      labelRemove(field, w, h, s.despeckle, true);
      labelRemove(field, w, h, s.despeckle, false);
      if (s.mode === "contour") {
        const paths = traceContours(field, w, h, s);
        if (paths.length) {
          layers = [{ key: "outlines", label: "Outlines", defaultColor: "#111111", paths }];
        }
      } else if (s.mode === "centerline") {
        const mask = padMask(field, w, h);
        const paths = skeletonPaths(thin(mask, w + 2, h + 2), w + 2, h + 2, s);
        if (paths.length) {
          layers = [{ key: "outlines", label: "Outlines", defaultColor: "#111111", paths }];
        }
      } else {
        const { outlines, darkFill } = traceHybridLayers(field, w, h, s, true);
        if (outlines.length) {
          layers.push({ key: "outlines", label: "Outlines", defaultColor: "#111111", paths: outlines });
        }
        if (darkFill.length) {
          layers.push({ key: "darkFill", label: "Dark fill", defaultColor: "#1e293b", paths: darkFill });
        }
      }
    }
  }

  return layers
    .map((layer) => ({ ...layer, paths: scalePathsToMm(layer.paths, w, h) }))
    .filter((layer) => layer.paths.length > 0);
}

/** Output is in mm, image Y-down (use flipY on the object), longest side = TRACE_BASE_MM. */
export function tracePathsCore(
  img: GrayImage,
  partial: Partial<TraceSettings>,
  extra?: TraceExtraContext,
): Polyline[] {
  return traceLayeredCore(img, partial, extra).flatMap((l) => l.paths);
}
