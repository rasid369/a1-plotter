import type { UnreachableZones } from "@/lib/plotter/pens";
import {
  boxBounds,
  orientedBox,
  rotatePoint,
} from "@/lib/plotter/transform";
import type {
  Bounds,
  PlotObject,
  PlotterMachineSettings,
  Point,
  ShapeKind,
} from "@/lib/plotter/types";

/**
 * Pure geometry used by the canvas: snapping, resizing, marquee selection and gizmo layout.
 * Everything here works in millimetres (bed space, y up) unless a function says otherwise.
 */

export type HandleId = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "rot";
export type ResizeHandle = Exclude<HandleId, "rot">;

/** Direction (x, y) each resize handle pulls the box towards. */
export const HANDLE_DIR: Record<ResizeHandle, [number, number]> = {
  nw: [-1, 1],
  n: [0, 1],
  ne: [1, 1],
  e: [1, 0],
  se: [1, -1],
  s: [0, -1],
  sw: [-1, -1],
  w: [-1, 0],
};

export const MIN_SIZE_MM = 0.5;

/** Wraps an angle into (-180, 180]. */
export function normalizeDeg(d: number): number {
  let r = ((d + 180) % 360) - 180;
  if (r <= -180) r += 360;
  return r;
}

/** Axis-aligned bounds that contain all given objects. */
export function selectionBounds(objs: PlotObject[]): Bounds {
  const b: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const o of objs) {
    const ob = boxBounds(orientedBox(o));
    b.minX = Math.min(b.minX, ob.minX);
    b.minY = Math.min(b.minY, ob.minY);
    b.maxX = Math.max(b.maxX, ob.maxX);
    b.maxY = Math.max(b.maxY, ob.maxY);
  }
  return b;
}

/**
 * Objects that leave the bed ("bed") or only the margin ("margin"). Any edge strip
 * that the pen cannot reach (top/bottom/left/right) counts as outside the bed.
 */
export function findOutOfBounds(
  objects: PlotObject[],
  machine: Pick<PlotterMachineSettings, "bedWidth" | "bedHeight" | "margin">,
  unreachable: UnreachableZones,
): Map<string, "bed" | "margin"> {
  const warn = new Map<string, "bed" | "margin">();
  const m = machine.margin;
  const eps = 0.01;
  for (const o of objects) {
    if (!o.visible || !o.rawPaths.length) continue;
    const b = boxBounds(orientedBox(o));
    if (
      b.minX < unreachable.left - eps ||
      b.minY < unreachable.bottom - eps ||
      b.maxX > machine.bedWidth - unreachable.right + eps ||
      b.maxY > machine.bedHeight - unreachable.top + eps
    ) {
      warn.set(o.id, "bed");
    } else if (
      b.minX < m - eps ||
      b.minY < m - eps ||
      b.maxX > machine.bedWidth - m + eps ||
      b.maxY > machine.bedHeight - m + eps
    ) {
      warn.set(o.id, "margin");
    }
  }
  return warn;
}

export type SnapGuides = { x?: number; y?: number };

/**
 * Snaps a move of `bounds` by (dx, dy) to the bed edges, margins and center. Returns the
 * adjusted delta and the guide lines to draw. `tol` is in mm. Alt disables snapping.
 */
export function snapMove(
  bounds: Bounds,
  dx: number,
  dy: number,
  opts: {
    machine: Pick<PlotterMachineSettings, "bedWidth" | "bedHeight" | "margin">;
    tol: number;
    shift: boolean;
    alt: boolean;
  },
): { dx: number; dy: number; guides: SnapGuides } {
  const guides: SnapGuides = {};
  if (opts.alt) return { dx, dy, guides };

  const { machine, tol, shift } = opts;
  const b = bounds;
  const xs = [0, machine.margin, machine.bedWidth / 2, machine.bedWidth - machine.margin, machine.bedWidth];
  const ys = [0, machine.margin, machine.bedHeight / 2, machine.bedHeight - machine.margin, machine.bedHeight];
  const snap = (cands: number[], targets: number[]) => {
    let best: { diff: number; target: number } | null = null;
    for (const c of cands) {
      for (const tg of targets) {
        const diff = tg - c;
        if (Math.abs(diff) <= tol && (!best || Math.abs(diff) < Math.abs(best.diff))) {
          best = { diff, target: tg };
        }
      }
    }
    return best;
  };
  const sx = shift && dx === 0 ? null : snap([b.minX + dx, b.maxX + dx, (b.minX + b.maxX) / 2 + dx], xs);
  const sy = shift && dy === 0 ? null : snap([b.minY + dy, b.maxY + dy, (b.minY + b.maxY) / 2 + dy], ys);
  if (sx) {
    dx += sx.diff;
    guides.x = sx.target;
  }
  if (sy) {
    dy += sy.diff;
    guides.y = sy.target;
  }
  return { dx, dy, guides };
}

/**
 * New width and height of a box being resized by dragging `handle` to `mm`.
 * `anchor` is the opposite corner/edge that stays fixed. The aspect ratio is kept when `lockRatio`
 * is on; holding Shift inverts that for the drag. Edge handles then scale both axes together.
 */
export function resizeFromHandle(opts: {
  mm: Point;
  anchor: Point;
  rotationDeg: number;
  handle: ResizeHandle;
  w0: number;
  h0: number;
  shift: boolean;
  lockRatio?: boolean;
}): { newW: number; newH: number; dx: number; dy: number } {
  const { mm, anchor, rotationDeg, handle, w0, h0, shift, lockRatio = false } = opts;
  const v = rotatePoint({ x: mm.x - anchor.x, y: mm.y - anchor.y }, -rotationDeg);
  const [dx, dy] = HANDLE_DIR[handle];
  let newW = dx !== 0 ? Math.max(MIN_SIZE_MM, v.x * dx) : w0;
  let newH = dy !== 0 ? Math.max(MIN_SIZE_MM, v.y * dy) : h0;
  const keepRatio = lockRatio !== shift;
  if (keepRatio && w0 > 0 && h0 > 0) {
    const corner = dx !== 0 && dy !== 0;
    const f = corner ? Math.max(newW / w0, newH / h0) : dx !== 0 ? newW / w0 : newH / h0;
    newW = w0 * f;
    newH = h0 * f;
  }
  return { newW, newH, dx, dy };
}

/** Ids of selectable objects whose bounding box touches the rectangle spanned by a and b. */
export function marqueeHits(objects: PlotObject[], a: Point, b: Point): string[] {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  return objects
    .filter((o) => o.visible && !o.locked && o.rawPaths.length)
    .filter((o) => {
      const box = boxBounds(orientedBox(o));
      return box.maxX >= minX && box.minX <= maxX && box.maxY >= minY && box.minY <= maxY;
    })
    .map((o) => o.id);
}

/** Center, size and rotation of the shape created by dragging from a to b. */
export function shapeFromDrag(kind: ShapeKind, a: Point, b: Point, shift: boolean) {
  if (kind === "line") {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    return {
      center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      width: len,
      height: 1,
      rotation: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
    };
  }
  let w = Math.abs(b.x - a.x);
  let h = Math.abs(b.y - a.y);
  let cx = (a.x + b.x) / 2;
  let cy = (a.y + b.y) / 2;
  if (shift) {
    const s = Math.max(w, h);
    cx = a.x + (b.x >= a.x ? s / 2 : -s / 2);
    cy = a.y + (b.y >= a.y ? s / 2 : -s / 2);
    w = s;
    h = s;
  }
  return { center: { x: cx, y: cy }, width: w, height: h, rotation: 0 };
}

/**
 * Screen-space layout of the selection gizmo: box corners, resize handles and the rotation
 * handle. `toScreen` converts bed mm to screen px and `viewK` is px per mm.
 */
export function gizmoGeometry(
  sel: PlotObject,
  toScreen: (p: Point) => Point,
  viewK: number,
) {
  const box = orientedBox(sel);
  const hw = Math.max(box.hw, 0.25);
  const hh = Math.max(box.hh, 0.25);
  const flat = box.hh < 1e-6;
  const local = (x: number, y: number): Point => {
    const r = rotatePoint({ x, y }, box.rotationDeg);
    return toScreen({ x: box.center.x + r.x, y: box.center.y + r.y });
  };
  const corners = [local(-hw, -hh), local(hw, -hh), local(hw, hh), local(-hw, hh)];
  const handles = (Object.keys(HANDLE_DIR) as ResizeHandle[])
    .filter((h) => !(flat && HANDLE_DIR[h][1] !== 0))
    .map((h) => ({ id: h, p: local(HANDLE_DIR[h][0] * hw, HANDLE_DIR[h][1] * hh) }));
  const top = local(0, hh);
  const rotOffsetMm = 26 / viewK;
  const rot = local(0, hh + rotOffsetMm);
  return { corners, handles, top, rot };
}

/**
 * Screen-space layout of the multi-selection resize gizmo around an axis-aligned
 * group bounding box (8 resize handles, no rotation handle).
 */
export function groupGizmoGeometry(
  bounds: Bounds,
  toScreen: (p: Point) => Point,
) {
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const rawW = bounds.maxX - bounds.minX;
  const rawH = bounds.maxY - bounds.minY;
  const hw = Math.max(rawW / 2, 0.25);
  const hh = Math.max(rawH / 2, 0.25);
  const flat = rawH < 1e-6;
  const thin = rawW < 1e-6;
  const pt = (x: number, y: number): Point => toScreen({ x: cx + x, y: cy + y });
  const corners = [pt(-hw, -hh), pt(hw, -hh), pt(hw, hh), pt(-hw, hh)];
  const handles = (Object.keys(HANDLE_DIR) as ResizeHandle[])
    .filter((h) => !(flat && HANDLE_DIR[h][1] !== 0) && !(thin && HANDLE_DIR[h][0] !== 0))
    .map((h) => ({ id: h, p: pt(HANDLE_DIR[h][0] * hw, HANDLE_DIR[h][1] * hh) }));
  return { corners, handles, top: null as Point | null, rot: null as Point | null };
}
