import { newId } from "./document";
import { DEFAULT_NOZZLE_DISTANCE } from "./defaults";
import { placeObject } from "./transform";
import type { Pen, PlotDocument, PlotObject, PlotterMachineSettings, Polyline } from "./types";

export const PEN_COLORS = [
  "#d6e0e5",
  "#f87171",
  "#60a5fa",
  "#4ade80",
  "#fbbf24",
  "#c084fc",
  "#fb923c",
];

export const DEFAULT_PEN_ID = "pen-1";

export function defaultPens(): Pen[] {
  return [{ id: DEFAULT_PEN_ID, name: "Pen 1", color: PEN_COLORS[0] }];
}

export function getPens(doc: Pick<PlotDocument, "pens">): Pen[] {
  return doc.pens && doc.pens.length ? doc.pens : defaultPens();
}

export function newPen(existing: Pen[]): Pen {
  const n = existing.length + 1;
  return {
    id: `pen-${newId()}`,
    name: `Pen ${n}`,
    color: PEN_COLORS[existing.length % PEN_COLORS.length],
  };
}

export const DEFAULT_TIP = 0.4;
export const MIN_TIP = 0.1;
export const MAX_TIP = 5;

export function tipOf(pen: Pen): number {
  return pen.tipSize !== undefined && pen.tipSize > 0 ? pen.tipSize : DEFAULT_TIP;
}

/** Tip width per pen id, with "" for objects without a pen. */
export function penTipMap(pens: Pen[]): Record<string, number> {
  const map: Record<string, number> = { "": pens[0] ? tipOf(pens[0]) : DEFAULT_TIP };
  for (const p of pens) map[p.id] = tipOf(p);
  return map;
}

/** Share of the pen tip used as fill line spacing so neighbouring strokes overlap slightly. */
export const SOLID_FILL_RATIO = 0.9;

export function solidFillSpacing(tip: number): number {
  return Math.max(0.05, Math.round(tip * SOLID_FILL_RATIO * 100) / 100);
}

/** Tip of the single pen shared by the objects, when that pen has a custom tip. */
export function sharedCustomTip(objects: PlotObject[], pens: Pen[]): number | undefined {
  if (!objects.length) return undefined;
  const ids = new Set(objects.map((o) => penOf(o, pens).id));
  if (ids.size !== 1) return undefined;
  const pen = pens.find((p) => p.id === [...ids][0]);
  return pen && pen.tipSize !== undefined && pen.tipSize > 0 ? pen.tipSize : undefined;
}

export function penOf(obj: PlotObject, pens: Pen[]): Pen {
  return pens.find((p) => p.id === obj.penId) ?? pens[0];
}

export function penColorMap(pens: Pen[]): Record<string, string> {
  const map: Record<string, string> = { "": pens[0]?.color ?? PEN_COLORS[0] };
  for (const p of pens) map[p.id] = p.color;
  return map;
}

export type PenGroup = { pen: Pen; paths: Polyline[] };

/** Placed paths of visible objects, grouped per pen in pen-list order. */
export function groupPathsByPen(
  objects: PlotObject[],
  pens: Pen[],
): PenGroup[] {
  const groups = new Map<string, Polyline[]>(pens.map((p) => [p.id, []]));
  for (const obj of objects) {
    if (!obj.visible) continue;
    const pen = penOf(obj, pens);
    groups.get(pen.id)!.push(...placeObject(obj));
  }
  return pens
    .map((pen) => ({ pen, paths: groups.get(pen.id)! }))
    .filter((g) => g.paths.some((p) => p.length >= 2));
}

export const MAX_NOZZLE_DISTANCE = 100;

export function machineNozzleDistance(machine: Pick<PlotterMachineSettings, "nozzleDistance">): number {
  return machine.nozzleDistance !== undefined && machine.nozzleDistance >= 0
    ? machine.nozzleDistance
    : DEFAULT_NOZZLE_DISTANCE;
}

/** The pen's own distance, or the machine-wide one when the pen follows the machine. */
export function nozzleDistanceOf(
  pen: Pen,
  machine: Pick<PlotterMachineSettings, "nozzleDistance">,
): number {
  return pen.nozzleDistance !== undefined && pen.nozzleDistance >= 0
    ? pen.nozzleDistance
    : machineNozzleDistance(machine);
}

/** The pen's own draw speed, or the machine-wide one. */
export function drawSpeedOf(pen: Pen, machine: Pick<PlotterMachineSettings, "drawSpeed">): number {
  return pen.drawSpeed !== undefined && pen.drawSpeed > 0 ? pen.drawSpeed : machine.drawSpeed;
}

export function nozzleOffsetOn(machine: Pick<PlotterMachineSettings, "nozzleOffset">): boolean {
  return machine.nozzleOffset !== false;
}

/**
 * Bambu Studio refuses to print when a path touches the very edge of the plate,
 * so the nozzle must stay this far inside the top edge.
 */
export const NOZZLE_EDGE_MARGIN = 1;

/** Strip at the top of the bed that no pen can reach; 0 when the offset is off. */
export function unreachableHeight(pens: Pen[], machine: PlotterMachineSettings): number {
  if (!nozzleOffsetOn(machine) || !pens.length) return 0;
  return Math.min(...pens.map((p) => nozzleDistanceOf(p, machine))) + NOZZLE_EDGE_MARGIN;
}

/** Moves each pen group's paths from pen space into nozzle space (+Y by the pen's distance). */
export function shiftGroupsToNozzle(
  groups: PenGroup[],
  machine: PlotterMachineSettings,
): PenGroup[] {
  if (!nozzleOffsetOn(machine)) return groups;
  return groups.map(({ pen, paths }) => {
    const d = nozzleDistanceOf(pen, machine);
    return { pen, paths: paths.map((path) => path.map((p) => ({ x: p.x, y: p.y + d }))) };
  });
}
