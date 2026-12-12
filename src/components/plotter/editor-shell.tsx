"use client";

import { TriangleAlert, Upload, X } from "lucide-react";
import dynamic from "next/dynamic";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  EMPTY_DOCUMENT,
  createCalibrationObject,
  createDerivedObject,
  createFreehandObject,
  createImportObject,
  createShapeObject,
  createTextObject,
  createTraceObject,
  newId,
  textObjectPaths,
} from "@/lib/plotter/document";
import { DEFAULT_MACHINE } from "@/lib/plotter/machine-defaults";
import { generatePlotterGcode } from "@/lib/plotter/gcode";
import {
  MODIFIER_LABELS,
  type MaskOptions,
  type ModifierKind,
  type ModifierParams,
  maskPaths,
  runModifier,
} from "@/lib/plotter/modifiers";
import {
  type BooleanOp,
  type FillOptions,
  type OffsetOptions,
  booleanOp,
  closedRings,
  fillRings,
  offsetPaths,
} from "@/lib/plotter/shape-ops";
import { longestPath } from "@/lib/plotter/text-layout";
import { ensureFont, isFontLoaded, isOutlineFontId } from "@/lib/plotter/fonts";
import { isLineText, resizeTextObject } from "@/lib/plotter/text-box";
import { applyJobExtras } from "@/lib/plotter/gcode-extras";
import { levelingArea, withResolvedHoming } from "@/lib/plotter/homing";
import {
  fitObjectsToRect,
  paperColor,
  paperRect,
  printableRect,
} from "@/lib/plotter/paper";
import {
  getPens,
  drawSpeedOf,
  groupPathsByPen,
  nozzleDistanceOf,
  nozzleOffsetOn,
  penColorMap,
  penOf,
  penTipMap,
  sharedCustomTip,
  shiftGroupsToNozzle,
  tipOf,
  unreachableHeight,
  NOZZLE_EDGE_MARGIN,
} from "@/lib/plotter/pens";
import { travelLength } from "@/lib/plotter/optimize";
import { useOptimizedGroups } from "@/lib/plotter/use-optimized";
import {
  deleteProjectRecord,
  importProjectText,
  loadProjectRecord,
  newProjectId,
  saveProjectRecord,
} from "@/lib/plotter/project-library";
import {
  loadProjectLocal,
  saveProjectLocal,
  serializeProjectWithFonts,
} from "@/lib/plotter/project";
import { shapePaths } from "@/lib/plotter/shapes";
import { buildSimulation } from "@/lib/plotter/simulate";
import {
  DEFAULT_TRACE_SETTINGS,
  ensureImage,
  getStoredImage,
  loadGrayImage,
  storeImage,
  tracePathsAsync,
} from "@/lib/plotter/trace";
import {
  boxBounds,
  fitScalePercent,
  orientedBox,
  DEFAULT_OBJECT_TRANSFORM,
  placeObject,
  rawCenter,
  recenterTransform,
} from "@/lib/plotter/transform";
import type {
  CalibrationPattern,
  ObjectTransform,
  PlotDocument,
  PlotObject,
  PlotterMachineSettings,
  Point,
  Polyline,
  ShapeKind,
  ShapeSource,
  TextSource,
  TraceSettings,
} from "@/lib/plotter/types";
import { useDocument } from "@/lib/plotter/use-document";
import { tr, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { CanvasEditor } from "./canvas-editor";
import type { Tool } from "./editor-types";
import type { AdvModifierTool } from "@/lib/plotter/advanced-modifiers";
import { saveElement, type SavedElement } from "@/lib/plotter/saved-elements";
import type { GenerateRunOptions } from "./generate-types";
import { boundsOf } from "@/lib/plotter/geometry";
import {
  GenerationCancelled,
  GenerationTooHeavy,
  type GeneratorTool,
  type ParamValues,
} from "@/lib/plotter/generators/types";

const AdvancedPanel = dynamic(
  () => import("./advanced-panel").then((m) => m.AdvancedPanel),
  { ssr: false },
);
const LibraryDialog = dynamic(
  () => import("./library-dialog").then((m) => m.LibraryDialog),
  { ssr: false },
);
import { ConfirmDialog } from "./editor-ui";
import { IS_WEB } from "@/lib/app-mode";
const LanPrintDialog = dynamic(
  () => import("./lan-print").then((m) => m.LanPrintDialog),
  { ssr: false },
);
import { ExportDialog, type ExportDialogState } from "./export-dialog";
import { LayersPanel } from "./layers-panel";
import { MachinePanel } from "./machine-panel";
import { ZCalibrationDialog } from "./z-calibration-dialog";
import {
  generateZCalibrationGcode,
  type ZCalibrationOptions,
} from "@/lib/plotter/z-calibration";
import { OutputPanel } from "./output-panel";
import type { PrinterPrefs } from "./lan-print";
import { OpsPanel } from "./ops-panel";
import { HopSection, PaperSection, PensSection } from "./project-panel";
import { PropertiesPanel } from "./properties-panel";
import { SimulationBar } from "./simulation-bar";
import { ToolRail } from "./tool-rail";
import { TopBar } from "./top-bar";

const CURRENT_PROJECT_KEY = "a1plot.currentProject";
const SIM_BASE_SECONDS = 20;

type PanelTab = "object" | "advanced" | "machine" | "output";

function loadPrinterPrefs(): PrinterPrefs {
  try {
    return {
      host: localStorage.getItem("a1plot.host") || "",
      accessCode: localStorage.getItem("a1plot.accessCode") || "",
      serial: localStorage.getItem("a1plot.serial") || "",
    };
  } catch {
    return { host: "", accessCode: "", serial: "" };
  }
}

function safeName(name: string): string {
  return (
    name
      .trim()
      .replace(/[^\p{L}\p{N}_-]+/gu, "-")
      .replace(/^-+|-+$/g, "") || "plot"
  );
}

function download(blob: Blob, filename: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function isTypingTarget(t: EventTarget | null): boolean {
  return (
    t instanceof HTMLElement &&
    (t.tagName === "INPUT" ||
      t.tagName === "TEXTAREA" ||
      t.tagName === "SELECT" ||
      t.isContentEditable)
  );
}

export function EditorShell() {
  const t = useT();
  const docApi = useDocument();
  const {
    doc,
    selectedIds,
    canUndo,
    canRedo,
    checkpoint,
    select,
    undo,
    redo,
    load,
    rename,
    patchDoc,
    addObject,
    update,
    updateMany,
    remove,
    duplicate,
    replaceObjects,
    reorder,
  } = docApi;

  const [machine, setMachine] =
    useState<PlotterMachineSettings>(DEFAULT_MACHINE);
  const [tool, setTool] = useState<Tool>("select");
  const [shapeKind, setShapeKind] = useState<ShapeKind>("rect");
  const [fitSignal, setFitSignal] = useState(0);
  const [panelOpen, setPanelOpen] = useState(false);
  const [tab, setTab] = useState<PanelTab>("object");
  const [optimize, setOptimize] = useState(true);
  const [dryRun, setDryRun] = useState(false);
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [toast, setToast] = useState<{
    kind: "info" | "error";
    text: string;
  } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [confirmReset, setConfirmReset] = useState<"settings" | "project" | null>(null);

  useEffect(() => {
    const hasFiles = (e: DragEvent) =>
      !!e.dataTransfer?.types.includes("Files");
    const onEnter = (e: DragEvent) => {
      if (hasFiles(e)) setDragging(true);
    };
    const onLeave = (e: DragEvent) => {
      if (e.relatedTarget === null) setDragging(false);
    };
    const off = () => setDragging(false);
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", off);
    window.addEventListener("dragend", off);
    window.addEventListener("blur", off);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", off);
      window.removeEventListener("dragend", off);
      window.removeEventListener("blur", off);
    };
  }, []);

  const [simOpen, setSimOpen] = useState(false);
  const [simPlaying, setSimPlaying] = useState(false);
  const [simTime, setSimTime] = useState(0);
  const [simSpeed, setSimSpeed] = useState(1);
  const [simTravel, setSimTravel] = useState(true);

  const [gcodeOverride, setGcodeOverride] = useState<{
    base: string;
    text: string;
  } | null>(null);
  const [lanPrintEnabled, setLanPrintEnabled] = useState(false);
  const [zCalOpen, setZCalOpen] = useState(false);
  const [lanDialog, setLanDialog] = useState<"closed" | "open" | "hidden">("closed");
  const [outMessage, setOutMessage] = useState<string | null>(null);
  const [outError, setOutError] = useState<string | null>(null);
  const [printer, setPrinter] = useState<PrinterPrefs>({
    host: "",
    accessCode: "",
    serial: "",
  });
  const [exporting3mf, setExporting3mf] = useState(false);
  const [exportDialog, setExportDialog] = useState<ExportDialogState | null>(null);
  const exportFile = useRef<{ blob: Blob; name: string } | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const projectRef = useRef<HTMLInputElement>(null);
  const latest = useRef({ doc, selectedIds, machine });
  useEffect(() => {
    latest.current = { doc, selectedIds, machine };
  });

  const showToast = useCallback((kind: "info" | "error", text: string) => {
    setToast({ kind, text });
  }, []);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(id);
  }, [toast]);

  /* Restoring the saved project can only happen after mount. */
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let id = localStorage.getItem(CURRENT_PROJECT_KEY);
      let restored: {
        doc: PlotDocument;
        machine: PlotterMachineSettings;
      } | null = null;
      try {
        if (id) restored = await loadProjectRecord(id);
      } catch {
        restored = null;
      }
      if (!restored) {
        // Projects saved before the library existed live in localStorage.
        restored = loadProjectLocal();
        id = newProjectId();
        localStorage.setItem(CURRENT_PROJECT_KEY, id);
      }
      if (cancelled) return;
      if (restored) {
        load(restored.doc);
        setMachine(restored.machine);
      } else {
        load({ ...EMPTY_DOCUMENT, name: tr("Proyek tanpa judul") });
      }
      setCurrentProjectId(id);
      setPrinter(loadPrinterPrefs());
      setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);
  useEffect(() => {
    if (!hydrated || !currentProjectId) return;
    const id = setTimeout(() => {
      saveProjectRecord(currentProjectId, doc, machine).catch(() => {
        saveProjectLocal(doc, machine);
      });
    }, 600);
    return () => clearTimeout(id);
  }, [doc, machine, hydrated, currentProjectId]);

  const flushProject = useCallback(async () => {
    const { doc: d, machine: m } = latest.current;
    if (!currentProjectId) return;
    try {
      await saveProjectRecord(currentProjectId, d, m);
    } catch {
      saveProjectLocal(d, m);
    }
  }, [currentProjectId]);

  const switchProject = useCallback(
    async (id: string) => {
      await flushProject();
      const rec = await loadProjectRecord(id);
      if (!rec) {
        showToast("error", t("Proyek tidak ditemukan atau rusak."));
        return;
      }
      load(rec.doc);
      setMachine(rec.machine);
      setCurrentProjectId(id);
      localStorage.setItem(CURRENT_PROJECT_KEY, id);
      setLibraryOpen(false);
      showToast("info", t("Proyek \"{name}\" dibuka.", { name: rec.doc.name }));
    },
    [flushProject, load, showToast, t],
  );

  const newProject = useCallback(async () => {
    await flushProject();
    const id = newProjectId();
    load({ ...EMPTY_DOCUMENT, name: t("Proyek tanpa judul") });
    setMachine(DEFAULT_MACHINE);
    setCurrentProjectId(id);
    localStorage.setItem(CURRENT_PROJECT_KEY, id);
    setLibraryOpen(false);
  }, [flushProject, load, t]);

  const deleteProject = useCallback(
    async (id: string) => {
      await deleteProjectRecord(id);
      if (id === currentProjectId) {
        const id2 = newProjectId();
        load({ ...EMPTY_DOCUMENT, name: t("Proyek tanpa judul") });
        setMachine(DEFAULT_MACHINE);
        setCurrentProjectId(id2);
        localStorage.setItem(CURRENT_PROJECT_KEY, id2);
      }
    },
    [currentProjectId, load, t],
  );

  const openLibrary = useCallback(async () => {
    await flushProject();
    setLibraryOpen(true);
  }, [flushProject]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem("a1plot.host", printer.host);
      localStorage.setItem("a1plot.accessCode", printer.accessCode);
      localStorage.setItem("a1plot.serial", printer.serial);
    } catch {
      /* ignore */
    }
  }, [printer, hydrated]);

  useEffect(() => {
    if (IS_WEB) return;
    let cancelled = false;
    void fetch("/api/print")
      .then((r) => r.json())
      .then((data: { lanPrintEnabled?: boolean }) => {
        if (!cancelled) setLanPrintEnabled(Boolean(data.lanPrintEnabled));
      })
      .catch(() => {
        if (!cancelled) setLanPrintEnabled(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selected = useMemo(
    () => doc.objects.filter((o) => selectedIds.includes(o.id)),
    [doc.objects, selectedIds],
  );

  const deferredObjects = useDeferredValue(doc.objects);
  const pens = useMemo(() => getPens(doc), [doc]);
  const penGroups = useMemo(
    () => groupPathsByPen(deferredObjects, pens),
    [deferredObjects, pens],
  );
  const optimized = useOptimizedGroups(penGroups, optimize);
  const orderedGroups = optimized.groups;
  const { busy: optimizeBusy, original: originalGroups } = optimized;
  const travelSaving = useMemo(() => {
    if (!optimize || optimizeBusy) return null;
    const sum = (gs: typeof orderedGroups) =>
      gs.reduce((n, g) => n + travelLength(g.paths), 0);
    return { before: sum(originalGroups), after: sum(orderedGroups) };
  }, [optimize, optimizeBusy, originalGroups, orderedGroups]);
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
      return t("Ada path di area merah yang tidak terjangkau pena (jarak nozzle ke pena {n} mm).", {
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
      ? t("{count} objek isian punya jarak lebih besar dari ukuran ujung pena, hasilnya akan berongga.", { count: gaps })
      : null;
  }, [doc.objects, pens, t]);
  const baseGcode = useMemo(
    () =>
      applyJobExtras(job.gcode, machine, {
        groups: orderedGroups.map((g) => ({
          pen: g.pen,
          pathCount: g.paths.length,
        })),
        dryRun,
        hop: doc.hop,
      }),
    [job.gcode, machine, orderedGroups, dryRun, doc.hop],
  );
  const jobPathPens = useMemo(() => {
    const idx = new Map(pens.map((p, i) => [p.id, i]));
    return orderedGroups.flatMap((g) =>
      g.paths.map(() => idx.get(g.pen.id) ?? 0),
    );
  }, [orderedGroups, pens]);
  const sim = useMemo(
    () =>
      buildSimulation(
        jobPaths,
        machine,
        undefined,
        jobPathPens,
        pens.map((p) => drawSpeedOf(p, machine)),
      ),
    [jobPaths, machine, jobPathPens, pens],
  );

  const gcodeText =
    gcodeOverride && gcodeOverride.base === baseGcode
      ? gcodeOverride.text
      : baseGcode;
  const gcodeEdited = gcodeText !== baseGcode;
  const canExport = job.stats.pathCount > 0;
  const baseName = safeName(doc.name);

  useEffect(() => {
    if (!simOpen || !simPlaying) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      const rate = Math.max(sim.total, 1) / SIM_BASE_SECONDS;
      let ended = false;
      setSimTime((t) => {
        const next = t + dt * rate * simSpeed;
        if (next >= sim.total) {
          ended = true;
          return sim.total;
        }
        return next;
      });
      if (ended) {
        setSimPlaying(false);
        return;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [simOpen, simPlaying, simSpeed, sim.total]);

  const toggleSim = useCallback(() => {
    setSimOpen((open) => {
      if (open) {
        setSimPlaying(false);
        return false;
      }
      setSimTime(0);
      setSimPlaying(true);
      return true;
    });
  }, []);

  const simulation = useMemo(
    () =>
      simOpen && sim.count > 0
        ? {
            sim,
            time: Math.min(simTime, sim.total),
            showTravel: simTravel,
            colors: pens.map((p) => p.color),
            tips: pens.map((p) => tipOf(p)),
          }
        : null,
    [simOpen, sim, simTime, simTravel, pens],
  );

  const updateTransform = useCallback(
    (id: string, patch: Partial<ObjectTransform>) =>
      update(id, (o) => ({ ...o, transform: { ...o.transform, ...patch } })),
    [update],
  );

  const updateText = useCallback(
    (id: string, patch: Partial<TextSource>) =>
      update(id, (o) => {
        if (o.source.type !== "text") return o;
        const merged = { ...o.source, ...patch };
        const source: TextSource = {
          ...merged,
          penWidth: isOutlineFontId(merged.font)
            ? penOf(o, getPens(latest.current.doc)).tipSize
            : undefined,
        };
        const first = source.text.split("\n")[0].slice(0, 18) || t("kosong");
        const name =
          o.name.startsWith("Teks: ") || o.name.startsWith("Text: ")
            ? t("Teks: {teks}", { teks: first })
            : o.name;
        if (source.layout === "path") {
          const guideObj = latest.current.doc.objects.find(
            (g) => g.id === source.pathObjectId && g.id !== o.id,
          );
          const guide = guideObj ? longestPath(placeObject(guideObj)) : null;
          const rawPaths = textObjectPaths(source, guide);
          const c = rawCenter(rawPaths);
          return {
            ...o,
            source,
            rawPaths,
            name,
            transform: { ...DEFAULT_OBJECT_TRANSFORM, x: c.x, y: c.y },
          };
        }
        const rawPaths = textObjectPaths(source);
        const sameLayout = (source.layout ?? "line") === (o.source.layout ?? "line");
        return {
          ...o,
          source,
          rawPaths,
          name,
          transform: sameLayout
            ? recenterTransform(
                o.transform,
                rawCenter(o.rawPaths),
                rawCenter(rawPaths),
              )
            : o.transform,
        };
      }),
    [update, t],
  );

  const [fontTick, setFontTick] = useState(0);
  useEffect(() => {
    const ids = new Set<string>();
    for (const o of doc.objects) {
      if (o.source.type === "text" && isOutlineFontId(o.source.font)) {
        ids.add(o.source.font);
      }
    }
    ids.forEach((id) => {
      if (!isFontLoaded(id)) {
        ensureFont(id).then((ok) => ok && setFontTick((n) => n + 1));
      }
    });
  }, [doc.objects]);

  useEffect(() => {
    const stale = doc.objects
      .filter(
        (o) =>
          o.source.type === "text" &&
          isOutlineFontId(o.source.font) &&
          isFontLoaded(o.source.font) &&
          o.source.layout !== "path" &&
          o.source.penWidth !== penOf(o, pens).tipSize,
      )
      .map((o) => o.id);
    if (!stale.length) return;
    updateMany(
      stale,
      (o) => {
        if (o.source.type !== "text") return o;
        const source: TextSource = {
          ...o.source,
          penWidth: penOf(o, pens).tipSize,
        };
        const rawPaths = textObjectPaths(source);
        return {
          ...o,
          source,
          rawPaths,
          transform: recenterTransform(
            o.transform,
            rawCenter(o.rawPaths),
            rawCenter(rawPaths),
          ),
        };
      },
      false,
    );
  }, [doc.objects, pens, updateMany, fontTick]);

  const updateShape = useCallback(
    (id: string, patch: Partial<ShapeSource>) =>
      update(id, (o) => {
        if (o.source.type !== "shape") return o;
        const source = { ...o.source, ...patch };
        return {
          ...o,
          source,
          rawPaths: shapePaths(source.shape, source.count),
        };
      }),
    [update],
  );

  const liveTraceRef = useRef(false);
  const [tracingIds, setTracingIds] = useState<string[]>([]);

  const retrace = useCallback(
    async (
      id: string,
      settings: TraceSettings,
      mode: "step" | "live" | "commit" = "step",
    ) => {
      const target = latest.current.doc.objects.find((o) => o.id === id);
      if (!target || target.source.type !== "trace") return;
      const imageId = target.source.imageId;
      const img = getStoredImage(imageId);
      if (!img) return;
      if (mode === "step" || (mode === "live" && !liveTraceRef.current))
        checkpoint();
      liveTraceRef.current = mode === "live";
      update(
        id,
        (o) =>
          o.source.type === "trace"
            ? { ...o, source: { ...o.source, settings } }
            : o,
        false,
      );
      setTracingIds((ids) => (ids.includes(id) ? ids : [...ids, id]));
      try {
        const paths = await tracePathsAsync(id, imageId, settings);
        if (!paths) return;
        update(
          id,
          (o) =>
            o.source.type === "trace"
              ? {
                  ...o,
                  rawPaths: paths,
                  transform: paths.length
                    ? recenterTransform(
                        o.transform,
                        rawCenter(o.rawPaths),
                        rawCenter(paths),
                      )
                    : o.transform,
                }
              : o,
          false,
        );
        setTracingIds((ids) => ids.filter((x) => x !== id));
      } catch (err) {
        setTracingIds((ids) => ids.filter((x) => x !== id));
        showToast("error", err instanceof Error ? err.message : String(err));
      }
    },
    [checkpoint, update, showToast],
  );

  const setTraceBackdrop = useCallback(
    (id: string, showImage: boolean) =>
      update(
        id,
        (o) =>
          o.source.type === "trace"
            ? { ...o, source: { ...o.source, showImage } }
            : o,
        false,
      ),
    [update],
  );

  useEffect(() => {
    for (const o of doc.objects) {
      if (o.source.type === "trace") void ensureImage(o.source.imageId);
    }
  }, [doc.objects]);

  const centerObjects = useCallback(
    (ids: string[]) => {
      const { doc: d, machine: m } = latest.current;
      const set = new Set(ids);
      const objs = d.objects.filter((o) => set.has(o.id));
      if (!objs.length) return;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const o of objs) {
        const b = boxBounds(orientedBox(o));
        minX = Math.min(minX, b.minX);
        minY = Math.min(minY, b.minY);
        maxX = Math.max(maxX, b.maxX);
        maxY = Math.max(maxY, b.maxY);
      }
      const dx = m.bedWidth / 2 - (minX + maxX) / 2;
      const dy = m.bedHeight / 2 - (minY + maxY) / 2;
      updateMany(ids, (o) => ({
        ...o,
        transform: {
          ...o.transform,
          x: o.transform.x + dx,
          y: o.transform.y + dy,
        },
      }));
    },
    [updateMany],
  );

  const fitObject = useCallback(
    (id: string) => {
      const { doc: d, machine: m } = latest.current;
      const obj = d.objects.find((o) => o.id === id);
      if (!obj) return;
      const placed = placeObject(obj);
      if (!placed.length) return;
      const f = fitScalePercent(placed, m) / 100;
      const b = boxBounds(orientedBox(obj));
      const cx = (b.minX + b.maxX) / 2;
      const cy = (b.minY + b.maxY) / 2;
      update(id, (o) => {
        if (o.source.type === "text" && isLineText(o.source)) {
          const box = orientedBox(o);
          const w0 = box.hw * 2;
          const h0 = box.hh * 2;
          const resized = resizeTextObject(
            o,
            { newW: w0 * f, newH: h0 * f, w0, h0, dx: 1, dy: -1 },
            (src) => textObjectPaths(src),
          );
          return {
            ...resized,
            transform: {
              ...resized.transform,
              x: m.bedWidth / 2,
              y: m.bedHeight / 2,
            },
          };
        }
        return {
        ...o,
        transform: {
          ...o.transform,
          scaleX: o.transform.scaleX * f,
          scaleY: o.transform.scaleY * f,
          x: m.bedWidth / 2 - f * (cx - o.transform.x),
          y: m.bedHeight / 2 - f * (cy - o.transform.y),
        },
        };
      });
    },
    [update],
  );

  const duplicateIds = useCallback(
    (ids: string[]) => {
      const set = new Set(ids);
      duplicate(latest.current.doc.objects.filter((o) => set.has(o.id)));
    },
    [duplicate],
  );

  const removeIds = useCallback(
    (ids: string[]) => {
      const set = new Set(ids);
      const deletable = latest.current.doc.objects.filter(
        (o) => set.has(o.id) && !o.locked,
      );
      if (deletable.length) remove(deletable.map((o) => o.id));
    },
    [remove],
  );

  const addAndShow = useCallback(
    (obj: PlotObject) => {
      addObject(obj);
      setTab("object");
    },
    [addObject],
  );

  const importFiles = useCallback(
    async (files: FileList | File[]) => {
      for (const file of Array.from(files)) {
        const lower = file.name.toLowerCase();
        const base = file.name.replace(/\.[^.]+$/, "");
        const m = latest.current.machine;
        try {
          if (lower.endsWith(".svg")) {
            const { parseSvgText } = await import("@/lib/plotter/parse-svg");
            const paths = parseSvgText(await file.text());
            if (!paths.length)
              throw new Error(t("SVG tidak berisi garis yang bisa digambar."));
            addAndShow(createImportObject(base, "svg", paths, m));
          } else if (lower.endsWith(".stl")) {
            const { parseStlBuffer } = await import("@/lib/plotter/parse-stl");
            const paths = parseStlBuffer(await file.arrayBuffer());
            if (!paths.length) throw new Error(t("STL tidak menghasilkan garis."));
            addAndShow(createImportObject(base, "stl", paths, m));
          } else if (
            /\.(png|jpe?g|webp|gif|bmp)$/.test(lower) ||
            file.type.startsWith("image/")
          ) {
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
                t("Tidak ada kontur terdeteksi. Coba gambar dengan kontras lebih tinggi."),
              );
            }
            addAndShow(createTraceObject(base, imageId, paths, m));
            showToast(
              "info",
              t("Gambar di-trace. Atur ambang dan mode di panel kanan."),
            );
          } else if (lower.endsWith(".json")) {
            const id = await importProjectText(await file.text());
            await switchProject(id);
          } else {
            throw new Error(
              t("Format tidak didukung. Gunakan SVG, STL, PNG/JPG, atau proyek .json."),
            );
          }
        } catch (err) {
          showToast(
            "error",
            `${file.name}: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    },
    [addAndShow, switchProject, showToast, t],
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

  const changeTool = useCallback((next: Tool) => setTool(next), []);

  const addCalibration = useCallback(
    (pattern: CalibrationPattern) => {
      addAndShow(createCalibrationObject(pattern, latest.current.machine));
      showToast(
        "info",
        t("Pola kalibrasi ditambahkan. Unduh G-code untuk menggambarnya."),
      );
    },
    [addAndShow, showToast, t],
  );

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
                t("Gagal membuat .gcode.3mf ({status})", { status: res.status }),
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
        "a1-plotter-kalibrasi-z.gcode.3mf",
      );
    },
    [export3mf, machine, pens],
  );

  const downloadAgain = useCallback(() => {
    const f = exportFile.current;
    if (f) download(f.blob, f.name);
  }, []);

  const closeExportDialog = useCallback(() => setExportDialog(null), []);

  const resetSettings = useCallback(() => {
    setMachine(DEFAULT_MACHINE);
    setOptimize(true);
    setDryRun(false);
    patchDoc({
      paper: undefined,
      pens: undefined,
      hop: undefined,
    });
    setConfirmReset(null);
    showToast("info", t("Pengaturan dikembalikan ke default."));
  }, [patchDoc, showToast, t]);

  const resetProject = useCallback(() => {
    patchDoc({ objects: [] });
    select([]);
    setConfirmReset(null);
    showToast("info", t("Proyek dikosongkan. Tekan Ctrl+Z untuk membatalkan."));
  }, [patchDoc, select, showToast, t]);

  const saveProject = useCallback(async () => {
    const text = await serializeProjectWithFonts(doc, machine);
    download(
      new Blob([text], { type: "application/json" }),
      `${baseName}.a1plot.json`,
    );
  }, [doc, machine, baseName]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) {
        if (e.key === "Escape" && e.target instanceof HTMLElement)
          e.target.blur();
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const { doc: d, selectedIds: ids } = latest.current;

      if (mod) {
        if (key === "z") {
          e.preventDefault();
          if (e.shiftKey) redo();
          else undo();
        } else if (key === "y") {
          e.preventDefault();
          redo();
        } else if (key === "d") {
          e.preventDefault();
          if (ids.length) duplicateIds(ids);
        } else if (key === "a") {
          e.preventDefault();
          select(
            d.objects.filter((o) => o.visible && !o.locked).map((o) => o.id),
          );
        } else if (key === "i") {
          e.preventDefault();
          fileRef.current?.click();
        } else if (key === "s") {
          e.preventDefault();
          saveProject();
        }
        return;
      }
      if (e.altKey) return;

      switch (e.key) {
        case "Delete":
        case "Backspace":
          if (ids.length) {
            e.preventDefault();
            removeIds(ids);
          }
          return;
        case "Escape":
          if (tool !== "select") changeTool("select");
          else select([]);
          setSimPlaying(false);
          return;
        case "ArrowLeft":
        case "ArrowRight":
        case "ArrowUp":
        case "ArrowDown": {
          const targets = d.objects.filter(
            (o) => ids.includes(o.id) && !o.locked,
          );
          if (!targets.length) return;
          e.preventDefault();
          const step = e.shiftKey ? 1 : 0.1;
          const dx =
            e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
          const dy =
            e.key === "ArrowDown" ? -step : e.key === "ArrowUp" ? step : 0;
          updateMany(
            targets.map((o) => o.id),
            (o) => ({
              ...o,
              transform: {
                ...o.transform,
                x: o.transform.x + dx,
                y: o.transform.y + dy,
              },
            }),
          );
          return;
        }
        case "Enter":
          if (e.target instanceof HTMLButtonElement) return;
          toggleSim();
          return;
        case "0":
          setFitSignal((n) => n + 1);
          return;
      }
      if (e.shiftKey) return;
      if (key === "v") changeTool("select");
      else if (key === "h") changeTool("pan");
      else if (key === "t") changeTool("text");
      else if (key === "p") changeTool("freehand");
      else if (key === "l") changeTool("polyline");
      else if (key === "m") changeTool("measure");
      else if (key === "s") changeTool("shape");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    tool,
    undo,
    redo,
    select,
    updateMany,
    duplicateIds,
    removeIds,
    changeTool,
    toggleSim,
    saveProject,
  ]);

  const assignPen = useCallback(
    (ids: string[], penId: string) => updateMany(ids, (o) => ({ ...o, penId })),
    [updateMany],
  );

  const fitToPaper = useCallback(
    (mode: "contain" | "stretch") => {
      const { doc: d, selectedIds: sel, machine: m } = latest.current;
      if (!d.paper) return;
      const set = new Set(sel);
      const objs = d.objects.filter((o) => set.has(o.id));
      const next = fitObjectsToRect(objs, printableRect(d.paper, m), mode);
      if (!next.size) return;
      updateMany([...next.keys()], (o) => ({
        ...o,
        transform: next.get(o.id) ?? o.transform,
      }));
    },
    [updateMany],
  );

  const applyFill = useCallback(
    (opts: FillOptions) => {
      const { doc: d, selectedIds: sel } = latest.current;
      const set = new Set(sel);
      const created: PlotObject[] = [];
      let skipped = 0;
      let heavy = 0;
      for (const o of d.objects) {
        if (!set.has(o.id)) continue;
        const rings = closedRings(placeObject(o));
        if (!rings.length) {
          skipped++;
          continue;
        }
        const strokes = fillRings(rings, opts);
        if (strokes === null) {
          heavy++;
          continue;
        }
        if (strokes.length)
          created.push({
            ...createDerivedObject(
              t("Isi: {name}", { name: o.name }),
              strokes,
              o.penId,
            ),
            fillSpacing: opts.spacing,
          });
      }
      if (created.length) {
        replaceObjects([], created);
        showToast(
          "info",
          skipped
            ? t(
                "{count} isi pola dibuat, {skipped} objek dilewati karena tidak tertutup.",
                { count: created.length, skipped },
              )
            : t("{count} objek isi pola dibuat.", { count: created.length }),
        );
      } else if (heavy) {
        showToast(
          "error",
          t("Area terlalu luas untuk spasi ini. Perbesar spasi garis."),
        );
      } else {
        showToast(
          "error",
          t(
            "Tidak ada bentuk tertutup di objek terpilih. Isi pola butuh path yang menutup.",
          ),
        );
      }
    },
    [replaceObjects, showToast, t],
  );

  const applyBoolean = useCallback(
    (op: BooleanOp) => {
      const { doc: d, selectedIds: sel } = latest.current;
      const set = new Set(sel);
      const objs = d.objects.filter((o) => set.has(o.id));
      const sets = objs.map((o) => closedRings(placeObject(o)));
      if (objs.length < 2 || sets.some((r) => r.length === 0)) {
        showToast(
          "error",
          t("Pilih minimal dua objek, semuanya berupa bentuk tertutup."),
        );
        return;
      }
      const result = booleanOp(sets, op);
      if (!result.length) {
        showToast(
          "error",
          t("Hasil operasi kosong (bentuk tidak saling beririsan)."),
        );
        return;
      }
      const label =
        op === "union"
          ? t("Gabung")
          : op === "difference"
            ? t("Kurangi")
            : t("Irisan");
      replaceObjects(
        objs.map((o) => o.id),
        [
          createDerivedObject(
            `${label}: ${objs[0].name}`,
            result,
            objs[0].penId,
          ),
        ],
      );
    },
    [replaceObjects, showToast, t],
  );

  const applyOffset = useCallback(
    (opts: OffsetOptions, replace: boolean) => {
      const { doc: d, selectedIds: sel } = latest.current;
      const set = new Set(sel);
      const objs = d.objects.filter((o) => set.has(o.id));
      const created: PlotObject[] = [];
      for (const o of objs) {
        const paths = offsetPaths(
          placeObject(o).filter((p) => p.length >= 2),
          opts,
        );
        if (paths.length)
          created.push(
            createDerivedObject(`Offset: ${o.name}`, paths, o.penId),
          );
      }
      if (!created.length) {
        showToast(
          "error",
          t(
            "Offset tidak menghasilkan garis. Kurangi jarak negatif atau pilih objek lain.",
          ),
        );
        return;
      }
      replaceObjects(replace ? objs.map((o) => o.id) : [], created);
    },
    [replaceObjects, showToast, t],
  );

  const applyModifier = useCallback(
    <K extends ModifierKind>(
      kind: K,
      params: ModifierParams[K],
      replace: boolean,
    ) => {
      const { doc: d, selectedIds: sel } = latest.current;
      const set = new Set(sel);
      const objs = d.objects.filter((o) => set.has(o.id));
      const created: PlotObject[] = [];
      const used: string[] = [];
      let heavy = false;
      for (const o of objs) {
        const res = runModifier(kind, placeObject(o), params);
        if (res === null) {
          heavy = true;
          continue;
        }
        if (res.length) {
          used.push(o.id);
          created.push(
            createDerivedObject(
              `${t(MODIFIER_LABELS[kind])}: ${o.name}`,
              res,
              o.penId,
            ),
          );
        }
      }
      if (!created.length) {
        showToast(
          "error",
          heavy
            ? t("Hasil terlalu berat. Kurangi jumlah salinan atau perbesar jarak.")
            : t("Modifier tidak menghasilkan garis untuk objek terpilih."),
        );
        return;
      }
      replaceObjects(replace ? used : [], created);
    },
    [replaceObjects, showToast, t],
  );

  const applyMask = useCallback(
    (opts: MaskOptions, replace: boolean) => {
      const { doc: d, selectedIds: sel } = latest.current;
      const set = new Set(sel);
      const objs = d.objects.filter((o) => set.has(o.id));
      if (objs.length < 2) {
        showToast(
          "error",
          t("Pilih minimal dua objek: objek paling atas menjadi topeng."),
        );
        return;
      }
      const mask = objs[objs.length - 1];
      const rings = closedRings(placeObject(mask));
      if (!rings.length) {
        showToast(
          "error",
          t("Objek paling atas harus berupa bentuk tertutup."),
        );
        return;
      }
      const targets = objs.slice(0, -1);
      const created: PlotObject[] = [];
      for (const o of targets) {
        const res = maskPaths(placeObject(o), rings, opts);
        if (res.length)
          created.push(
            createDerivedObject(`${t("Topeng")}: ${o.name}`, res, o.penId),
          );
      }
      if (!created.length) {
        showToast("error", t("Topeng tidak menyisakan garis."));
        return;
      }
      replaceObjects(replace ? objs.map((o) => o.id) : [], created);
    },
    [replaceObjects, showToast, t],
  );

  const [elementsVersion, setElementsVersion] = useState(0);

  const bedArea = useCallback(() => {
    const { doc: d, machine: m } = latest.current;
    return d.paper
      ? printableRect(d.paper, m)
      : {
          x: m.margin,
          y: m.margin,
          w: Math.max(10, m.bedWidth - 2 * m.margin),
          h: Math.max(10, m.bedHeight - 2 * m.margin),
        };
  }, []);

  const applyAdvanced = useCallback(
    (tool: AdvModifierTool, values: ParamValues, replace: boolean) => {
      const { doc: d, selectedIds: sel } = latest.current;
      const set = new Set(sel);
      const objs = d.objects.filter((o) => set.has(o.id));
      const jobs: Array<{ inputs: Polyline[][]; src: PlotObject[] }> =
        tool.input === "pair"
          ? objs.length >= 2
            ? [{ inputs: [placeObject(objs[0]), placeObject(objs[1])], src: objs.slice(0, 2) }]
            : []
          : objs.map((o) => ({ inputs: [placeObject(o)], src: [o] }));
      if (!jobs.length) {
        showToast("error", t("Pilih objek terlebih dahulu."));
        return;
      }
      const created: Array<{ obj: PlotObject; before: string }> = [];
      let heavy = false;
      for (const job of jobs) {
        const res = tool.run(job.inputs, values);
        if (res === null) {
          heavy = true;
          continue;
        }
        if (!res.length) continue;
        const spacingParam =
          tool.id === "hatch"
            ? "spacing"
            : tool.id === "underlay" && values.fill
              ? "distance"
              : null;
        const spacingValue = spacingParam ? Number(values[spacingParam]) : NaN;
        const made = createDerivedObject(
          `${t(tool.label)}: ${job.src.map((o) => o.name).join(" / ")}`,
          res,
          job.src[0].penId,
        );
        created.push({
          obj: Number.isFinite(spacingValue)
            ? { ...made, fillSpacing: spacingValue }
            : made,
          before: job.src[0].id,
        });
      }
      if (!created.length) {
        showToast(
          "error",
          heavy
            ? t("Hasil terlalu berat. Kurangi jumlah, iterasi, atau resolusi.")
            : t("Modifier tidak menghasilkan garis untuk objek terpilih."),
        );
        return;
      }
      if (tool.layer === "under") {
        const next: PlotObject[] = [];
        for (const o of d.objects) {
          for (const c of created) if (c.before === o.id) next.push(c.obj);
          next.push(o);
        }
        patchDoc({ objects: next });
        return;
      }
      const used = replace ? jobs.flatMap((j) => j.src.map((o) => o.id)) : [];
      replaceObjects(used, created.map((c) => c.obj));
    },
    [patchDoc, replaceObjects, showToast, t],
  );

  const applyPalette = useCallback(
    (colors: string[]) => {
      const current = getPens(latest.current.doc);
      const next = colors.map((color, i) =>
        current[i]
          ? { ...current[i], color }
          : { id: `pen-${newId()}`, name: `${t("Pena")} ${i + 1}`, color },
      );
      patchDoc({ pens: [...next, ...current.slice(colors.length)] });
    },
    [patchDoc, t],
  );

  const distributePens = useCallback(() => {
    const { doc: d, selectedIds: sel } = latest.current;
    const pensNow = getPens(d);
    const targets = new Set(sel.length ? sel : d.objects.map((o) => o.id));
    let n = 0;
    patchDoc({
      objects: d.objects.map((o) =>
        targets.has(o.id) ? { ...o, penId: pensNow[n++ % pensNow.length].id } : o,
      ),
    });
  }, [patchDoc]);

  const saveSelectionAsElement = useCallback(
    async (name: string) => {
      const { doc: d, selectedIds: sel } = latest.current;
      const objs = d.objects.filter((o) => sel.includes(o.id));
      const paths = objs.flatMap((o) => placeObject(o));
      if (!paths.length) {
        showToast("error", t("Pilih objek terlebih dahulu."));
        return;
      }
      const b = boundsOf(paths);
      const cx = (b.minX + b.maxX) / 2;
      const cy = (b.minY + b.maxY) / 2;
      const ok = await saveElement({
        id: newId(),
        name: name || objs[0].name,
        createdAt: Date.now(),
        paths: paths.map((p) => p.map((pt) => ({ x: pt.x - cx, y: pt.y - cy }))),
      });
      if (ok) {
        setElementsVersion((v) => v + 1);
        showToast("info", t("Elemen disimpan."));
      } else showToast("error", t("Penyimpanan elemen gagal."));
    },
    [showToast, t],
  );

  const insertElement = useCallback(
    (el: SavedElement) => {
      const a = bedArea();
      const cx = a.x + a.w / 2;
      const cy = a.y + a.h / 2;
      addObject(
        createDerivedObject(
          el.name,
          el.paths.map((p) => p.map((pt) => ({ x: pt.x + cx, y: pt.y + cy }))),
        ),
      );
    },
    [addObject, bedArea],
  );

  const hasImageSelected = selected.some(
    (o) => o.source.type === "trace" && Boolean(getStoredImage(o.source.imageId)),
  );

  const generateObject = useCallback(
    async (
      tool: GeneratorTool,
      values: ParamValues,
      opts: GenerateRunOptions,
    ) => {
      const { doc: d, machine: m } = latest.current;
      const area = d.paper
        ? printableRect(d.paper, m)
        : {
            x: m.margin,
            y: m.margin,
            w: Math.max(10, m.bedWidth - 2 * m.margin),
            h: Math.max(10, m.bedHeight - 2 * m.margin),
          };
      const imgObj = d.objects.find(
        (o) => latest.current.selectedIds.includes(o.id) && o.source.type === "trace",
      );
      const image =
        imgObj && imgObj.source.type === "trace"
          ? (getStoredImage(imgObj.source.imageId) ?? null)
          : null;
      try {
        const { generate } = await import("@/lib/plotter/generators/run");
        const paths = await generate(tool, values, {
          image,
          area,
          size: opts.size,
          progress: opts.progress,
          cancelled: opts.cancelled,
        });
        if (!paths.length) {
          showToast("error", t("Alat tidak menghasilkan garis. Ubah parameternya."));
          return;
        }
        addObject(createDerivedObject(t(tool.label), paths));
        showToast("info", t("{name} ditambahkan.", { name: t(tool.label) }));
      } catch (e) {
        if (e instanceof GenerationCancelled) {
          showToast("info", t("Dibatalkan."));
        } else if (e instanceof GenerationTooHeavy) {
          showToast(
            "error",
            t("Hasil terlalu berat. Kurangi jumlah, iterasi, atau resolusi."),
          );
        } else {
          showToast("error", t("Gagal membuat objek: {msg}", { msg: String(e) }));
        }
      }
    },
    [addObject, showToast, t],
  );

  const paperGeometry = useMemo(
    () =>
      doc.paper
        ? {
            outer: paperRect(doc.paper, machine),
            inner: printableRect(doc.paper, machine),
            color: paperColor(doc.paper),
          }
        : null,
    [doc.paper, machine],
  );
  const penColors = useMemo(() => penColorMap(pens), [pens]);
  const penTips = useMemo(() => penTipMap(pens), [pens]);

  const patchObject = useCallback(
    (id: string, patch: Partial<PlotObject>) => update(id, patch),
    [update],
  );

  const onTransformFromCanvas = useCallback(
    (ids: string[], fn: (o: PlotObject) => PlotObject) =>
      updateMany(ids, fn, false),
    [updateMany],
  );

  const tabs: Array<{ id: PanelTab; label: string }> = [
    { id: "object", label: t("Objek") },
    { id: "advanced", label: t("Lanjutan") },
    { id: "machine", label: t("Mesin") },
    { id: "output", label: "Output" },
  ];

  return (
    <div
      className="relative flex h-dvh flex-col bg-[var(--editor-bg)] text-[var(--editor-text)]"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files.length) {
          e.preventDefault();
          setDragging(false);
          void importFiles(e.dataTransfer.files);
        }
      }}
    >
      <input
        ref={fileRef}
        type="file"
        multiple
        hidden
        accept=".svg,.stl,.png,.jpg,.jpeg,.webp,.gif,.bmp,.json,image/*"
        onChange={(e) => {
          if (e.target.files) void importFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={projectRef}
        type="file"
        hidden
        accept=".json,application/json"
        onChange={(e) => {
          if (e.target.files) void importFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {!IS_WEB && lanPrintEnabled && lanDialog !== "closed" && (
        <LanPrintDialog
          open={lanDialog === "open"}
          onClose={() => setLanDialog("hidden")}
          printer={printer}
          onPrinter={setPrinter}
          gcode={gcodeText}
          baseName={baseName}
          bedWidth={machine.bedWidth}
          empty={job.stats.pathCount === 0}
        />
      )}

      {zCalOpen && (
        <ZCalibrationDialog
          machine={machine}
          busy={exporting3mf}
          onGenerate={downloadZCalibration}
          onClose={() => setZCalOpen(false)}
        />
      )}

      {exportDialog && (
        <ExportDialog
          state={exportDialog}
          bedLeveling={Boolean(machine.bedLeveling)}
          penOrder={dryRun ? [] : orderedGroups.map((g) => g.pen)}
          onDownloadAgain={downloadAgain}
          onClose={closeExportDialog}
        />
      )}
      {confirmReset && (
        <ConfirmDialog
          title={
            confirmReset === "settings"
              ? t("Reset pengaturan ke default?")
              : t("Kosongkan proyek?")
          }
          message={
            confirmReset === "settings"
              ? t(
                  "Pengaturan mesin, kertas, pena, ganti pena, dan Z naik dinamis kembali ke nilai awal. Objek di kanvas tidak berubah.",
                )
              : t(
                  "Semua objek di kanvas dihapus. Pengaturan mesin tetap. Anda masih bisa membatalkan dengan Ctrl+Z.",
                )
          }
          confirmLabel={confirmReset === "settings" ? t("Reset") : t("Kosongkan")}
          cancelLabel={t("Batal")}
          onConfirm={confirmReset === "settings" ? resetSettings : resetProject}
          onCancel={() => setConfirmReset(null)}
        />
      )}

      {libraryOpen && (
        <LibraryDialog
          currentId={currentProjectId}
          onClose={() => setLibraryOpen(false)}
          onOpen={(id) => void switchProject(id)}
          onNew={() => void newProject()}
          onDelete={deleteProject}
          onDownload={(name, text) =>
            download(
              new Blob([text], { type: "application/json" }),
              `${safeName(name)}.a1plot.json`,
            )
          }
        />
      )}

      <TopBar
        name={doc.name}
        onRename={rename}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={undo}
        onRedo={redo}
        canExport={canExport}
        exporting3mf={exporting3mf}
        onDownloadGcode={downloadGcode}
        onDownload3mf={() => void download3mf()}
        lanPrintEnabled={!IS_WEB && lanPrintEnabled}
        onLanPrint={() => setLanDialog("open")}
        onSaveProject={saveProject}
        onOpenProject={() => projectRef.current?.click()}
        onOpenLibrary={() => void openLibrary()}
        onResetSettings={() => setConfirmReset("settings")}
        onResetProject={() => setConfirmReset("project")}
        panelOpen={panelOpen}
        onTogglePanel={() => setPanelOpen((v) => !v)}
      />

      <div className="relative flex min-h-0 flex-1 flex-col-reverse md:flex-row">
        <ToolRail
          tool={tool}
          shapeKind={shapeKind}
          simOpen={simOpen}
          onTool={changeTool}
          onShapeKind={(k) => {
            setShapeKind(k);
            changeTool("shape");
          }}
          onImport={() => fileRef.current?.click()}
          onCalibration={addCalibration}
          onToggleSim={toggleSim}
          hasImage={hasImageSelected}
          onGenerate={generateObject}
          hasSelection={selectedIds.length > 0}
          onFitView={() => setFitSignal((n) => n + 1)}
          onCenterSelected={() => centerObjects(selectedIds)}
          onDuplicateSelected={() => duplicateIds(selectedIds)}
        />

        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1">
            <CanvasEditor
              objects={doc.objects}
              selectedIds={selectedIds}
              machine={machine}
              tool={tool}
              shapeKind={shapeKind}
              simulation={simulation}
              fitSignal={fitSignal}
              paper={paperGeometry}
              penColors={penColors}
              penTips={penTips}
              unreachableMm={unreachableMm}
              onSelect={select}
              onCheckpoint={checkpoint}
              onTransform={onTransformFromCanvas}
              onCreateText={onCreateText}
              onCreateShape={onCreateShape}
              onStroke={onStroke}
              onPolyline={onStroke}
              onToolChange={changeTool}
            />
            {doc.objects.length === 0 && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                <div className="max-w-xs text-center">
                  <p className="text-sm font-medium">{t("Bed A1 masih kosong")}</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--editor-muted)]">
                    {t(
                      "Seret file SVG, STL, atau gambar PNG/JPG ke sini, atau pilih alat Teks (T), Pena (P) dan Bentuk (S) di sisi kiri untuk mulai menggambar.",
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="pointer-events-auto mt-3 inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-panel)] px-3 text-xs font-medium hover:border-[var(--editor-accent)]"
                  >
                    <Upload className="size-3.5" /> {t("Impor file")}
                  </button>
                </div>
              </div>
            )}
            {toast && (
              <div
                role="status"
                className={cn(
                  "absolute left-1/2 top-3 z-30 flex max-w-[90%] -translate-x-1/2 items-start gap-2 rounded-lg border px-3 py-2 text-xs shadow-lg",
                  toast.kind === "error"
                    ? "border-[var(--editor-danger)]/50 bg-[#2a1517] text-[var(--editor-danger)]"
                    : "border-[var(--editor-line-strong)] bg-[var(--editor-panel)] text-[var(--editor-text)]",
                )}
              >
                {toast.kind === "error" && (
                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                )}
                <span className="leading-relaxed">{toast.text}</span>
                <button
                  type="button"
                  aria-label={t("Tutup")}
                  onClick={() => setToast(null)}
                  className="shrink-0 opacity-70 hover:opacity-100"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            )}
            {dragging && (
              <div className="pointer-events-none absolute inset-2 z-40 flex items-center justify-center rounded-xl border-2 border-dashed border-[var(--editor-accent)] bg-[var(--editor-accent-dim)] text-sm font-medium text-[var(--editor-accent)]">
                {t("Lepaskan file untuk mengimpor")}
              </div>
            )}
          </div>
          {simOpen && (
            <SimulationBar
              playing={simPlaying}
              time={Math.min(simTime, sim.total)}
              total={sim.total}
              speed={simSpeed}
              showTravel={simTravel}
              onPlayPause={() => {
                if (!simPlaying && simTime >= sim.total) setSimTime(0);
                setSimPlaying((p) => !p);
              }}
              onRestart={() => {
                setSimTime(0);
                setSimPlaying(true);
              }}
              onScrub={(v) => {
                setSimPlaying(false);
                setSimTime(v);
              }}
              onSpeed={setSimSpeed}
              onShowTravel={setSimTravel}
              onClose={toggleSim}
            />
          )}
        </div>

        <aside
          className={cn(
            "absolute inset-y-0 right-0 z-40 w-[min(22rem,92vw)] flex-col border-l border-[var(--editor-line)] bg-[var(--editor-panel)] shadow-2xl lg:static lg:z-auto lg:flex lg:w-80 lg:shadow-none xl:w-88",
            panelOpen ? "flex" : "hidden",
          )}
        >
          <div
            role="tablist"
            className="flex shrink-0 gap-1 border-b border-[var(--editor-line)] p-1.5"
          >
            {tabs.map((tb) => (
              <button
                key={tb.id}
                type="button"
                role="tab"
                aria-selected={tab === tb.id}
                onClick={() => setTab(tb.id)}
                className={cn(
                  "h-8 flex-1 rounded-lg text-xs font-medium text-[var(--editor-muted)] transition-colors hover:text-[var(--editor-text)]",
                  tab === tb.id &&
                    "bg-[var(--editor-panel-2)] text-[var(--editor-text)]",
                )}
              >
                {tb.label}
                {tb.id === "output" && jobWarning && canExport && (
                  <span className="ml-1.5 inline-block size-1.5 rounded-full bg-[var(--editor-danger)] align-middle" />
                )}
              </button>
            ))}
          </div>
          <div className="editor-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
            {tab === "object" && (
              <>
                <div className="flex max-h-64 shrink-0 flex-col overflow-hidden rounded-xl border border-[var(--editor-line)] bg-[var(--editor-panel-2)]/45">
                  <LayersPanel
                    objects={doc.objects}
                    selectedIds={selectedIds}
                    onSelect={select}
                    onPatch={patchObject}
                    onRemove={removeIds}
                    onReorder={reorder}
                  />
                </div>
                <PropertiesPanel
                  selected={selected}
                  onTransform={updateTransform}
                  onUpdateText={updateText}
                  guides={doc.objects.map((o) => ({ id: o.id, name: o.name }))}
                  onUpdateShape={updateShape}
                  onRetrace={retrace}
                  onTraceBackdrop={setTraceBackdrop}
                  tracingIds={tracingIds}
                  onCenter={centerObjects}
                  onFit={fitObject}
                  onDuplicate={duplicateIds}
                  onRemove={removeIds}
                />
                <OpsPanel
                  selected={selected}
                  pens={pens}
                  paper={doc.paper}
                  onAssignPen={assignPen}
                  onFitPaper={fitToPaper}
                  onFill={applyFill}
                  onBoolean={applyBoolean}
                  onOffset={applyOffset}
                  onModifier={applyModifier}
                  onMask={applyMask}
                />
              </>
            )}
            {tab === "advanced" && (
              <>
                <AdvancedPanel
                  selectedCount={selected.length}
                  tipSize={sharedCustomTip(selected, pens)}
                  elementsVersion={elementsVersion}
                  onAdvanced={applyAdvanced}
                  onPalette={applyPalette}
                  onDistribute={distributePens}
                  onSaveElement={(n) => void saveSelectionAsElement(n)}
                  onInsertElement={insertElement}
                />
              </>
            )}
            {tab === "machine" && (
              <>
                <PaperSection
                  paper={doc.paper}
                  machine={machine}
                  onChange={(paper) => patchDoc({ paper })}
                />
                <PensSection
                  pens={pens}
                  machine={machine}
                  onPens={(next) => patchDoc({ pens: next })}
                />
                <HopSection
                  hop={doc.hop}
                  machine={machine}
                  maxDownZ={Math.max(
                    machine.penDownZ,
                    ...pens.map((p) => p.downZ ?? 0),
                  )}
                  onChange={(hop) => patchDoc({ hop })}
                />
                <MachinePanel
                  machine={machine}
                  onChange={(patch) => setMachine((m) => ({ ...m, ...patch }))}
                  onReset={() => setConfirmReset("settings")}
                  onZCalibrate={() => setZCalOpen(true)}
                />
              </>
            )}
            {tab === "output" && (
              <OutputPanel
                stats={job.stats}
                estimateSeconds={sim.total}
                warning={jobWarning}
                notice={gapWarning}
                optimize={optimize}
                optimizeBusy={optimizeBusy}
                travelSaving={travelSaving}
                onOptimize={setOptimize}
                dryRun={dryRun}
                onDryRun={setDryRun}
                gcodeText={gcodeText}
                gcodeEdited={gcodeEdited}
                onGcodeText={(text) =>
                  setGcodeOverride({ base: baseGcode, text })
                }
                onGcodeReset={() => setGcodeOverride(null)}
                message={outMessage}
                error={outError}
              />
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
