import { ALIGN_BED_SIZE } from "./bed-alignment";
import { applyHomography, homographyFromQuads, type Quad } from "./homography";
import type { Point } from "./types";

/**
 * Correction that moves the automatically aligned photo on the canvas.
 * x and y are millimetres (+X right, +Y back); rotation is degrees counter-clockwise
 * around the bed centre, applied before the shift.
 */
export type BedCalibration = { x: number; y: number; rotation: number };

export const NO_CALIBRATION: BedCalibration = { x: 0, y: 0, rotation: 0 };
export const MAX_CALIBRATION_SHIFT = 20;
export const MAX_CALIBRATION_ROTATION = 5;

const STORAGE_KEY = "a1plot.bedCalibration";
const CENTRE = ALIGN_BED_SIZE / 2;

function limit(v: unknown, max: number): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return 0;
  return Math.round(Math.min(max, Math.max(-max, v)) * 100) / 100 || 0;
}

export function parseBedCalibration(v: unknown): BedCalibration {
  const rec = (v && typeof v === "object" ? v : {}) as Partial<Record<keyof BedCalibration, unknown>>;
  return {
    x: limit(rec.x, MAX_CALIBRATION_SHIFT),
    y: limit(rec.y, MAX_CALIBRATION_SHIFT),
    rotation: limit(rec.rotation, MAX_CALIBRATION_ROTATION),
  };
}

export function isCalibrated(c: BedCalibration): boolean {
  return c.x !== 0 || c.y !== 0 || c.rotation !== 0;
}

export function loadBedCalibration(): BedCalibration {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? parseBedCalibration(JSON.parse(raw)) : NO_CALIBRATION;
  } catch {
    return NO_CALIBRATION;
  }
}

export function saveBedCalibration(c: BedCalibration): void {
  try {
    if (isCalibrated(c)) localStorage.setItem(STORAGE_KEY, JSON.stringify(parseBedCalibration(c)));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be unavailable in private browsing; the correction still applies to this photo.
  }
}

const BED: Quad = [
  { x: 0, y: 0 },
  { x: ALIGN_BED_SIZE, y: 0 },
  { x: ALIGN_BED_SIZE, y: ALIGN_BED_SIZE },
  { x: 0, y: ALIGN_BED_SIZE },
];

function project(quad: Quad, pts: Point[]): Quad {
  const h = homographyFromQuads(BED, quad);
  if (!h) return quad;
  const out = pts.map((p) => applyHomography(h, p));
  return out.every((p) => p !== null) ? (out as Quad) : quad;
}

/** Image quad covering the detected bed plus `margin` millimetres on every side. */
export function expandBedQuad(quad: Quad, margin: number): Quad {
  const lo = -margin;
  const hi = ALIGN_BED_SIZE + margin;
  return project(quad, [
    { x: lo, y: lo },
    { x: hi, y: lo },
    { x: hi, y: hi },
    { x: lo, y: hi },
  ]);
}

/** Canvas position of a marker-frame bed point after the same correction as `calibrateBedQuad`. */
export function calibrateBedPoint(p: Point, c: BedCalibration): Point {
  if (!isCalibrated(c)) return p;
  const a = (c.rotation * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const dx = p.x - CENTRE;
  const dy = p.y - CENTRE;
  return {
    x: c.x + CENTRE + dx * cos - dy * sin,
    y: c.y + CENTRE + dx * sin + dy * cos,
  };
}

/** Image quad of the bed after applying a calibration to the detected quad. */
export function calibrateBedQuad(quad: Quad, c: BedCalibration): Quad {
  if (!isCalibrated(c)) return quad;
  const a = (-c.rotation * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return project(
    quad,
    BED.map((p) => {
      const dx = p.x - c.x - CENTRE;
      const dy = p.y - c.y - CENTRE;
      return { x: CENTRE + dx * cos - dy * sin, y: CENTRE + dx * sin + dy * cos };
    }),
  );
}
