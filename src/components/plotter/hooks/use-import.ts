"use client";

import { useCallback, useState, type RefObject } from "react";
import {
  createCalibrationObject,
  createFreehandObject,
  createImportObject,
  createShapeObject,
  createTextObject,
  createTraceObject,
  newId,
} from "@/lib/plotter/document";
import { isSupportedRasterImage } from "@/lib/plotter/image-file";
import { importProjectText } from "@/lib/plotter/project-library";
import {
  DEFAULT_TRACE_SETTINGS,
  loadGrayImage,
  storeImage,
  tracePathsAsync,
} from "@/lib/plotter/trace";
import type {
  CalibrationPattern,
  PlotObject,
  Point,
  Polyline,
  ShapeKind,
} from "@/lib/plotter/types";
import { useT } from "@/lib/i18n";
import type { PanelTab } from "../editor-types";
import type { EditorSnapshot } from "./use-latest";
import type { ShowToast } from "./use-toast";

type Options = {
  addObject: (obj: PlotObject) => void;
  setTab: (tab: PanelTab) => void;
  latest: RefObject<EditorSnapshot>;
  showToast: ShowToast;
  switchProject: (id: string) => Promise<void>;
};

export function useImport({ addObject, setTab, latest, showToast, switchProject }: Options) {
  const t = useT();
  const [importing, setImporting] = useState(false);

  const addAndShow = useCallback(
    (obj: PlotObject) => {
      addObject(obj);
      setTab("object");
    },
    [addObject, setTab],
  );

  const importFiles = useCallback(
    async (files: FileList | File[]) => {
      setImporting(true);
      try {
        for (const file of Array.from(files)) {
          const lower = file.name.toLowerCase();
          const base = file.name.replace(/\.[^.]+$/, "");
          const m = latest.current.machine;
          try {
            if (lower.endsWith(".svg")) {
              const { parseSvgText } = await import("@/lib/plotter/parse-svg");
              const paths = parseSvgText(await file.text());
              if (!paths.length)
                throw new Error(t("The SVG contains no drawable lines."));
              addAndShow(createImportObject(base, "svg", paths, m));
            } else if (lower.endsWith(".stl")) {
              const { parseStlBuffer } = await import("@/lib/plotter/parse-stl");
              const paths = parseStlBuffer(await file.arrayBuffer());
              if (!paths.length) throw new Error(t("The STL produced no lines."));
              addAndShow(createImportObject(base, "stl", paths, m));
            } else if (isSupportedRasterImage(file)) {
              const img = await loadGrayImage(file);
              const imageId = newId();
              storeImage(imageId, img);
              const paths = await tracePathsAsync(
                `import-${imageId}`,
                imageId,
                DEFAULT_TRACE_SETTINGS,
              );
              if (!paths?.length) {
                throw new Error(
                  t("No contours detected. Try an image with higher contrast."),
                );
              }
              addAndShow(createTraceObject(base, imageId, paths, m));
              showToast(
                "info",
                t("Image traced. Adjust the threshold and mode in the right panel."),
              );
            } else if (lower.endsWith(".json")) {
              const id = await importProjectText(await file.text());
              await switchProject(id);
            } else {
              throw new Error(
                t("Unsupported format. Use SVG, STL, PNG/JPG/HEIC, or a project .json."),
              );
            }
          } catch (err) {
            showToast(
              "error",
              `${file.name}: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
        }
      } finally {
        setImporting(false);
      }
    },
    [addAndShow, switchProject, showToast, latest, t],
  );

  const onCreateText = useCallback(
    (at: Point, box?: { width: number; height: number }) =>
      addAndShow(createTextObject(at, undefined, box)),
    [addAndShow],
  );

  const onCreateShape = useCallback(
    (shape: ShapeKind, center: Point, w: number, h: number, rot: number) =>
      addAndShow(createShapeObject(shape, center, w, h, rot)),
    [addAndShow],
  );

  const onStroke = useCallback(
    (paths: Polyline[]) => addAndShow(createFreehandObject(paths)),
    [addAndShow],
  );

  const addCalibration = useCallback(
    (pattern: CalibrationPattern) => {
      addAndShow(createCalibrationObject(pattern, latest.current.machine));
      showToast(
        "info",
        t("Calibration pattern added. Download the G-code to plot it."),
      );
    },
    [addAndShow, showToast, latest, t],
  );

  return { importFiles, importing, onCreateText, onCreateShape, onStroke, addCalibration };
}
