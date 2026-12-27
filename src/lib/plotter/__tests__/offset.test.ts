import { describe, expect, it } from "vitest";
import { DEFAULT_NOZZLE_DISTANCE, DEFAULT_NOZZLE_OFFSET_X } from "../defaults";
import { DEFAULT_MACHINE } from "../machine-defaults";
import {
  EMPTY_UNREACHABLE,
  NOZZLE_EDGE_MARGIN,
  defaultPens,
  drawSpeedOf,
  nozzleDistanceOf,
  nozzleOffsetXOf,
  shiftGroupsToNozzle,
  unreachableHeight,
  unreachableZones,
} from "../pens";
import type { PlotterMachineSettings } from "../types";

const machine: PlotterMachineSettings = { ...DEFAULT_MACHINE };
const [pen] = defaultPens();
const path = [
  { x: 50, y: 60 },
  { x: 80, y: 90 },
];

describe("nozzle to pen offset", () => {
  it("defaults to Y=32 mm and X=0 mm", () => {
    expect(DEFAULT_NOZZLE_DISTANCE).toBe(32);
    expect(DEFAULT_NOZZLE_OFFSET_X).toBe(0);
    expect(nozzleDistanceOf(pen, machine)).toBe(32);
    expect(nozzleOffsetXOf(pen, machine)).toBe(0);
  });

  it("prefers the pen value, then the machine value, including negative offsets", () => {
    expect(nozzleDistanceOf({ ...pen, nozzleDistance: 40 }, machine)).toBe(40);
    expect(nozzleDistanceOf({ ...pen, nozzleDistance: -30 }, machine)).toBe(-30);
    expect(nozzleDistanceOf(pen, { ...machine, nozzleDistance: -25 })).toBe(-25);

    expect(nozzleOffsetXOf({ ...pen, nozzleOffsetX: 15 }, machine)).toBe(15);
    expect(nozzleOffsetXOf({ ...pen, nozzleOffsetX: -12 }, machine)).toBe(-12);
    expect(nozzleOffsetXOf(pen, { ...machine, nozzleOffsetX: -20 })).toBe(-20);
  });

  it("computes 4-sided unreachable strips for positive/negative X and Y offsets", () => {
    // Default: Y=+32 (pen in front of nozzle) -> top (back) unreachable
    expect(unreachableZones([pen], machine)).toEqual({
      top: 32 + NOZZLE_EDGE_MARGIN,
      bottom: 0,
      left: 0,
      right: 0,
    });
    expect(unreachableHeight([pen], machine)).toBe(32 + NOZZLE_EDGE_MARGIN);

    // Y=-30 (pen behind nozzle) -> bottom (front) unreachable
    expect(
      unreachableZones([pen], { ...machine, nozzleDistance: -30, nozzleOffsetX: 0 }),
    ).toEqual({
      top: 0,
      bottom: 30 + NOZZLE_EDGE_MARGIN,
      left: 0,
      right: 0,
    });

    // X=+20 (pen right of nozzle) -> left unreachable
    expect(
      unreachableZones([pen], { ...machine, nozzleDistance: 0, nozzleOffsetX: 20 }),
    ).toEqual({
      top: 0,
      bottom: 0,
      left: 20 + NOZZLE_EDGE_MARGIN,
      right: 0,
    });

    // X=-25 (pen left of nozzle) + Y=-30 (pen behind nozzle) -> right + bottom unreachable
    expect(
      unreachableZones([pen], { ...machine, nozzleDistance: -30, nozzleOffsetX: -25 }),
    ).toEqual({
      top: 0,
      bottom: 30 + NOZZLE_EDGE_MARGIN,
      left: 0,
      right: 25 + NOZZLE_EDGE_MARGIN,
    });

    // Zero offset on both axes -> no unreachable strips
    expect(
      unreachableZones([pen], { ...machine, nozzleDistance: 0, nozzleOffsetX: 0 }),
    ).toEqual(EMPTY_UNREACHABLE);

    // Disabled -> all zero
    expect(unreachableZones([pen], { ...machine, nozzleOffset: false })).toEqual(
      EMPTY_UNREACHABLE,
    );
  });

  it("uses the smallest edge strip across multiple pens", () => {
    expect(
      unreachableHeight([pen, { ...pen, id: "b", nozzleDistance: 20 }], machine),
    ).toBe(20 + NOZZLE_EDGE_MARGIN);

    expect(
      unreachableZones(
        [
          { ...pen, nozzleDistance: -30, nozzleOffsetX: 20 },
          { ...pen, id: "b", nozzleDistance: -15, nozzleOffsetX: 10 },
        ],
        machine,
      ),
    ).toEqual({
      top: 0,
      bottom: 15 + NOZZLE_EDGE_MARGIN,
      left: 10 + NOZZLE_EDGE_MARGIN,
      right: 0,
    });
  });

  it("shifts paths from pen space to nozzle space along both X and Y", () => {
    // Default Y=+32, X=0 -> (x, y + 32)
    const shiftedDefault = shiftGroupsToNozzle([{ pen, paths: [path] }], machine);
    expect(shiftedDefault[0].paths[0]).toEqual([
      { x: 50, y: 92 },
      { x: 80, y: 122 },
    ]);

    // Y=-30 (pen behind nozzle) and X=+20 (pen right of nozzle) -> (x - 20, y - 30)
    const shiftedNegYPosX = shiftGroupsToNozzle([{ pen, paths: [path] }], {
      ...machine,
      nozzleDistance: -30,
      nozzleOffsetX: 20,
    });
    expect(shiftedNegYPosX[0].paths[0]).toEqual([
      { x: 30, y: 30 },
      { x: 60, y: 60 },
    ]);

    // X=-15 (pen left of nozzle) -> nozzle moves +15 right
    const shiftedNegX = shiftGroupsToNozzle([{ pen, paths: [path] }], {
      ...machine,
      nozzleDistance: 0,
      nozzleOffsetX: -15,
    });
    expect(shiftedNegX[0].paths[0]).toEqual([
      { x: 65, y: 60 },
      { x: 95, y: 90 },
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
