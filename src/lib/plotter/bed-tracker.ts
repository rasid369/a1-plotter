import { detectArucoMarkers, followArucoMarker, type ArucoMarker, type DetectOptions } from "./aruco";
import {
  ALIGN_BED_SIZE,
  alignFromMarkers,
  BED_MARKERS,
  bedMarkerCorners,
  DEFAULT_FOCAL,
  estimateFocal,
  MARKER_SIZE,
  MIN_MARKERS,
  type BedAlignment,
  type CameraPosition,
} from "./bed-alignment";
import { applyHomography, homographyFromQuads, type Quad, type RgbaImage } from "./homography";
import type { Point } from "./types";

type TrackRegion = { x: number; y: number; width: number; height: number };

export type TrackResult = {
  /** Bed corners in frame pixels, or null when the bed is not tracked. */
  quad: Quad | null;
  markers: number;
  state: "searching" | "tracking" | "holding";
  camera?: CameraPosition;
};

const HOLD_MS = 500;
/** Live view may keep a bed corner off screen while three markers stay visible. */
const MAX_OUTSIDE = 0.5;
const BED: Quad = [
  { x: 0, y: 0 },
  { x: ALIGN_BED_SIZE, y: 0 },
  { x: ALIGN_BED_SIZE, y: ALIGN_BED_SIZE },
  { x: 0, y: ALIGN_BED_SIZE },
];

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const sideOf = (q: Quad) => (dist(q[0], q[1]) + dist(q[1], q[2]) + dist(q[2], q[3]) + dist(q[3], q[0])) / 4;
const centreOf = (q: Quad): Point => ({
  x: (q[0].x + q[1].x + q[2].x + q[3].x) / 4,
  y: (q[0].y + q[1].y + q[2].y + q[3].y) / 4,
});
const maxShift = (a: Quad, b: Quad) => Math.max(...a.map((p, i) => dist(p, b[i])));
const moved = (q: Quad, dx: number, dy: number) => q.map((p) => ({ x: p.x + dx, y: p.y + dy })) as Quad;

function searchOptions(img: RgbaImage, attempt: number): DetectOptions {
  const s = Math.max(img.width, img.height) / 1000;
  const r = (n: number) => Math.max(5, Math.round(n * s));
  // Alternate threshold sets so one frame stays cheap while harder scenes still get covered.
  const passes: [number, number][] =
    attempt % 2 === 0
      ? [
          [r(14), 8],
          [r(40), 12],
        ]
      : [
          [r(24), 10],
          [r(9), 6],
          [r(60), 20],
        ];
  return { passes, retries: 24 };
}

function regionAround(expected: Quad, width: number, height: number, reach: number): TrackRegion | null {
  const c = centreOf(expected);
  const side = sideOf(expected);
  if (!(side > 8)) return null;
  const r = side * reach;
  const x = Math.max(0, Math.floor(c.x - r));
  const y = Math.max(0, Math.floor(c.y - r));
  const w = Math.min(width, Math.ceil(c.x + r)) - x;
  const h = Math.min(height, Math.ceil(c.y + r)) - y;
  return w < 32 || h < 32 ? null : { x, y, width: w, height: h };
}

function crop(img: RgbaImage, { x, y, width, height }: TrackRegion): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row++) {
    const from = ((y + row) * img.width + x) * 4;
    data.set(img.data.subarray(from, from + width * 4), row * width * 4);
  }
  return { width, height, data };
}

function findNear(
  img: RgbaImage,
  id: number,
  expected: Quad,
  range: number,
  reach: number,
  quick = false,
): ArucoMarker | null {
  const region = regionAround(expected, img.width, img.height, reach);
  if (!region) return null;
  const part = crop(img, region);
  const side = sideOf(expected);
  const found =
    followArucoMarker(part, id, moved(expected, -region.x, -region.y), range) ??
    (quick ? undefined : detectArucoMarkers(part, {
      passes: [
        [Math.max(5, Math.round(side * 0.25)), 8],
        [Math.max(8, Math.round(side * 0.6)), 12],
      ],
      maxExtent: 1,
      retries: 6,
      enough: 1,
    }).find((m) => m.id === id));
  return found ? { ...found, corners: moved(found.corners, region.x, region.y) } : null;
}

function expectedMarkers(quad: Quad): (Quad | null)[] {
  const h = homographyFromQuads(BED, quad);
  return BED_MARKERS.map((_, id) => {
    if (!h) return null;
    const pts = bedMarkerCorners(id).map((p) => applyHomography(h, p));
    return pts.every((p) => p) ? (pts as Quad) : null;
  });
}

/** Follows the bed across video frames. */
export class BedTracker {
  private raw: Quad | null = null;
  private smooth: Quad | null = null;
  private pending: Quad | null = null;
  private velocity: Point = { x: 0, y: 0 };
  private lastSeen = 0;
  private misses = 0;
  private attempt = 0;
  private frame = 0;
  private known = new Set<number>();
  private camera: CameraPosition | undefined;
  private focal = DEFAULT_FOCAL;
  private focalSamples = 0;

  reset() {
    this.raw = this.smooth = this.pending = null;
    this.velocity = { x: 0, y: 0 };
    this.known.clear();
    this.camera = undefined;
  }

  update(img: RgbaImage, now: number): TrackResult {
    this.frame++;
    let result = this.raw ? this.track(img, now) : null;
    if (!result?.quad && (!this.raw || this.pending || this.misses % 2 === 0)) {
      result = alignFromMarkers(
        detectArucoMarkers(img, searchOptions(img, this.attempt++)),
        img.width,
        img.height,
        MAX_OUTSIDE,
        this.focal,
      );
    }
    const count = result?.markers.length ?? 0;
    const next = result?.quad ?? null;

    if (next && this.raw && maxShift(next, this.raw) > sideOf(this.raw) * 0.4) {
      // A sudden jump must be confirmed by the following frame.
      if (!this.pending || maxShift(next, this.pending) > sideOf(next) * 0.25) {
        this.pending = next;
        return this.hold(now, count);
      }
      this.smooth = null;
    }
    if (!next) {
      this.pending = null;
      return this.hold(now, count);
    }

    if (this.raw && this.smooth) {
      const dt = Math.max(8, now - this.lastSeen);
      const a = centreOf(this.raw);
      const b = centreOf(next);
      this.velocity = { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt };
    } else {
      this.velocity = { x: 0, y: 0 };
    }
    this.pending = null;
    this.raw = next;
    this.lastSeen = now;
    this.misses = 0;
    this.known = new Set(result!.markers.map((m) => m.id));
    const cam = result!.camera;
    if (count === BED_MARKERS.length) {
      const h = homographyFromQuads(BED, next);
      const f = h && estimateFocal(h, img.width, img.height);
      if (f) {
        // The lens stays the same, so average its estimate over the session.
        this.focalSamples = Math.min(60, this.focalSamples + 1);
        this.focal += (f - this.focal) / (this.focalSamples + 2);
      }
    }
    if (!this.smooth) {
      this.smooth = next;
      this.camera = cam;
    } else {
      // Frames are shown in sync with their pose, so only measurement noise is damped.
      const motion = maxShift(next, this.smooth) / sideOf(next);
      const k = Math.min(1, Math.max(0.5, 0.5 + (motion - 0.001) * 200));
      this.smooth = this.smooth.map((p, i) => ({
        x: p.x + (next[i].x - p.x) * k,
        y: p.y + (next[i].y - p.y) * k,
      })) as Quad;
      const prev = this.camera;
      const c = Math.max(0.15, (k - 0.5) * 2);
      this.camera =
        cam && prev
          ? { x: prev.x + (cam.x - prev.x) * c, y: prev.y + (cam.y - prev.y) * c, z: prev.z + (cam.z - prev.z) * c }
          : (cam ?? prev);
    }
    return { quad: this.smooth, markers: count, state: "tracking", camera: this.camera };
  }

  private hold(now: number, markers: number): TrackResult {
    this.misses++;
    // Slow devices still get one grace frame.
    if (this.smooth && (now - this.lastSeen <= HOLD_MS || this.misses === 1)) {
      return { quad: this.smooth, markers, state: "holding", camera: this.camera };
    }
    this.reset();
    return { quad: null, markers, state: "searching" };
  }

  private track(img: RgbaImage, now: number): BedAlignment {
    const raw = this.raw!;
    const dt = Math.min(100, Math.max(0, now - this.lastSeen));
    const markerSide = (sideOf(raw) / ALIGN_BED_SIZE) * MARKER_SIZE;
    let dx = this.velocity.x * dt;
    let dy = this.velocity.y * dt;
    const lead = Math.hypot(dx, dy);
    const cap = markerSide * 0.8;
    if (lead > cap) {
      dx *= cap / lead;
      dy *= cap / lead;
    }
    const expected = expectedMarkers(raw);
    const range = markerSide * (0.6 + Math.min(0.5, this.misses * 0.25));
    const found: ArucoMarker[] = [];
    // Start with known markers so the first hit corrects the guess for the rest.
    const order = [0, 1, 2, 3].sort((a, b) => Number(this.known.has(b)) - Number(this.known.has(a)));
    for (const id of order) {
      const q = expected[id];
      if (!q) continue;
      const r = found.length ? markerSide * 0.4 : range;
      const quick = !this.known.has(id) && this.frame % 6 !== 0;
      const m = findNear(img, id, moved(q, dx, dy), r, 0.9 + r / markerSide, quick);
      if (!m || sideOf(m.corners) < markerSide * 0.5) continue;
      found.push(m);
      let sx = 0;
      let sy = 0;
      for (const f of found) {
        const a = centreOf(expected[f.id]!);
        const b = centreOf(f.corners);
        sx += b.x - a.x;
        sy += b.y - a.y;
      }
      dx = sx / found.length;
      dy = sy / found.length;
    }
    if (found.length < MIN_MARKERS) {
      for (const id of order) {
        const q = expected[id];
        if (!q || this.known.has(id) || this.frame % 6 === 0) continue;
        const m = findNear(img, id, moved(q, dx, dy), markerSide * 0.5, 1.4);
        if (m) found.push(m);
      }
    }
    return alignFromMarkers(found, img.width, img.height, MAX_OUTSIDE, this.focal);
  }
}
