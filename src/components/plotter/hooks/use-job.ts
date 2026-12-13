"use client";

import { useDeferredValue, useMemo } from "react";
import { generatePlotterGcode } from "@/lib/plotter/gcode";
import { applyJobExtras } from "@/lib/plotter/gcode-extras";
import { levelingArea, withResolvedHoming } from "@/lib/plotter/homing";
import { expandPasses, groupPathsByPasses } from "@/lib/plotter/passes";
import { travelLength } from "@/lib/plotter/optimize";
import {
  NOZZLE_EDGE_MARGIN,
  getPens,
  penOf,
  shiftGroupsToNozzle,
  unreachableHeight,
} from "@/lib/plotter/pens";
import type { PlotDocument, PlotterMachineSettings } from "@/lib/plotter/types";
import { useOptimizedGroups } from "@/lib/plotter/use-optimized";
import { useT } from "@/lib/i18n";

type Options = {
  doc: PlotDocument;
  machine: PlotterMachineSettings;
  optimize: boolean;
  dryRun: boolean;
};

/** Turns the document into the plot job: ordered paths per pen, G-code, stats and warnings. */
export function useJob({ doc, machine, optimize, dryRun }: Options) {
  const t = useT();
  const deferredObjects = useDeferredValue(doc.objects);
  const pens = useMemo(() => getPens(doc), [doc]);
  const penGroups = useMemo(
    () => groupPathsByPasses(deferredObjects, pens),
    [deferredObjects, pens],
  );
  const optimized = useOptimizedGroups(penGroups, optimize);
  const { busy: optimizeBusy, original: originalGroups, groups: orderedBuckets } = optimized;
  /** What the plotter draws, in order, with every repeat spelled out. */
  const orderedGroups = useMemo(
    () => expandPasses(orderedBuckets, doc.repeat),
    [orderedBuckets, doc.repeat],
  );

  const travelSaving = useMemo(() => {
    if (!optimize || optimizeBusy) return null;
    const sum = (gs: typeof orderedBuckets) =>
      gs.reduce((n, g) => n + travelLength(g.paths), 0);
    return { before: sum(originalGroups), after: sum(orderedBuckets) };
  }, [optimize, optimizeBusy, originalGroups, orderedBuckets]);

  const jobPaths = useMemo(
    () => orderedGroups.flatMap((g) => g.paths),
    [orderedGroups],
  );
  const nozzlePaths = useMemo(
    () => shiftGroupsToNozzle(orderedGroups, machine).flatMap((g) => g.paths),
    [orderedGroups, machine],
  );
  const unreachableMm = unreachableHeight(pens, machine);

  const jobMachine = useMemo(() => {
    const area = levelingArea(nozzlePaths, doc.paper, machine);
    if (doc.paper && unreachableMm > 0) {
      area.y = Math.min(area.y + unreachableMm - NOZZLE_EDGE_MARGIN, machine.bedHeight - 10);
      area.h = Math.max(10, Math.min(area.h, machine.bedHeight - area.y));
    }
    return withResolvedHoming(machine, area);
  }, [machine, nozzlePaths, doc.paper, unreachableMm]);

  const job = useMemo(
    () => generatePlotterGcode(nozzlePaths, jobMachine, { sourceName: doc.name }),
    [nozzlePaths, jobMachine, doc.name],
  );

  const jobWarning = useMemo(() => {
    if (unreachableMm > 0 && job.stats.bounds.maxY > machine.bedHeight - NOZZLE_EDGE_MARGIN + 0.01) {
      return t("Some paths are in the red area the pen cannot reach (nozzle to pen distance {n} mm).", {
        n: unreachableMm - NOZZLE_EDGE_MARGIN,
      });
    }
    return job.warning;
  }, [job.stats.bounds.maxY, job.warning, machine.bedHeight, unreachableMm, t]);

  const gapWarning = useMemo(() => {
    let gaps = 0;
    for (const o of doc.objects) {
      if (!o.visible || o.fillSpacing === undefined) continue;
      const pen = penOf(o, pens);
      if (pen.tipSize !== undefined && o.fillSpacing > pen.tipSize * 1.5) gaps++;
    }
    return gaps
      ? t("{count} filled object(s) have a spacing larger than the pen tip size, so the result will have gaps.", { count: gaps })
      : null;
  }, [doc.objects, pens, t]);

  const baseGcode = useMemo(
    () =>
      applyJobExtras(job.gcode, machine, {
        groups: orderedGroups.map((g) => ({
          pen: g.pen,
          pathCount: g.paths.length,
          pauseBefore: g.pauseBefore,
        })),
        dryRun,
        hop: doc.hop,
      }),
    [job.gcode, machine, orderedGroups, dryRun, doc.hop],
  );

  /** Index into `pens` for every path in `jobPaths`. */
  const jobPathPens = useMemo(() => {
    const idx = new Map(pens.map((p, i) => [p.id, i]));
    return orderedGroups.flatMap((g) => g.paths.map(() => idx.get(g.pen.id) ?? 0));
  }, [orderedGroups, pens]);

  return {
    pens,
    orderedGroups,
    optimizeBusy,
    travelSaving,
    jobPaths,
    jobPathPens,
    unreachableMm,
    job,
    jobWarning,
    gapWarning,
    baseGcode,
  };
}
