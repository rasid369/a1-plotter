import type { Point, Polyline } from "./types";

const JOIN_TOLERANCE_MM = 0.05;

/** Where the nozzle sits after the A1 start G-code (G1 X35 Y35). */
export const PLOT_START: Point = { x: 35, y: 35 };

function d2(a: Point, b: Point): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

export type FlatPaths = {
  /** x0, y0, x1, y1, ... of every path, back to back. */
  coords: Float64Array;
  /** Start index (in points) of every path, plus a final total. */
  offsets: Int32Array;
};

export function flattenPaths(paths: Polyline[]): FlatPaths {
  let total = 0;
  for (const p of paths) total += p.length;
  const coords = new Float64Array(total * 2);
  const offsets = new Int32Array(paths.length + 1);
  let k = 0;
  for (let i = 0; i < paths.length; i++) {
    offsets[i] = k;
    for (const pt of paths[i]) {
      coords[k * 2] = pt.x;
      coords[k * 2 + 1] = pt.y;
      k++;
    }
  }
  offsets[paths.length] = k;
  return { coords, offsets };
}

/**
 * Greedy nearest-neighbour order that may reverse paths, using a uniform grid over the
 * path end points so large jobs stay close to linear time. Entry `k` of the result is
 * `pathIndex * 2 + (reversed ? 1 : 0)`.
 */
export function nearestOrder(flat: FlatPaths, start: Point = PLOT_START): Int32Array {
  const { coords, offsets } = flat;
  const n = offsets.length - 1;
  const order = new Int32Array(n);
  if (n === 0) return order;

  // End point e: path = e >> 1, e & 1 = 0 for the first point, 1 for the last.
  const ex = new Float64Array(n * 2);
  const ey = new Float64Array(n * 2);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    const a = offsets[i] * 2;
    const b = (offsets[i + 1] - 1) * 2;
    ex[i * 2] = coords[a];
    ey[i * 2] = coords[a + 1];
    ex[i * 2 + 1] = coords[b];
    ey[i * 2 + 1] = coords[b + 1];
  }
  for (let e = 0; e < n * 2; e++) {
    if (ex[e] < minX) minX = ex[e];
    if (ex[e] > maxX) maxX = ex[e];
    if (ey[e] < minY) minY = ey[e];
    if (ey[e] > maxY) maxY = ey[e];
  }
  const w = Math.max(1e-6, maxX - minX);
  const h = Math.max(1e-6, maxY - minY);
  const cs = Math.max(0.5, Math.sqrt((w * h) / Math.max(1, n)) * 1.5, Math.max(w, h) / 512);
  const gw = Math.floor(w / cs) + 1;
  const gh = Math.floor(h / cs) + 1;

  const cells: number[][] = new Array(gw * gh);
  const cellOf = (x: number, y: number) => {
    const cx = Math.min(gw - 1, Math.max(0, Math.floor((x - minX) / cs)));
    const cy = Math.min(gh - 1, Math.max(0, Math.floor((y - minY) / cs)));
    return { cx, cy };
  };
  for (let e = 0; e < n * 2; e++) {
    const { cx, cy } = cellOf(ex[e], ey[e]);
    const idx = cy * gw + cx;
    (cells[idx] ??= []).push(e);
  }

  const used = new Uint8Array(n);
  let cx = 0;
  let cy = 0;
  let px = start.x;
  let py = start.y;
  const maxRing = Math.max(gw, gh);

  for (let step = 0; step < n; step++) {
    ({ cx, cy } = cellOf(px, py));
    let best = -1;
    let bestD = Infinity;

    const scan = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= gw || y >= gh) return;
      const cell = cells[y * gw + x];
      if (!cell) return;
      for (let i = 0; i < cell.length; i++) {
        const e = cell[i];
        if (used[e >> 1]) {
          cell[i] = cell[cell.length - 1];
          cell.pop();
          i--;
          continue;
        }
        const dx = ex[e] - px;
        const dy = ey[e] - py;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = e;
        }
      }
    };

    for (let r = 0; r <= maxRing; r++) {
      if (r === 0) scan(cx, cy);
      else {
        for (let x = cx - r; x <= cx + r; x++) {
          scan(x, cy - r);
          scan(x, cy + r);
        }
        for (let y = cy - r + 1; y <= cy + r - 1; y++) {
          scan(cx - r, y);
          scan(cx + r, y);
        }
      }
      if (best >= 0) {
        const reach = r * cs;
        if (bestD <= reach * reach) break;
      }
    }

    const path = best >> 1;
    used[path] = 1;
    const reversed = best & 1;
    order[step] = path * 2 + reversed;
    const far = reversed ? best - 1 : best + 1;
    px = ex[far];
    py = ey[far];
  }
  return order;
}

/** Applies an order from nearestOrder, then merges paths whose ends touch so the pen stays down. */
export function applyOrder(paths: Polyline[], order: Int32Array): Polyline[] {
  const tol2 = JOIN_TOLERANCE_MM * JOIN_TOLERANCE_MM;
  const merged: Polyline[] = [];
  for (let k = 0; k < order.length; k++) {
    const path = paths[order[k] >> 1];
    const next = order[k] & 1 ? path.slice().reverse() : path;
    const last = merged[merged.length - 1];
    if (last && d2(last[last.length - 1], next[0]) <= tol2) {
      merged[merged.length - 1] = last.concat(next.slice(1));
    } else {
      merged.push(next);
    }
  }
  return merged;
}

export function optimizePaths(input: Polyline[], start: Point = PLOT_START): Polyline[] {
  const paths = input.filter((p) => p.length >= 2);
  if (paths.length < 2) return paths;
  return applyOrder(paths, nearestOrder(flattenPaths(paths), start));
}

/** Pen-up distance in mm travelled to visit the paths in the given order from `start`. */
export function travelLength(paths: Polyline[], start: Point = PLOT_START): number {
  let cur = start;
  let sum = 0;
  for (const p of paths) {
    if (p.length < 2) continue;
    sum += Math.sqrt(d2(cur, p[0]));
    cur = p[p.length - 1];
  }
  return sum;
}
