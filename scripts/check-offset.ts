import assert from "node:assert/strict";
import { DEFAULT_MACHINE } from "../src/lib/plotter/machine-defaults";
import { DEFAULT_NOZZLE_DISTANCE } from "../src/lib/plotter/defaults";
import {
  NOZZLE_EDGE_MARGIN,
  defaultPens,
  drawSpeedOf,
  nozzleDistanceOf,
  shiftGroupsToNozzle,
  unreachableHeight,
} from "../src/lib/plotter/pens";
import type { PlotterMachineSettings } from "../src/lib/plotter/types";

const machine: PlotterMachineSettings = { ...DEFAULT_MACHINE };
const [pen] = defaultPens();
const path = [
  { x: 10, y: 20 },
  { x: 30, y: 40 },
];

assert.equal(DEFAULT_NOZZLE_DISTANCE, 32);
assert.equal(nozzleDistanceOf(pen, machine), 32);
assert.equal(nozzleDistanceOf({ ...pen, nozzleDistance: 40 }, machine), 40);
assert.equal(nozzleDistanceOf(pen, { ...machine, nozzleDistance: 25 }), 25);

assert.equal(unreachableHeight([pen], machine), 32 + NOZZLE_EDGE_MARGIN);
assert.equal(
  unreachableHeight([pen, { ...pen, id: "b", nozzleDistance: 20 }], machine),
  20 + NOZZLE_EDGE_MARGIN,
);
assert.equal(unreachableHeight([pen], { ...machine, nozzleOffset: false }), 0);

const shifted = shiftGroupsToNozzle([{ pen, paths: [path] }], machine);
assert.deepEqual(shifted[0].paths[0], [
  { x: 10, y: 52 },
  { x: 30, y: 72 },
]);
const same = [{ pen, paths: [path] }];
assert.equal(shiftGroupsToNozzle(same, { ...machine, nozzleOffset: false }), same);

assert.equal(drawSpeedOf(pen, machine), machine.drawSpeed);
assert.equal(drawSpeedOf({ ...pen, drawSpeed: 250 }, machine), 250);

console.log("offset ok");
