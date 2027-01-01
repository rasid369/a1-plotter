import { newId } from "./document";
import { DEFAULT_NOZZLE_DISTANCE, DEFAULT_NOZZLE_OFFSET_X } from "./defaults";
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

export type PenPreset = {
  id: string;
  label: string;
  tipSize: number;
  drawSpeed: number;
  passes: number;
};

/** Popular community plotter pens with recommended tip size, speed, and pass count. */
export const PEN_PRESETS: PenPreset[] = [
  { id: "stabilo-88", label: "Stabilo Point 88 (0.4 mm)", tipSize: 0.4, drawSpeed: 60, passes: 1 },
  { id: "micron-03", label: "Sakura Micron 03 (0.35 mm)", tipSize: 0.35, drawSpeed: 50, passes: 1 },
  { id: "micron-05", label: "Sakura Micron 05 (0.45 mm)", tipSize: 0.45, drawSpeed: 55, passes: 1 },
  { id: "posca-1m", label: "Posca PC-1M (0.7 mm)", tipSize: 0.7, drawSpeed: 35, passes: 2 },
  { id: "posca-3m", label: "Posca PC-3M (1.3 mm)", tipSize: 1.3, drawSpeed: 30, passes: 2 },
  { id: "pilot-g2", label: "Pilot G2 (0.7 mm)", tipSize: 0.7, drawSpeed: 65, passes: 1 },
  { id: "sharpie-fine", label: "Sharpie Fine (1.0 mm)", tipSize: 1.0, drawSpeed: 55, passes: 1 },
  { id: "drag-knife", label: "Drag Knife (0.2 mm)", tipSize: 0.2, drawSpeed: 25, passes: 1 },
];

/** Returns the updated pen patch for a community preset, preserving custom color and name. */
export function applyPenPreset(pen: Pen, presetId: string): Pen {
  const preset = PEN_PRESETS.find((p) => p.id === presetId);
  if (!preset) return pen;
  const isDefaultName = /^Pen \d+$/i.test(pen.name.trim());
  return {
    ...pen,
    name: isDefaultName ? preset.label.replace(/\s*\([^)]*\)$/, "") : pen.name,
    tipSize: preset.tipSize,
    drawSpeed: preset.drawSpeed,
    passes: preset.passes > 1 ? preset.passes : undefined,
  };
}

/** Matches a pen's current tip/speed/passes back to a community preset id, or "". */
export function matchPenPresetId(pen: Pen): string {
  const found = PEN_PRESETS.find(
    (pr) =>
      pen.tipSize !== undefined &&
      Math.abs(pen.tipSize - pr.tipSize) < 1e-3 &&
      pen.drawSpeed !== undefined &&
      Math.abs(pen.drawSpeed - pr.drawSpeed) < 1e-3 &&
      (pen.passes ?? 1) === pr.passes,
  );
  return found?.id ?? "";
}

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
  return typeof machine.nozzleDistance === "number" && Number.isFinite(machine.nozzleDistance)
    ? machine.nozzleDistance
    : DEFAULT_NOZZLE_DISTANCE;
}

export function machineNozzleOffsetX(machine: Pick<PlotterMachineSettings, "nozzleOffsetX">): number {
  return typeof machine.nozzleOffsetX === "number" && Number.isFinite(machine.nozzleOffsetX)
    ? machine.nozzleOffsetX
    : DEFAULT_NOZZLE_OFFSET_X;
}

/** The pen's own Y offset, or the machine-wide one when the pen follows the machine. */
export function nozzleDistanceOf(
  pen: Pen,
  machine: Pick<PlotterMachineSettings, "nozzleDistance">,
): number {
  return typeof pen.nozzleDistance === "number" && Number.isFinite(pen.nozzleDistance)
    ? pen.nozzleDistance
    : machineNozzleDistance(machine);
}

/** The pen's own X offset, or the machine-wide one when the pen follows the machine. */
export function nozzleOffsetXOf(
  pen: Pen,
  machine: Pick<PlotterMachineSettings, "nozzleOffsetX">,
): number {
  return typeof pen.nozzleOffsetX === "number" && Number.isFinite(pen.nozzleOffsetX)
    ? pen.nozzleOffsetX
    : machineNozzleOffsetX(machine);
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
 * so the nozzle must stay this far inside any offset-constrained bed edge.
 */
export const NOZZLE_EDGE_MARGIN = 1;

export type UnreachableZones = {
  top: number;
  bottom: number;
  left: number;
  right: number;
};

export const EMPTY_UNREACHABLE: UnreachableZones = {
  top: 0,
  bottom: 0,
  left: 0,
  right: 0,
};

/**
 * Strips around the four edges of the bed that no pen can reach; all zeros when the offset is off.
 * - Y > 0 (pen in front of nozzle) -> top (back) strip unreachable.
 * - Y < 0 (pen behind nozzle) -> bottom (front) strip unreachable.
 * - X > 0 (pen right of nozzle) -> left strip unreachable.
 * - X < 0 (pen left of nozzle) -> right strip unreachable.
 */
export function unreachableZones(
  pens: Pen[],
  machine: PlotterMachineSettings,
): UnreachableZones {
  if (!nozzleOffsetOn(machine) || !pens.length) return EMPTY_UNREACHABLE;
  const edge = (values: number[]) => Math.min(...values);
  return {
    top: edge(
      pens.map((p) => {
        const y = nozzleDistanceOf(p, machine);
        return y > 0 ? y + NOZZLE_EDGE_MARGIN : 0;
      }),
    ),
    bottom: edge(
      pens.map((p) => {
        const y = nozzleDistanceOf(p, machine);
        return y < 0 ? -y + NOZZLE_EDGE_MARGIN : 0;
      }),
    ),
    left: edge(
      pens.map((p) => {
        const x = nozzleOffsetXOf(p, machine);
        return x > 0 ? x + NOZZLE_EDGE_MARGIN : 0;
      }),
    ),
    right: edge(
      pens.map((p) => {
        const x = nozzleOffsetXOf(p, machine);
        return x < 0 ? -x + NOZZLE_EDGE_MARGIN : 0;
      }),
    ),
  };
}

/** Strip at the top (back) of the bed that no pen can reach; 0 when the offset is off or <= 0. */
export function unreachableHeight(pens: Pen[], machine: PlotterMachineSettings): number {
  return unreachableZones(pens, machine).top;
}

export type BedRect = { x: number; y: number; w: number; h: number };

export function reachableBedRect(
  machine: Pick<PlotterMachineSettings, "bedWidth" | "bedHeight">,
  unreachable: UnreachableZones,
): BedRect {
  const x = Math.max(0, unreachable.left);
  const y = Math.max(0, unreachable.bottom);
  return {
    x,
    y,
    w: Math.max(1, machine.bedWidth - x - Math.max(0, unreachable.right)),
    h: Math.max(1, machine.bedHeight - y - Math.max(0, unreachable.top)),
  };
}

export function bedCenter(
  machine: Pick<PlotterMachineSettings, "bedWidth" | "bedHeight">,
  unreachable: UnreachableZones,
): { x: number; y: number } {
  const rect = reachableBedRect(machine, unreachable);
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
}


export function fitBedRect(
  machine: Pick<PlotterMachineSettings, "bedWidth" | "bedHeight" | "margin">,
  unreachable: UnreachableZones,
  padding = 2,
): BedRect {
  const left = Math.max(machine.margin, unreachable.left) + padding;
  const right = Math.max(machine.margin, unreachable.right) + padding;
  const bottom = Math.max(machine.margin, unreachable.bottom) + padding;
  const top = Math.max(machine.margin, unreachable.top) + padding;
  return {
    x: left,
    y: bottom,
    w: Math.max(1, machine.bedWidth - left - right),
    h: Math.max(1, machine.bedHeight - bottom - top),
  };
}

/**
 * Moves each pen group's paths from pen space into nozzle space:
 * `x_nozzle = x_pen - offsetX` (+X = pen right of nozzle),
 * `y_nozzle = y_pen + offsetY` (+Y = pen in front of nozzle, -Y = pen behind nozzle).
 */
export function shiftGroupsToNozzle(
  groups: PenGroup[],
  machine: PlotterMachineSettings,
): PenGroup[] {
  if (!nozzleOffsetOn(machine)) return groups;
  return groups.map(({ pen, paths }) => {
    const dx = -nozzleOffsetXOf(pen, machine);
    const dy = nozzleDistanceOf(pen, machine);
    if (dx === 0 && dy === 0) return { pen, paths };
    return {
      pen,
      paths: paths.map((path) => path.map((p) => ({ x: p.x + dx, y: p.y + dy }))),
    };
  });
}
