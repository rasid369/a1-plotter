import { describe, expect, it } from "vitest";
import { ARUCO_CODES, arucoBit, detectArucoMarkers, followArucoMarker, type ArucoMarker } from "../aruco";
import {
  alignFromMarkers,
  BED_MARKERS,
  bedMarkerCorners,
  detectBedAlignment,
  MARKER_SIZE,
  scaleBedAlignment,
  supportsBedAlignment,
} from "../bed-alignment";
import { BedTracker } from "../bed-tracker";
import { applyHomography, homographyFromPoints, type Quad, type RgbaImage } from "../homography";
import type { Point } from "../types";

const W = 640;
const H = 640;
const F = 480;

type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V): V => {
  const n = Math.hypot(...a);
  return [a[0] / n, a[1] / n, a[2] / n];
};
const crossV = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function camera(eye: V, up: V = [0, 1, 0]) {
  const fwd = unit(sub([128, 128, 0], eye));
  const right = unit(crossV(fwd, up));
  const down = crossV(fwd, right);
  const project = (p: Point, z = 0): Point => {
    const d = sub([p.x, p.y, z], eye);
    const depth = dot(d, fwd);
    return { x: W / 2 + (F * dot(d, right)) / depth, y: H / 2 + (F * dot(d, down)) / depth };
  };
  const unproject = (x: number, y: number, z: number): Point => {
    const a = (x - W / 2) / F;
    const b = (y - H / 2) / F;
    const dir: V = [0, 1, 2].map((i) => right[i] * a + down[i] * b + fwd[i]) as V;
    const t = (z - eye[2]) / dir[2];
    return { x: eye[0] + dir[0] * t, y: eye[1] + dir[1] * t };
  };
  return { project, unproject };
}

type Cam = ReturnType<typeof camera>;

function render(cam: Cam, opts: { ids?: number[]; shade?: boolean; noise?: number } = {}): RgbaImage {
  const ids = opts.ids ?? [0, 1, 2, 3];
  const data = new Uint8ClampedArray(W * H * 4).fill(255);
  let seed = 7;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff - 0.5;
  };
  const half = MARKER_SIZE / 2;
  const cell = MARKER_SIZE / 6;
  const value = (x: number, y: number) => {
    for (const id of ids) {
      const m = BED_MARKERS[id];
      const p = cam.unproject(x, y, m.z);
      const u = p.x - (m.x - half);
      const v = m.y + half - p.y;
      if (u < -4 || v < -4 || u > MARKER_SIZE + 4 || v > MARKER_SIZE + 4) continue;
      if (u < 0 || v < 0 || u >= MARKER_SIZE || v >= MARKER_SIZE) return 225;
      const c = Math.floor(u / cell) - 1;
      const r = Math.floor(v / cell) - 1;
      return r >= 0 && r < 4 && c >= 0 && c < 4 && arucoBit(ARUCO_CODES[id], r, c) ? 225 : 35;
    }
    return 110;
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = (value(x - 0.25, y - 0.25) + value(x + 0.25, y + 0.25)) / 2;
      if (opts.shade) v *= 0.45 + (0.55 * (x + y)) / (W + H);
      if (opts.noise) v += rand() * opts.noise;
      const i = (y * W + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = v;
    }
  }
  return { width: W, height: H, data };
}

function expected(cam: Cam): Point[] {
  return [
    { x: 0, y: 0 },
    { x: 256, y: 0 },
    { x: 256, y: 256 },
    { x: 0, y: 256 },
  ].map((p) => cam.project(p));
}

function expectNear(actual: Quad | null, want: Point[], tol: number) {
  expect(actual).not.toBeNull();
  actual!.forEach((p, i) => expect(Math.hypot(p.x - want[i].x, p.y - want[i].y)).toBeLessThan(tol));
}

function ideal(cam: Cam, ids = [0, 1, 2, 3]): ArucoMarker[] {
  return ids.map((id) => ({
    id,
    errors: 0,
    contrast: 100,
    corners: bedMarkerCorners(id).map((p) => cam.project(p, BED_MARKERS[id].z)) as Quad,
  }));
}

const top = camera([128, 120, 420]);
const tilted = camera([80, -60, 400]);

describe("homographyFromPoints", () => {
  it("fits a perspective transform through many points", () => {
    const src = [0, 1, 2, 3].flatMap((id) => bedMarkerCorners(id));
    const dst = src.map((p) => tilted.project(p));
    const h = homographyFromPoints(src, dst);
    const p = applyHomography(h!, { x: 100, y: 50 })!;
    const want = tilted.project({ x: 100, y: 50 });
    expect(p.x).toBeCloseTo(want.x, 4);
    expect(p.y).toBeCloseTo(want.y, 4);
  });

  it("rejects too few or collinear points", () => {
    const line = [0, 1, 2, 3, 4].map((i) => ({ x: i, y: i }));
    expect(homographyFromPoints(line.slice(0, 3), line.slice(0, 3))).toBeNull();
    expect(homographyFromPoints(line, line)).toBeNull();
  });
});

describe("detectArucoMarkers", () => {
  it.each([
    ["upright", [0, 1, 0]],
    ["quarter turn", [1, 0, 0]],
    ["upside down", [0, -1, 0]],
    ["three quarter turn", [-1, 0, 0]],
  ] as [string, V][])("reads every id and corner order when %s", (_, up) => {
    const cam = camera([128, 128, 420], up);
    const found = detectArucoMarkers(render(cam));
    for (const want of ideal(cam)) {
      expectNear(found.find((m) => m.id === want.id)?.corners ?? null, want.corners, 1.5);
    }
  });
});

describe("detectBedAlignment", () => {
  it("aligns a tilted photo with shading and noise", () => {
    const result = detectBedAlignment(render(tilted, { shade: true, noise: 24 }));
    expect(result.markers).toHaveLength(4);
    expectNear(result.quad, expected(tilted), 3);
  });

  it("aligns with three markers", () => {
    const result = detectBedAlignment(render(top, { ids: [0, 1, 3] }));
    expect(result.markers).toHaveLength(3);
    expectNear(result.quad, expected(top), 3);
  });

  it("reports missing markers on a photo without them", () => {
    const result = detectBedAlignment(render(top, { ids: [], noise: 40 }));
    expect(result).toEqual({ quad: null, markers: [], failure: "markers" });
  });
});

function shifted(img: RgbaImage, dx: number, dy: number): RgbaImage {
  const data = new Uint8ClampedArray(img.data.length).fill(110);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const sx = x - dx;
      const sy = y - dy;
      if (sx < 0 || sy < 0 || sx >= W || sy >= H) continue;
      data.set(img.data.subarray((sy * W + sx) * 4, (sy * W + sx) * 4 + 4), (y * W + x) * 4);
    }
  }
  return { width: W, height: H, data };
}

function halfTurn(img: RgbaImage): RgbaImage {
  const data = img.data.slice();
  new Uint32Array(data.buffer).reverse();
  return { width: W, height: H, data };
}

describe("BedTracker", () => {
  const frame = render(tilted);
  const blank = render(tilted, { ids: [] });

  it("locks on and follows a moving camera", () => {
    const tracker = new BedTracker();
    const first = tracker.update(frame, 0);
    expect(first).toMatchObject({ state: "tracking", markers: 4 });
    expectNear(first.quad, expected(tilted), 3);
    let last = first;
    for (let i = 1; i <= 6; i++) {
      last = tracker.update(shifted(frame, i * 6, i * 3), i * 50);
      expect(last.state).toBe("tracking");
    }
    const still = shifted(frame, 36, 18);
    for (let i = 7; i < 20; i++) last = tracker.update(still, i * 50);
    expectNear(last.quad, expected(tilted).map((p) => ({ x: p.x + 36, y: p.y + 18 })), 3);
  });

  it("follows a fast pan without lagging behind", () => {
    const tracker = new BedTracker();
    tracker.update(frame, 0);
    let last = tracker.update(frame, 33);
    for (let i = 1; i <= 4; i++) {
      last = tracker.update(shifted(frame, i * 16, -i * 8), 33 + i * 33);
      expect(last.state).toBe("tracking");
      expectNear(last.quad, expected(tilted).map((p) => ({ x: p.x + i * 16, y: p.y - i * 8 })), 3);
    }
  });

  it("keeps tracking with three markers", () => {
    const tracker = new BedTracker();
    tracker.update(frame, 0);
    const result = tracker.update(render(tilted, { ids: [0, 1, 2] }), 50);
    expect(result).toMatchObject({ state: "tracking", markers: 3 });
  });

  it("holds briefly, then hides and reacquires", () => {
    const tracker = new BedTracker();
    expect(tracker.update(blank, 0)).toMatchObject({ state: "searching", quad: null });
    const locked = tracker.update(frame, 100);
    expect(tracker.update(blank, 300)).toMatchObject({ state: "holding", quad: locked.quad });
    expect(tracker.update(blank, 1000)).toMatchObject({ state: "searching", quad: null });
    expect(tracker.update(frame, 1100).state).toBe("tracking");
  });

  it("ignores a one-frame jump but accepts a confirmed one", () => {
    const turned = halfTurn(frame);
    const tracker = new BedTracker();
    tracker.update(frame, 0);
    const locked = tracker.update(frame, 50);
    expect(tracker.update(turned, 100)).toMatchObject({ state: "holding", quad: locked.quad });
    expect(tracker.update(frame, 150)).toMatchObject({ state: "tracking" });
    tracker.update(frame, 200);
    expect(tracker.update(turned, 250).state).toBe("holding");
    const moved = tracker.update(turned, 300);
    expect(moved.state).toBe("tracking");
    expectNear(moved.quad, expected(tilted).map((p) => ({ x: W - 1 - p.x, y: H - 1 - p.y })), 3);
  });
});

describe("followArucoMarker", () => {
  it("snaps to a displaced marker and rejects the wrong id", () => {
    const img = render(tilted);
    const want = ideal(tilted)[1].corners;
    const guess = want.map((p) => ({ x: p.x + 12, y: p.y - 9 })) as Quad;
    expectNear(followArucoMarker(img, 1, guess, 20)?.corners ?? null, want, 1.5);
    expect(followArucoMarker(img, 2, guess, 20)).toBeNull();
  });
});

describe("alignFromMarkers", () => {
  it("compensates for marker height", () => {
    expectNear(alignFromMarkers(ideal(tilted), W, H).quad, expected(tilted), 1);
  });

  it("drops one misplaced marker", () => {
    const markers = ideal(top);
    markers[2] = { ...markers[2], corners: markers[2].corners.map((p) => ({ x: p.x - 80, y: p.y + 60 })) as Quad };
    const result = alignFromMarkers(markers, W, H);
    expect(result.markers.map((m) => m.id)).toEqual([0, 1, 3]);
  });

  it("rejects swapped markers", () => {
    const markers = ideal(top, [0, 1, 2]).map((m, i, all) => ({ ...m, id: all[(i + 1) % 3].id }));
    expect(alignFromMarkers(markers, W, H).failure).toBe("mismatch");
  });

  it("keeps corners slightly outside the photo and rejects cropped beds", () => {
    const shift = (dx: number) =>
      ideal(top).map((m) => ({ ...m, corners: m.corners.map((p) => ({ x: p.x + dx, y: p.y })) as Quad }));
    const left = expected(top)[0].x;
    const slight = alignFromMarkers(shift(-left - 10), W, H);
    expect(Math.abs(slight.quad![0].x + 10)).toBeLessThan(2);
    expect(alignFromMarkers(shift(-left - 100), W, H).failure).toBe("cropped");
  });

  it("scales results and only supports the 256 mm bed", () => {
    const result = alignFromMarkers(ideal(top), W, H);
    const half = scaleBedAlignment(result, 0.5, 0.5);
    expect(half.quad![0].x).toBeCloseTo((result.quad![0].x + 0.5) / 2 - 0.5, 6);
    expect(supportsBedAlignment(256, 256)).toBe(true);
    expect(supportsBedAlignment(180, 180)).toBe(false);
  });
});
