import type { Point, Polyline, TraceSettings } from "./types";

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Downsamples darkness onto a fast working grid (max 220 px) for O(grid) Lloyd
 * Voronoi relaxation with spatial-hash acceleration.
 */
function buildDarknessGrid(
  gray: Float32Array,
  w: number,
  h: number,
  clipLum: number,
  invert: boolean,
): { gw: number; gh: number; weight: Float32Array } {
  const maxGrid = 220;
  const scale = Math.min(1, maxGrid / Math.max(w, h));
  const gw = Math.max(16, Math.round(w * scale));
  const gh = Math.max(16, Math.round(h * scale));
  const weight = new Float32Array(gw * gh);
  const rx = w / gw;
  const ry = h / gh;

  for (let y = 0; y < gh; y++) {
    const sy = Math.min(h - 1, Math.floor((y + 0.5) * ry)) * w;
    const row = y * gw;
    for (let x = 0; x < gw; x++) {
      const sx = Math.min(w - 1, Math.floor((x + 0.5) * rx));
      const raw = gray[sy + sx];
      const v = invert ? 255 - raw : raw;
      if (v >= clipLum) {
        weight[row + x] = 0;
      } else {
        const d = 1 - v / Math.max(1, clipLum);
        weight[row + x] = Math.pow(Math.max(0, d), 1.35);
      }
    }
  }
  return { gw, gh, weight };
}

/** Weighted importance sampling of initial stipple sites from the darkness grid. */
function sampleInitialSites(
  gw: number,
  gh: number,
  weight: Float32Array,
  count: number,
  rng: () => number,
): { xs: Float32Array; ys: Float32Array } | null {
  const n = gw * gh;
  const cdf = new Float64Array(n);
  let total = 0;
  for (let i = 0; i < n; i++) {
    total += weight[i];
    cdf[i] = total;
  }
  if (total <= 1e-6) return null;

  const xs = new Float32Array(count);
  const ys = new Float32Array(count);
  for (let k = 0; k < count; k++) {
    const target = rng() * total;
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (cdf[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    xs[k] = (lo % gw) + rng();
    ys[k] = Math.floor(lo / gw) + rng();
  }
  return { xs, ys };
}

/**
 * Performs discrete weighted Lloyd relaxation (centroidal Voronoi stippling)
 * using a spatial hash grid for fast nearest-site lookup.
 */
function lloydRelax(
  xs: Float32Array,
  ys: Float32Array,
  gw: number,
  gh: number,
  weight: Float32Array,
  steps: number,
): void {
  const count = xs.length;
  if (steps <= 0 || count < 2) return;

  const cellSize = Math.max(3, Math.sqrt((gw * gh) / count) * 1.4);
  const cols = Math.max(1, Math.ceil(gw / cellSize));
  const rows = Math.max(1, Math.ceil(gh / cellSize));
  const numCells = cols * rows;

  const cellCounts = new Int32Array(numCells);
  const cellOffsets = new Int32Array(numCells + 1);
  const cellCursor = new Int32Array(numCells);
  const cellSites = new Int32Array(count);

  const sumX = new Float64Array(count);
  const sumY = new Float64Array(count);
  const sumW = new Float64Array(count);

  for (let iter = 0; iter < steps; iter++) {
    cellCounts.fill(0);
    for (let i = 0; i < count; i++) {
      const cx = Math.max(0, Math.min(cols - 1, Math.floor(xs[i] / cellSize)));
      const cy = Math.max(0, Math.min(rows - 1, Math.floor(ys[i] / cellSize)));
      cellCounts[cy * cols + cx]++;
    }
    let acc = 0;
    for (let c = 0; c < numCells; c++) {
      cellOffsets[c] = acc;
      cellCursor[c] = acc;
      acc += cellCounts[c];
    }
    cellOffsets[numCells] = acc;
    for (let i = 0; i < count; i++) {
      const cx = Math.max(0, Math.min(cols - 1, Math.floor(xs[i] / cellSize)));
      const cy = Math.max(0, Math.min(rows - 1, Math.floor(ys[i] / cellSize)));
      const c = cy * cols + cx;
      cellSites[cellCursor[c]++] = i;
    }

    sumX.fill(0);
    sumY.fill(0);
    sumW.fill(0);

    for (let y = 0; y < gh; y++) {
      const rowOff = y * gw;
      const cy = Math.max(0, Math.min(rows - 1, Math.floor((y + 0.5) / cellSize)));
      for (let x = 0; x < gw; x++) {
        const wgt = weight[rowOff + x];
        if (wgt <= 0.005) continue;
        const px = x + 0.5;
        const py = y + 0.5;
        const cx = Math.max(0, Math.min(cols - 1, Math.floor(px / cellSize)));

        let best = -1;
        let bestD2 = Infinity;

        // Expand ring radius in spatial grid until at least one site is found
        const maxRad = Math.max(cols, rows);
        for (let rad = 1; rad <= maxRad; rad++) {
          const x0 = Math.max(0, cx - rad);
          const x1 = Math.min(cols - 1, cx + rad);
          const y0 = Math.max(0, cy - rad);
          const y1 = Math.min(rows - 1, cy + rad);
          for (let gy = y0; gy <= y1; gy++) {
            const gRow = gy * cols;
            for (let gx = x0; gx <= x1; gx++) {
              const cell = gRow + gx;
              const start = cellOffsets[cell];
              const end = cellOffsets[cell + 1];
              for (let s = start; s < end; s++) {
                const idx = cellSites[s];
                const dx = xs[idx] - px;
                const dy = ys[idx] - py;
                const d2 = dx * dx + dy * dy;
                if (d2 < bestD2) {
                  bestD2 = d2;
                  best = idx;
                }
              }
            }
          }
          if (best !== -1) break;
        }

        if (best !== -1) {
          sumX[best] += px * wgt;
          sumY[best] += py * wgt;
          sumW[best] += wgt;
        }
      }
    }

    for (let i = 0; i < count; i++) {
      if (sumW[i] > 1e-6) {
        xs[i] = Math.max(0.5, Math.min(gw - 0.5, sumX[i] / sumW[i]));
        ys[i] = Math.max(0.5, Math.min(gh - 0.5, sumY[i] / sumW[i]));
      }
    }
  }
}

/** Builds a fast nearest-neighbor + 2-opt uncrossed TSP tour through `(xs, ys)`. */
export function buildTspTour(xs: Float32Array, ys: Float32Array): Int32Array {
  const n = xs.length;
  const tour = new Int32Array(n);
  if (n === 0) return tour;
  if (n === 1) {
    tour[0] = 0;
    return tour;
  }

  // Start at top-leftmost point
  let start = 0;
  let bestScore = xs[0] + ys[0];
  for (let i = 1; i < n; i++) {
    const score = xs[i] + ys[i];
    if (score < bestScore) {
      bestScore = score;
      start = i;
    }
  }

  const visited = new Uint8Array(n);
  tour[0] = start;
  visited[start] = 1;

  for (let step = 1; step < n; step++) {
    const prev = tour[step - 1];
    const px = xs[prev];
    const py = ys[prev];
    let best = -1;
    let bestD2 = Infinity;
    for (let j = 0; j < n; j++) {
      if (visited[j]) continue;
      const dx = xs[j] - px;
      const dy = ys[j] - py;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = j;
      }
    }
    tour[step] = best;
    visited[best] = 1;
  }

  // Fast 2-opt uncrossing passes (time- and pass-bounded so worker stays responsive)
  const startTime = typeof performance !== "undefined" ? performance.now() : Date.now();
  const budgetMs = 180;
  const maxPasses = 30;
  for (let pass = 0; pass < maxPasses; pass++) {
    let improved = false;
    for (let i = 0; i < n - 2; i++) {
      const a = tour[i];
      const b = tour[i + 1];
      const ax = xs[a];
      const ay = ys[a];
      const bx = xs[b];
      const by = ys[b];
      const dAB = Math.hypot(bx - ax, by - ay);
      for (let j = i + 2; j < n - 1; j++) {
        const c = tour[j];
        const d = tour[j + 1];
        const cx = xs[c];
        const cy = ys[c];
        const dx = xs[d];
        const dy = ys[d];
        const dAC = Math.hypot(cx - ax, cy - ay);
        if (dAC >= dAB + Math.hypot(dx - cx, dy - cy)) continue;
        const dBD = Math.hypot(dx - bx, dy - by);
        const dCD = Math.hypot(dx - cx, dy - cy);
        if (dAC + dBD + 1e-4 < dAB + dCD) {
          // Reverse tour[i+1 .. j]
          let l = i + 1;
          let r = j;
          while (l < r) {
            const tmp = tour[l];
            tour[l] = tour[r];
            tour[r] = tmp;
            l++;
            r--;
          }
          improved = true;
          break;
        }
      }
    }
    if (!improved) break;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (now - startTime > budgetMs) break;
  }

  return tour;
}

/**
 * Generates Voronoi stippling points via weighted Lloyd relaxation, then either
 * links them into a single continuous TSP Art path (zero Z-hops) or emits
 * individual stipple dots scaled by local darkness.
 */
export function traceStippleTsp(
  gray: Float32Array,
  w: number,
  h: number,
  s: TraceSettings,
): Polyline[] {
  if (w < 4 || h < 4) return [];
  const count = Math.max(100, Math.min(4000, Math.round(s.stippleCount ?? 1000)));
  const relaxSteps = Math.max(0, Math.min(12, Math.round(s.relaxSteps ?? 5)));
  const connect = s.tspConnect !== false;
  const clipLum = (Math.max(50, Math.min(100, s.highlightClip ?? 92)) / 100) * 255;
  const invert = Boolean(s.invert);

  const { gw, gh, weight } = buildDarknessGrid(gray, w, h, clipLum, invert);
  const rng = mulberry32(0x51a7f319 ^ (count * 2654435761));
  const sites = sampleInitialSites(gw, gh, weight, count, rng);
  if (!sites) return [];

  lloydRelax(sites.xs, sites.ys, gw, gh, weight, relaxSteps);

  const sx = w / gw;
  const sy = h / gh;

  if (connect) {
    const tour = buildTspTour(sites.xs, sites.ys);
    const poly: Point[] = [];
    for (let i = 0; i < tour.length; i++) {
      const idx = tour[i];
      poly.push({ x: sites.xs[idx] * sx, y: sites.ys[idx] * sy });
    }
    return poly.length >= 2 ? [poly] : [];
  }

  // Stipple dots mode: tiny diamonds/circles sized by local darkness
  const dots: Polyline[] = [];
  const baseRadius = Math.max(0.4, Math.min(w, h) / 480);
  for (let i = 0; i < count; i++) {
    const gx = Math.max(0, Math.min(gw - 1, Math.floor(sites.xs[i])));
    const gy = Math.max(0, Math.min(gh - 1, Math.floor(sites.ys[i])));
    const wgt = weight[gy * gw + gx];
    if (wgt <= 0.01) continue;
    const cx = sites.xs[i] * sx;
    const cy = sites.ys[i] * sy;
    const r = baseRadius * (0.45 + 0.9 * Math.sqrt(wgt));
    dots.push([
      { x: cx + r, y: cy },
      { x: cx, y: cy + r },
      { x: cx - r, y: cy },
      { x: cx, y: cy - r },
      { x: cx + r, y: cy },
    ]);
  }
  return dots;
}
