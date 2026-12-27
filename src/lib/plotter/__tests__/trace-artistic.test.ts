import { describe, expect, it } from "vitest";
import { buildTspTour } from "../trace-stipple-tsp";
import { DEFAULT_TRACE_SETTINGS } from "../trace";
import { tracePathsCore, type GrayImage } from "../trace-core";

function makePortraitGradient(w: number, h: number): GrayImage {
  const data = new Uint8Array(w * h);
  const cx = w / 2;
  const cy = h / 2;
  const maxR = Math.hypot(cx, cy);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.hypot(x - cx, y - cy) / maxR;
      data[y * w + x] = Math.round(Math.min(255, Math.max(0, d * 280)));
    }
  }
  return { width: w, height: h, data };
}

describe("Iconic photo-to-vector modes (Spiral, Squiggle, Voronoi Stipple + TSP)", () => {
  const img = makePortraitGradient(64, 64);

  it("Continuous Spiral Portrait outputs 1 single unbroken polyline within target bounds", () => {
    const paths = tracePathsCore(img, {
      ...DEFAULT_TRACE_SETTINGS,
      mode: "spiral",
      spiralSpacing: 2.2,
      waveAmplitude: 0.9,
      waveFrequency: 2.2,
    });
    expect(paths).toHaveLength(1);
    expect(paths[0].length).toBeGreaterThan(100);
    for (const p of paths[0]) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
      expect(p.x).toBeGreaterThanOrEqual(-5);
      expect(p.x).toBeLessThanOrEqual(105);
    }
  });

  it("Squiggle Lines produces wavy scanlines and optional single-line zigzag connection", () => {
    const disconnected = tracePathsCore(img, {
      ...DEFAULT_TRACE_SETTINGS,
      mode: "squiggle",
      squiggleLines: 18,
      squiggleConnect: false,
      waveAmplitude: 1.0,
    });
    expect(disconnected.length).toBeGreaterThanOrEqual(8);
    expect(disconnected.length).toBeLessThanOrEqual(18);

    const connected = tracePathsCore(img, {
      ...DEFAULT_TRACE_SETTINGS,
      mode: "squiggle",
      squiggleLines: 18,
      squiggleConnect: true,
      waveAmplitude: 1.0,
    });
    expect(connected).toHaveLength(1);
    expect(connected[0].length).toBeGreaterThan(100);
  });

  it("Voronoi Stipple + TSP creates 1 continuous tour when tspConnect is true and dot segments when false", () => {
    const tsp = tracePathsCore(img, {
      ...DEFAULT_TRACE_SETTINGS,
      mode: "stipple-tsp",
      stippleCount: 150,
      relaxSteps: 3,
      tspConnect: true,
    });
    expect(tsp).toHaveLength(1);
    expect(tsp[0].length).toBeGreaterThan(20);

    const dots = tracePathsCore(img, {
      ...DEFAULT_TRACE_SETTINGS,
      mode: "stipple-tsp",
      stippleCount: 120,
      relaxSteps: 2,
      tspConnect: false,
    });
    expect(dots.length).toBeGreaterThan(20);
    expect(dots[0].length).toBeGreaterThanOrEqual(2);
  });

  it("2-opt TSP tour shortens a crossed square into an uncrossed path", () => {
    const xs = new Float32Array([0, 10, 0, 10]);
    const ys = new Float32Array([0, 10, 10, 0]);
    const tour = buildTspTour(xs, ys);
    expect(tour).toHaveLength(4);
    let len = 0;
    for (let i = 1; i < tour.length; i++) {
      const a = tour[i - 1];
      const b = tour[i];
      len += Math.hypot(xs[b] - xs[a], ys[b] - ys[a]);
    }
    expect(len).toBeCloseTo(30, 3);
  });
});
