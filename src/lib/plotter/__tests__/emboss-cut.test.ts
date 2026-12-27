import { describe, expect, it } from "vitest";
import { ADV_MODIFIERS } from "@/lib/plotter/advanced-modifiers";
import { generate } from "@/lib/plotter/generators/run";
import { toolById } from "@/lib/plotter/generators/registry";
import { defaultValues, type GreyImage } from "@/lib/plotter/generators/types";
import { booleanOp } from "@/lib/plotter/shape-ops";
import type { Polyline } from "@/lib/plotter/types";

const AREA = { x: 20, y: 20, w: 200, h: 200 };

function syntheticImage(width = 48, height = 48): GreyImage {
  const data = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = (x / (width - 1)) * 2 - 1;
      const v = (y / (height - 1)) * 2 - 1;
      const r = Math.hypot(u, v);
      const val = Math.round(Math.max(0, Math.min(255, (1 - Math.exp(-r * r * 3)) * 255)));
      data[y * width + x] = val;
    }
  }
  return { width, height, data };
}

function assertFinitePaths(paths: Polyline[]) {
  expect(paths.length).toBeGreaterThan(0);
  for (const path of paths) {
    expect(path.length).toBeGreaterThanOrEqual(2);
    for (const pt of path) {
      expect(Number.isFinite(pt.x)).toBe(true);
      expect(Number.isFinite(pt.y)).toBe(true);
    }
  }
}

describe("Emboss image relief generator", () => {
  const img = syntheticImage();
  const tool = toolById("emboss")!;

  it.each(["lines", "mesh", "topography", "bars"])(
    "produces finite paths in %s mode",
    async (mode) => {
      const values = { ...defaultValues(tool.params), mode, lines: 22 };
      const paths = await generate(tool, values, { image: img, area: AREA, size: 100 });
      assertFinitePaths(paths);
    },
  );
});

describe("Cut Shapes parametric generator", () => {
  const tool = toolById("cut-shapes")!;

  it("defaults to role = cut and builds exact real-world dimensions", async () => {
    expect(tool.defaultRole).toBe("cut");
    const values = { ...defaultValues(tool.params), shape: "rectangle", width: 85, height: 55 };
    const paths = await generate(tool, values, { image: null, area: AREA, size: 100 });
    assertFinitePaths(paths);
    const xs = paths.flat().map((p) => p.x);
    const ys = paths.flat().map((p) => p.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(85, 1);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(55, 1);
  });

  it("generates a default top punch hole for Tag (with hole) even when holeDiameter is 0", async () => {
    const values = { ...defaultValues(tool.params), shape: "tag", holeDiameter: 0, innerBorder: 0 };
    const paths = await generate(tool, values, { image: null, area: AREA, size: 100 });
    assertFinitePaths(paths);
    expect(paths.length).toBe(2);
  });

  it.each([
    "rounded",
    "rectangle",
    "circle",
    "tag",
    "coaster",
    "hexagon",
    "star",
    "heart",
    "arch",
    "ticket",
  ])("generates valid paths for template %s", async (shape) => {
    const values = { ...defaultValues(tool.params), shape, innerBorder: 3 };
    const paths = await generate(tool, values, { image: null, area: AREA, size: 100 });
    assertFinitePaths(paths);
    // Tag includes outer contour + hole; innerBorder adds another contour
    if (shape === "tag") expect(paths.length).toBeGreaterThanOrEqual(2);
  });
});

describe("Filter advanced modifier & Boolean XOR", () => {
  const filterTool = ADV_MODIFIERS.find((m) => m.id === "line-filter")!;

  it("removes short specks and duplicate overlapping lines", () => {
    const paths: Polyline[] = [
      [{ x: 0, y: 0 }, { x: 0.2, y: 0 }], // tiny speck (len 0.2)
      [{ x: 0, y: 0 }, { x: 20, y: 0 }], // keeper
      [{ x: 20, y: 0 }, { x: 0, y: 0 }], // reversed duplicate
      [{ x: 0, y: 10 }, { x: 15, y: 10 }], // keeper
    ];
    const out = filterTool.run([paths], {
      minLength: 0.6,
      maxLength: 0,
      keepEvery: 1,
      keepPercent: 100,
      dropDuplicates: true,
      seed: 1,
    });
    expect(out).not.toBeNull();
    expect(out!.length).toBe(2);
  });

  it("computes Boolean XOR (exclude) on two overlapping squares", () => {
    const sqA: Polyline = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 20 },
      { x: 0, y: 20 },
      { x: 0, y: 0 },
    ];
    const sqB: Polyline = [
      { x: 10, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 20 },
      { x: 10, y: 20 },
      { x: 10, y: 0 },
    ];
    const res = booleanOp([[sqA], [sqB]], "xor");
    // Two disjoint 10x20 rectangles remain (left strip + right strip)
    expect(res.length).toBe(2);
  });
});
