import { PLOT_START } from "./optimize";
import type { PlotterMachineSettings, Point, Polyline } from "./types";

export type Simulation = {
  count: number;
  ax: Float32Array;
  ay: Float32Array;
  bx: Float32Array;
  by: Float32Array;
  /** 1 = drawing (pen down), 0 = travel (pen up). */
  draw: Uint8Array;
  /** Pen index (into the pen list) used by each segment. */
  pen: Uint8Array;
  /** Cumulative end time of each segment, seconds. */
  tEnd: Float64Array;
  total: number;
};

/** Builds the pen-down / pen-up segment timeline matching generatePlotterGcode. */
export function buildSimulation(
  paths: Polyline[],
  machine: PlotterMachineSettings,
  start: Point = PLOT_START,
  pathPens?: number[],
  penDrawSpeeds?: number[],
): Simulation {
  let count = 0;
  for (const path of paths) {
    if (path.length < 2) continue;
    count += path.length;
  }

  const ax = new Float32Array(count);
  const ay = new Float32Array(count);
  const bx = new Float32Array(count);
  const by = new Float32Array(count);
  const draw = new Uint8Array(count);
  const pen = new Uint8Array(count);
  const tEnd = new Float64Array(count);

  const drawSpeed = Math.max(1, machine.drawSpeed);
  const travelSpeed = Math.max(1, machine.travelSpeed);
  const zOverhead =
    (2 * Math.max(0, machine.penUpZ - machine.penDownZ)) / Math.max(1, machine.zHopSpeed);

  let i = 0;
  let t = 0;
  let cur = start;
  for (let pi = 0; pi < paths.length; pi++) {
    const path = paths[pi];
    if (path.length < 2) continue;
    const penIdx = pathPens?.[pi] ?? 0;

    const first = path[0];
    ax[i] = cur.x;
    ay[i] = cur.y;
    bx[i] = first.x;
    by[i] = first.y;
    draw[i] = 0;
    pen[i] = penIdx;
    t += Math.hypot(first.x - cur.x, first.y - cur.y) / travelSpeed + zOverhead;
    tEnd[i] = t;
    i++;

    for (let k = 1; k < path.length; k++) {
      const a = path[k - 1];
      const b = path[k];
      ax[i] = a.x;
      ay[i] = a.y;
      bx[i] = b.x;
      by[i] = b.y;
      draw[i] = 1;
      pen[i] = penIdx;
      t += Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, penDrawSpeeds?.[penIdx] ?? drawSpeed);
      tEnd[i] = t;
      i++;
    }
    cur = path[path.length - 1];
  }

  return { count: i, ax, ay, bx, by, draw, pen, tEnd, total: t };
}

/** Index of the segment containing time t (first segment whose end >= t). */
export function segmentAt(sim: Simulation, t: number): number {
  if (sim.count === 0) return -1;
  let lo = 0;
  let hi = sim.count - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sim.tEnd[mid] >= t) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}
