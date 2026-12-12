import type { Polyline } from "./types";

export type SavedElement = {
  id: string;
  name: string;
  createdAt: number;
  /** Paths centred on the origin, in mm. */
  paths: Polyline[];
};

const DB_NAME = "a1-plotter-elements";
const STORE = "elements";

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") {
      resolve(null);
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

function done<T>(req: IDBRequest<T>): Promise<T | null> {
  return new Promise((resolve) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

export async function listElements(): Promise<SavedElement[]> {
  const db = await open();
  if (!db) return [];
  const all = await done(db.transaction(STORE).objectStore(STORE).getAll());
  db.close();
  return ((all as SavedElement[] | null) ?? []).sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveElement(el: SavedElement): Promise<boolean> {
  const db = await open();
  if (!db) return false;
  const res = await done(db.transaction(STORE, "readwrite").objectStore(STORE).put(el));
  db.close();
  return res !== null;
}

export async function deleteElement(id: string): Promise<void> {
  const db = await open();
  if (!db) return;
  await done(db.transaction(STORE, "readwrite").objectStore(STORE).delete(id));
  db.close();
}
