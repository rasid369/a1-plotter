import { tr } from "@/lib/i18n";
import { newId } from "./document";
import { importEmbeddedFonts } from "./fonts";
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

/** Small SVG preview of the bed and the placed paths, as a data URL. */
export function makeThumbnail(
  doc: PlotDocument,
  machine: PlotterMachineSettings,
): string {
  const w = machine.bedWidth;
  const h = machine.bedHeight;
  let total = 0;
  const placed = doc.objects
    .filter((o) => o.visible)
    .map((o) => placeObject(o));
  for (const paths of placed) for (const p of paths) total += p.length;
  const stride = Math.max(1, Math.ceil(total / 6000));
  let d = "";
  for (const paths of placed) {
    for (const p of paths) {
      for (let i = 0; i < p.length; i += stride) {
        const pt = p[i];
        d += `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)} ${(h - pt.y).toFixed(1)}`;
      }
      if (stride > 1 && p.length > 1) {
        const last = p[p.length - 1];
        d += `L${last.x.toFixed(1)} ${(h - last.y).toFixed(1)}`;
      }
    }
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">` +
    `<rect width="${w}" height="${h}" fill="#10161a"/>` +
    (d
      ? `<path d="${d}" fill="none" stroke="#5eead4" stroke-width="0.9" stroke-linecap="round" stroke-linejoin="round"/>`
      : "") +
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
