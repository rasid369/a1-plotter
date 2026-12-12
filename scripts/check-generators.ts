import assert from "node:assert/strict";
import { GENERATOR_TOOLS } from "../src/lib/plotter/generators/registry";
import { generate } from "../src/lib/plotter/generators/run";
import {
  MAX_GENERATED_POINTS,
  defaultValues,
  totalPoints,
} from "../src/lib/plotter/generators/types";

const area = { x: 10, y: 10, w: 236, h: 236 };

const image = (() => {
  const w = 64;
  const h = 48;
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) data[y * w + x] = Math.hypot(x - 32, y - 24) < 18 ? 40 : 235;
  return { width: w, height: h, data };
})();

async function main() {
  const ids = new Set<string>();
  for (const tool of GENERATOR_TOOLS) {
    assert.ok(!ids.has(tool.id), `duplicate tool id ${tool.id}`);
    ids.add(tool.id);
    const values = defaultValues(tool.params);
    const t0 = Date.now();
    const paths = await generate(tool, values, {
      area,
      size: 100,
      image: tool.needsImage ? image : null,
    });
    const ms = Date.now() - t0;
    assert.ok(paths.length > 0, `${tool.id}: empty`);
    assert.ok(totalPoints(paths) <= MAX_GENERATED_POINTS, `${tool.id}: too many points`);
    for (const p of paths) {
      assert.ok(p.length >= 2, `${tool.id}: short path`);
      for (const pt of p) {
        assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y), `${tool.id}: NaN`);
        assert.ok(pt.x > -50 && pt.x < 310 && pt.y > -50 && pt.y < 310, `${tool.id}: outside ${pt.x},${pt.y}`);
      }
    }
    console.log(`ok ${tool.id.padEnd(16)} ${String(paths.length).padStart(6)} paths ${String(totalPoints(paths)).padStart(7)} pts ${ms} ms`);
  }
  console.log(`${GENERATOR_TOOLS.length} generators ok`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

import { ADV_MODIFIERS } from "../src/lib/plotter/advanced-modifiers";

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

for (const tool of ADV_MODIFIERS) {
  const inputs = tool.input === "pair" ? [[sq(0, 0, 20)], [circ(60, 10, 12)]] : [[sq(0, 0, 20), circ(40, 10, 8)]];
  const res = tool.run(inputs, defaultValues(tool.params));
  assert.ok(res && res.length > 0, `${tool.id}: empty`);
  for (const p of res) for (const pt of p) assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y), `${tool.id}: NaN`);
  console.log(`ok modifier ${tool.id.padEnd(12)} ${res.length} paths`);
}
