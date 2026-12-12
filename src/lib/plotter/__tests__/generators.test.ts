import { describe, expect, it } from "vitest";
import { ADV_MODIFIERS } from "../advanced-modifiers";
import { GENERATOR_TOOLS } from "../generators/registry";
import { generate } from "../generators/run";
import { MAX_GENERATED_POINTS, defaultValues, totalPoints } from "../generators/types";

const area = { x: 10, y: 10, w: 236, h: 236 };

const image = (() => {
  const w = 64;
  const h = 48;
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) data[y * w + x] = Math.hypot(x - 32, y - 24) < 18 ? 40 : 235;
  return { width: w, height: h, data };
})();

describe("generators", () => {
  it("have unique ids", () => {
    const ids = GENERATOR_TOOLS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(GENERATOR_TOOLS.map((t) => [t.id, t] as const))(
    "%s produces valid paths with default parameters",
    async (_id, tool) => {
      const paths = await generate(tool, defaultValues(tool.params), {
        area,
        size: 100,
        image: tool.needsImage ? image : null,
      });
      expect(paths.length).toBeGreaterThan(0);
      expect(totalPoints(paths)).toBeLessThanOrEqual(MAX_GENERATED_POINTS);
      for (const p of paths) {
        expect(p.length).toBeGreaterThanOrEqual(2);
        for (const pt of p) {
          expect(Number.isFinite(pt.x) && Number.isFinite(pt.y)).toBe(true);
          expect(pt.x).toBeGreaterThan(-50);
          expect(pt.x).toBeLessThan(310);
          expect(pt.y).toBeGreaterThan(-50);
          expect(pt.y).toBeLessThan(310);
        }
      }
    },
  );
});

const sq = (x: number, y: number, s: number) => [
  { x, y },
  { x: x + s, y },
  { x: x + s, y: y + s },
  { x, y: y + s },
  { x, y },
];
const circ = (cx: number, cy: number, r: number) =>
  Array.from({ length: 65 }, (_, i) => ({
    x: cx + Math.cos((i / 64) * Math.PI * 2) * r,
    y: cy + Math.sin((i / 64) * Math.PI * 2) * r,
  }));

describe("advanced modifiers", () => {
  it.each(ADV_MODIFIERS.map((t) => [t.id, t] as const))("%s produces valid paths", (_id, tool) => {
    const inputs =
      tool.input === "pair" ? [[sq(0, 0, 20)], [circ(60, 10, 12)]] : [[sq(0, 0, 20), circ(40, 10, 8)]];
    const res = tool.run(inputs, defaultValues(tool.params));
    expect(res).toBeTruthy();
    expect(res!.length).toBeGreaterThan(0);
    for (const p of res!) for (const pt of p) expect(Number.isFinite(pt.x) && Number.isFinite(pt.y)).toBe(true);
  });
});
