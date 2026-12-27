import { simplifyPath } from "./geometry";
import type { Point, Polyline, TraceSettings } from "./types";

function sampleDarkness(
  gray: Float32Array,
  w: number,
  h: number,
  x: number,
  y: number,
  clipLum: number,
  invert: boolean,
): number {
  if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) return 0;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const i00 = y0 * w + x0;
  const v00 = gray[i00];
  const v10 = gray[i00 + 1];
  const v01 = gray[i00 + w];
  const v11 = gray[i00 + w + 1];
  const raw =
    (v00 * (1 - fx) + v10 * fx) * (1 - fy) +
    (v01 * (1 - fx) + v11 * fx) * fy;
  const v = invert ? 255 - raw : raw;
  if (v >= clipLum) return 0;
  return Math.max(0, Math.min(1, 1 - v / Math.max(1, clipLum)));
}

/**
 * Generates a single continuous Archimedean spiral from the image center outward
 * whose radial wave amplitude & frequency modulate with local pixel darkness.
 * Produces 1 unbroken polyline (zero pen lifts on the plotter).
 */
export function traceSpiralPortrait(
  gray: Float32Array,
  w: number,
  h: number,
  spacingPx: number,
  s: TraceSettings,
): Polyline[] {
  if (w < 4 || h < 4) return [];
  const cx = w / 2;
  const cy = h / 2;
  const maxR = Math.min(w, h) * 0.49;
  const sp = Math.max(2, spacingPx);
  const b = sp / (2 * Math.PI);
  const ampScale = Math.max(0.1, Math.min(1.25, s.waveAmplitude ?? 0.75));
  const freqScale = Math.max(0.4, Math.min(4.5, s.waveFrequency ?? 1.6));
  const clipLum = (Math.max(50, Math.min(100, s.highlightClip ?? 92)) / 100) * 255;
  const invert = Boolean(s.invert);
  const maxAmp = sp * 0.46 * ampScale;

  const ds = Math.max(0.7, sp * 0.16);
  const pts: Point[] = [];
  let theta = 1.2;
  let phase = 0;
  const maxSteps = 180000;

  for (let step = 0; step < maxSteps; step++) {
    const r = b * theta;
    if (r > maxR) break;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const bx = cx + r * cos;
    const by = cy + r * sin;
    const dark = sampleDarkness(gray, w, h, bx, by, clipLum, invert);

    phase += ds * (0.18 + dark * 1.15) * (freqScale * (2.2 / sp));
    const radialOffset = dark > 0.01 ? Math.sin(phase) * maxAmp * dark : 0;
    const rr = Math.max(0, r + radialOffset);
    pts.push({ x: cx + rr * cos, y: cy + rr * sin });

    const dTheta = ds / Math.max(sp * 0.4, r);
    theta += dTheta;
  }

  if (pts.length < 2) return [];
  const simplified = simplifyPath(pts, Math.max(0.15, sp * 0.035));
  return simplified.length >= 2 ? [simplified] : [];
}

/**
 * Generates SquiggleCam-style wavy parallel lines across the image where
 * perpendicular wave amplitude and frequency increase over darker areas.
 */
export function traceSquiggleLines(
  gray: Float32Array,
  w: number,
  h: number,
  s: TraceSettings,
): Polyline[] {
  if (w < 4 || h < 4) return [];
  const linesCount = Math.max(12, Math.min(180, Math.round(s.squiggleLines ?? 60)));
  const ampScale = Math.max(0.1, Math.min(1.25, s.waveAmplitude ?? 0.75));
  const freqScale = Math.max(0.4, Math.min(4.5, s.waveFrequency ?? 1.6));
  const clipLum = (Math.max(50, Math.min(100, s.highlightClip ?? 92)) / 100) * 255;
  const invert = Boolean(s.invert);
  const connect = s.squiggleConnect !== false;

  const angleRad = (((s.hatchAngle ?? 0) % 180) * Math.PI) / 180;
  const ux = Math.cos(angleRad);
  const uy = Math.sin(angleRad);
  const vx = -uy;
  const vy = ux;
  const cx = w / 2;
  const cy = h / 2;

  // Project image corners onto (u, v) axes to find tight scan bounds
  const corners = [
    [-cx, -cy],
    [cx, -cy],
    [cx, cy],
    [-cx, cy],
  ];
  let uMin = Infinity;
  let uMax = -Infinity;
  let vMin = Infinity;
  let vMax = -Infinity;
  for (const [px, py] of corners) {
    const u = px * ux + py * uy;
    const v = px * vx + py * vy;
    if (u < uMin) uMin = u;
    if (u > uMax) uMax = u;
    if (v < vMin) vMin = v;
    if (v > vMax) vMax = v;
  }

  const spanV = Math.max(1, vMax - vMin);
  const sp = spanV / linesCount;
  const maxAmp = sp * 0.48 * ampScale;
  const step = Math.max(0.8, Math.min(2.5, (uMax - uMin) / 420));
  const freqFactor = (freqScale * 2.2) / Math.max(2, sp);

  const scanlines: Polyline[] = [];

  for (let li = 0; li < linesCount; li++) {
    const v = vMin + (li + 0.5) * sp;
    const reverse = connect && li % 2 === 1;
    const uStart = reverse ? uMax : uMin;
    const uEnd = reverse ? uMin : uMax;
    const dir = reverse ? -1 : 1;
    const steps = Math.ceil(Math.abs(uEnd - uStart) / step);
    const pts: Point[] = [];
    let phase = 0;
    let hasInk = false;

    for (let k = 0; k <= steps; k++) {
      const u = uStart + dir * k * step;
      const bx = cx + u * ux + v * vx;
      const by = cy + u * uy + v * vy;
      if (bx < 0 || by < 0 || bx >= w - 1 || by >= h - 1) continue;

      const dark = sampleDarkness(gray, w, h, bx, by, clipLum, invert);
      if (dark > 0.01) hasInk = true;
      phase += step * (0.16 + dark * 1.25) * freqFactor;
      const disp = dark > 0.01 ? Math.sin(phase) * maxAmp * dark : 0;
      pts.push({ x: bx + disp * vx, y: by + disp * vy });
    }

    if (pts.length >= 2 && hasInk) {
      const simp = simplifyPath(pts, Math.max(0.15, sp * 0.03));
      if (simp.length >= 2) scanlines.push(simp);
    }
  }

  if (!scanlines.length) return [];
  if (!connect) return scanlines;

  // Join adjacent scanlines into one continuous zigzag path
  const joined: Point[] = [];
  for (const line of scanlines) {
    for (const p of line) joined.push(p);
  }
  return joined.length >= 2 ? [joined] : [];
}
