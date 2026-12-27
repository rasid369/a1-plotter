import { describe, expect, it } from "vitest";
import {
  parseHexRgb,
  rgbToCmyk,
  rgbToLab,
  type ColorImage,
} from "../color-separation";
import { DEFAULT_TRACE_SETTINGS } from "../trace";
import { traceLayeredCore, type GrayImage } from "../trace-core";

function colorToGray(img: ColorImage): GrayImage {
  const data = new Uint8Array(img.width * img.height);
  for (let i = 0; i < data.length; i++) {
    data[i] = Math.round(
      0.299 * img.data[i * 3] +
        0.587 * img.data[i * 3 + 1] +
        0.114 * img.data[i * 3 + 2],
    );
  }
  return { width: img.width, height: img.height, data };
}

function makeSolidColorImage(
  w: number,
  h: number,
  r: number,
  g: number,
  b: number,
): ColorImage {
  const data = new Uint8ClampedArray(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    data[i * 3] = r;
    data[i * 3 + 1] = g;
    data[i * 3 + 2] = b;
  }
  return { width: w, height: h, data };
}

function makeTwoToneImage(w: number, h: number): ColorImage {
  const data = new Uint8ClampedArray(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      if (x < w / 2) {
        data[i] = 220;
        data[i + 1] = 30;
        data[i + 2] = 30;
      } else {
        data[i] = 30;
        data[i + 1] = 60;
        data[i + 2] = 220;
      }
    }
  }
  return { width: w, height: h, data };
}

describe("Color separation (CMYK & Active-Pen Color Match)", () => {
  it("parses 3-digit and 6-digit hex colors accurately", () => {
    expect(parseHexRgb("#06b6d4")).toEqual([6, 182, 212]);
    expect(parseHexRgb("#f0a")).toEqual([255, 0, 170]);
    expect(parseHexRgb("invalid")).toEqual([17, 17, 17]);
  });

  it("converts pure RGB primaries and dark neutral tones to CMYK with GCR", () => {
    const cyan = rgbToCmyk(0, 255, 255, 0.7);
    expect(cyan[0]).toBeCloseTo(1, 3);
    expect(cyan[1]).toBeCloseTo(0, 3);
    expect(cyan[2]).toBeCloseTo(0, 3);
    expect(cyan[3]).toBeCloseTo(0, 3);

    const black = rgbToCmyk(0, 0, 0, 0.8);
    expect(black[3]).toBeGreaterThan(0.75);

    const midGray = rgbToCmyk(128, 128, 128, 0.8);
    expect(midGray[3]).toBeGreaterThan(0.3);
    expect(midGray[0]).toBeLessThan(midGray[3]);
  });

  it("computes perceptually ordered CIE Lab distances", () => {
    const red = rgbToLab(220, 20, 20);
    const darkRed = rgbToLab(170, 25, 25);
    const blue = rgbToLab(20, 60, 220);
    const dRed = Math.hypot(red[0] - darkRed[0], red[1] - darkRed[1], red[2] - darkRed[2]);
    const dBlue = Math.hypot(red[0] - blue[0], red[1] - blue[1], red[2] - blue[2]);
    expect(dRed).toBeLessThan(dBlue);
  });

  it("produces Cyan layer for pure cyan image and empty for white paper via traceLayeredCore", () => {
    const cyanImg = makeSolidColorImage(48, 48, 0, 210, 230);
    const layers = traceLayeredCore(
      colorToGray(cyanImg),
      {
        ...DEFAULT_TRACE_SETTINGS,
        mode: "cmyk",
        colorSpacing: 2,
        colorThreshold: 0.2,
      },
      { colorImage: cyanImg },
    );
    expect(layers.some((l) => l.label === "Cyan" && l.paths.length > 0)).toBe(true);
    expect(layers.some((l) => l.label === "Magenta")).toBe(false);

    const whiteImg = makeSolidColorImage(32, 32, 255, 255, 255);
    const emptyLayers = traceLayeredCore(
      colorToGray(whiteImg),
      { ...DEFAULT_TRACE_SETTINGS, mode: "cmyk" },
      { colorImage: whiteImg },
    );
    expect(emptyLayers).toEqual([]);
  });

  it("matches red and blue halves to the closest active pens in color-match mode", () => {
    const img = makeTwoToneImage(64, 48);
    const palette = [
      { id: "pen-red", name: "Red", color: "#dc2626" },
      { id: "pen-blue", name: "Blue", color: "#2563eb" },
      { id: "pen-green", name: "Green", color: "#16a34a" },
    ];
    const layers = traceLayeredCore(
      colorToGray(img),
      { ...DEFAULT_TRACE_SETTINGS, mode: "color-match", colorSpacing: 2 },
      { colorImage: img, palette },
    );
    const ids = layers.map((l) => l.penId);
    expect(ids).toContain("pen-red");
    expect(ids).toContain("pen-blue");
    expect(ids).not.toContain("pen-green");
    for (const layer of layers) {
      expect(layer.paths.length).toBeGreaterThan(0);
    }
  });
});
