import { describe, expect, it } from "vitest";
import { DEFAULT_NOZZLE_DISTANCE } from "../defaults";
import { DEFAULT_MACHINE } from "../machine-defaults";
import {
  NOZZLE_EDGE_MARGIN,
  defaultPens,
  drawSpeedOf,
  nozzleDistanceOf,
  shiftGroupsToNozzle,
  unreachableHeight,
} from "../pens";
import type { PlotterMachineSettings } from "../types";

const machine: PlotterMachineSettings = { ...DEFAULT_MACHINE };
const [pen] = defaultPens();
const path = [
  { x: 10, y: 20 },
  { x: 30, y: 40 },
];

describe("nozzle to pen offset", () => {
  it("defaults to 32 mm", () => {
    expect(DEFAULT_NOZZLE_DISTANCE).toBe(32);
    expect(nozzleDistanceOf(pen, machine)).toBe(32);
  });

  it("prefers the pen value, then the machine value", () => {
    expect(nozzleDistanceOf({ ...pen, nozzleDistance: 40 }, machine)).toBe(40);
    expect(nozzleDistanceOf(pen, { ...machine, nozzleDistance: 25 })).toBe(25);
  });

  it("reserves an unreachable strip using the smallest pen offset", () => {
    expect(unreachableHeight([pen], machine)).toBe(32 + NOZZLE_EDGE_MARGIN);
    expect(
      unreachableHeight([pen, { ...pen, id: "b", nozzleDistance: 20 }], machine),
    ).toBe(20 + NOZZLE_EDGE_MARGIN);
    expect(unreachableHeight([pen], { ...machine, nozzleOffset: false })).toBe(0);
  });

  it("shifts paths +Y by the offset when enabled", () => {
    const shifted = shiftGroupsToNozzle([{ pen, paths: [path] }], machine);
    expect(shifted[0].paths[0]).toEqual([
      { x: 10, y: 52 },
      { x: 30, y: 72 },
    ]);
  });

  it("returns the input unchanged when disabled", () => {
    const same = [{ pen, paths: [path] }];
    expect(shiftGroupsToNozzle(same, { ...machine, nozzleOffset: false })).toBe(same);
  });
});

describe("draw speed", () => {
  it("uses the pen override when present", () => {
    expect(drawSpeedOf(pen, machine)).toBe(machine.drawSpeed);
    expect(drawSpeedOf({ ...pen, drawSpeed: 250 }, machine)).toBe(250);
  });
});
