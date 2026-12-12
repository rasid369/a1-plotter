import { tr } from "@/lib/i18n";
import { calibrationPaths, CALIBRATION_LABELS } from "./calibration";
import { DEFAULT_HERSHEY_FONT } from "./hershey";
import { textLayoutPaths } from "./text-layout";
import { defaultShapeCount, SHAPE_LABELS, shapePaths } from "./shapes";
import {
  DEFAULT_OBJECT_TRANSFORM,
  fitScalePercent,
  placeObject,
  rawCenter,
  rebase,
} from "./transform";
import { DEFAULT_TRACE_SETTINGS } from "./trace";
import type {
  CalibrationPattern,
  ObjectSource,
  ObjectTransform,
  PlotDocument,
  PlotObject,
  PlotterMachineSettings,
  Point,
  Polyline,
  ShapeKind,
  TextSource,
} from "./types";

export const EMPTY_DOCUMENT: PlotDocument = { name: "Proyek tanpa judul", objects: [] };

export const DEFAULT_TEXT_SOURCE: TextSource = {
  type: "text",
  text: "Halo A1",
  font: DEFAULT_HERSHEY_FONT,
  size: 12,
  letterSpacing: 0.5,
  lineSpacing: 1,
  align: "left",
};

export function newId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);
}

export function bedCenter(machine: PlotterMachineSettings): Point {
  return { x: machine.bedWidth / 2, y: machine.bedHeight / 2 };
}

function make(
  name: string,
  source: ObjectSource,
  rawPaths: Polyline[],
  transform: ObjectTransform,
): PlotObject {
  return { id: newId(), name, source, rawPaths, transform, visible: true, locked: false };
}

export function createImportObject(
  name: string,
  type: "svg" | "stl",
  paths: Polyline[],
  machine: PlotterMachineSettings,
): PlotObject {
  const c = bedCenter(machine);
  const fit = Math.min(fitScalePercent(paths, machine), 100);
  return make(name, { type }, paths, {
    ...DEFAULT_OBJECT_TRANSFORM,
    x: c.x,
    y: c.y,
    scaleX: fit,
    scaleY: fit,
    flipY: true,
  });
}

export function textObjectPaths(source: TextSource, guide?: Polyline | null): Polyline[] {
  return textLayoutPaths(source, guide);
}

export function createTextObject(
  at: Point,
  source: TextSource = DEFAULT_TEXT_SOURCE,
  box?: { width: number; height: number },
): PlotObject {
  const src: TextSource = box
    ? {
        ...source,
        size: Math.min(source.size, 6),
        boxWidth: Math.max(2, box.width),
        boxHeight: Math.max(2, box.height),
      }
    : source;
  const paths = textObjectPaths(src);
  return make(tr("Teks: {text}", { text: src.text.split("\n")[0].slice(0, 18) || tr("kosong") }), src, paths, {
    ...DEFAULT_OBJECT_TRANSFORM,
    x: at.x,
    y: at.y,
  });
}

export function createShapeObject(
  shape: ShapeKind,
  center: Point,
  width: number,
  height: number,
  rotationDeg = 0,
): PlotObject {
  const count = defaultShapeCount(shape);
  const paths = shapePaths(shape, count);
  const base = 50;
  return make(tr(SHAPE_LABELS[shape]), { type: "shape", shape, count }, paths, {
    ...DEFAULT_OBJECT_TRANSFORM,
    x: center.x,
    y: center.y,
    scaleX: Math.max(0.5, (width / base) * 100),
    scaleY: Math.max(0.5, (height / base) * 100),
    rotationDeg,
  });
}

/** Object holding derived geometry (fill, boolean, offset) in bed coordinates. */
export function createDerivedObject(name: string, paths: Polyline[], penId?: string): PlotObject {
  const { rawPaths, transform } = rebase(paths);
  const obj = make(name, { type: "freehand" }, rawPaths, transform);
  return penId ? { ...obj, penId } : obj;
}

export function createFreehandObject(paths: Polyline[]): PlotObject {
  const { rawPaths, transform } = rebase(paths);
  return make(tr("Coretan"), { type: "freehand" }, rawPaths, transform);
}

export function createTraceObject(
  name: string,
  imageId: string,
  paths: Polyline[],
  machine: PlotterMachineSettings,
): PlotObject {
  const c = bedCenter(machine);
  return make(
    tr("Trace: {name}", { name }),
    { type: "trace", imageId, settings: { ...DEFAULT_TRACE_SETTINGS }, showImage: true },
    paths,
    { ...DEFAULT_OBJECT_TRANSFORM, x: c.x, y: c.y, flipY: true },
  );
}

export function createCalibrationObject(
  pattern: CalibrationPattern,
  machine: PlotterMachineSettings,
): PlotObject {
  const paths = calibrationPaths(pattern, machine);
  const { rawPaths, transform } = rebase(paths);
  return make(
    tr("Kalibrasi: {name}", { name: tr(CALIBRATION_LABELS[pattern].name) }),
    { type: "calibration", pattern },
    rawPaths,
    transform,
  );
}

export function duplicateObject(obj: PlotObject, offset = 5): PlotObject {
  return {
    ...obj,
    id: newId(),
    name: tr("{name} salinan", { name: obj.name }),
    rawPaths: obj.rawPaths,
    transform: { ...obj.transform, x: obj.transform.x + offset, y: obj.transform.y - offset },
    locked: false,
  };
}

/** Placed (bed-space) paths of every visible object. */
export function collectPlacedPaths(doc: PlotDocument): Polyline[] {
  const out: Polyline[] = [];
  for (const obj of doc.objects) {
    if (!obj.visible) continue;
    out.push(...placeObject(obj));
  }
  return out;
}

export function objectCenterOf(obj: PlotObject): Point {
  return rawCenter(obj.rawPaths);
}

export type DocState = {
  doc: PlotDocument;
  selectedIds: string[];
  past: PlotDocument[];
  future: PlotDocument[];
};

export type DocAction =
  | { type: "checkpoint" }
  | { type: "mutate"; fn: (d: PlotDocument) => PlotDocument; history?: boolean }
  | { type: "select"; ids: string[] }
  | { type: "load"; doc: PlotDocument }
  | { type: "undo" }
  | { type: "redo" };

const HISTORY_LIMIT = 100;

export const INITIAL_DOC_STATE: DocState = {
  doc: EMPTY_DOCUMENT,
  selectedIds: [],
  past: [],
  future: [],
};

function pruneSelection(ids: string[], doc: PlotDocument): string[] {
  const alive = new Set(doc.objects.map((o) => o.id));
  const next = ids.filter((id) => alive.has(id));
  return next.length === ids.length ? ids : next;
}

export function docReducer(state: DocState, action: DocAction): DocState {
  switch (action.type) {
    case "checkpoint":
      return {
        ...state,
        past: [...state.past.slice(-(HISTORY_LIMIT - 1)), state.doc],
        future: [],
      };
    case "mutate": {
      const doc = action.fn(state.doc);
      if (doc === state.doc) return state;
      const withHistory = action.history !== false;
      return {
        doc,
        selectedIds: pruneSelection(state.selectedIds, doc),
        past: withHistory ? [...state.past.slice(-(HISTORY_LIMIT - 1)), state.doc] : state.past,
        future: withHistory ? [] : state.future,
      };
    }
    case "select":
      return { ...state, selectedIds: pruneSelection(action.ids, state.doc) };
    case "load":
      return { doc: action.doc, selectedIds: [], past: [], future: [] };
    case "undo": {
      if (!state.past.length) return state;
      const prev = state.past[state.past.length - 1];
      return {
        doc: prev,
        selectedIds: pruneSelection(state.selectedIds, prev),
        past: state.past.slice(0, -1),
        future: [state.doc, ...state.future].slice(0, HISTORY_LIMIT),
      };
    }
    case "redo": {
      if (!state.future.length) return state;
      const next = state.future[0];
      return {
        doc: next,
        selectedIds: pruneSelection(state.selectedIds, next),
        past: [...state.past, state.doc].slice(-HISTORY_LIMIT),
        future: state.future.slice(1),
      };
    }
  }
}
