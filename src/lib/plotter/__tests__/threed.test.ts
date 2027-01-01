import { describe, expect, it } from "vitest";
import {
  buildCubeMesh,
  buildSphereMesh,
  projectPoint,
  projectPolylines3D,
  renderHeightFieldScanlines,
  sliceMeshWithPlanes,
  v3,
  type Camera3D,
} from "@/lib/plotter/threed";
import { generate } from "@/lib/plotter/generators/run";
import { toolById } from "@/lib/plotter/generators/registry";
import { defaultValues } from "@/lib/plotter/generators/types";
import type { Polyline } from "@/lib/plotter/types";

const AREA = { x: 20, y: 20, w: 200, h: 200 };

function assertValidPaths(paths: Polyline[]) {
  expect(paths.length).toBeGreaterThan(0);
  let pts = 0;
  for (const path of paths) {
    expect(path.length).toBeGreaterThanOrEqual(2);
    for (const pt of path) {
      expect(Number.isFinite(pt.x)).toBe(true);
      expect(Number.isFinite(pt.y)).toBe(true);
      pts++;
    }
  }
  expect(pts).toBeLessThan(120_000);
}

describe("3D math & occlusion engine", () => {
  const cam: Camera3D = { yaw: 30, pitch: 22, roll: 0, perspective: 0.25 };

  it("projects finite 3D coordinates with perspective foreshortening", () => {
    const front = projectPoint(v3(1, 0, 1), cam);
    const back = projectPoint(v3(1, 0, -1), cam);
    expect(Number.isFinite(front.x)).toBe(true);
    expect(Number.isFinite(front.y)).toBe(true);
    expect(front.z).not.toBe(back.z);
  });

  it("occludes polylines behind an opaque mesh when hiddenLines = hide", () => {
    const cube = buildCubeMesh(1.4, 1.4, 1.4, 2);
    const throughLine: [ReturnType<typeof v3>, ReturnType<typeof v3>] = [
      v3(-2, 0, -2),
      v3(2, 0, -2),
    ];
    const hidden = projectPolylines3D([throughLine], { ...cam, yaw: 0, pitch: 0 }, {
      occluders: cube,
      hiddenLines: true,
      sampleStep: 0.05,
    });
    const shown = projectPolylines3D([throughLine], { ...cam, yaw: 0, pitch: 0 }, {
      occluders: cube,
      hiddenLines: false,
      sampleStep: 0.05,
    });
    // The middle segment behind the cube is split/clipped when hiddenLines is enabled
    expect(shown.length).toBe(1);
    expect(hidden.length).toBeGreaterThanOrEqual(2);
  });

  it("slices a sphere mesh into clean horizontal topographic contours", () => {
    const sphere = buildSphereMesh(20, 14, 1, 1, 1);
    const slices = sliceMeshWithPlanes(sphere, 7, 0, 0);
    expect(slices.length).toBeGreaterThanOrEqual(5);
    for (const ring of slices) {
      expect(ring.length).toBeGreaterThanOrEqual(4);
    }
  });

  it("renders horizon-occluded scanlines from a synthetic height field", () => {
    const grid = Array.from({ length: 12 }, (_, r) =>
      Array.from({ length: 24 }, (_, c) => {
        const u = c / 23 - 0.5;
        const v = r / 11 - 0.5;
        return Math.exp(-(u * u + v * v) * 14);
      }),
    );
    const paths = renderHeightFieldScanlines(grid, {
      width: 2,
      depth: 1.6,
      yaw: 0,
      pitch: 42,
      heightScale: 0.5,
      occlude: true,
    });
    assertValidPaths(paths);
  });
});

describe("7 parametric 3D generator tools", () => {
  const toolIds = [
    "volume",
    "shape-studio-3d",
    "solid",
    "relief",
    "extrusion",
    "rendered-solid",
    "letters-3d",
  ];

  it("Rendered Solid default fills the sphere with tonal hatching", async () => {
    const tool = toolById("rendered-solid")!;
    const values = defaultValues(tool.params);
    values.seed = 42;
    const filled = await generate(tool, values, {
      image: null,
      area: AREA,
      size: 100,
    });
    const outline = await generate(
      tool,
      { ...values, hatching: "none", castShadow: false },
      { image: null, area: AREA, size: 100 },
    );
    assertValidPaths(filled);
    const lenOf = (paths: typeof filled) =>
      paths.reduce(
        (sum, path) =>
          sum +
          path.slice(1).reduce((s, pt, i) => s + Math.hypot(pt.x - path[i].x, pt.y - path[i].y), 0),
        0,
      );
    const noShadow = await generate(
      tool,
      { ...values, castShadow: false },
      { image: null, area: AREA, size: 100 },
    );
    expect(noShadow.length).toBeGreaterThanOrEqual(outline.length + 80);
    expect(lenOf(noShadow)).toBeGreaterThan(lenOf(outline) + 200);
    expect(filled.length).toBeGreaterThan(outline.length * 3);
  });

  it.each(toolIds)("%s generates deterministic, finite paths", async (id) => {
    const tool = toolById(id);
    expect(tool).toBeDefined();
    const values = defaultValues(tool!.params);
    if ("seed" in values) values.seed = 42;
    const first = await generate(tool!, values, { image: null, area: AREA, size: 100 });
    const second = await generate(tool!, values, { image: null, area: AREA, size: 100 });
    assertValidPaths(first);
    expect(first).toEqual(second);
  });

  it("3D Shape Studio renders knots, sculptural forms, and gyroid labyrinth across styles", async () => {
    const studio = toolById("shape-studio-3d")!;
    const base = defaultValues(studio.params);
    for (const form of ["trefoil", "vase", "mobius", "gyroid"]) {
      const paths = await generate(
        studio,
        { ...base, form, slices: 12, detail: 16, seed: 7 },
        { image: null, area: AREA, size: 90 },
      );
      assertValidPaths(paths);
    }
    for (const style of ["planes", "mesh", "spiral", "twisted"]) {
      for (const form of ["torus", "vase", "cube"]) {
        const paths = await generate(
          studio,
          { ...base, form, style, slices: 10, detail: 16, seed: 7 },
          { image: null, area: AREA, size: 90 },
        );
        assertValidPaths(paths);
      }
    }
  });
});
