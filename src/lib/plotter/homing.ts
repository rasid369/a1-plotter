import { dropLegacyReadyMove } from "./defaults";
import { roundCoord } from "./geometry";
import { paperRect } from "./paper";
import type { Bounds, PaperSettings, PlotterMachineSettings, Polyline } from "./types";

export const HOME_CLEARANCE_Z = 30;


export const HOME_G92_Z = 24.9;

export const HOMING_FLAT = ["G28", "G29.2 S0", `G1 Z${HOME_CLEARANCE_Z} F3000`].join("\n");

export const HOMING_LEVELING = [
  "G28",
  "G29.2 S1",
  "G29 A1 X{first_layer_print_min[0]} Y{first_layer_print_min[1]} I{first_layer_print_size[0]} J{first_layer_print_size[1]}",
  `G1 Z${HOME_CLEARANCE_Z} F3000`,
].join("\n");

const HOMING_BLOCK =
  /^(?:G28 X|G28)(?:[ \t][^\n]*)?\n(?:G1 Z[-\d.]+ F\d+[^\n]*\n)?(?:G0 X[-\d.]+ Y[-\d.]+ F\d+[^\n]*\n)?(?:G28 Z[^\n]*\n)?(?:G29\.2[^\n]*\n)?(?:G29[ \t][^\n]*\n)?G1 Z[-\d.]+ F\d+[^\n]*$/m;

const LEVELING_MARGIN = 5;

export type LevelingArea = { x: number; y: number; w: number; h: number };

export type ProbePoint = { x: number; y: number };

/** Area measured by the bed levelling probe, clamped to the bed. */
export function levelingArea(
  paths: Polyline[],
  paper: PaperSettings | undefined,
  machine: PlotterMachineSettings,
): LevelingArea {
  let box: Bounds | null = null;
  if (paper) {
    const r = paperRect(paper, machine);
    box = { minX: r.x, minY: r.y, maxX: r.x + r.w, maxY: r.y + r.h };
  } else {
    for (const path of paths) {
      for (const p of path) {
        if (!box) box = { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y };
        else {
          if (p.x < box.minX) box.minX = p.x;
          if (p.y < box.minY) box.minY = p.y;
          if (p.x > box.maxX) box.maxX = p.x;
          if (p.y > box.maxY) box.maxY = p.y;
        }
      }
    }
    if (box) {
      box = {
        minX: box.minX - LEVELING_MARGIN,
        minY: box.minY - LEVELING_MARGIN,
        maxX: box.maxX + LEVELING_MARGIN,
        maxY: box.maxY + LEVELING_MARGIN,
      };
    }
  }
  box ??= { minX: 0, minY: 0, maxX: machine.bedWidth, maxY: machine.bedHeight };
  const minX = Math.max(0, box.minX);
  const minY = Math.max(0, box.minY);
  const maxX = Math.min(machine.bedWidth, box.maxX);
  const maxY = Math.min(machine.bedHeight, box.maxY);
  return {
    x: minX,
    y: minY,
    w: Math.max(10, maxX - minX),
    h: Math.max(10, maxY - minY),
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function customProbePoint(machine: PlotterMachineSettings): ProbePoint {
  const x = machine.customProbeX ?? machine.bedWidth / 2;
  const y = machine.customProbeY ?? machine.bedHeight / 2;
  return {
    x: clamp(x, 0, machine.bedWidth),
    y: clamp(y, 0, machine.bedHeight),
  };
}

function fillTokens(text: string, a: LevelingArea): string {
  const n = (v: number) => String(roundCoord(v, 1));
  return text
    .replace(/\{first_layer_print_min\[0\]\}/g, n(a.x))
    .replace(/\{first_layer_print_min\[1\]\}/g, n(a.y))
    .replace(/\{first_layer_print_size\[0\]\}/g, n(a.w))
    .replace(/\{first_layer_print_size\[1\]\}/g, n(a.h));
}

function customHomingBlock(machine: PlotterMachineSettings, area: LevelingArea): string {
  const point = customProbePoint(machine);
  const n = (v: number) => String(roundCoord(v, 1));
  const nx = clamp(point.x, 0, machine.bedWidth);
  const ny = clamp(point.y, 0, machine.bedHeight);
  const lines = [
    "G28 X",
    `G0 X${n(nx)} Y${n(ny)} F6000`,
    "G28 Z P0 T140",
  ];
  if (machine.bedLeveling) {
    lines.push(
      "G29.2 S1",
      `G29 A1 X${n(area.x)} Y${n(area.y)} I${n(area.w)} J${n(area.h)}`,
    );
  } else {
    lines.push("G29.2 S0");
  }
  lines.push(`G1 Z${HOME_CLEARANCE_Z} F3000`);
  return lines.join("\n");
}

function homingBlock(machine: PlotterMachineSettings, area: LevelingArea): string {
  if (machine.customProbe) return customHomingBlock(machine, area);
  return fillTokens(machine.bedLeveling ? HOMING_LEVELING : HOMING_FLAT, area);
}

function rewriteLegacyClearance(text: string): string {
  return dropLegacyReadyMove(text)
    .replace(/^G92 Z9\.9\b/m, `G92 Z${HOME_G92_Z}`)
    .replace(/safe height 15 mm/g, `safe height ${HOME_CLEARANCE_Z} mm`);
}

export function hasHomingBlock(startGcode: string): boolean {
  return HOMING_BLOCK.test(startGcode.replace(/\r\n/g, "\n"));
}

export function resolveStartGcode(machine: PlotterMachineSettings, area: LevelingArea): string {
  let text = machine.startGcode.replace(/\r\n/g, "\n");
  if (HOMING_BLOCK.test(text)) {
    text = text.replace(HOMING_BLOCK, homingBlock(machine, area));
  }
  return rewriteLegacyClearance(fillTokens(text, area));
}

export function withResolvedHoming(
  machine: PlotterMachineSettings,
  area: LevelingArea,
): PlotterMachineSettings {
  return { ...machine, startGcode: resolveStartGcode(machine, area) };
}
