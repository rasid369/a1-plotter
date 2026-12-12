import { boxBounds, orientedBox } from "./transform";
import type {
  ObjectTransform,
  PaperPreset,
  PaperSettings,
  PlotObject,
  PlotterMachineSettings,
} from "./types";

export const PAPER_PRESETS: Record<
  Exclude<PaperPreset, "custom">,
  { label: string; w: number; h: number }
> = {
  a4: { label: "A4 (210 x 297)", w: 210, h: 297 },
  a5: { label: "A5 (148 x 210)", w: 148, h: 210 },
  a6: { label: "A6 (105 x 148)", w: 105, h: 148 },
  card: { label: "Business card (90 x 55)", w: 90, h: 55 },
  square: { label: "Square (150 x 150)", w: 150, h: 150 },
};

export const DEFAULT_PAPER: PaperSettings = {
  preset: "a5",
  landscape: false,
  width: 200,
  height: 200,
  margin: 8,
  offsetX: 0,
  offsetY: 0,
  color: "#ffffff",
};

export const PAPER_COLORS = ["#ffffff", "#f5ecd7", "#fde68a", "#cbd5e1", "#1f2937"];

export function paperColor(p: Pick<PaperSettings, "color">): string {
  return typeof p.color === "string" && /^#[0-9a-fA-F]{6}$/.test(p.color)
    ? p.color
    : "#ffffff";
}

export type Rect = { x: number; y: number; w: number; h: number };

export function paperSize(p: PaperSettings): { w: number; h: number } {
  const base =
    p.preset === "custom"
      ? { w: p.width, h: p.height }
      : PAPER_PRESETS[p.preset];
  const w = Math.max(10, base.w);
  const h = Math.max(10, base.h);
  return p.landscape ? { w: Math.max(w, h), h: Math.min(w, h) } : { w, h };
}

/** Paper rectangle in bed coordinates (may extend past the bed). */
export function paperRect(
  p: PaperSettings,
  machine: PlotterMachineSettings,
): Rect {
  const { w, h } = paperSize(p);
  return {
    x: machine.bedWidth / 2 + p.offsetX - w / 2,
    y: machine.bedHeight / 2 + p.offsetY - h / 2,
    w,
    h,
  };
}

/** Area that can actually be drawn: paper minus margin, clipped to the bed and machine margin. */
export function printableRect(
  p: PaperSettings,
  machine: PlotterMachineSettings,
): Rect {
  const r = paperRect(p, machine);
  const x0 = Math.max(r.x + p.margin, machine.margin);
  const y0 = Math.max(r.y + p.margin, machine.margin);
  const x1 = Math.min(r.x + r.w - p.margin, machine.bedWidth - machine.margin);
  const y1 = Math.min(r.y + r.h - p.margin, machine.bedHeight - machine.margin);
  return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
}

export function paperExceedsBed(
  p: PaperSettings,
  machine: PlotterMachineSettings,
): boolean {
  const r = paperRect(p, machine);
  return (
    r.x < -0.01 ||
    r.y < -0.01 ||
    r.x + r.w > machine.bedWidth + 0.01 ||
    r.y + r.h > machine.bedHeight + 0.01
  );
}

export type FitMode = "contain" | "stretch";

/** New transforms that place the selected objects inside `target`, preserving relative layout. */
export function fitObjectsToRect(
  objects: PlotObject[],
  target: Rect,
  mode: FitMode,
): Map<string, ObjectTransform> {
  const out = new Map<string, ObjectTransform>();
  if (!objects.length) return out;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const o of objects) {
    const b = boxBounds(orientedBox(o));
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
  }
  const gw = maxX - minX;
  const gh = maxY - minY;
  if (gw <= 0 && gh <= 0) return out;
  const gcx = (minX + maxX) / 2;
  const gcy = (minY + maxY) / 2;
  const tcx = target.x + target.w / 2;
  const tcy = target.y + target.h / 2;
  const fx = gw > 0 ? target.w / gw : Infinity;
  const fy = gh > 0 ? target.h / gh : Infinity;
  const uniform = Math.min(fx, fy);

  for (const o of objects) {
    const t = o.transform;
    let sx = uniform;
    let sy = uniform;
    if (mode === "stretch") {
      const rot = ((Math.round(t.rotationDeg) % 180) + 180) % 180;
      const swapped = rot === 90;
      const axisAligned = rot === 0 || swapped;
      if (axisAligned) {
        const bx = Number.isFinite(fx) ? fx : uniform;
        const by = Number.isFinite(fy) ? fy : uniform;
        // objects rotated by 90 degrees scale their own axes the other way round
        sx = swapped ? by : bx;
        sy = swapped ? bx : by;
      }
    }
    const bedSx = mode === "stretch" && Number.isFinite(fx) ? fx : uniform;
    const bedSy = mode === "stretch" && Number.isFinite(fy) ? fy : uniform;
    out.set(o.id, {
      ...t,
      scaleX: t.scaleX * sx,
      scaleY: t.scaleY * sy,
      x: tcx + (t.x - gcx) * bedSx,
      y: tcy + (t.y - gcy) * bedSy,
    });
  }
  return out;
}
