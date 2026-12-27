import { describe, expect, it } from "vitest";
import {
  PEN_PRESETS,
  applyPenPreset,
  defaultPens,
  matchPenPresetId,
} from "../pens";

describe("Community Pen Preset Library", () => {
  it("includes popular community pens with valid tip sizes, speeds, and pass counts", () => {
    const ids = PEN_PRESETS.map((p) => p.id);
    expect(ids).toContain("stabilo-88");
    expect(ids).toContain("micron-03");
    expect(ids).toContain("micron-05");
    expect(ids).toContain("posca-1m");
    expect(ids).toContain("posca-3m");
    expect(ids).toContain("pilot-g2");
    expect(ids).toContain("sharpie-fine");
    expect(ids).toContain("drag-knife");

    for (const p of PEN_PRESETS) {
      expect(p.tipSize).toBeGreaterThan(0);
      expect(p.drawSpeed).toBeGreaterThanOrEqual(10);
      expect(p.passes).toBeGreaterThanOrEqual(1);
    }
  });

  it("applyPenPreset updates tipSize, drawSpeed, and passes while preserving color and custom name", () => {
    const [pen1] = defaultPens();
    const posca = applyPenPreset(pen1, "posca-1m");
    expect(posca.color).toBe(pen1.color);
    expect(posca.tipSize).toBe(0.7);
    expect(posca.drawSpeed).toBe(35);
    expect(posca.passes).toBe(2);
    expect(posca.name).toBe("Posca PC-1M");
    expect(matchPenPresetId(posca)).toBe("posca-1m");

    const customNamed = { ...pen1, name: "My Blue Liner", color: "#3b82f6" };
    const micron = applyPenPreset(customNamed, "micron-03");
    expect(micron.name).toBe("My Blue Liner");
    expect(micron.color).toBe("#3b82f6");
    expect(micron.tipSize).toBe(0.35);
    expect(micron.drawSpeed).toBe(50);
    expect(micron.passes).toBeUndefined();
    expect(matchPenPresetId(micron)).toBe("micron-03");
  });
});
