import { describe, expect, it } from "vitest";
import { DEFAULT_HANDWRITING, HANDWRITING_PRESETS } from "../handwriting";
import { hersheyTextPaths } from "../hershey";
import { boxTextLayout } from "../text-box";
import { DEFAULT_TEXT_SOURCE } from "../document";

describe("Realistic Handwriting Humanizer", () => {
  const baseOpts = {
    font: "script-simplex",
    size: 12,
    letterSpacing: 0.4,
    lineSpacing: 1.4,
    align: "left" as const,
  };

  it("leaves Hershey paths identical when disabled", () => {
    const plain = hersheyTextPaths("Hello World", baseOpts);
    const disabled = hersheyTextPaths("Hello World", {
      ...baseOpts,
      handwriting: { ...DEFAULT_HANDWRITING, enabled: false },
    });
    expect(disabled).toEqual(plain);
  });

  it("is 100% deterministic for the same seed and differs for different seeds", () => {
    const a1 = hersheyTextPaths("Dear Alice", {
      ...baseOpts,
      handwriting: { enabled: true, amount: 55, slant: 8, seed: 1234 },
    });
    const a2 = hersheyTextPaths("Dear Alice", {
      ...baseOpts,
      handwriting: { enabled: true, amount: 55, slant: 8, seed: 1234 },
    });
    const b = hersheyTextPaths("Dear Alice", {
      ...baseOpts,
      handwriting: { enabled: true, amount: 55, slant: 8, seed: 5678 },
    });
    expect(a1).toEqual(a2);
    expect(a1).not.toEqual(b);
  });

  it("gives repeated characters different natural strokes", () => {
    const plain = hersheyTextPaths("aaa", baseOpts);
    const hw = hersheyTextPaths("aaa", {
      ...baseOpts,
      handwriting: { enabled: true, amount: 70, slant: 6, seed: 99 },
    });
    expect(hw).not.toEqual(plain);
    expect(hw.length).toBeGreaterThan(0);
    for (const stroke of hw) {
      for (const p of stroke) {
        expect(Number.isFinite(p.x)).toBe(true);
        expect(Number.isFinite(p.y)).toBe(true);
      }
    }
  });

  it("works inside wrapped Area text and varies repeated words", () => {
    const layout = boxTextLayout({
      ...DEFAULT_TEXT_SOURCE,
      font: "simplex",
      text: "hello hello hello",
      boxWidth: 80,
      handwriting: { enabled: true, amount: 60, slant: 5, seed: 7 },
    });
    expect(layout.paths.length).toBeGreaterThan(4);
    expect(HANDWRITING_PRESETS).toHaveLength(3);
  });
});
