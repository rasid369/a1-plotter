import { boundsOf, boundsSize } from "./geometry";
import type {
  Bounds,
  ObjectTransform,
  PlotObject,
  PlotterMachineSettings,
  Point,
  Polyline,
} from "./types";

export const DEFAULT_OBJECT_TRANSFORM: ObjectTransform = {
  x: 0,
  y: 0,
  scaleX: 100,
  scaleY: 100,
  rotationDeg: 0,
  flipX: false,
  flipY: false,
};

export function rotatePoint(p: Point, deg: number): Point {
  if (!deg) return p;
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

const boundsCache = new WeakMap<Polyline[], Bounds>();

/** Bounds of raw paths, memoized per array identity (raw paths are never mutated). */
export function rawBounds(paths: Polyline[]): Bounds {
  let b = boundsCache.get(paths);
  if (!b) {
    b = boundsOf(paths);
    boundsCache.set(paths, b);
  }
  return b;
}

export function rawCenter(paths: Polyline[]): Point {
  const b = rawBounds(paths);
  return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
}

export function rawSize(paths: Polyline[]): { width: number; height: number } {
  return boundsSize(rawBounds(paths));
}

export function placePaths(paths: Polyline[], t: ObjectTransform): Polyline[] {
  if (!paths.length) return [];
  const c = rawCenter(paths);
  const sx = (t.scaleX / 100) * (t.flipX ? -1 : 1);
  const sy = (t.scaleY / 100) * (t.flipY ? -1 : 1);
  const rad = (t.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return paths.map((path) =>
    path.map((p) => {
      const lx = (p.x - c.x) * sx;
      const ly = (p.y - c.y) * sy;
      return { x: lx * cos - ly * sin + t.x, y: lx * sin + ly * cos + t.y };
    }),
  );
}

/** New transform that keeps raw point space registered when the raw bounds centre moves. */
export function recenterTransform(t: ObjectTransform, from: Point, to: Point): ObjectTransform {
  const sx = (t.scaleX / 100) * (t.flipX ? -1 : 1);
  const sy = (t.scaleY / 100) * (t.flipY ? -1 : 1);
  const rad = (t.rotationDeg * Math.PI) / 180;
  const lx = (to.x - from.x) * sx;
  const ly = (to.y - from.y) * sy;
  return {
    ...t,
    x: t.x + lx * Math.cos(rad) - ly * Math.sin(rad),
    y: t.y + lx * Math.sin(rad) + ly * Math.cos(rad),
  };
}

export function placeObject(obj: PlotObject): Polyline[] {
  return placePaths(obj.rawPaths, obj.transform);
}

export type OrientedBox = {
  center: Point;
  /** Half extents in the object's own (rotated) axes, in mm. */
  hw: number;
  hh: number;
  rotationDeg: number;
};

export function orientedBox(obj: PlotObject): OrientedBox {
  const size = rawSize(obj.rawPaths);
  return {
    center: { x: obj.transform.x, y: obj.transform.y },
    hw: (size.width * obj.transform.scaleX) / 200,
    hh: (size.height * obj.transform.scaleY) / 200,
    rotationDeg: obj.transform.rotationDeg,
  };
}

export function boxCorners(box: OrientedBox): Point[] {
  const local: Point[] = [
    { x: -box.hw, y: -box.hh },
    { x: box.hw, y: -box.hh },
    { x: box.hw, y: box.hh },
    { x: -box.hw, y: box.hh },
  ];
  return local.map((p) => {
    const r = rotatePoint(p, box.rotationDeg);
    return { x: r.x + box.center.x, y: r.y + box.center.y };
  });
}

export function boxBounds(box: OrientedBox): Bounds {
  const pts = boxCorners(box);
  return {
    minX: Math.min(...pts.map((p) => p.x)),
    maxX: Math.max(...pts.map((p) => p.x)),
    minY: Math.min(...pts.map((p) => p.y)),
    maxY: Math.max(...pts.map((p) => p.y)),
  };
}

export function fitScalePercent(
  paths: Polyline[],
  machine: PlotterMachineSettings,
  padding = 2,
  unreachable: { top: number; bottom: number; left: number; right: number } = {
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  },
): number {
  const b = boundsOf(paths);
  const { width, height } = boundsSize(b);
  if (width <= 0 && height <= 0) return 100;
  const left = Math.max(machine.margin, unreachable.left) + padding;
  const right = Math.max(machine.margin, unreachable.right) + padding;
  const bottom = Math.max(machine.margin, unreachable.bottom) + padding;
  const top = Math.max(machine.margin, unreachable.top) + padding;
  const usableW = machine.bedWidth - left - right;
  const usableH = machine.bedHeight - bottom - top;
  const s = Math.min(
    width > 0 ? usableW / width : Infinity,
    height > 0 ? usableH / height : Infinity,
  );
  return Math.floor(s * 1000) / 10;
}

/** Re-express placed paths as raw paths with an identity transform. */
export function rebase(paths: Polyline[]): {
  rawPaths: Polyline[];
  transform: ObjectTransform;
} {
  const c = rawCenter(paths);
  return {
    rawPaths: paths,
    transform: { ...DEFAULT_OBJECT_TRANSFORM, x: c.x, y: c.y },
  };
}

/**
 * Scales an object transform around a shared bed-space pivot by `(fx, fy)`.
 * Preserves relative positions across multi-layer selections and maps non-uniform
 * bed-space scale factors cleanly onto rotated object axes.
 */
export function scaleTransformAroundPivot(
  t: ObjectTransform,
  pivot: Point,
  fx: number,
  fy: number,
): ObjectTransform {
  const safeFx = Number.isFinite(fx) && fx > 0 ? fx : 1;
  const safeFy = Number.isFinite(fy) && fy > 0 ? fy : 1;
  let localFx = safeFx;
  let localFy = safeFy;
  if (Math.abs(safeFx - safeFy) > 1e-9 && t.rotationDeg) {
    const rad = (t.rotationDeg * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    localFx = Math.hypot(safeFx * c, safeFy * s);
    localFy = Math.hypot(-safeFx * s, safeFy * c);
  }
  return {
    ...t,
    x: pivot.x + (t.x - pivot.x) * safeFx,
    y: pivot.y + (t.y - pivot.y) * safeFy,
    scaleX: Math.max(0.1, t.scaleX * localFx),
    scaleY: Math.max(0.1, t.scaleY * localFy),
  };
}
