import { roundCoord } from "./geometry";
import { paperRect } from "./paper";
import type { Bounds, PaperSettings, PlotterMachineSettings, Polyline } from "./types";

export const HOMING_FLAT = ["G28", "G29.2 S0", "G1 Z15 F3000"].join("\n");

export const HOMING_LEVELING = [
  "G28",
  "G29.2 S1",
  "G29 A1 X{first_layer_print_min[0]} Y{first_layer_print_min[1]} I{first_layer_print_size[0]} J{first_layer_print_size[1]}",
  "G1 Z15 F3000",
].join("\n");

const HOMING_BLOCK = /^G28(?:[ \t][^\n]*)?\n(?:G29\.2[^\n]*\n)?(?:G29[ \t][^\n]*\n)?G1 Z[-\d.]+ F\d+[^\n]*$/m;

const LEVELING_MARGIN = 5;

export type LevelingArea = { x: number; y: number; w: number; h: number };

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

function fillTokens(text: string, a: LevelingArea): string {
  const n = (v: number) => String(roundCoord(v, 1));
  return text
    .replace(/\{first_layer_print_min\[0\]\}/g, n(a.x))
    .replace(/\{first_layer_print_min\[1\]\}/g, n(a.y))
    .replace(/\{first_layer_print_size\[0\]\}/g, n(a.w))
    .replace(/\{first_layer_print_size\[1\]\}/g, n(a.h));
}

export function hasHomingBlock(startGcode: string): boolean {
  return HOMING_BLOCK.test(startGcode.replace(/\r\n/g, "\n"));
}

/** Start G-code with the homing block chosen by the bed levelling switch and slicer tokens resolved. */
export function resolveStartGcode(
  machine: PlotterMachineSettings,
  area: LevelingArea,
): string {
  let text = machine.startGcode.replace(/\r\n/g, "\n");
  if (HOMING_BLOCK.test(text)) {
    text = text.replace(HOMING_BLOCK, machine.bedLeveling ? HOMING_LEVELING : HOMING_FLAT);
  }
  return fillTokens(text, area);
}

export function withResolvedHoming(
  machine: PlotterMachineSettings,
  area: LevelingArea,
): PlotterMachineSettings {
  return { ...machine, startGcode: resolveStartGcode(machine, area) };
}
