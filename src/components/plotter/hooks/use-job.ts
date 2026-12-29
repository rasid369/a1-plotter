"use client";

import { useCallback, useDeferredValue, useMemo } from "react";
import { generatePlotterSvg } from "@/lib/plotter/export-svg";
import {
  computeStats,
  generatePlotterGcode,
  validatePathsOnBed,
} from "@/lib/plotter/gcode";
import { applyJobExtras } from "@/lib/plotter/gcode-extras";
import { levelingArea, withResolvedHoming } from "@/lib/plotter/homing";
import { buildMailMergeJobGroups, type CsvRow } from "@/lib/plotter/mail-merge";
import {
  clampPasses,
  expandPasses,
  groupPathsByPasses,
  sliceJobGroups,
  type JobGroup,
} from "@/lib/plotter/passes";
import { travelLength } from "@/lib/plotter/optimize";
import {
  NOZZLE_EDGE_MARGIN,
  getPens,
  machineNozzleDistance,
  machineNozzleOffsetX,
  nozzleOffsetOn,
  penOf,
  shiftGroupsToNozzle,
  unreachableZones,
  type PenGroup,
} from "@/lib/plotter/pens";
import type { Pen, PlotDocument, PlotterMachineSettings } from "@/lib/plotter/types";
import { useOptimizedGroups } from "@/lib/plotter/use-optimized";
import { useT } from "@/lib/i18n";

export type ActivePenSummary = {
  pen: Pen;
  pathCount: number;
};

type Options = {
  doc: PlotDocument;
  machine: PlotterMachineSettings;
  optimize: boolean;
  twoOpt?: boolean;
  reloop?: boolean;
  dryRun: boolean;
};

/** Turns the document into the plot job: ordered paths per pen, G-code, SVG, stats, cut layer, and warnings. */
export function useJob({ doc, machine, optimize, twoOpt = false, reloop = false, dryRun }: Options) {
  const t = useT();
  const deferredObjects = useDeferredValue(doc.objects);
  const pens = useMemo(() => getPens(doc), [doc]);

  const includeCutInMain = Boolean(doc.cut?.includeInMain);
  const mainObjects = useMemo(
    () =>
      includeCutInMain
        ? deferredObjects
        : deferredObjects.filter((o) => o.role !== "cut"),
    [deferredObjects, includeCutInMain],
  );
  const cutObjects = useMemo(
    () => deferredObjects.filter((o) => o.visible && o.role === "cut"),
    [deferredObjects],
  );

  const penGroups = useMemo(
    () => groupPathsByPasses(mainObjects, pens),
    [mainObjects, pens],
  );
  const optimized = useOptimizedGroups(penGroups, optimize, { twoOpt, reloop });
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
  const unreachable = useMemo(
    () => unreachableZones(pens, machine),
    [pens, machine],
  );

  const jobMachine = useMemo(() => {
    const area = levelingArea(nozzlePaths, doc.paper, machine);
    if (doc.paper && nozzleOffsetOn(machine)) {
      const ox = machineNozzleOffsetX(machine);
      const oy = machineNozzleDistance(machine);
      const minX = Math.max(0, Math.min(machine.bedWidth - 10, area.x - ox));
      const maxX = Math.min(machine.bedWidth, Math.max(minX + 10, area.x + area.w - ox));
      const minY = Math.max(0, Math.min(machine.bedHeight - 10, area.y + oy));
      const maxY = Math.min(machine.bedHeight, Math.max(minY + 10, area.y + area.h + oy));
      area.x = minX;
      area.w = Math.max(10, maxX - minX);
      area.y = minY;
      area.h = Math.max(10, maxY - minY);
    }
    return withResolvedHoming(machine, area);
  }, [machine, nozzlePaths, doc.paper]);

  const stats = useMemo(() => computeStats(nozzlePaths), [nozzlePaths]);
  const bedWarning = useMemo(
    () => validatePathsOnBed(nozzlePaths, jobMachine),
    [nozzlePaths, jobMachine],
  );

  const jobWarning = useMemo(() => {
    if (stats.pathCount > 0) {
      const hitUnreachable =
        (unreachable.top > 0 && stats.bounds.maxY > machine.bedHeight - NOZZLE_EDGE_MARGIN + 0.01) ||
        (unreachable.bottom > 0 && stats.bounds.minY < NOZZLE_EDGE_MARGIN - 0.01) ||
        (unreachable.left > 0 && stats.bounds.minX < NOZZLE_EDGE_MARGIN - 0.01) ||
        (unreachable.right > 0 && stats.bounds.maxX > machine.bedWidth - NOZZLE_EDGE_MARGIN + 0.01);
      if (hitUnreachable) {
        return t("Some paths are in the red area the pen cannot reach (check nozzle to pen offset).");
      }
    }
    return bedWarning;
  }, [stats.pathCount, stats.bounds, bedWarning, machine.bedWidth, machine.bedHeight, unreachable, t]);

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

  const renderGroupsGcode = useCallback(
    (groups: JobGroup[], sourceName: string, headerComment?: string) => {
      const shifted = shiftGroupsToNozzle(groups, machine).flatMap((g) => g.paths);
      if (!shifted.length) return "";
      const generated = generatePlotterGcode(shifted, jobMachine, { sourceName });
      let gcode = applyJobExtras(generated.gcode, machine, {
        groups: groups.map((g) => ({
          pen: g.pen,
          pathCount: g.paths.filter((p) => p.length >= 2).length,
          pauseBefore: g.pauseBefore,
          pauseLabel: g.pauseLabel,
        })),
        dryRun,
        hop: doc.hop,
      });
      if (headerComment) {
        const marker = "; EXECUTABLE_BLOCK_START";
        const idx = gcode.indexOf(marker);
        if (idx >= 0) {
          const insertAt = idx + marker.length;
          gcode = `${gcode.slice(0, insertAt)}\n${headerComment}${gcode.slice(insertAt)}`;
        } else {
          gcode = `${headerComment}\n${gcode}`;
        }
      }
      return gcode;
    },
    [machine, jobMachine, dryRun, doc.hop],
  );

  /** Lazily generates the full drawing G-code only when exporting or printing over LAN. */
  const buildGcode = useCallback(
    () => renderGroupsGcode(orderedGroups, doc.name),
    [renderGroupsGcode, orderedGroups, doc.name],
  );

  /** Active pens present in the current job, in drawing order, with drawable path counts. */
  const activePens = useMemo<ActivePenSummary[]>(() => {
    const out: ActivePenSummary[] = [];
    const byId = new Map<string, ActivePenSummary>();
    for (const g of orderedGroups) {
      const count = g.paths.filter((p) => p.length >= 2).length;
      if (count === 0) continue;
      const existing = byId.get(g.pen.id);
      if (existing) {
        existing.pathCount += count;
      } else {
        const entry = { pen: g.pen, pathCount: count };
        byId.set(g.pen.id, entry);
        out.push(entry);
      }
    }
    return out;
  }, [orderedGroups]);

  /** Generates a standalone G-code job containing only one pen's paths. */
  const buildPenGcode = useCallback(
    (penId: string) => {
      const filtered = orderedGroups
        .filter((g) => g.pen.id === penId)
        .map((g, idx) => (idx === 0 ? { ...g, pauseBefore: false } : g));
      if (!filtered.length) return "";
      const penName = filtered[0].pen.name;
      return renderGroupsGcode(filtered, `${doc.name} (${penName})`);
    },
    [orderedGroups, renderGroupsGcode, doc.name],
  );

  /** Generates a resume G-code starting from 0-based drawable path index `startPathIndex`. */
  const buildResumeGcode = useCallback(
    (startPathIndex: number) => {
      const sliced = sliceJobGroups(orderedGroups, startPathIndex);
      if (!sliced.length) return "";
      const total = stats.pathCount;
      const humanPath = Math.min(total, Math.max(1, Math.floor(startPathIndex) + 1));
      const firstPen = sliced[0].pen.name;
      return renderGroupsGcode(
        sliced,
        `${doc.name} (resume #${humanPath})`,
        `; RESUME FROM PATH ${humanPath} OF ${total} (starting pen: ${firstPen})`,
      );
    },
    [orderedGroups, stats.pathCount, renderGroupsGcode, doc.name],
  );

  /** Unique pens remaining from 0-based drawable path index `startPathIndex`, in order. */
  const resumePenOrder = useCallback(
    (startPathIndex: number): Pen[] => {
      if (dryRun) return [];
      const sliced = sliceJobGroups(orderedGroups, startPathIndex);
      return sliced
        .map((g) => g.pen)
        .filter((pen, i, all) => all.findIndex((p) => p.id === pen.id) === i);
    },
    [orderedGroups, dryRun],
  );

  const cutPlan = useMemo(() => {
    if (!cutObjects.length) {
      return {
        count: 0,
        pathCount: 0,
        cutMachine: machine,
        cutPen: { id: "cut", name: "Cut", color: "#f97316" } as Pen,
        cutBedPaths: [] as typeof jobPaths,
        cutNozzle: [] as typeof nozzlePaths,
      };
    }
    const cutMachine: PlotterMachineSettings = {
      ...machine,
      penDownZ: doc.cut?.downZ ?? machine.penDownZ,
      drawSpeed: doc.cut?.speed ?? machine.drawSpeed,
    };
    const cutPen: Pen = { id: "cut", name: "Cut", color: "#f97316" };
    // Strip pen overrides so Cut Z / Cut speed are always honored and no pen-change pauses occur
    const normalizedCutObjects = cutObjects.map((o) => ({
      ...o,
      penId: cutPen.id,
      passes: 1,
    }));
    const cutBuckets = groupPathsByPasses(normalizedCutObjects, [cutPen]);
    const cutBedPaths = cutBuckets.flatMap((b) => b.paths);
    const passes = clampPasses(doc.cut?.passes);
    const cutExpanded = expandPasses(
      cutBuckets,
      passes > 1 ? { count: passes, pause: false } : undefined,
    );
    const cutNozzle = shiftGroupsToNozzle(cutExpanded, cutMachine).flatMap((g) => g.paths);
    const pathCount = cutNozzle.reduce((n, p) => (p.length >= 2 ? n + 1 : n), 0);
    return { count: cutObjects.length, pathCount, cutMachine, cutPen, cutBedPaths, cutNozzle };
  }, [cutObjects, doc.cut, machine]);

  /** Builds a multi-page mail-merge G-code job across all CSV rows with optional M400 U1 pauses. */
  const buildMailMergeGcode = useCallback(
    (rows: CsvRow[], pauseBetweenPages: boolean) => {
      if (!rows.length) return "";
      const groups = buildMailMergeJobGroups(doc, rows, pens, {
        optimize,
        pauseBetweenPages,
        includeCutInMain,
      });
      if (!groups.length) return "";
      return renderGroupsGcode(
        groups,
        `${doc.name} (mail-merge ${rows.length}p)`,
        `; CSV MAIL MERGE: ${rows.length} pages`,
      );
    },
    [doc, pens, optimize, includeCutInMain, renderGroupsGcode],
  );

  /** Lazily generates an Inkscape-compatible multi-layer SVG in millimeter units. */
  const buildSvg = useCallback(
    () =>
      generatePlotterSvg(orderedBuckets, {
        machine,
        cutPaths: includeCutInMain ? undefined : cutPlan.cutBedPaths,
        title: doc.name,
      }),
    [orderedBuckets, machine, includeCutInMain, cutPlan.cutBedPaths, doc.name],
  );

  /** Lazily generates G-code for objects marked as role === "cut" (drag knife pass). */
  const buildCutGcode = useCallback(() => {
    if (!cutPlan.cutNozzle.length) return "";
    const area = levelingArea(cutPlan.cutNozzle, doc.paper, cutPlan.cutMachine);
    const resolved = withResolvedHoming(cutPlan.cutMachine, area);
    const generated = generatePlotterGcode(cutPlan.cutNozzle, resolved, {
      sourceName: `${doc.name} (cut)`,
    });
    return applyJobExtras(generated.gcode, cutPlan.cutMachine, {
      groups: [
        {
          pen: cutPlan.cutPen,
          pathCount: generated.stats.pathCount,
          pauseBefore: false,
        },
      ],
      dryRun,
      hop: doc.hop,
    });
  }, [cutPlan, doc.hop, doc.name, doc.paper, dryRun]);

  /** Index into `pens` for every path in `jobPaths`. */
  const jobPathPens = useMemo(() => {
    const idx = new Map(pens.map((p, i) => [p.id, i]));
    return orderedGroups.flatMap((g) => g.paths.map(() => idx.get(g.pen.id) ?? 0));
  }, [orderedGroups, pens]);

  /** Everything on the bed once, including cut paths that run as a separate job. */
  const previewGroups = useMemo<PenGroup[]>(
    () =>
      includeCutInMain || !cutPlan.cutBedPaths.length
        ? orderedGroups
        : [...orderedGroups, { pen: cutPlan.cutPen, paths: cutPlan.cutBedPaths }],
    [orderedGroups, includeCutInMain, cutPlan],
  );

  return {
    pens,
    activePens,
    orderedGroups,
    previewGroups,
    optimizeBusy,
    travelSaving,
    jobPaths,
    jobPathPens,
    unreachable,
    stats,
    jobWarning,
    gapWarning,
    buildGcode,
    buildSvg,
    buildPenGcode,
    buildResumeGcode,
    buildMailMergeGcode,
    resumePenOrder,
    cutJob: { count: cutPlan.count, pathCount: cutPlan.pathCount },
    buildCutGcode,
  };
}
