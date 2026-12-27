"use client";

import { useCallback, useRef, useState, type RefObject } from "react";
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
  appendSplitSvgObjects,
  createSingleLayerSvgObject,
  prepareSplitSvgObjects,
  type PendingSvgImport,
  type SvgImportMode,
} from "@/lib/plotter/svg-import";
import {
  classifyImage,
  loadRasterImage,
  mergeTraceSettings,
  presetForCategory,
  storeColorImage,
  storeImage,
  tracePathsAsync,
} from "@/lib/plotter/trace";
import type {
  CalibrationPattern,
  PlotDocument,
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
  mutateDoc: (fn: (d: PlotDocument) => PlotDocument, history?: boolean) => void;
  select: (ids: string[]) => void;
  setTab: (tab: PanelTab) => void;
  latest: RefObject<EditorSnapshot>;
  showToast: ShowToast;
  switchProject: (id: string) => Promise<void>;
};

export function useImport({
  addObject,
  mutateDoc,
  select,
  setTab,
  latest,
  showToast,
  switchProject,
}: Options) {
  const t = useT();
  const [importing, setImporting] = useState(false);
  const [pendingSvgs, setPendingSvgs] = useState<PendingSvgImport[]>([]);
  const resolvedSvgIdsRef = useRef<Set<string>>(new Set());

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
              const { parseSvgLayers } = await import("@/lib/plotter/parse-svg");
              const layers = parseSvgLayers(await file.text()).filter(
                (l) => l.paths.length > 0,
              );
              if (!layers.length) {
                throw new Error(t("The SVG contains no drawable lines."));
              }
              if (layers.length === 1) {
                addAndShow(createImportObject(base, "svg", layers[0].paths, m));
              } else {
                const item: PendingSvgImport = {
                  id: newId(),
                  fileName: file.name,
                  baseName: base,
                  layers,
                };
                setPendingSvgs((prev) => [...prev, item]);
              }
            } else if (lower.endsWith(".dxf")) {
              const { parseDxfLayers } = await import("@/lib/plotter/parse-dxf");
              const layers = parseDxfLayers(await file.text()).filter(
                (l) => l.paths.length > 0,
              );
              if (!layers.length) {
                throw new Error(t("The DXF contains no drawable lines."));
              }
              if (layers.length === 1) {
                addAndShow(createImportObject(base, "svg", layers[0].paths, m, false));
              } else {
                const item: PendingSvgImport = {
                  id: newId(),
                  fileName: file.name,
                  baseName: base,
                  layers,
                  flipY: false,
                };
                setPendingSvgs((prev) => [...prev, item]);
              }
            } else if (lower.endsWith(".stl")) {
              const { parseStlBuffer } = await import("@/lib/plotter/parse-stl");
              const paths = parseStlBuffer(await file.arrayBuffer());
              if (!paths.length) throw new Error(t("The STL produced no lines."));
              addAndShow(createImportObject(base, "stl", paths, m));
            } else if (isSupportedRasterImage(file)) {
              const { gray: img, color } = await loadRasterImage(file);
              const imageId = newId();
              storeImage(imageId, img);
              storeColorImage(imageId, color);
              const category = classifyImage(img);
              const preset = presetForCategory(category);
              const initialSettings = mergeTraceSettings(preset.settings);
              const paths = await tracePathsAsync(
                `import-${imageId}`,
                imageId,
                initialSettings,
              );
              if (!paths?.length) {
                throw new Error(
                  t("No contours detected. Try an image with higher contrast."),
                );
              }
              addAndShow(createTraceObject(base, imageId, paths, m, initialSettings));
              showToast(
                "info",
                t("Image traced as {preset}. Fine-tune in the Object tab.", {
                  preset: t(preset.label),
                }),
              );
            } else if (lower.endsWith(".json")) {
              const id = await importProjectText(await file.text());
              await switchProject(id);
            } else {
              throw new Error(
                t("Unsupported format. Use SVG, DXF, STL, PNG/JPG/HEIC, or a project .json."),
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

  const pendingSvg = pendingSvgs[0] ?? null;
  const pendingSvgCount = pendingSvgs.length;

  const resolveSvgImport = useCallback(
    (id: string, mode: SvgImportMode) => {
      const current = pendingSvgs.find((item) => item.id === id);
      if (!current || resolvedSvgIdsRef.current.has(id)) return;
      resolvedSvgIdsRef.current.add(id);
      setPendingSvgs((prev) => prev.filter((item) => item.id !== id));

      const m = latest.current.machine;
      const flipY = current.flipY ?? true;
      if (mode === "single") {
        addAndShow(createSingleLayerSvgObject(current.baseName, current.layers, m, flipY));
        showToast("info", t("Imported {name} as 1 layer.", { name: current.baseName }));
        return;
      }

      const { objects: baseObjects, layers: validLayers } = prepareSplitSvgObjects(
        current.baseName,
        current.layers,
        m,
        flipY,
      );
      const createdIds = baseObjects.map((o) => o.id);
      mutateDoc((curDoc) => appendSplitSvgObjects(curDoc, baseObjects, validLayers), true);
      select(createdIds);
      setTab("object");
      showToast(
        "info",
        t("Imported {name} split into {n} pen layers.", {
          name: current.baseName,
          n: baseObjects.length,
        }),
      );
    },
    [pendingSvgs, latest, addAndShow, mutateDoc, select, setTab, showToast, t],
  );

  const cancelSvgImport = useCallback((id: string) => {
    setPendingSvgs((prev) => prev.filter((item) => item.id !== id));
  }, []);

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

  return {
    importFiles,
    importing,
    pendingSvg,
    pendingSvgCount,
    resolveSvgImport,
    cancelSvgImport,
    onCreateText,
    onCreateShape,
    onStroke,
    addCalibration,
  };
}
