import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "opentype.js";
import { BUILTIN_OUTLINE_FONTS } from "../src/lib/plotter/fonts";
import { DEFAULT_MACHINE } from "../src/lib/plotter/machine-defaults";
import { withResolvedHoming } from "../src/lib/plotter/homing";
import {
  outlineLineWidth,
  outlineTextPaths,
} from "../src/lib/plotter/outline-text";

const base = {
  font: "x",
  size: 10,
  letterSpacing: 0.2,
  lineSpacing: 1,
  align: "left" as const,
};

for (const info of BUILTIN_OUTLINE_FONTS) {
  const buf = readFileSync(`public${info.file}`);
  const font = parse(
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer,
  );
  const plain = outlineTextPaths(font, "Hamburg 123", base);
  assert.ok(plain.length > 5, `${info.name}: no paths`);
  assert.ok(
    plain.every((p) => p.length >= 4 && p.every((q) => isFinite(q.x) && isFinite(q.y))),
    `${info.name}: bad points`,
  );
  const cap = outlineTextPaths(font, "H", base).flat();
  const top = Math.max(...cap.map((p) => p.y));
  assert.ok(Math.abs(top - 10) < 1.5, `${info.name}: cap height ${top}`);
  assert.ok(outlineLineWidth(font, "Hamburg", base) > 10, `${info.name}: width`);

  const comp = outlineTextPaths(font, "Hamburg", { ...base, penWidth: 0.8 });
  const w0 = Math.max(...plain.flat().map((p) => p.x));
  const w1 = Math.max(...comp.flat().map((p) => p.x));
  assert.ok(comp.length > 0 && w1 <= w0, `${info.name}: compensation`);

  const fill = outlineTextPaths(font, "Hamburg", { ...base, render: "fill", penWidth: 0.5 });
  assert.ok(fill.length > comp.length, `${info.name}: fill adds hatch`);
  console.log(`ok ${info.name}`);
}

const off = withResolvedHoming(DEFAULT_MACHINE, { x: 45, y: 55, w: 110, h: 150 });
assert.ok(off.startGcode.includes("G29.2 S0") && !off.startGcode.includes("G29 A1"));
const on = withResolvedHoming(
  { ...DEFAULT_MACHINE, bedLeveling: true },
  { x: 45, y: 55, w: 110, h: 150 },
);
assert.ok(on.startGcode.includes("G29.2 S1"));
assert.ok(on.startGcode.includes("G29 A1 X45 Y55 I110 J150"));
console.log("ok homing");
