import { describe, expect, it } from "vitest";
import {
  classifyImage,
  traceLayeredCore,
  tracePathsCore,
  type GrayImage,
} from "@/lib/plotter/trace-core";
import type { Polyline, TraceMode } from "@/lib/plotter/types";

function makeCanvas(w: number, h: number, fill = 245): GrayImage {
  const data = new Uint8Array(w * h);
  data.fill(fill);
  return { width: w, height: h, data };
}

function drawRect(img: GrayImage, x0: number, y0: number, x1: number, y1: number, val: number) {
  for (let y = Math.max(0, y0); y < Math.min(img.height, y1); y++) {
    for (let x = Math.max(0, x0); x < Math.min(img.width, x1); x++) {
      img.data[y * img.width + x] = val;
    }
  }
}

function drawLine(
  img: GrayImage,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  val: number,
  radius = 1,
) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2 + 1;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = Math.round(x0 + (x1 - x0) * t);
    const cy = Math.round(y0 + (y1 - y0) * t);
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x >= 0 && y >= 0 && x < img.width && y < img.height) {
          img.data[y * img.width + x] = Math.min(img.data[y * img.width + x], val);
        }
      }
    }
  }
}

/** Synthetic 3-tone anime/manga style illustration: cream paper + black ink + midtone hair + dark fill. */
function makeAnimeSample(w = 160, h = 160): GrayImage {
  const img = makeCanvas(w, h, 242); // cream paper like #f5f2ed
  // Midtone hair/shading band (lum ~155)
  drawRect(img, 24, 18, 136, 75, 155);
  // Face inside hair (paper white)
  drawRect(img, 54, 34, 106, 86, 242);
  // Crisp thin black ink face outline + eyes + mouth
  drawLine(img, 54, 34, 106, 34, 20, 1);
  drawLine(img, 54, 34, 54, 86, 20, 1);
  drawLine(img, 106, 34, 106, 86, 20, 1);
  drawLine(img, 54, 86, 106, 86, 20, 1);
  // Eyes and mouth
  drawLine(img, 64, 55, 74, 55, 15, 1);
  drawLine(img, 86, 55, 96, 55, 15, 1);
  drawLine(img, 74, 72, 86, 72, 25, 1);
  // Solid black ink clothing region (skirt/stockings)
  drawRect(img, 42, 96, 118, 146, 18);
  return img;
}

function assertValid(paths: Polyline[]) {
  expect(paths.length).toBeGreaterThan(0);
  for (const p of paths) {
    expect(p.length).toBeGreaterThanOrEqual(2);
    for (const pt of p) {
      expect(Number.isFinite(pt.x)).toBe(true);
      expect(Number.isFinite(pt.y)).toBe(true);
    }
  }
}

describe("classifyImage smart auto-detection", () => {
  it("classifies 3-tone cream/ink/midtone artwork as illustration", () => {
    expect(classifyImage(makeAnimeSample())).toBe("illustration");
  });

  it("classifies bold bimodal silhouette as logo", () => {
    const img = makeCanvas(160, 160, 255);
    drawRect(img, 35, 35, 125, 125, 10);
    expect(classifyImage(img)).toBe("logo");
  });

  it("classifies soft light-grey strokes on bright paper as pencil", () => {
    const img = makeCanvas(160, 160, 252);
    for (let i = 0; i < 6; i++) {
      drawLine(img, 20, 20 + i * 20, 140, 35 + i * 18, 160, 1);
    }
    expect(classifyImage(img)).toBe("pencil");
  });

  it("classifies continuous-tone low-white image as photo", () => {
    const img = makeCanvas(120, 120, 128);
    for (let y = 0; y < 120; y++) {
      for (let x = 0; x < 120; x++) {
        img.data[y * 120 + x] = Math.round(40 + ((x + y) / 240) * 165);
      }
    }
    expect(classifyImage(img)).toBe("photo");
  });
});

describe("6 upgraded vectorization modes", () => {
  const anime = makeAnimeSample();
  const modes: TraceMode[] = [
    "illustration",
    "edges",
    "hybrid",
    "centerline",
    "contour",
    "hatch",
    "topographic",
    "flow-field",
  ];

  it.each(modes)("mode %s produces valid finite paths", (mode) => {
    const paths = tracePathsCore(anime, { mode });
    assertValid(paths);
  });

  it("illustration mode separates outlines, darkFill, and midtone layers", () => {
    const layers = traceLayeredCore(anime, {
      mode: "illustration",
      darkFill: true,
      midtoneShading: true,
    });
    const keys = layers.map((l) => l.key);
    expect(keys).toContain("outlines");
    expect(keys).toContain("darkFill");
    expect(keys).toContain("midtone");
    for (const l of layers) assertValid(l.paths);
  });

  it("chains collinear strokes across an X-crossing instead of shattering into 4 pieces", () => {
    const img = makeCanvas(120, 120, 255);
    drawLine(img, 15, 15, 105, 105, 10, 1);
    drawLine(img, 105, 15, 15, 105, 10, 1);
    const paths = tracePathsCore(img, {
      mode: "centerline",
      blur: 0,
      sharpen: 0,
      despeckle: 0,
      spur: 4,
      minLength: 4,
    });
    // Two continuous diagonal strokes (<= 3 paths even with tiny corner noise) instead of 4+ broken arms
    expect(paths.length).toBeGreaterThanOrEqual(2);
    expect(paths.length).toBeLessThanOrEqual(3);
  });

  it("links dark fill hatching into connected zigzag paths (dramatically fewer pen lifts)", () => {
    const img = makeCanvas(120, 120, 255);
    drawRect(img, 20, 20, 100, 100, 10);
    const layers = traceLayeredCore(img, {
      mode: "hybrid",
      thickMin: 6,
      fillSpacing: 4,
      hatchAngle: 0,
    });
    const fill = layers.find((l) => l.key === "darkFill");
    expect(fill).toBeDefined();
    // 80px tall square at 4px spacing has ~20 scanlines, zigzagged into <= 4 connected paths
    expect(fill!.paths.length).toBeLessThanOrEqual(4);
  });

  it("produces continuous unbroken diagonal lines in Canny edges mode (correct NMS orientation)", () => {
    const img = makeCanvas(160, 160, 255);
    // Two large rotated/diagonal dark stripes (45deg and 135deg) separated cleanly
    for (let y = 20; y < 140; y++) {
      for (let x = 20; x < 140; x++) {
        // 45deg boundary (x - y = 25) and 135deg boundary (x + y = 160)
        if (Math.abs(x - y - 25) <= 6 && x >= 45 && x <= 135) {
          img.data[y * img.width + x] = 20;
        }
      }
    }
    const paths = tracePathsCore(img, {
      mode: "edges",
      blur: 0.6,
      sharpen: 0.3,
      edgeDetail: 62,
      minLength: 5,
    });
    expect(paths.length).toBeGreaterThan(0);
    // Longest traced diagonal edge should span a substantial fraction of the 90px stripe
    // (if NMS diagonals are inverted, edges shatter into tiny <10mm fragments).
    const maxLenMm = Math.max(
      ...paths.map((p) => {
        let len = 0;
        for (let i = 1; i < p.length; i++) {
          len += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
        }
        return len;
      }),
    );
    expect(maxLenMm).toBeGreaterThan(35);
    expect(paths.length).toBeLessThan(20);
  });

  it("scales fill and midtone spacing on high-resolution images to prevent merged solid blobs", () => {
    const small = makeCanvas(600, 600, 255);
    drawRect(small, 100, 100, 500, 500, 20);
    const large = makeCanvas(1200, 1200, 255);
    drawRect(large, 200, 200, 1000, 1000, 20);

    const opts = {
      mode: "hybrid" as const,
      thickMin: 6,
      fillSpacing: 4,
      hatchAngle: 0,
      blur: 0.4,
      sharpen: 0,
      despeckle: 0,
    };
    const smallFill = traceLayeredCore(small, opts).find((l) => l.key === "darkFill")!;
    const largeFill = traceLayeredCore(large, opts).find((l) => l.key === "darkFill")!;

    const totalLen = (paths: typeof smallFill.paths) =>
      paths.reduce((acc, p) => {
        for (let i = 1; i < p.length; i++) {
          acc += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
        }
        return acc;
      }, 0);

    // Physical stroke length on the 100mm sheet should stay consistent (~within 15%)
    // rather than doubling when image resolution doubles.
    const ratio = totalLen(largeFill.paths) / totalLen(smallFill.paths);
    expect(ratio).toBeGreaterThan(0.85);
    expect(ratio).toBeLessThan(1.15);
  });

  it("returns identical results across cached prepareGray calls when changing post-prep parameters", () => {
    const img = makeCanvas(140, 140, 245);
    drawRect(img, 25, 25, 115, 115, 165);
    drawLine(img, 25, 25, 115, 115, 15, 2);
    drawRect(img, 45, 70, 95, 105, 15);

    // First call populates prepareGray cache; second changes non-prep params, third repeats first
    const first = tracePathsCore(img, {
      mode: "illustration",
      blur: 0.5,
      sharpen: 0.5,
      contrast: 105,
      fillSpacing: 4,
      midtoneSpacing: 7,
    });
    const tweaked = tracePathsCore(img, {
      mode: "illustration",
      blur: 0.5,
      sharpen: 0.5,
      contrast: 105,
      fillSpacing: 8,
      midtoneSpacing: 12,
    });
    const repeated = tracePathsCore(img, {
      mode: "illustration",
      blur: 0.5,
      sharpen: 0.5,
      contrast: 105,
      fillSpacing: 4,
      midtoneSpacing: 7,
    });

    expect(tweaked.length).toBeGreaterThan(0);
    expect(repeated).toEqual(first);
  });
});
