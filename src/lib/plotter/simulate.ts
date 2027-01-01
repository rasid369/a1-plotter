import {
  A1_MOTION,
  computePolylineSegmentTimes,
  xyTravelTime,
  zMoveTime,
} from "./motion-time";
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
  /** 0-based drawable path index (skipping paths with fewer than 2 points) for each segment. */
  pathIndex: Int32Array;
  /** Total number of drawable paths in the simulation. */
  pathCount: number;
  /** Cumulative end time of each segment, seconds. */
  tEnd: Float64Array;
  total: number;
};

export const EMPTY_SIMULATION: Simulation = {
  count: 0,
  ax: new Float32Array(0),
  ay: new Float32Array(0),
  bx: new Float32Array(0),
  by: new Float32Array(0),
  draw: new Uint8Array(0),
  pen: new Uint8Array(0),
  pathIndex: new Int32Array(0),
  pathCount: 0,
  tEnd: new Float64Array(0),
  total: 0,
};

/** Per-path Z-hop + E-retract/unretract sync overhead (seconds). */
function pathOverheadSeconds(machine: PlotterMachineSettings): number {
  const zDist = Math.max(0, machine.penUpZ - machine.penDownZ);
  // G1 E.1 F1800 + G1 E-.1 F1800 (0.1 mm @ 30 mm/s = 0.0033s each + planner sync).
  const retractPair = 2 * (0.1 / 30 + A1_MOTION.retractOverheadSec);
  return 2 * zMoveTime(zDist, machine.zHopSpeed) + retractPair;
}

/** Duration estimate matching `buildSimulation(...).total` exactly. */
export function estimatePlotSeconds(
  paths: Polyline[],
  machine: PlotterMachineSettings,
  start: Point = PLOT_START,
  pathPens?: number[],
  penDrawSpeeds?: number[],
): number {
  const drawSpeed = Math.max(1, machine.drawSpeed);
  const travelSpeed = Math.max(1, machine.travelSpeed);
  const overhead = pathOverheadSeconds(machine);

  let t = 0;
  let cur = start;
  for (let pi = 0; pi < paths.length; pi++) {
    const path = paths[pi];
    if (path.length < 2) continue;
    const penIdx = pathPens?.[pi] ?? 0;
    const speed = Math.max(1, penDrawSpeeds?.[penIdx] ?? drawSpeed);
    const first = path[0];
    t += xyTravelTime(Math.hypot(first.x - cur.x, first.y - cur.y), travelSpeed) + overhead;

    const segTimes = computePolylineSegmentTimes(path, speed);
    for (let k = 0; k < segTimes.length; k++) {
      t += segTimes[k];
    }
    cur = path[path.length - 1];
  }
  return t;
}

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
  const pathIndex = new Int32Array(count);
  const tEnd = new Float64Array(count);

  const drawSpeed = Math.max(1, machine.drawSpeed);
  const travelSpeed = Math.max(1, machine.travelSpeed);
  const overhead = pathOverheadSeconds(machine);

  let i = 0;
  let drawableIdx = 0;
  let t = 0;
  let cur = start;
  for (let pi = 0; pi < paths.length; pi++) {
    const path = paths[pi];
    if (path.length < 2) continue;
    const penIdx = pathPens?.[pi] ?? 0;
    const speed = Math.max(1, penDrawSpeeds?.[penIdx] ?? drawSpeed);

    const first = path[0];
    ax[i] = cur.x;
    ay[i] = cur.y;
    bx[i] = first.x;
    by[i] = first.y;
    draw[i] = 0;
    pen[i] = penIdx;
    pathIndex[i] = drawableIdx;
    t += xyTravelTime(Math.hypot(first.x - cur.x, first.y - cur.y), travelSpeed) + overhead;
    tEnd[i] = t;
    i++;

    const segTimes = computePolylineSegmentTimes(path, speed);
    for (let k = 0; k < segTimes.length; k++) {
      const a = path[k];
      const b = path[k + 1];
      ax[i] = a.x;
      ay[i] = a.y;
      bx[i] = b.x;
      by[i] = b.y;
      draw[i] = 1;
      pen[i] = penIdx;
      pathIndex[i] = drawableIdx;
      t += segTimes[k];
      tEnd[i] = t;
      i++;
    }
    cur = path[path.length - 1];
    drawableIdx++;
  }

  return { count: i, ax, ay, bx, by, draw, pen, pathIndex, pathCount: drawableIdx, tEnd, total: t };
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

/** 0-based drawable path index active at simulation time `t`. */
export function pathIndexAt(sim: Simulation, t: number): number {
  if (sim.count === 0 || sim.pathCount === 0) return 0;
  if (t <= 0) return 0;
  if (t >= sim.total) return sim.pathCount - 1;
  // First segment whose end is strictly after `t`, so `t === timeAtPathIndex(sim, k)`
  // (the end of path `k - 1`) resolves cleanly to path `k`.
  let lo = 0;
  let hi = sim.count - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sim.tEnd[mid] > t) hi = mid;
    else lo = mid + 1;
  }
  return sim.pathIndex[lo];
}

/** Simulation time (seconds) at the start of drawable path `index`. */
export function timeAtPathIndex(sim: Simulation, index: number): number {
  if (sim.count === 0 || sim.pathCount === 0) return 0;
  const clamped = Math.max(0, Math.min(sim.pathCount - 1, Math.floor(index)));
  if (clamped === 0) return 0;
  for (let i = 0; i < sim.count; i++) {
    if (sim.pathIndex[i] >= clamped) {
      return i > 0 ? sim.tEnd[i - 1] : 0;
    }
  }
  return sim.total;
}


export function simulationClock(
  pathTime: number,
  pathTotal: number,
  jobSeconds: number,
): { elapsed: number; total: number } {
  const total = jobSeconds > 0 ? jobSeconds : pathTotal;
  if (!(pathTotal > 0)) return { elapsed: 0, total };
  const frac = Math.min(1, Math.max(0, pathTime / pathTotal));
  return { elapsed: total * frac, total };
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
