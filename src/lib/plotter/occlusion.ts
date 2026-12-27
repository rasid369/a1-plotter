import { boundsOf } from "./geometry";
import {
  booleanOp,
  clipPolyline,
  closedRings,
  edgesOf,
  isClosed,
  offsetPaths,
  type Edge,
} from "./shape-ops";
import { placeObject, rebase } from "./transform";
import type { Bounds, PlotObject, Polyline } from "./types";

export type OcclusionOptions = {
  /** Extra clearance gap (mm) expanded around occluding shapes. */
  marginMm?: number;
  /** Also buffer open strokes (such as Hershey text or lines) so they occlude lower layers. */
  includeOpenStrokes?: boolean;
  /** Half-width buffer (mm) around open strokes when `includeOpenStrokes` is enabled. */
  strokePaddingMm?: number;
  /** When provided, only objects whose id is in this set participate (occlude and get clipped). */
  targetIds?: Set<string>;
};

export type OcclusionResult = {
  objects: PlotObject[];
  clippedCount: number;
  removedCount: number;
  occluderCount: number;
};

function closeRing(ring: Polyline): Polyline {
  if (ring.length < 3) return ring;
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (Math.hypot(first.x - last.x, first.y - last.y) <= 1e-6) return ring;
  return [...ring, { ...first }];
}

function boundsOverlap(a: Bounds, b: Bounds): boolean {
  return (
    a.minX <= b.maxX &&
    a.maxX >= b.minX &&
    a.minY <= b.maxY &&
    a.maxY >= b.minY
  );
}

/**
 * Builds clean, normalized occluder rings (without closing duplicate vertex)
 * from an object's placed paths. Closed shapes act as solid silhouettes; when
 * `includeOpenStrokes` is enabled, open paths (e.g. single-stroke text) are
 * buffered with rounded caps so background lines break cleanly behind them.
 */
export function extractOccluderRings(
  placed: Polyline[],
  opts: Pick<OcclusionOptions, "marginMm" | "includeOpenStrokes" | "strokePaddingMm"> = {},
): Polyline[] {
  const margin = Math.max(0, opts.marginMm ?? 0);
  const rawClosed = closedRings(placed);
  const pieces: Polyline[][] = [];

  if (rawClosed.length) {
    if (margin > 1e-4) {
      const expanded = offsetPaths(rawClosed.map(closeRing), {
        distance: margin,
        count: 1,
        join: "round",
      });
      const rings = closedRings(expanded);
      if (rings.length) pieces.push(rings);
    } else {
      pieces.push(rawClosed);
    }
  }

  if (opts.includeOpenStrokes) {
    const open = placed.filter((p) => !isClosed(p) && p.length >= 2);
    if (open.length) {
      const pad = Math.max(0.2, (opts.strokePaddingMm ?? 0.8) + margin);
      const buffered = offsetPaths(open, {
        distance: pad,
        count: 1,
        join: "round",
      });
      const rings = closedRings(buffered);
      if (rings.length) pieces.push(rings);
    }
  }

  if (!pieces.length) return [];
  const merged = booleanOp(pieces, "union");
  return closedRings(merged);
}

function pathsEqual(a: Polyline[], b: Polyline[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const pa = a[i];
    const pb = b[i];
    if (pa.length !== pb.length) return false;
    for (let j = 0; j < pa.length; j++) {
      if (
        Math.abs(pa[j].x - pb[j].x) > 1e-3 ||
        Math.abs(pa[j].y - pb[j].y) > 1e-3
      ) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Performs vpype-occult style hidden-line occlusion across stacked objects.
 * Walks `objects` from top (last index) to bottom (index 0): every upper layer's
 * silhouette removes overlapping line segments from all lower layers while
 * preserving z-order, pen assignment, role, and passes.
 */
export function occludeLayeredObjects(
  objects: PlotObject[],
  opts: OcclusionOptions = {},
): OcclusionResult {
  const { targetIds } = opts;
  const out: Array<PlotObject | null> = objects.slice();
  let accumulatedRings: Polyline[] = [];
  let accumulatedEdges: Edge[] = [];
  let accumulatedBounds: Bounds | null = null;
  let clippedCount = 0;
  let removedCount = 0;
  let occluderCount = 0;

  for (let i = objects.length - 1; i >= 0; i--) {
    const obj = objects[i];
    if (!obj.visible) continue;
    if (targetIds && !targetIds.has(obj.id)) continue;

    const placed = placeObject(obj).filter((p) => p.length >= 2);
    if (!placed.length) continue;

    if (accumulatedEdges.length > 0 && accumulatedBounds && !obj.locked) {
      const objBounds = boundsOf(placed);
      if (boundsOverlap(objBounds, accumulatedBounds)) {
        const clipped: Polyline[] = [];
        for (const path of placed) {
          clipped.push(...clipPolyline(path, accumulatedEdges, true));
        }
        if (!pathsEqual(placed, clipped)) {
          if (clipped.length === 0) {
            out[i] = null;
            removedCount++;
          } else {
            const { rawPaths, transform } = rebase(clipped);
            out[i] = {
              ...obj,
              source: { type: "freehand" },
              rawPaths,
              transform,
            };
            clippedCount++;
          }
        }
      }
    }

    const layerRings = extractOccluderRings(placed, opts);
    if (layerRings.length) {
      occluderCount++;
      if (!accumulatedRings.length) {
        accumulatedRings = layerRings;
      } else {
        accumulatedRings = closedRings(
          booleanOp([accumulatedRings, layerRings], "union"),
        );
      }
      accumulatedEdges = edgesOf(accumulatedRings);
      accumulatedBounds = accumulatedRings.length
        ? boundsOf(accumulatedRings)
        : null;
    }
  }

  return {
    objects: out.filter((o): o is PlotObject => o !== null),
    clippedCount,
    removedCount,
    occluderCount,
  };
}
