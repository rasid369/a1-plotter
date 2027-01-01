import { detectArucoMarkers, type ArucoMarker } from "./aruco";
import { applyHomography, homographyFromPoints, invertHomography, type Quad, type RgbaImage } from "./homography";
import type { Point } from "./types";

export const ALIGN_BED_SIZE = 256;
export const MARKER_SIZE = 30;
export const MIN_MARKERS = 3;

/** Marker centres in bed millimetres (origin front left, Y towards the back) and height above the plate. */
export const BED_MARKERS: readonly { x: number; y: number; z: number }[] = [
  { x: 17.5, y: -30.5, z: 2 },
  { x: 238.5, y: -30.5, z: 2 },
  { x: 238.5, y: 279.5, z: 2 },
  { x: 17.5, y: 279.5, z: 4 },
];

export type BedAlignment = {
  /** Front left, front right, back right, back left in image pixels, or null when alignment failed. */
  quad: Quad | null;
  markers: ArucoMarker[];
  failure?: "markers" | "mismatch" | "cropped";
  /** Estimated camera position in bed millimetres. */
  camera?: CameraPosition;
};

export type CameraPosition = { x: number; y: number; z: number };

const MAX_RMS_MM = 5;
const MAX_MARKER_MM = 7;
const MAX_OUTSIDE = 0.06;
const MAX_CANDIDATES_PER_ID = 3;

export function supportsBedAlignment(bedW: number, bedH: number): boolean {
  return bedW === ALIGN_BED_SIZE && bedH === ALIGN_BED_SIZE;
}

/** Corners of a marker in bed millimetres, in the same order as `ArucoMarker.corners`. */
export function bedMarkerCorners(id: number): Quad {
  const { x, y } = BED_MARKERS[id];
  const s = MARKER_SIZE / 2;
  return [
    { x: x - s, y: y + s },
    { x: x + s, y: y + s },
    { x: x + s, y: y - s },
    { x: x - s, y: y - s },
  ];
}

type Vec3 = [number, number, number];

const norm = (v: Vec3) => Math.hypot(v[0], v[1], v[2]);
const scale3 = (v: Vec3, s: number): Vec3 => [v[0] * s, v[1] * s, v[2] * s];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const DEFAULT_FOCAL = 0.75;

/** Focal length as a fraction of the longer image side, or null when the view is too frontal. */
export function estimateFocal(h: ArrayLike<number>, width: number, height: number): number | null {
  const cx = width / 2;
  const cy = height / 2;
  const dim = Math.max(width, height);
  const col = (i: number): Vec3 => [(h[i] - cx * h[6 + i]) / dim, (h[3 + i] - cy * h[6 + i]) / dim, h[6 + i]];
  const [a1, b1, c1] = col(0);
  const [a2, b2, c2] = col(1);
  // The two bed axes must be perpendicular and equally long: A / f^2 + B = 0.
  const A1 = a1 * a2 + b1 * b2;
  const B1 = c1 * c2;
  const A2 = (a1 * a1 + b1 * b1 - a2 * a2 - b2 * b2) / 2;
  const B2 = (c1 * c1 - c2 * c2) / 2;
  const scale = (a1 * a1 + b1 * b1 + a2 * a2 + b2 * b2) / 2;
  const strength = Math.hypot(B1, B2) / scale;
  if (!(strength > 0.15)) return null;
  const inv = -(A1 * B1 + A2 * B2) / (A1 * A1 + A2 * A2);
  if (!(inv > 0)) return null;
  const f = 1 / Math.sqrt(inv);
  return f > 0.45 && f < 1.6 ? f : null;
}

/** Rough camera position above the bed, assuming a typical phone lens. */
function estimateCamera(
  h: ArrayLike<number>,
  width: number,
  height: number,
  focal = DEFAULT_FOCAL,
): Vec3 | null {
  const f = focal * Math.max(width, height);
  const cx = width / 2;
  const cy = height / 2;
  const col = (i: number): Vec3 => [(h[i] - cx * h[6 + i]) / f, (h[3 + i] - cy * h[6 + i]) / f, h[6 + i]];
  const m1 = col(0);
  const m2 = col(1);
  const m3 = col(2);
  const unit = (norm(m1) + norm(m2)) / 2;
  if (!(unit > 1e-12)) return null;
  const centreDepth = h[6] * 128 + h[7] * 128 + h[8];
  const s = (centreDepth < 0 ? -1 : 1) / unit;
  const t = scale3(m3, s);
  const r1 = scale3(m1, s / norm(scale3(m1, s)));
  const raw2 = scale3(m2, s);
  const d = dot(r1, raw2);
  const ortho: Vec3 = [raw2[0] - d * r1[0], raw2[1] - d * r1[1], raw2[2] - d * r1[2]];
  const r2 = scale3(ortho, 1 / norm(ortho));
  const r3: Vec3 = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]];
  const camera: Vec3 = [-dot(r1, t), -dot(r2, t), -dot(r3, t)];
  if (!camera.every(Number.isFinite) || camera[2] < 100 || camera[2] > 3000) return null;
  if (Math.hypot(camera[0] - 128, camera[1] - 128) > 2000) return null;
  return camera;
}

type Fit = { h: Float64Array; markers: ArucoMarker[]; rms: number; worst: number };

function fit(markers: ArucoMarker[], width: number, height: number): Fit | null {
  const image = markers.flatMap((m) => m.corners);
  const flat = markers.flatMap((m) => bedMarkerCorners(m.id));
  const heights = markers.flatMap((m) => m.corners.map(() => BED_MARKERS[m.id].z));
  let world: Point[] = flat;
  let h = homographyFromPoints(world, image);
  if (!h) return null;
  for (let i = 0; i < 2; i++) {
    const camera = estimateCamera(h, width, height);
    if (!camera) break;
    world = flat.map((p, k) => {
      const s = camera[2] / (camera[2] - heights[k]);
      return { x: camera[0] + (p.x - camera[0]) * s, y: camera[1] + (p.y - camera[1]) * s };
    });
    const next = homographyFromPoints(world, image);
    if (!next) break;
    h = next;
  }
  const inv = invertHomography(h);
  if (!inv) return null;
  let total = 0;
  let worst = 0;
  for (let m = 0; m < markers.length; m++) {
    let sum = 0;
    for (let k = m * 4; k < m * 4 + 4; k++) {
      const p = applyHomography(inv, image[k]);
      if (!p) return null;
      const e = (p.x - world[k].x) ** 2 + (p.y - world[k].y) ** 2;
      sum += e;
    }
    total += sum;
    worst = Math.max(worst, Math.sqrt(sum / 4));
  }
  return { h, markers, rms: Math.sqrt(total / image.length), worst };
}

function consistent(f: Fit | null): f is Fit {
  return !!f && f.rms <= MAX_RMS_MM && f.worst <= MAX_MARKER_MM;
}

function bestFit(candidates: ArucoMarker[], width: number, height: number): Fit | null {
  const groups = BED_MARKERS.map((_, id) =>
    candidates.filter((m) => m.id === id).slice(0, MAX_CANDIDATES_PER_ID),
  ).filter((g) => g.length > 0);
  let combos: ArucoMarker[][] = [[]];
  for (const g of groups) combos = combos.flatMap((c) => g.map((m) => [...c, m]));
  const pick = (sets: ArucoMarker[][]) => {
    let best: Fit | null = null;
    for (const set of sets) {
      const f = fit(set, width, height);
      if (consistent(f) && (!best || f.rms < best.rms)) best = f;
    }
    return best;
  };
  const all = pick(combos);
  if (all || groups.length <= MIN_MARKERS) return all;
  return pick(combos.flatMap((c) => c.map((_, i) => c.filter((__, j) => j !== i))));
}

function bedQuad(h: Float64Array): Quad | null {
  const s = ALIGN_BED_SIZE;
  const bed: Quad = [
    { x: 0, y: 0 },
    { x: s, y: 0 },
    { x: s, y: s },
    { x: 0, y: s },
  ];
  const depth = bed.map((p) => h[6] * p.x + h[7] * p.y + h[8]);
  if (depth.some((d) => d * depth[0] <= 0)) return null;
  const out: Point[] = [];
  for (const p of bed) {
    const q = applyHomography(h, p);
    if (!q || !Number.isFinite(q.x) || !Number.isFinite(q.y)) return null;
    out.push(q);
  }
  // Seen from above, front left -> front right -> back right turns counter-clockwise on screen.
  for (let i = 0; i < 4; i++) {
    const a = out[i];
    const b = out[(i + 1) % 4];
    const c = out[(i + 2) % 4];
    if ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) >= 0) return null;
  }
  return out as Quad;
}

export function alignFromMarkers(
  candidates: ArucoMarker[],
  width: number,
  height: number,
  maxOutside = MAX_OUTSIDE,
  focal?: number,
): BedAlignment {
  const unique = BED_MARKERS.flatMap((_, id) => candidates.find((m) => m.id === id) ?? []);
  if (unique.length < MIN_MARKERS) return { quad: null, markers: unique, failure: "markers" };
  const best = bestFit(candidates, width, height);
  const quad = best && bedQuad(best.h);
  if (!best || !quad) return { quad: null, markers: unique, failure: "mismatch" };
  const mx = width * maxOutside;
  const my = height * maxOutside;
  if (quad.some((p) => p.x < -mx || p.y < -my || p.x > width + mx || p.y > height + my)) {
    return { quad: null, markers: best.markers, failure: "cropped" };
  }
  const lens = focal ?? estimateFocal(best.h, width, height) ?? DEFAULT_FOCAL;
  const cam = estimateCamera(best.h, width, height, lens) ?? estimateCamera(best.h, width, height);
  return cam
    ? { quad, markers: best.markers, camera: { x: cam[0], y: cam[1], z: cam[2] } }
    : { quad, markers: best.markers };
}

export function detectBedAlignment(img: RgbaImage): BedAlignment {
  return alignFromMarkers(detectArucoMarkers(img), img.width, img.height);
}

export function scaleBedAlignment(result: BedAlignment, sx: number, sy: number): BedAlignment {
  const map = (q: Quad) => q.map((p) => ({ x: (p.x + 0.5) * sx - 0.5, y: (p.y + 0.5) * sy - 0.5 })) as Quad;
  return {
    ...result,
    quad: result.quad && map(result.quad),
    markers: result.markers.map((m) => ({ ...m, corners: map(m.corners) })),
  };
}
