import { describe, expect, it } from "vitest";
import { arViewUrl } from "../ar-preview";
import { alignFromMarkers, BED_MARKERS, bedMarkerCorners, estimateFocal } from "../bed-alignment";
import { createNewProjectDocument } from "../document";
import { homographyFromQuads, type Quad } from "../homography";
import { DEFAULT_MACHINE } from "../machine-defaults";
import { parseProject, serializeProject } from "../project";
import {
  appearOnSurface,
  measureSurfaceHeight,
  parseSurfaceHeight,
  penFromSurface,
  raiseBedQuad,
  surfaceGuide,
} from "../surface-height";
import type { Point } from "../types";

const W = 1000;
const H = 1000;
type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V): V => {
  const n = Math.hypot(...a);
  return [a[0] / n, a[1] / n, a[2] / n];
};
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const BED: Quad = [
  { x: 0, y: 0 },
  { x: 256, y: 0 },
  { x: 256, y: 256 },
  { x: 0, y: 256 },
];

function view(eye: V, f = 750) {
  const fwd = unit(sub([128, 128, 0], eye));
  const right = unit(cross(fwd, [0, 1, 0]));
  const down = cross(fwd, right);
  const project = (p: Point, z = 0): Point => {
    const d = sub([p.x, p.y, z], eye);
    const depth = dot(d, fwd);
    return { x: W / 2 + (f * dot(d, right)) / depth, y: H / 2 + (f * dot(d, down)) / depth };
  };
  const found = alignFromMarkers(
    BED_MARKERS.map((m, id) => ({
      id,
      errors: 0,
      contrast: 100,
      corners: bedMarkerCorners(id).map((p) => project(p, m.z)) as Quad,
    })),
    W,
    H,
  );
  const base = { quad: found.quad!, camera: found.camera! };
  return { ...base, project, mark: (p: Point, z: number) => ({ ...base, point: project(p, z) }) };
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const spot = { x: 150, y: 110 };

describe("surface height", () => {
  it("clamps to the supported range", () => {
    expect(parseSurfaceHeight(undefined)).toBe(0);
    expect(parseSurfaceHeight(-5)).toBe(0);
    expect(parseSurfaceHeight(500)).toBe(80);
    expect(parseSurfaceHeight(12.34)).toBe(12.3);
  });

  it("estimates the focal length only from a tilted view", () => {
    const tilted = view([60, -220, 520], 950);
    expect(estimateFocal(homographyFromQuads(BED, tilted.quad)!, W, H)).toBeCloseTo(0.95, 1);
    expect(Math.abs(tilted.camera.z - 520)).toBeLessThan(15);
    const top = view([128, 120, 500]);
    expect(estimateFocal(homographyFromQuads(BED, top.quad)!, W, H)).toBeNull();
    expect(Math.abs(top.camera.z - 500)).toBeLessThan(5);
  });

  it("projects the raised plane", () => {
    const v = view([80, -100, 450]);
    expect(raiseBedQuad(v.quad, v.camera, 0)).toBe(v.quad);
    expect(raiseBedQuad(v.quad, undefined, 30)).toBe(v.quad);
    raiseBedQuad(v.quad, v.camera, 30).forEach((p, i) => expect(dist(p, v.project(BED[i], 30))).toBeLessThan(1.5));
  });

  it("maps a pen point onto the surface and back", () => {
    const camera = { x: 80, y: -40, z: 450 };
    const pen = { x: 150, y: 110 };
    const shown = appearOnSurface(pen, camera, 40);
    expect(shown.x).not.toBeCloseTo(pen.x, 3);
    const back = penFromSurface(shown, camera, 40);
    expect(back.x).toBeCloseTo(pen.x, 6);
    expect(back.y).toBeCloseTo(pen.y, 6);
    expect(appearOnSurface(pen, camera, 0)).toEqual(pen);
    expect(penFromSurface(pen, undefined, 40)).toEqual(pen);
  });

  it("measures thickness from two views", () => {
    const a = view([80, -100, 450]);
    const b = view([330, -40, 420]);
    for (const z of [0, 12, 30, 70]) {
      const r = measureSurfaceHeight(a.mark(spot, z), b.mark(spot, z));
      expect(r.ok).toBe(true);
      if (r.ok) expect(Math.abs(r.height - z)).toBeLessThan(1);
    }
    const [g0, g1] = surfaceGuide(a.mark(spot, 30), b)!;
    const p = b.project(spot, 30);
    const off = Math.abs((g1.x - g0.x) * (p.y - g0.y) - (g1.y - g0.y) * (p.x - g0.x)) / dist(g0, g1);
    expect(off).toBeLessThan(1.5);
  });

  it("rejects similar angles, mismatched points and impossible heights", () => {
    const a = view([80, -100, 450]);
    const near = view([90, -100, 450]);
    const b = view([330, -40, 420]);
    expect(measureSurfaceHeight(a.mark(spot, 30), near.mark(spot, 30))).toEqual({ ok: false, reason: "angle" });
    expect(measureSurfaceHeight(a.mark(spot, 30), b.mark({ x: 200, y: 60 }, 30))).toEqual({
      ok: false,
      reason: "mismatch",
    });
    expect(measureSurfaceHeight(a.mark(spot, 120), b.mark(spot, 120))).toEqual({ ok: false, reason: "range" });
  });

  it("persists in the project and carries over to a new one", () => {
    const doc = { name: "t", objects: [], surfaceHeight: 30 };
    expect(parseProject(serializeProject(doc, DEFAULT_MACHINE)).doc.surfaceHeight).toBe(30);
    expect(parseProject(serializeProject({ name: "t", objects: [] }, DEFAULT_MACHINE)).doc.surfaceHeight).toBeUndefined();
    expect(createNewProjectDocument(doc, "n").surfaceHeight).toBe(30);
  });

  it("adds the thickness to the AR link fragment", () => {
    expect(arViewUrl("https://r.test/ar/a#t=x", 30)).toBe("https://r.test/ar/a#t=x&h=30");
    expect(arViewUrl("https://r.test/ar/a#t=x", 0)).toBe("https://r.test/ar/a#t=x");
  });
});
