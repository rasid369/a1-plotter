import { describe, expect, it } from "vitest";
import { DEFAULT_MACHINE } from "../machine-defaults";
import {
  EMPTY_UNREACHABLE,
  NOZZLE_EDGE_MARGIN,
  bedCenter,
  defaultPens,
  fitBedRect,
  reachableBedRect,
  unreachableZones,
} from "../pens";
import { fitScalePercent } from "../transform";

const machine = { ...DEFAULT_MACHINE };
const [pen] = defaultPens();
const square = [
  [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
    { x: 0, y: 0 },
  ],
];

describe("fit and center exclude unreachable offset hatch", () => {
  it("centers on the reachable bed, not the full plate", () => {
    const zones = unreachableZones([pen], machine);
    expect(zones.top).toBe(32 + NOZZLE_EDGE_MARGIN);
    const full = bedCenter(machine, EMPTY_UNREACHABLE);
    const reachable = bedCenter(machine, zones);
    expect(full).toEqual({ x: 128, y: 128 });
    expect(reachable.x).toBe(128);
    expect(reachable.y).toBe((machine.bedHeight - zones.top) / 2);
    expect(reachable.y).toBeLessThan(full.y);
  });

  it("shrinks the fit area so a fitted object stays out of the red hatch", () => {
    const zones = unreachableZones([pen], machine);
    const open = fitScalePercent(square, machine);
    const inset = fitScalePercent(square, machine, 2, zones);
    expect(inset).toBeLessThan(open);

    const rect = fitBedRect(machine, zones);
    expect(rect.y + rect.h).toBeLessThanOrEqual(machine.bedHeight - zones.top + 0.01);
    expect(rect.y).toBeGreaterThanOrEqual(machine.margin);
    expect(rect.x).toBeGreaterThanOrEqual(machine.margin);

    const fittedH = 100 * (inset / 100);
    expect(fittedH).toBeLessThanOrEqual(rect.h + 0.05);
  });

  it("keeps the previous full-bed fit and center when the offset hatch is off", () => {
    expect(reachableBedRect(machine, EMPTY_UNREACHABLE)).toEqual({
      x: 0,
      y: 0,
      w: 256,
      h: 256,
    });
    expect(fitScalePercent(square, machine, 2, EMPTY_UNREACHABLE)).toBe(
      fitScalePercent(square, machine),
    );
    expect(bedCenter(machine, EMPTY_UNREACHABLE)).toEqual({ x: 128, y: 128 });
  });
});
