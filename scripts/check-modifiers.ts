import assert from "node:assert/strict";
import {
  DEFAULT_MODIFIER_PARAMS as D,
  maskPaths,
  runModifier,
} from "../src/lib/plotter/modifiers";
import { boundsOf, pathLength } from "../src/lib/plotter/geometry";
import type { Polyline } from "../src/lib/plotter/types";

const square: Polyline = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
  { x: 0, y: 0 },
];
const line: Polyline = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
];

const lin = runModifier("linear", [square], D.linear)!;
assert.equal(lin.length, 9);
const lb = boundsOf(lin);
assert.ok(Math.abs(lb.maxX - lb.minX - (3 * 10 + 2 * 5)) < 1e-9);

const rad = runModifier("radial", [square], D.radial)!;
assert.equal(rad.length, 8);

const spi = runModifier("spiral", [square], D.spiral)!;
assert.equal(spi.length, 24);

const mir = runModifier("mirror", [square], D.mirror)!;
assert.equal(mir.length, 2);
const kal = runModifier("mirror", [square], { ...D.mirror, mode: "kaleidoscope", slices: 5 })!;
assert.equal(kal.length, 10);
const both = runModifier("mirror", [square], { ...D.mirror, axis: "both" })!;
assert.equal(both.length, 4);

const dsh = runModifier("dashes", [line], { dash: 3, gap: 2, offset: 0, start: "start" })!;
assert.equal(dsh.length, 20);
assert.ok(Math.abs(pathLength(dsh[0]) - 3) < 1e-9);
const sym = runModifier("dashes", [line], { dash: 3, gap: 2, offset: 0, start: "symmetric" })!;
assert.equal(sym[0][0].x, 0);
assert.ok(Math.abs(sym[sym.length - 1][sym[sym.length - 1].length - 1].x - 100) < 1e-6);
const ctr = runModifier("dashes", [line], { dash: 4, gap: 4, offset: 0, start: "center" })!;
assert.ok(ctr.some((d) => d[0].x <= 48 + 1e-6 && d[d.length - 1].x >= 52 - 1e-6));

const bigSquare: Polyline = [
  { x: 4, y: -5 }, { x: 14, y: -5 }, { x: 14, y: 5 }, { x: 4, y: 5 },
];
const inside = maskPaths([line], [bigSquare], { keep: "inside" });
assert.ok(Math.abs(pathLength(inside[0]) - 10) < 1e-6);
const outside = maskPaths([line], [bigSquare], { keep: "outside" });
assert.equal(outside.length, 2);

const bow = runModifier("bow", [line], D.bow)!;
assert.ok(boundsOf(bow).maxY > 14.9);
const bul = runModifier("bulge", [square], D.bulge)!;
assert.ok(bul[0].length > 5);
const sw = runModifier("swirl", [square], D.swirl)!;
assert.ok(sw[0].length > 5);
const rp = runModifier("ripple", [line], D.ripple)!;
assert.ok(Math.abs(boundsOf(rp).maxY - 2) < 0.1);
const rr = runModifier("ripple", [square], { ...D.ripple, kind: "radial" })!;
assert.ok(rr[0].length > 5);

assert.equal(runModifier("linear", [square], { ...D.linear, countX: 100, countY: 100 }), null);
console.log("modifiers ok");
