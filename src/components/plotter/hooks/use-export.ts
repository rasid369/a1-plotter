"use client";

import { useCallback, useRef, useState } from "react";
import { IS_WEB } from "@/lib/app-mode";
import {
  nozzleDistanceOf,
  nozzleOffsetOn,
  nozzleOffsetXOf,
} from "@/lib/plotter/pens";
import { serializeProjectWithFonts } from "@/lib/plotter/project";
import type { Pen, PlotDocument, PlotterMachineSettings } from "@/lib/plotter/types";
import {
  generateZCalibrationGcode,
  type ZCalibrationOptions,
} from "@/lib/plotter/z-calibration";
import { useT } from "@/lib/i18n";
import type { ExportDialogState } from "../export-dialog";
import { download, safeName } from "./file-utils";

type Options = {
  doc: PlotDocument;
  machine: PlotterMachineSettings;
  pens: Pen[];
  /** Builds the G-code for the main drawing job on demand. */
  buildGcode: () => string;
  /** Builds a multi-layer millimeter SVG of the current job. */
  buildSvg?: () => string;
  /** Builds G-code for a single pen only. */
  buildPenGcode?: (penId: string) => string;
  /** Builds G-code starting from 0-based drawable path index. */
  buildResumeGcode?: (startPathIndex: number) => string;
  /** Returns the ordered remaining pens starting from 0-based drawable path index. */
  resumePenOrder?: (startPathIndex: number) => Pen[];
  /** Total drawable paths in the main job. */
  totalPaths?: number;
  /** Optional builder for objects marked as role = "cut". */
  buildCutGcode?: () => string;
  /** File-name-safe project name. */
  baseName: string;
};

type ExportMeta = Pick<ExportDialogState, "penOrder" | "resumeFrom">;

/** Handles .gcode / .gcode.3mf / .svg / per-pen / resume downloads and Z calibration. */
export function useExport({
  doc,
  machine,
  pens,
  buildGcode,
  buildSvg,
  buildPenGcode,
  buildResumeGcode,
  resumePenOrder,
  totalPaths = 0,
  buildCutGcode,
  baseName,
}: Options) {
  const t = useT();
  const [zCalOpen, setZCalOpen] = useState(false);
  const [exporting3mf, setExporting3mf] = useState(false);
  const [exportDialog, setExportDialog] = useState<ExportDialogState | null>(null);
  const [outMessage, setOutMessage] = useState<string | null>(null);
  const [outError, setOutError] = useState<string | null>(null);
  const exportFile = useRef<{ blob: Blob; name: string } | null>(null);

  const exportGcodeFile = useCallback(
    (gcode: string, name: string, meta?: ExportMeta) => {
      if (!gcode) return;
      const blob = new Blob([gcode], { type: "text/plain;charset=utf-8" });
      exportFile.current = { blob, name };
      download(blob, name);
      setExportDialog({ kind: "gcode", status: "ready", fileName: name, ...meta });
    },
    [],
  );

  const downloadGcode = useCallback(() => {
    exportGcodeFile(buildGcode(), `${baseName}-a1-plotter.gcode`);
  }, [exportGcodeFile, buildGcode, baseName]);

  const export3mf = useCallback(
    async (gcode: string, name: string, meta?: ExportMeta) => {
      if (!gcode) return;
      setOutMessage(null);
      setOutError(null);
      setExporting3mf(true);
      setExportDialog({ kind: "3mf", status: "working", fileName: name, ...meta });
      try {
        let blob: Blob;
        if (IS_WEB) {
          const { buildGcode3mf } = await import("@/lib/plotter/gcode-3mf");
          const zip = buildGcode3mf({ gcode, bedSize: machine.bedWidth });
          blob = new Blob([zip as BlobPart], {
            type: "application/vnd.ms-package.3dmanufacturing-3dmodel+xml",
          });
        } else {
          const res = await fetch("/api/export-3mf", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ gcode, bedSize: machine.bedWidth }),
          });
          if (!res.ok) {
            const data = (await res.json().catch(() => null)) as {
              error?: string;
            } | null;
            throw new Error(
              data?.error ??
                t("Failed to create .gcode.3mf ({status})", { status: res.status }),
            );
          }
          blob = await res.blob();
        }
        exportFile.current = { blob, name };
        download(blob, name);
        setExportDialog({ kind: "3mf", status: "ready", fileName: name, ...meta });
      } catch (err) {
        const text = err instanceof Error ? err.message : String(err);
        setOutError(text);
        setExportDialog({ kind: "3mf", status: "error", fileName: name, error: text, ...meta });
      } finally {
        setExporting3mf(false);
      }
    },
    [machine.bedWidth, t],
  );

  const download3mf = useCallback(
    () => export3mf(buildGcode(), `${baseName}-a1-plotter.gcode.3mf`),
    [export3mf, buildGcode, baseName],
  );

  const downloadSvg = useCallback(() => {
    const svg = buildSvg?.() ?? "";
    if (!svg) return;
    const name = `${baseName}-a1-plotter.svg`;
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    exportFile.current = { blob, name };
    download(blob, name);
    setOutError(null);
    setOutMessage(t("SVG exported: {name}", { name }));
  }, [buildSvg, baseName, t]);

  const downloadPenGcode = useCallback(
    (pen: Pen) => {
      const gcode = buildPenGcode?.(pen.id) ?? "";
      if (!gcode) return;
      const slug = safeName(pen.name);
      exportGcodeFile(gcode, `${baseName}-${slug}.gcode`, { penOrder: [pen] });
    },
    [buildPenGcode, baseName, exportGcodeFile],
  );

  const downloadPen3mf = useCallback(
    (pen: Pen) => {
      const gcode = buildPenGcode?.(pen.id) ?? "";
      if (!gcode) return Promise.resolve();
      const slug = safeName(pen.name);
      return export3mf(gcode, `${baseName}-${slug}.gcode.3mf`, { penOrder: [pen] });
    },
    [buildPenGcode, baseName, export3mf],
  );

  const resumeMetaFor = useCallback(
    (startPathIndex: number): ExportMeta => {
      const order = resumePenOrder?.(startPathIndex) ?? [];
      const humanPath = Math.max(1, Math.floor(startPathIndex) + 1);
      return {
        penOrder: order,
        resumeFrom: {
          path: humanPath,
          total: totalPaths,
          startPen: order[0] ? { name: order[0].name, color: order[0].color } : undefined,
        },
      };
    },
    [resumePenOrder, totalPaths],
  );

  const downloadResumeGcode = useCallback(
    (startPathIndex: number) => {
      const gcode = buildResumeGcode?.(startPathIndex) ?? "";
      if (!gcode) return;
      const humanPath = Math.max(1, Math.floor(startPathIndex) + 1);
      exportGcodeFile(
        gcode,
        `${baseName}-resume-p${humanPath}.gcode`,
        resumeMetaFor(startPathIndex),
      );
    },
    [buildResumeGcode, baseName, exportGcodeFile, resumeMetaFor],
  );

  const downloadResume3mf = useCallback(
    (startPathIndex: number) => {
      const gcode = buildResumeGcode?.(startPathIndex) ?? "";
      if (!gcode) return Promise.resolve();
      const humanPath = Math.max(1, Math.floor(startPathIndex) + 1);
      return export3mf(
        gcode,
        `${baseName}-resume-p${humanPath}.gcode.3mf`,
        resumeMetaFor(startPathIndex),
      );
    },
    [buildResumeGcode, baseName, export3mf, resumeMetaFor],
  );

  const downloadCutGcode = useCallback(() => {
    const cutGcode = buildCutGcode?.() ?? "";
    if (!cutGcode) return;
    exportGcodeFile(cutGcode, `${baseName}-cut.gcode`, { penOrder: [] });
  }, [buildCutGcode, baseName, exportGcodeFile]);

  const downloadCut3mf = useCallback(() => {
    const cutGcode = buildCutGcode?.() ?? "";
    return cutGcode
      ? export3mf(cutGcode, `${baseName}-cut.gcode.3mf`, { penOrder: [] })
      : Promise.resolve();
  }, [export3mf, buildCutGcode, baseName]);

  const downloadMailMergeGcode = useCallback(
    (gcode: string, rowCount: number) => {
      if (!gcode) return;
      exportGcodeFile(gcode, `${baseName}-mail-merge-${rowCount}p.gcode`);
    },
    [baseName, exportGcodeFile],
  );

  const downloadMailMerge3mf = useCallback(
    (gcode: string, rowCount: number) => {
      if (!gcode) return Promise.resolve();
      return export3mf(gcode, `${baseName}-mail-merge-${rowCount}p.gcode.3mf`);
    },
    [baseName, export3mf],
  );

  const downloadZCalibration = useCallback(
    (opts: ZCalibrationOptions) => {
      setZCalOpen(false);
      const shiftX = nozzleOffsetOn(machine) ? -nozzleOffsetXOf(pens[0], machine) : 0;
      const shiftY = nozzleOffsetOn(machine) ? nozzleDistanceOf(pens[0], machine) : 0;
      void export3mf(
        generateZCalibrationGcode(machine, {
          ...opts,
          x: opts.x + shiftX,
          y: opts.y + shiftY,
        }),
        "a1-plotter-z-calibration.gcode.3mf",
        { penOrder: [] },
      );
    },
    [export3mf, machine, pens],
  );

  const downloadAgain = useCallback(() => {
    const f = exportFile.current;
    if (f) download(f.blob, f.name);
  }, []);

  const closeExportDialog = useCallback(() => setExportDialog(null), []);

  const saveProject = useCallback(async () => {
    const text = await serializeProjectWithFonts(doc, machine);
    download(
      new Blob([text], { type: "application/json" }),
      `${baseName}.a1plot.json`,
    );
  }, [doc, machine, baseName]);

  return {
    getGcode: buildGcode,
    exporting3mf,
    exportDialog,
    outMessage,
    outError,
    zCalOpen,
    setZCalOpen,
    downloadGcode,
    download3mf,
    downloadSvg,
    downloadPenGcode,
    downloadPen3mf,
    downloadResumeGcode,
    downloadResume3mf,
    downloadCutGcode,
    downloadCut3mf,
    downloadMailMergeGcode,
    downloadMailMerge3mf,
    downloadZCalibration,
    downloadAgain,
    closeExportDialog,
    saveProject,
  };
}
