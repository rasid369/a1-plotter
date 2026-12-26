import { generatePlotterGcode } from "./gcode";
import { withResolvedHoming } from "./homing";
import type { PlotterMachineSettings } from "./types";

export type ZCalibrationOptions = {
  x: number;
  y: number;
  z: number;
  holdMinutes: number;
};

export const Z_CALIBRATION_LIMITS = {
  z: { min: -2, max: 10 },
  holdMinutes: { min: 1, max: 30 },
} as const;

const APPROACH_MARGIN = 1.5;
const SLOW_FEED = 120;
const AREA_RADIUS = 30;

const num = (v: number) => String(Math.round(v * 100) / 100);

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * G-code that homes (without the start G-code pause or bed levelling: the pen
 * must already be mounted), moves to one spot, lowers the pen slowly to `z` and then holds it there with dwell
 * commands. A dwell keeps the head in place, unlike a pause which parks it.
 */
export function generateZCalibrationGcode(
  machine: PlotterMachineSettings,
  opts: ZCalibrationOptions,
): string {
  const x = clamp(opts.x, 0, machine.bedWidth);
  const y = clamp(opts.y, 0, machine.bedHeight);
  const z = clamp(opts.z, Z_CALIBRATION_LIMITS.z.min, Z_CALIBRATION_LIMITS.z.max);
  const minutes = Math.round(
    clamp(
      opts.holdMinutes,
      Z_CALIBRATION_LIMITS.holdMinutes.min,
      Z_CALIBRATION_LIMITS.holdMinutes.max,
    ),
  );
  const area = {
    x: Math.max(0, x - AREA_RADIUS),
    y: Math.max(0, y - AREA_RADIUS),
    w: AREA_RADIUS * 2,
    h: AREA_RADIUS * 2,
  };
  const homed = withResolvedHoming({ ...machine, bedLeveling: false, customProbe: false }, area);
  const startGcode = homed.startGcode.replace(/^[ \t]*M400[ \t]+U1\b.*\r?\n?/gm, "");
  const base = generatePlotterGcode([], { ...homed, startGcode }, {
    sourceName: "Z calibration",
  }).gcode;

  const zF = Math.max(60, Math.round(machine.zHopSpeed * 60));
  const travelF = Math.max(60, Math.round(machine.travelSpeed * 60));
  const approach = Math.max(z + APPROACH_MARGIN, machine.penUpZ);
  const block = [
    "; Z CALIBRATION",
    `G1 Z${num(machine.penUpZ)} F${zF}`,
    `G1 X${num(x)} Y${num(y)} F${travelF}`,
    `G1 Z${num(approach)} F${zF}`,
    `G1 Z${num(z)} F${SLOW_FEED}`,
    "M400",
    `; HOLD Z${num(z)} FOR ${minutes} MIN (cancel the print to finish)`,
    ...Array.from({ length: minutes }, () => "G4 S60"),
    "M400",
    "",
  ].join("\n");

  const marker = "\n; FEATURE: Custom\n; MACHINE_END_GCODE_START";
  const at = base.indexOf(marker);
  if (at < 0) throw new Error("The end G-code marker was not found.");
  return base.slice(0, at) + "\n" + block + base.slice(at);
}
