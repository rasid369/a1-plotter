import { tr } from "@/lib/i18n";
import { parseBedPhoto } from "./bed-photo";
import { embedUserFonts, type EmbeddedFonts } from "./fonts";
import { DEFAULT_MACHINE, stripMachineComments } from "./machine-defaults";
import { clampPasses } from "./passes";
import { parseSurfaceHeight } from "./surface-height";
import type { PlotDocument, PlotObject, PlotterMachineSettings } from "./types";

const STORAGE_KEY = "a1plot.project.v1";

export type ProjectFile = {
  version: 1;
  app: "a1-plotter";
  doc: PlotDocument;
  machine: PlotterMachineSettings;
  /** Uploaded fonts used by text objects, so the file opens the same elsewhere. */
  fonts?: EmbeddedFonts;
};

export function serializeProject(
  doc: PlotDocument,
  machine: PlotterMachineSettings,
  fonts?: EmbeddedFonts,
): string {
  const file: ProjectFile = {
    version: 1,
    app: "a1-plotter",
    doc,
    machine,
    ...(fonts && Object.keys(fonts).length ? { fonts } : {}),
  };
  return JSON.stringify(file);
}

/** Like serializeProject, but also embeds the uploaded fonts the document uses. */
export async function serializeProjectWithFonts(
  doc: PlotDocument,
  machine: PlotterMachineSettings,
): Promise<string> {
  const ids = doc.objects.flatMap((o) => {
    if (o.source.type === "text") return [o.source.font];
    if (
      o.source.type === "generator" &&
      o.source.toolId === "letters-3d" &&
      typeof o.source.params.font === "string"
    ) {
      return [o.source.params.font];
    }
    return [];
  });
  return serializeProject(doc, machine, await embedUserFonts(ids));
}

function validFonts(v: unknown): EmbeddedFonts | undefined {
  if (!isObject(v)) return undefined;
  const out: EmbeddedFonts = {};
  for (const [id, f] of Object.entries(v)) {
    if (isObject(f) && typeof f.name === "string" && typeof f.data === "string") {
      out[id] = { name: f.name, data: f.data };
    }
  }
  return Object.keys(out).length ? out : undefined;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function validObject(o: unknown): o is PlotObject {
  if (!isObject(o)) return false;
  const t = o.transform;
  return (
    typeof o.id === "string" &&
    typeof o.name === "string" &&
    isObject(o.source) &&
    typeof o.source.type === "string" &&
    Array.isArray(o.rawPaths) &&
    isObject(t) &&
    typeof t.x === "number" &&
    typeof t.y === "number" &&
    typeof t.scaleX === "number" &&
    typeof t.scaleY === "number"
  );
}

export function parseProject(text: string): {
  doc: PlotDocument;
  machine: PlotterMachineSettings;
  fonts?: EmbeddedFonts;
} {
  const data: unknown = JSON.parse(text);
  if (!isObject(data) || data.app !== "a1-plotter" || !isObject(data.doc)) {
    throw new Error(tr("Not an A1 Plotter project file."));
  }
  const doc = data.doc;
  if (!Array.isArray(doc.objects) || !doc.objects.every(validObject)) {
    throw new Error(tr("The project contents are corrupted."));
  }
  const machine = stripMachineComments({
    ...DEFAULT_MACHINE,
    ...(isObject(data.machine) ? (data.machine as Partial<PlotterMachineSettings>) : {}),
  });
  const bedPhoto = parseBedPhoto(doc.bedPhoto);
  const surfaceHeight = parseSurfaceHeight(doc.surfaceHeight);
  const cut = isObject(doc.cut)
    ? {
        ...(typeof doc.cut.includeInMain === "boolean"
          ? { includeInMain: doc.cut.includeInMain }
          : {}),
        ...(typeof doc.cut.downZ === "number" && Number.isFinite(doc.cut.downZ)
          ? { downZ: doc.cut.downZ }
          : {}),
        ...(typeof doc.cut.speed === "number" && Number.isFinite(doc.cut.speed)
          ? { speed: doc.cut.speed }
          : {}),
        ...(typeof doc.cut.passes === "number" && Number.isFinite(doc.cut.passes)
          ? { passes: clampPasses(doc.cut.passes) }
          : {}),
      }
    : undefined;
  return {
    doc: {
      name: typeof doc.name === "string" ? doc.name : tr("Project"),
      objects: doc.objects as PlotObject[],
      ...(isObject(doc.paper) ? { paper: doc.paper as PlotDocument["paper"] } : {}),
      ...(Array.isArray(doc.pens) && doc.pens.length ? { pens: doc.pens as PlotDocument["pens"] } : {}),
      ...(isObject(doc.hop) && typeof doc.hop.enabled === "boolean"
        ? { hop: doc.hop as PlotDocument["hop"] }
        : {}),
      ...(isObject(doc.repeat)
        ? { repeat: { count: clampPasses(doc.repeat.count), pause: doc.repeat.pause === true } }
        : {}),
      ...(cut && Object.keys(cut).length > 0 ? { cut } : {}),
      ...(bedPhoto ? { bedPhoto } : {}),
      ...(surfaceHeight > 0 ? { surfaceHeight } : {}),
    },
    machine,
    fonts: validFonts(data.fonts),
  };
}

export function saveProjectLocal(doc: PlotDocument, machine: PlotterMachineSettings): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, serializeProject(doc, machine));
    return true;
  } catch {
    return false;
  }
}

export function loadProjectLocal(): {
  doc: PlotDocument;
  machine: PlotterMachineSettings;
} | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? parseProject(raw) : null;
  } catch {
    return null;
  }
}

export function clearProjectLocal() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
