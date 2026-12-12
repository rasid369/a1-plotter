"use client";

import { useCallback, useRef, useState } from "react";
import { IS_WEB } from "@/lib/app-mode";
import {
  nozzleDistanceOf,
  nozzleOffsetOn,
} from "@/lib/plotter/pens";
import { serializeProjectWithFonts } from "@/lib/plotter/project";
import type { Pen, PlotDocument, PlotterMachineSettings } from "@/lib/plotter/types";
import {
  generateZCalibrationGcode,
  type ZCalibrationOptions,
} from "@/lib/plotter/z-calibration";
import { useT } from "@/lib/i18n";
import type { ExportDialogState } from "../export-dialog";
import { download } from "./file-utils";

type Options = {
  doc: PlotDocument;
  machine: PlotterMachineSettings;
  pens: Pen[];
  /** The generated G-code before any manual edits in the Output tab. */
  baseGcode: string;
  /** File-name-safe project name. */
  baseName: string;
};

/** G-code editing, .gcode / .gcode.3mf / project downloads and the Z calibration file. */
export function useExport({ doc, machine, pens, baseGcode, baseName }: Options) {
  const t = useT();
  const [gcodeOverride, setGcodeOverride] = useState<{
    base: string;
    text: string;
  } | null>(null);
  const [zCalOpen, setZCalOpen] = useState(false);
  const [exporting3mf, setExporting3mf] = useState(false);
  const [exportDialog, setExportDialog] = useState<ExportDialogState | null>(null);
  const [outMessage, setOutMessage] = useState<string | null>(null);
  const [outError, setOutError] = useState<string | null>(null);
  const exportFile = useRef<{ blob: Blob; name: string } | null>(null);

  // A manual edit only applies to the G-code it was made on; regenerating discards it.
  const gcodeText =
    gcodeOverride && gcodeOverride.base === baseGcode
      ? gcodeOverride.text
      : baseGcode;
  const gcodeEdited = gcodeText !== baseGcode;

  const editGcode = useCallback(
    (text: string) => setGcodeOverride({ base: baseGcode, text }),
    [baseGcode],
  );
  const resetGcode = useCallback(() => setGcodeOverride(null), []);

  const downloadGcode = useCallback(() => {
    const name = `${baseName}-a1-plotter.gcode`;
    const blob = new Blob([gcodeText], { type: "text/plain;charset=utf-8" });
    exportFile.current = { blob, name };
    download(blob, name);
    setExportDialog({ kind: "gcode", status: "ready", fileName: name });
  }, [gcodeText, baseName]);

  const export3mf = useCallback(
    async (gcode: string, name: string) => {
      setOutMessage(null);
      setOutError(null);
      setExporting3mf(true);
      setExportDialog({ kind: "3mf", status: "working", fileName: name });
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
        setExportDialog({ kind: "3mf", status: "ready", fileName: name });
      } catch (err) {
        const text = err instanceof Error ? err.message : String(err);
        setOutError(text);
        setExportDialog({ kind: "3mf", status: "error", fileName: name, error: text });
      } finally {
        setExporting3mf(false);
      }
    },
    [machine.bedWidth, t],
  );

  const download3mf = useCallback(
    () => export3mf(gcodeText, `${baseName}-a1-plotter.gcode.3mf`),
    [export3mf, gcodeText, baseName],
  );

  const downloadZCalibration = useCallback(
    (opts: ZCalibrationOptions) => {
      setZCalOpen(false);
      const shift = nozzleOffsetOn(machine) ? nozzleDistanceOf(pens[0], machine) : 0;
      void export3mf(
        generateZCalibrationGcode(machine, { ...opts, y: opts.y + shift }),
        "a1-plotter-z-calibration.gcode.3mf",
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
    gcodeText,
    gcodeEdited,
    editGcode,
    resetGcode,
    exporting3mf,
    exportDialog,
    outMessage,
    outError,
    zCalOpen,
    setZCalOpen,
    downloadGcode,
    download3mf,
    downloadZCalibration,
    downloadAgain,
    closeExportDialog,
    saveProject,
  };
}
