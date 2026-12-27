import { tr } from "@/lib/i18n";
import { parseHexRgb } from "./color-separation";
import { newId } from "./document";
import { importEmbeddedFonts } from "./fonts";
import { paperColor, paperRect, paperSize } from "./paper";
import { getPens, penOf, tipOf } from "./pens";
import { parseProject, serializeProject, serializeProjectWithFonts } from "./project";
import { placeObject } from "./transform";
import type { PlotDocument, PlotterMachineSettings } from "./types";

const DB_NAME = "a1plot-projects";
const META = "meta";
const DATA = "data";

export type ProjectMeta = {
  id: string;
  name: string;
  updatedAt: number;
  objectCount: number;
  thumb: string;
  /** Distinct pen colors used in the project, for gallery swatch badges. */
  penColors?: string[];
  /** Short paper size label (e.g. "A5" or "150×150 mm"), when paper is enabled. */
  paperLabel?: string;
};

type DataRecord = { id: string; json: string };

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        reject(new Error(tr("IndexedDB is not available.")));
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(META))
          db.createObjectStore(META, { keyPath: "id" });
        if (!db.objectStoreNames.contains(DATA))
          db.createObjectStore(DATA, { keyPath: "id" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () =>
        reject(req.error ?? new Error(tr("Failed to open the project library.")));
    });
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error(tr("Library transaction failed.")));
    tx.onabort = () =>
      reject(tx.error ?? new Error(tr("Library transaction was aborted.")));
  });
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function hexLum(hex: string): number {
  const [r, g, b] = parseHexRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function paperShortLabel(doc: PlotDocument): string | undefined {
  if (!doc.paper) return undefined;
  if (doc.paper.preset !== "custom") return doc.paper.preset.toUpperCase();
  const s = paperSize(doc.paper);
  return `${Math.round(s.w)}×${Math.round(s.h)}`;
}

function usedPenColors(doc: PlotDocument): string[] {
  const pens = getPens(doc);
  const seen = new Set<string>();
  const colors: string[] = [];
  for (const o of doc.objects) {
    if (!o.visible) continue;
    const c = o.role === "cut" ? "#f97316" : penOf(o, pens).color;
    const key = c.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      colors.push(c);
    }
  }
  return colors.slice(0, 6);
}

/** Multi-pen SVG preview of the bed, paper sheet, and placed paths, as a data URL. */
export function makeThumbnail(
  doc: PlotDocument,
  machine: PlotterMachineSettings,
): string {
  const w = machine.bedWidth;
  const h = machine.bedHeight;
  const pens = getPens(doc);
  const visible = doc.objects.filter((o) => o.visible);
  const placedItems = visible.map((o) => ({
    obj: o,
    pen: penOf(o, pens),
    paths: placeObject(o),
  }));

  let total = 0;
  for (const item of placedItems) {
    for (const p of item.paths) total += p.length;
  }
  const stride = Math.max(1, Math.ceil(total / 6000));

  const sheet = doc.paper ? paperRect(doc.paper, machine) : null;
  const sheetHex = doc.paper ? paperColor(doc.paper) : null;
  const lightSheet = sheetHex ? hexLum(sheetHex) > 0.55 : false;

  const groups = new Map<string, { stroke: string; width: number; cut: boolean; d: string }>();
  for (const { obj, pen, paths } of placedItems) {
    const isCut = obj.role === "cut";
    let stroke = isCut ? "#f97316" : pen.color;
    if (!isCut && lightSheet && hexLum(stroke) > 0.78) {
      stroke = "#1e293b";
    }
    const sw = Math.max(0.75, Math.min(2.6, tipOf(pen) * 1.4));
    const key = `${stroke}|${sw.toFixed(2)}|${isCut ? "c" : "d"}`;
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = { stroke, width: sw, cut: isCut, d: "" };
      groups.set(key, bucket);
    }
    for (const p of paths) {
      if (p.length < 2) continue;
      for (let i = 0; i < p.length; i += stride) {
        const pt = p[i];
        bucket.d += `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)} ${(h - pt.y).toFixed(1)}`;
      }
      if (stride > 1) {
        const last = p[p.length - 1];
        bucket.d += `L${last.x.toFixed(1)} ${(h - last.y).toFixed(1)}`;
      }
    }
  }

  const paperSvg =
    sheet && sheetHex
      ? `<rect x="${sheet.x.toFixed(1)}" y="${(h - (sheet.y + sheet.h)).toFixed(1)}" width="${sheet.w.toFixed(1)}" height="${sheet.h.toFixed(1)}" fill="${sheetHex}" fill-opacity="0.92" stroke="#64748b" stroke-width="0.8" rx="1"/>`
      : "";

  let pathSvg = "";
  for (const g of groups.values()) {
    if (!g.d) continue;
    pathSvg += `<path d="${g.d}" fill="none" stroke="${g.stroke}" stroke-width="${g.width.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"${g.cut ? ' stroke-dasharray="4 3"' : ""}/>`;
  }

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">` +
    `<rect width="${w}" height="${h}" fill="#0e1419"/>` +
    `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" fill="none" stroke="#1e2a33" stroke-width="1"/>` +
    paperSvg +
    pathSvg +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function newProjectId(): string {
  return `p-${newId()}`;
}

export async function listProjects(): Promise<ProjectMeta[]> {
  const db = await openDb();
  const all = await request(
    db.transaction(META).objectStore(META).getAll() as IDBRequest<
      ProjectMeta[]
    >,
  );
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveProjectRecord(
  id: string,
  doc: PlotDocument,
  machine: PlotterMachineSettings,
): Promise<void> {
  const db = await openDb();
  const meta: ProjectMeta = {
    id,
    name: doc.name,
    updatedAt: Date.now(),
    objectCount: doc.objects.length,
    thumb: makeThumbnail(doc, machine),
    penColors: usedPenColors(doc),
    paperLabel: paperShortLabel(doc),
  };
  const tx = db.transaction([META, DATA], "readwrite");
  tx.objectStore(META).put(meta);
  tx.objectStore(DATA).put({
    id,
    json: serializeProject(doc, machine),
  } satisfies DataRecord);
  await done(tx);
}

export async function loadProjectRecord(
  id: string,
): Promise<{ doc: PlotDocument; machine: PlotterMachineSettings } | null> {
  const db = await openDb();
  const rec = await request(
    db.transaction(DATA).objectStore(DATA).get(id) as IDBRequest<
      DataRecord | undefined
    >,
  );
  if (!rec) return null;
  try {
    return parseProject(rec.json);
  } catch {
    return null;
  }
}

export async function renameProjectRecord(
  id: string,
  name: string,
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([META, DATA], "readwrite");
  const metaStore = tx.objectStore(META);
  const meta = await request(
    metaStore.get(id) as IDBRequest<ProjectMeta | undefined>,
  );
  const data = await request(
    tx.objectStore(DATA).get(id) as IDBRequest<DataRecord | undefined>,
  );
  if (meta) metaStore.put({ ...meta, name });
  if (data) {
    const parsed = parseProject(data.json);
    tx.objectStore(DATA).put({
      id,
      json: serializeProject({ ...parsed.doc, name }, parsed.machine),
    });
  }
  await done(tx);
}

export async function duplicateProjectRecord(
  id: string,
): Promise<string | null> {
  const rec = await loadProjectRecord(id);
  if (!rec) return null;
  const copyId = newProjectId();
  await saveProjectRecord(
    copyId,
    { ...rec.doc, name: tr("{name} (copy)", { name: rec.doc.name }) },
    rec.machine,
  );
  return copyId;
}

export async function deleteProjectRecord(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([META, DATA], "readwrite");
  tx.objectStore(META).delete(id);
  tx.objectStore(DATA).delete(id);
  await done(tx);
}

export async function importProjectText(text: string): Promise<string> {
  const parsed = parseProject(text);
  if (parsed.fonts) await importEmbeddedFonts(parsed.fonts);
  const id = newProjectId();
  await saveProjectRecord(id, parsed.doc, parsed.machine);
  return id;
}

export async function exportProjectText(
  id: string,
): Promise<{ name: string; text: string } | null> {
  const rec = await loadProjectRecord(id);
  return rec
    ? { name: rec.doc.name, text: await serializeProjectWithFonts(rec.doc, rec.machine) }
    : null;
}
