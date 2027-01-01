import { describe, expect, it } from "vitest";
import { parseHexRgb } from "@/lib/plotter/color-separation";
import {
  EDITOR_BED_HEX,
  canvasPreviewStroke,
} from "@/lib/plotter/preview-stroke";

function luminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

describe("canvasPreviewStroke", () => {
  it("lifts near-black ink on the dark bed so later drawings stay visible", () => {
    const preview = canvasPreviewStroke("#111111", EDITOR_BED_HEX);
    expect(luminance(preview)).toBeGreaterThan(0.55);
    expect(preview.toLowerCase()).not.toBe("#111111");
  });

  it("keeps near-black ink on light paper", () => {
    expect(canvasPreviewStroke("#111111", "#ffffff").toLowerCase()).toBe("#111111");
  });

  it("darkens near-white ink on light paper", () => {
    expect(canvasPreviewStroke("#ffffff", "#ffffff").toLowerCase()).toBe("#1e293b");
  });

  it("leaves already-contrasting pens unchanged", () => {
    expect(canvasPreviewStroke("#d6e0e5", EDITOR_BED_HEX).toLowerCase()).toBe("#d6e0e5");
    expect(canvasPreviewStroke("#f87171", EDITOR_BED_HEX).toLowerCase()).toBe("#f87171");
  });
});
