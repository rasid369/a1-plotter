import { ALIGN_BED_SIZE, type CameraPosition } from "./bed-alignment";
import { applyHomography, homographyFromQuads, type Quad } from "./homography";
import type { Point } from "./types";

export const MAX_SURFACE_HEIGHT = 80;
/** Minimum angle between the two viewing rays. */
const MIN_RAY_ANGLE = (12 * Math.PI) / 180;
const MAX_RAY_GAP = 6;

const BED: Quad = [
  { x: 0, y: 0 },
  { x: ALIGN_BED_SIZE, y: 0 },
  { x: ALIGN_BED_SIZE, y: ALIGN_BED_SIZE },
  { x: 0, y: ALIGN_BED_SIZE },
];

export function parseSurfaceHeight(v: unknown): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return 0;
  return Math.round(Math.min(MAX_SURFACE_HEIGHT, Math.max(0, v)) * 10) / 10;
}

/** Scale that makes a plate point appear on a surface `height` mm above the plate. */
export function surfaceScale(camera: CameraPosition | undefined, height: number): number {
  if (!camera || !(height > 0) || !(camera.z > 0)) return 1;
  return camera.z / (camera.z - Math.min(height, camera.z * 0.9));
}

/** Where a pen point appears on the object surface in the bed photo. */
export function appearOnSurface(
  p: Point,
  camera: CameraPosition | undefined,
  height: number,
): Point {
  const s = surfaceScale(camera, height);
  if (s === 1 || !camera) return p;
  return { x: camera.x + (p.x - camera.x) * s, y: camera.y + (p.y - camera.y) * s };
}

/** Pen coordinates of a point clicked on the apparent object surface. */
export function penFromSurface(
  p: Point,
  camera: CameraPosition | undefined,
  height: number,
): Point {
  const s = surfaceScale(camera, height);
  if (s === 1 || !camera) return p;
  return { x: camera.x + (p.x - camera.x) / s, y: camera.y + (p.y - camera.y) / s };
}

/** Image quad of the bed footprint raised `height` mm above the plate. */
export function raiseBedQuad(quad: Quad, camera: CameraPosition | undefined, height: number): Quad {
  if (!camera || !(height > 0)) return quad;
  const h = homographyFromQuads(BED, quad);
  if (!h) return quad;
  const out = BED.map((p) => applyHomography(h, appearOnSurface(p, camera, height)));
  return out.every((p) => p !== null) ? (out as Quad) : quad;
}

export type SurfaceView = { quad: Quad; camera: CameraPosition; point: Point };
export type HeightMeasure =
  | { ok: true; height: number }
  | { ok: false; reason: "angle" | "mismatch" | "range" };

type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (o: V, d: V, t: number): V => [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];

function ray(view: SurfaceView): { o: V; d: V } | null {
  const h = homographyFromQuads(view.quad, BED);
  const g = h && applyHomography(h, view.point);
  if (!g) return null;
  const o: V = [view.camera.x, view.camera.y, view.camera.z];
  const d = sub([g.x, g.y, 0], o);
  const n = Math.hypot(...d);
  return { o, d: [d[0] / n, d[1] / n, d[2] / n] };
}

/** Segment in the second photo where the point marked in the first can appear. */
export function surfaceGuide(a: SurfaceView, b: Omit<SurfaceView, "point">): [Point, Point] | null {
  const toBed = homographyFromQuads(a.quad, BED);
  const toImage = homographyFromQuads(BED, b.quad);
  const g = toBed && applyHomography(toBed, a.point);
  if (!g || !toImage) return null;
  const k = MAX_SURFACE_HEIGHT / a.camera.z;
  const s = b.camera.z / (b.camera.z - MAX_SURFACE_HEIGHT);
  const x = g.x + (a.camera.x - g.x) * k;
  const y = g.y + (a.camera.y - g.y) * k;
  const p0 = applyHomography(toImage, g);
  const p1 = applyHomography(toImage, {
    x: b.camera.x + (x - b.camera.x) * s,
    y: b.camera.y + (y - b.camera.y) * s,
  });
  return p0 && p1 ? [p0, p1] : null;
}

/** Height above the plate of one point marked in two photos. */
export function measureSurfaceHeight(a: SurfaceView, b: SurfaceView): HeightMeasure {
  const r1 = ray(a);
  const r2 = ray(b);
  if (!r1 || !r2) return { ok: false, reason: "mismatch" };
  const c = dot(r1.d, r2.d);
  if (Math.acos(Math.min(1, c)) < MIN_RAY_ANGLE) return { ok: false, reason: "angle" };
  const w = sub(r1.o, r2.o);
  const d1 = dot(r1.d, w);
  const d2 = dot(r2.d, w);
  const den = 1 - c * c;
  const p1 = along(r1.o, r1.d, (c * d2 - d1) / den);
  const p2 = along(r2.o, r2.d, (d2 - c * d1) / den);
  if (Math.hypot(...sub(p1, p2)) > MAX_RAY_GAP) return { ok: false, reason: "mismatch" };
  const z = (p1[2] + p2[2]) / 2;
  if (z < -4 || z > MAX_SURFACE_HEIGHT + 2) return { ok: false, reason: "range" };
  return { ok: true, height: parseSurfaceHeight(z) };
}
