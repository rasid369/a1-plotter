import { boundsOf } from "./geometry";
import { reloopPaths } from "./optimize";
import { printableRect, type Rect } from "./paper";
import { clipPolyline, edgesOf, isClosed } from "./shape-ops";
import { placeObject, rebase } from "./transform";
import type {
  PaperSettings,
  PlotObject,
  PlotterMachineSettings,
  Polyline,
} from "./types";

export type ClipMarginResult = {
  objects: PlotObject[];
  clippedCount: number;
  removedCount: number;
  rect: Rect;
};

/** Returns the active safe clip rectangle (paper printable margin or bed margin). */
export function clipTargetRect(
  paper: PaperSettings | undefined,
  machine: PlotterMachineSettings,
): Rect {
  if (paper) return printableRect(paper, machine);
  const m = Math.max(0, machine.margin);
  return {
    x: m,
    y: m,
    w: Math.max(1, machine.bedWidth - m * 2),
    h: Math.max(1, machine.bedHeight - m * 2),
  };
}

function rectEdges(rect: Rect) {
  const ring: Polyline = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.w, y: rect.y },
    { x: rect.x + rect.w, y: rect.y + rect.h },
    { x: rect.x, y: rect.y + rect.h },
  ];
  return edgesOf([ring]);
}

/**
 * Clips visible, unlocked objects cleanly to the paper margin (or bed safety margin
 * when paper is off). Objects already fully inside are preserved untouched (keeping live
 * text/shape/generator sources); objects partially outside are rebased keeping pen/role/passes;
 * objects completely outside are removed.
 */
export function clipObjectsToMargin(
  objects: PlotObject[],
  paper: PaperSettings | undefined,
  machine: PlotterMachineSettings,
  targetIds?: Set<string>,
): ClipMarginResult {
  const rect = clipTargetRect(paper, machine);
  const edges = rectEdges(rect);
  const minX = rect.x;
  const minY = rect.y;
  const maxX = rect.x + rect.w;
  const maxY = rect.y + rect.h;
  const eps = 1e-3;

  const out: PlotObject[] = [];
  let clippedCount = 0;
  let removedCount = 0;

  for (const obj of objects) {
    if (!obj.visible || obj.locked || (targetIds && !targetIds.has(obj.id))) {
      out.push(obj);
      continue;
    }
    const placed = placeObject(obj).filter((p) => p.length >= 2);
    if (!placed.length) {
      out.push(obj);
      continue;
    }
    const b = boundsOf(placed);
    // Already completely inside the clip margin — leave untouched
    if (
      b.minX >= minX - eps &&
      b.maxX <= maxX + eps &&
      b.minY >= minY - eps &&
      b.maxY <= maxY + eps
    ) {
      out.push(obj);
      continue;
    }
    // Completely outside — drop cleanly
    if (b.maxX < minX || b.minX > maxX || b.maxY < minY || b.minY > maxY) {
      removedCount++;
      continue;
    }

    const clipped: Polyline[] = [];
    for (const path of placed) {
      clipped.push(...clipPolyline(path, edges, false));
    }
    if (clipped.length === 0) {
      removedCount++;
      continue;
    }

    const { rawPaths, transform } = rebase(clipped);
    out.push({
      ...obj,
      source: { type: "freehand" },
      rawPaths,
      transform,
    });
    clippedCount++;
  }

  return { objects: out, clippedCount, removedCount, rect };
}

/**
 * Staggers the start vertex of every closed loop on visible, unlocked objects so
 * pen-down/pen-up seam marks do not align vertically across stacked rings.
 */
export function reloopObjects(
  objects: PlotObject[],
  opts?: { targetIds?: Set<string>; seed?: number },
): { objects: PlotObject[]; reloopedCount: number } {
  const baseSeed = opts?.seed ?? 1337;
  let reloopedCount = 0;
  const out = objects.map((obj, idx) => {
    if (
      !obj.visible ||
      obj.locked ||
      (opts?.targetIds && !opts.targetIds.has(obj.id))
    ) {
      return obj;
    }
    if (!obj.rawPaths.some((p) => isClosed(p) && p.length >= 4)) return obj;
    const nextRaw = reloopPaths(obj.rawPaths, baseSeed + idx * 131);
    reloopedCount++;
    return {
      ...obj,
      source: { type: "freehand" as const },
      rawPaths: nextRaw,
    };
  });
  return { objects: out, reloopedCount };
}
