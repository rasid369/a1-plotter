/**
 * Physics-based motion duration estimator calibrated for the Bambu Lab A1.
 *
 * Uses trapezoidal/triangular acceleration profiles with Marlin/Klipper-style
 * junction-deviation cornering so estimates stay accurate at both slow pen speeds
 * (e.g. 30 mm/s Posca) and high speeds (e.g. 500 mm/s) on dense short-segment plots.
 */

export const A1_MOTION = {
  /** Default XY draw acceleration (mm/s^2) matching A1 firmware defaults without explicit M204. */
  drawAccel: 5000,
  /** XY pen-up travel acceleration (mm/s^2). */
  travelAccel: 8000,
  /** Z-axis acceleration (mm/s^2), matching machine_max_acceleration_z = 1500. */
  zAccel: 1500,
  /** Instant XY start/stop jerk speed (mm/s), matching machine_max_jerk_x/y (6-9). */
  xyJerk: 8,
  /** Instant Z start/stop jerk speed (mm/s), matching machine_max_jerk_z = 3. */
  zJerk: 3,
  /** Junction deviation (mm) governing cornering speed between connected polyline segments. */
  junctionDeviation: 0.05,
  /** Planner stop/sync overhead per E-only retract/unretract command (seconds). */
  retractOverheadSec: 0.02,
  /** Typical A1 start homing + preparing duration for full G28 (seconds). */
  homingSeconds: 40,
  /** Typical A1 X-only homing duration (used with custom probe point). */
  homingXSeconds: 15,
  /** Typical A1 Z-only probe duration (used with custom probe point). */
  homingZSeconds: 25,
  /** Typical A1 G29 bed mesh leveling duration when enabled (seconds). */
  bedLevelingSeconds: 120,
} as const;

export type GcodeSegment = { x1: number; y1: number; x2: number; y2: number };

export type GcodeMotionSummary = {
  segments: GcodeSegment[];
  drawLengthMm: number;
  seconds: number;
  pathCount: number;
  pathEndTimes: Map<number, number>;
};

/**
 * Duration (seconds) of a 1D/linear move of distance `d` (mm) with cruise speed `v` (mm/s),
 * acceleration `a` (mm/s^2), entry speed `v0` (mm/s), and exit speed `v1` (mm/s).
 */
export function trapezoidTime(
  d: number,
  v: number,
  a: number,
  v0: number,
  v1: number,
): number {
  if (d <= 0) return 0;
  const speed = Math.max(1e-3, v);
  const accel = Math.max(1, a);
  const startV = Math.min(Math.max(0, v0), speed);
  const endV = Math.min(Math.max(0, v1), speed);

  const dAcc = (speed * speed - startV * startV) / (2 * accel);
  const dDec = (speed * speed - endV * endV) / (2 * accel);

  if (d >= dAcc + dDec) {
    return (speed - startV) / accel + (speed - endV) / accel + (d - dAcc - dDec) / speed;
  }

  // Triangular profile: never reaches cruise speed `speed`.
  const vPeakSq = accel * d + (startV * startV + endV * endV) / 2;
  const vPeak = Math.sqrt(Math.max(0, vPeakSq));
  if (vPeak < Math.max(startV, endV)) {
    const avg = Math.max(1e-3, (startV + endV) / 2);
    return d / avg;
  }
  return (vPeak - startV) / accel + (vPeak - endV) / accel;
}

/**
 * Cornering speed (mm/s) at the vertex joining incoming vector `(dx1, dy1)` and
 * outgoing vector `(dx2, dy2)` using the standard junction-deviation model.
 */
export function junctionSpeed(
  dx1: number,
  dy1: number,
  len1: number,
  dx2: number,
  dy2: number,
  len2: number,
  cruiseSpeed: number,
  accel = A1_MOTION.drawAccel,
  jerk = A1_MOTION.xyJerk,
): number {
  if (len1 <= 1e-6 || len2 <= 1e-6) return Math.min(cruiseSpeed, jerk);
  const dot = Math.max(-1, Math.min(1, (dx1 * dx2 + dy1 * dy2) / (len1 * len2)));
  // Straight continuation (dot ~ 1): no corner slowdown needed.
  if (dot >= 0.9999) return cruiseSpeed;
  // Hairpin reversal (dot ~ -1): drop to minimum jerk speed.
  if (dot <= -0.9999) return Math.min(cruiseSpeed, jerk);

  // sin(half interior angle) = cos(turnAngle / 2) = sqrt((1 + dot) / 2)
  const sinHalf = Math.sqrt((1 + dot) * 0.5);
  const denom = 1 - sinHalf;
  if (denom <= 1e-6) return cruiseSpeed;
  const vJunction = Math.sqrt((accel * A1_MOTION.junctionDeviation * sinHalf) / denom);
  return Math.min(cruiseSpeed, Math.max(Math.min(cruiseSpeed, jerk), vJunction));
}

/** Stop-to-stop Z move duration (seconds). */
export function zMoveTime(dz: number, zSpeed: number): number {
  const d = Math.abs(dz);
  if (d <= 0) return 0;
  const v = Math.max(1, zSpeed);
  const j = Math.min(v, A1_MOTION.zJerk);
  return trapezoidTime(d, v, A1_MOTION.zAccel, j, j);
}

/** Stop-to-stop XY travel move duration (seconds). */
export function xyTravelTime(d: number, travelSpeed: number): number {
  if (d <= 0) return 0;
  const v = Math.max(1, travelSpeed);
  const j = Math.min(v, A1_MOTION.xyJerk);
  return trapezoidTime(d, v, A1_MOTION.travelAccel, j, j);
}

type QueuedDraw = {
  dx: number;
  dy: number;
  len: number;
  speed: number;
};

/**
 * 2-pass Marlin/Klipper-style lookahead velocity planner over a chain of connected
 * XY draw segments. Enforces junction-deviation cornering plus physical forward
 * acceleration and backward deceleration limits so short consecutive segments
 * never assume impossible instantaneous speed jumps.
 */
function flushDrawChain(chain: QueuedDraw[]): number {
  const n = chain.length;
  if (n === 0) return 0;
  const jerk = A1_MOTION.xyJerk;
  const accel = A1_MOTION.drawAccel;

  const v = new Float64Array(n + 1);
  v[0] = Math.min(chain[0].speed, jerk);
  v[n] = Math.min(chain[n - 1].speed, jerk);
  for (let i = 1; i < n; i++) {
    const prev = chain[i - 1];
    const next = chain[i];
    const limit = Math.min(prev.speed, next.speed);
    v[i] = junctionSpeed(prev.dx, prev.dy, prev.len, next.dx, next.dy, next.len, limit, accel, jerk);
  }

  // Forward pass: cap exit velocity by maximum acceleration over each segment.
  for (let i = 0; i < n; i++) {
    const maxExit = Math.sqrt(v[i] * v[i] + 2 * accel * chain[i].len);
    if (v[i + 1] > maxExit) v[i + 1] = maxExit;
  }

  // Backward pass: cap entry velocity by maximum deceleration over each segment.
  for (let i = n - 1; i >= 0; i--) {
    const maxEntry = Math.sqrt(v[i + 1] * v[i + 1] + 2 * accel * chain[i].len);
    if (v[i] > maxEntry) v[i] = maxEntry;
  }

  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += trapezoidTime(chain[i].len, chain[i].speed, accel, v[i], v[i + 1]);
  }
  chain.length = 0;
  return sum;
}

/**
 * Computes per-segment durations (seconds) for a polyline drawn at `speed` (mm/s)
 * using the same 2-pass lookahead cornering planner as `measureGcodeMotion`.
 */
export function computePolylineSegmentTimes(
  path: readonly { x: number; y: number }[],
  speed: number,
  accel = A1_MOTION.drawAccel,
  jerk = A1_MOTION.xyJerk,
): Float64Array {
  const n = Math.max(0, path.length - 1);
  const times = new Float64Array(n);
  if (n === 0) return times;

  const cruise = Math.max(1, speed);
  const dx = new Float64Array(n);
  const dy = new Float64Array(n);
  const len = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const x = path[i + 1].x - path[i].x;
    const y = path[i + 1].y - path[i].y;
    dx[i] = x;
    dy[i] = y;
    len[i] = Math.hypot(x, y);
  }

  const v = new Float64Array(n + 1);
  const endJerk = Math.min(cruise, jerk);
  v[0] = endJerk;
  v[n] = endJerk;
  for (let i = 1; i < n; i++) {
    v[i] = junctionSpeed(dx[i - 1], dy[i - 1], len[i - 1], dx[i], dy[i], len[i], cruise, accel, jerk);
  }

  for (let i = 0; i < n; i++) {
    const maxExit = Math.sqrt(v[i] * v[i] + 2 * accel * len[i]);
    if (v[i + 1] > maxExit) v[i + 1] = maxExit;
  }

  for (let i = n - 1; i >= 0; i--) {
    const maxEntry = Math.sqrt(v[i + 1] * v[i + 1] + 2 * accel * len[i]);
    if (v[i] > maxEntry) v[i] = maxEntry;
  }

  for (let i = 0; i < n; i++) {
    times[i] = trapezoidTime(len[i], cruise, accel, v[i], v[i + 1]);
  }
  return times;
}

/**
 * Single authoritative G-code motion time analyzer shared by `stampGcodeTiming`
 * (G-code header + dynamic M73) and `summarizeGcode` (3MF slice_info prediction).
 */
export function measureGcodeMotion(
  lines: string[],
  from: number,
  to: number,
  opts?: { collectSegments?: boolean },
): GcodeMotionSummary {
  const collectSegments = opts?.collectSegments === true;
  const segments: GcodeSegment[] = [];
  const pathEndTimes = new Map<number, number>();
  const drawChain: QueuedDraw[] = [];

  let x = 0;
  let y = 0;
  let z = 0;
  let feedMmMin = 0;
  let relative = false;
  let seconds = 0;
  let drawLengthMm = 0;
  let inPath = false;
  let pathCount = 0;

  const flush = () => {
    if (drawChain.length > 0) seconds += flushDrawChain(drawChain);
  };

  for (let i = from; i < to; i++) {
    const rawLine = lines[i];
    if (rawLine === "; PATH") {
      flush();
      inPath = true;
      pathCount++;
      continue;
    }

    const code = rawLine.split(";")[0].trim();
    if (!code) continue;

    if (/^G90\b/.test(code)) {
      relative = false;
      continue;
    }
    if (/^G91\b/.test(code)) {
      relative = true;
      continue;
    }
    if (/^G92\b/.test(code)) {
      flush();
      const xm = /\bX(-?[\d.]+)/.exec(code);
      const ym = /\bY(-?[\d.]+)/.exec(code);
      const zm = /\bZ(-?[\d.]+)/.exec(code);
      if (xm) x = Number(xm[1]);
      if (ym) y = Number(ym[1]);
      if (zm) z = Number(zm[1]);
      continue;
    }
    if (/^G28\b/.test(code)) {
      flush();
      const hasX = /\bX\b/.test(code);
      const hasY = /\bY\b/.test(code);
      const hasZ = /\bZ\b/.test(code);
      if (!hasX && !hasY && !hasZ) {
        seconds += A1_MOTION.homingSeconds;
      } else {
        if (hasX || hasY) seconds += A1_MOTION.homingXSeconds;
        if (hasZ) seconds += A1_MOTION.homingZSeconds;
      }
      continue;
    }
    if (/^G29(?!\.)\b/.test(code)) {
      flush();
      seconds += A1_MOTION.bedLevelingSeconds;
      continue;
    }
    if (!/^G[01]\b/.test(code)) continue;

    const fm = /\bF([\d.]+)/.exec(code);
    if (fm) feedMmMin = Number(fm[1]);
    const xm = /\bX(-?[\d.]+)/.exec(code);
    const ym = /\bY(-?[\d.]+)/.exec(code);
    const zm = /\bZ(-?[\d.]+)/.exec(code);
    const em = /\bE(-?[\d.]+)/.exec(code);

    const speedMmSec = feedMmMin / 60;

    if (!xm && !ym && !zm) {
      if (em) {
        flush();
        const eDist = Math.abs(Number(em[1]));
        if (eDist > 0 && speedMmSec > 0) {
          seconds += eDist / speedMmSec + A1_MOTION.retractOverheadSec;
        }
        if (inPath && code === "G1 E-.1 F1800") {
          pathEndTimes.set(i, seconds);
          inPath = false;
        }
      }
      continue;
    }

    const nx = xm ? (relative ? x + Number(xm[1]) : Number(xm[1])) : x;
    const ny = ym ? (relative ? y + Number(ym[1]) : Number(ym[1])) : y;
    const nz = zm ? (relative ? z + Number(zm[1]) : Number(zm[1])) : z;
    const dx = nx - x;
    const dy = ny - y;
    const dz = nz - z;

    const isDraw = Boolean(em && Number(em[1]) > 0 && (xm || ym) && Math.abs(dz) < 1e-6);

    if (isDraw) {
      const len = Math.hypot(dx, dy);
      if (collectSegments) segments.push({ x1: x, y1: y, x2: nx, y2: ny });
      drawLengthMm += len;
      if (len > 0 && speedMmSec > 0) {
        drawChain.push({ dx, dy, len, speed: speedMmSec });
      }
    } else {
      flush();
      const d3 = Math.hypot(dx, dy, dz);
      if (d3 > 0 && speedMmSec > 0) {
        if (!xm && !ym && zm) {
          seconds += zMoveTime(dz, speedMmSec);
        } else {
          seconds += xyTravelTime(d3, speedMmSec);
        }
      }
    }

    x = nx;
    y = ny;
    z = nz;
  }

  flush();
  return { segments, drawLengthMm, seconds, pathCount, pathEndTimes };
}

/**
 * Estimates start + end G-code overhead (G28 homing, optional G29 bed leveling,
 * initial Z lifts, and final park moves) using the same motion model as G-code export.
 */
export function estimateStartEndSeconds(machine: {
  startGcode: string;
  endGcode: string;
}): number {
  const startLines = machine.startGcode.split(/\r?\n/);
  const endLines = machine.endGcode.split(/\r?\n/);
  return (
    measureGcodeMotion(startLines, 0, startLines.length).seconds +
    measureGcodeMotion(endLines, 0, endLines.length).seconds
  );
}
