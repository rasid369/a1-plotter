import { penOf } from "./pens";
import { placeObject } from "./transform";
import type { PlotObject, Pen, Polyline, RepeatSettings } from "./types";

/** Upper limit for each of the object, pen and project repeat counts. */
export const MAX_PASSES = 10;

/** A repeat count as a whole number from 1 to MAX_PASSES; anything else means 1. */
export function clampPasses(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 1;
  return Math.min(MAX_PASSES, Math.max(1, Math.round(value)));
}

/** How often an object is drawn within one round of the job: object passes x pen passes. */
export function effectivePasses(obj: Pick<PlotObject, "passes">, pen: Pick<Pen, "passes">): number {
  return clampPasses(obj.passes) * clampPasses(pen.passes);
}

/** Paths of one pen that all share the same pass count. */
export type PassBucket = { pen: Pen; paths: Polyline[]; passes?: number };

/** What the plotter draws in one go with one pen. */
export type JobGroup = {
  pen: Pen;
  paths: Polyline[];
  /** Pause before this group starts, used between repeats or mail-merge pages. */
  pauseBefore?: boolean;
  /** Optional LCD/comment label for `pauseBefore` (e.g. "Page 2/10: Alice"). */
  pauseLabel?: string;
};

/**
 * Placed paths of visible objects, grouped per pen in pen-list order and split by how many
 * times they are drawn. Buckets without a drawable path are dropped.
 */
export function groupPathsByPasses(objects: PlotObject[], pens: Pen[]): PassBucket[] {
  const buckets = new Map<string, Map<number, Polyline[]>>(pens.map((p) => [p.id, new Map()]));
  for (const obj of objects) {
    if (!obj.visible) continue;
    const pen = penOf(obj, pens);
    const passes = effectivePasses(obj, pen);
    const byPasses = buckets.get(pen.id)!;
    const list = byPasses.get(passes) ?? [];
    list.push(...placeObject(obj));
    byPasses.set(passes, list);
  }
  const out: PassBucket[] = [];
  for (const pen of pens) {
    const byPasses = buckets.get(pen.id)!;
    for (const passes of [...byPasses.keys()].sort((a, b) => a - b)) {
      const paths = byPasses.get(passes)!;
      if (paths.some((p) => p.length >= 2)) out.push({ pen, paths, passes });
    }
  }
  return out;
}

/**
 * Turns ordered buckets into the sequence the plotter draws.
 *
 * Within one round of the job every pen draws everything it owns, then repeats that whole
 * set again until its highest pass count is reached; an object with fewer passes only takes
 * part in the first rounds. The whole sequence is then repeated `repeat.count` times, with a
 * pause before each extra round when `repeat.pause` is set.
 */
export function expandPasses(buckets: PassBucket[], repeat?: RepeatSettings): JobGroup[] {
  const pens: Pen[] = [];
  for (const b of buckets) if (!pens.some((p) => p.id === b.pen.id)) pens.push(b.pen);

  const round: JobGroup[] = [];
  for (const pen of pens) {
    const mine = buckets.filter((b) => b.pen.id === pen.id);
    const rounds = Math.max(...mine.map((b) => clampPasses(b.passes)));
    for (let r = 1; r <= rounds; r++) {
      const paths = mine.filter((b) => clampPasses(b.passes) >= r).flatMap((b) => b.paths);
      if (paths.length) round.push({ pen, paths });
    }
  }

  const count = clampPasses(repeat?.count);
  const out: JobGroup[] = [];
  for (let k = 0; k < count; k++) {
    round.forEach((group, i) => {
      const pauseBefore = k > 0 && i === 0 && repeat?.pause === true;
      const last = out[out.length - 1];
      if (last && last.pen.id === group.pen.id && !pauseBefore) {
        last.paths = [...last.paths, ...group.paths];
      } else {
        out.push({ pen: group.pen, paths: group.paths, ...(pauseBefore ? { pauseBefore } : {}) });
      }
    });
  }
  return out;
}

/** Highest number of times any visible object is drawn, including the whole-job repeat. */
export function maxTotalPasses(
  objects: PlotObject[],
  pens: Pen[],
  repeat?: RepeatSettings,
): number {
  let most = 1;
  for (const obj of objects) {
    if (obj.visible) most = Math.max(most, effectivePasses(obj, penOf(obj, pens)));
  }
  return most * clampPasses(repeat?.count);
}

/**
 * Drops the first `startPathIndex` drawable paths across `groups` so a plot can resume
 * mid-job. Clears `pauseBefore` on the first remaining group so plotting starts right away.
 */
export function sliceJobGroups(groups: JobGroup[], startPathIndex: number): JobGroup[] {
  const skip = Math.max(0, Math.floor(startPathIndex));
  let skipped = 0;
  const out: JobGroup[] = [];
  for (const g of groups) {
    const drawable = g.paths.filter((p) => p.length >= 2);
    if (!drawable.length) continue;
    if (skipped + drawable.length <= skip) {
      skipped += drawable.length;
      continue;
    }
    const offset = Math.max(0, skip - skipped);
    skipped += offset;
    const remaining = offset > 0 ? drawable.slice(offset) : drawable;
    if (!remaining.length) continue;
    const isFirst = out.length === 0;
    out.push({
      pen: g.pen,
      paths: remaining,
      ...(!isFirst && g.pauseBefore
        ? { pauseBefore: true, ...(g.pauseLabel ? { pauseLabel: g.pauseLabel } : {}) }
        : {}),
    });
  }
  return out;
}
