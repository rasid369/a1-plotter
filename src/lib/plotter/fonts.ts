import type { Font } from "opentype.js";
import { BASE_PATH } from "../app-mode";

export type FontKind = "stroke" | "outline";

export type FontInfo = {
  id: string;
  name: string;
  kind: FontKind;
  builtin: boolean;
  /** URL of the bundled file, for built-in outline fonts. */
  file?: string;
};

export const FALLBACK_OUTLINE_FONT = "std:roboto";
export const USER_PREFIX = "user:";
export const MAX_FONT_BYTES = 8 * 1024 * 1024;

const BUILTIN: Array<[string, string, string]> = [
  ["roboto", "Roboto", "Roboto.ttf"],
  ["opensans", "Open Sans", "OpenSans.ttf"],
  ["montserrat", "Montserrat", "Montserrat.ttf"],
  ["oswald", "Oswald", "Oswald.ttf"],
  ["bebasneue", "Bebas Neue", "BebasNeue.ttf"],
  ["lora", "Lora", "Lora.ttf"],
  ["playfair", "Playfair Display", "PlayfairDisplay.ttf"],
  ["baskerville", "Libre Baskerville", "LibreBaskerville.ttf"],
  ["courier", "Courier Prime", "CourierPrime.ttf"],
  ["caveat", "Caveat", "Caveat.ttf"],
  ["dancing", "Dancing Script", "DancingScript.ttf"],
  ["pacifico", "Pacifico", "Pacifico.ttf"],
  ["lobster", "Lobster", "Lobster.ttf"],
];

export const BUILTIN_OUTLINE_FONTS: FontInfo[] = BUILTIN.map(
  ([key, name, file]) => ({
    id: `std:${key}`,
    name,
    kind: "outline",
    builtin: true,
    file: `${BASE_PATH}/fonts/${file}`,
  }),
);

export function isOutlineFontId(id: string | undefined): boolean {
  return !!id && (id.startsWith("std:") || id.startsWith(USER_PREFIX));
}

const loaded = new Map<string, Font>();
const buffers = new Map<string, ArrayBuffer>();
const pending = new Map<string, Promise<boolean>>();
const userNames = new Map<string, string>();

/** The parsed font, once ensureFont has resolved for it. */
export function getOutlineFont(id: string): Font | null {
  return loaded.get(id) ?? null;
}

export function isFontLoaded(id: string): boolean {
  return loaded.has(id);
}

export function fontDisplayName(id: string): string {
  const b = BUILTIN_OUTLINE_FONTS.find((f) => f.id === id);
  if (b) return b.name;
  return userNames.get(id) ?? id.replace(USER_PREFIX, "");
}

/* ------------------------------------------------------------ IndexedDB */

const DB_NAME = "a1-plotter-fonts";
const STORE = "fonts";

type StoredFont = { id: string; name: string; createdAt: number; data: ArrayBuffer };

function openDb(): Promise<IDBDatabase | null> {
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

async function readStored(id: string): Promise<StoredFont | null> {
  const db = await openDb();
  if (!db) return null;
  const row = await done(db.transaction(STORE).objectStore(STORE).get(id));
  db.close();
  return (row as StoredFont | null) ?? null;
}

async function writeStored(row: StoredFont): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  const res = await done(
    db.transaction(STORE, "readwrite").objectStore(STORE).put(row),
  );
  db.close();
  return res !== null;
}

export async function listUserFonts(): Promise<FontInfo[]> {
  const db = await openDb();
  if (!db) return [];
  const all = await done(db.transaction(STORE).objectStore(STORE).getAll());
  db.close();
  const rows = ((all as StoredFont[] | null) ?? []).sort(
    (a, b) => a.createdAt - b.createdAt,
  );
  for (const r of rows) userNames.set(r.id, r.name);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    kind: "outline" as const,
    builtin: false,
  }));
}

export async function deleteUserFont(id: string): Promise<void> {
  const db = await openDb();
  if (db) {
    await done(db.transaction(STORE, "readwrite").objectStore(STORE).delete(id));
    db.close();
  }
  loaded.delete(id);
  buffers.delete(id);
  userNames.delete(id);
}

/* -------------------------------------------------------------- loading */

function familyName(font: Font, fallback: string): string {
  const tables = font.names as Record<string, unknown>;
  const candidates = [tables, tables.windows, tables.macintosh, tables.unicode];
  for (const key of ["fontFamily", "fullName"]) {
    for (const table of candidates) {
      const entry = (table as Record<string, unknown> | undefined)?.[key] as
        | Record<string, string>
        | undefined;
      if (!entry || typeof entry !== "object") continue;
      const v = entry.en ?? Object.values(entry)[0];
      if (typeof v === "string" && v.trim()) return v.trim();
    }
  }
  return fallback;
}

async function tryParse(data: ArrayBuffer): Promise<Font | null> {
  try {
    const { parse } = await import("opentype.js");
    const f = parse(data);
    return f && f.unitsPerEm > 0 ? f : null;
  } catch {
    return null;
  }
}

/**
 * Loads a font so getOutlineFont works for it. Resolves false when the font
 * is not available, for example an uploaded font that is no longer stored.
 */
export function ensureFont(id: string): Promise<boolean> {
  if (!isOutlineFontId(id)) return Promise.resolve(true);
  if (loaded.has(id)) return Promise.resolve(true);
  const running = pending.get(id);
  if (running) return running;
  const job = (async () => {
    let data: ArrayBuffer | null = null;
    const builtin = BUILTIN_OUTLINE_FONTS.find((f) => f.id === id);
    if (builtin?.file) {
      try {
        const res = await fetch(builtin.file);
        if (res.ok) data = await res.arrayBuffer();
      } catch {
        data = null;
      }
    } else {
      const row = await readStored(id);
      if (row) {
        data = row.data;
        userNames.set(id, row.name);
      }
    }
    if (!data) return false;
    const font = await tryParse(data);
    if (!font) return false;
    loaded.set(id, font);
    if (!builtin) buffers.set(id, data);
    return true;
  })().finally(() => pending.delete(id));
  pending.set(id, job);
  return job;
}

export type UploadResult =
  | { ok: true; font: FontInfo }
  | { ok: false; reason: "type" | "size" | "parse" | "storage" };

function newUserId(): string {
  return `${USER_PREFIX}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Validates and stores an uploaded font file (.ttf, .otf or .woff). */
export async function addUserFont(file: File): Promise<UploadResult> {
  if (!/\.(ttf|otf|woff)$/i.test(file.name)) return { ok: false, reason: "type" };
  if (file.size > MAX_FONT_BYTES) return { ok: false, reason: "size" };
  const data = await file.arrayBuffer();
  const font = await tryParse(data);
  if (!font) return { ok: false, reason: "parse" };
  const id = newUserId();
  const name = familyName(font, file.name.replace(/\.[^.]+$/, ""));
  const stored = await writeStored({ id, name, createdAt: Date.now(), data });
  if (!stored) return { ok: false, reason: "storage" };
  loaded.set(id, font);
  buffers.set(id, data);
  userNames.set(id, name);
  return { ok: true, font: { id, name, kind: "outline", builtin: false } };
}

/* ------------------------------------------------- embedding in projects */

export type EmbeddedFonts = Record<string, { name: string; data: string }>;

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

function fromBase64(b64: string): ArrayBuffer {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out.buffer;
}

/** Uploaded fonts among the given ids, ready to be written into a project file. */
export async function embedUserFonts(ids: string[]): Promise<EmbeddedFonts> {
  const out: EmbeddedFonts = {};
  for (const id of new Set(ids)) {
    if (!id.startsWith(USER_PREFIX)) continue;
    await ensureFont(id);
    const buf = buffers.get(id);
    if (buf) out[id] = { name: fontDisplayName(id), data: toBase64(buf) };
  }
  return out;
}

/** Stores fonts that came with an opened project, unless they are already here. */
export async function importEmbeddedFonts(fonts: EmbeddedFonts): Promise<void> {
  for (const [id, f] of Object.entries(fonts)) {
    if (!id.startsWith(USER_PREFIX) || loaded.has(id)) continue;
    if (await readStored(id)) continue;
    let data: ArrayBuffer;
    try {
      data = fromBase64(f.data);
    } catch {
      continue;
    }
    if (!(await tryParse(data))) continue;
    await writeStored({ id, name: f.name, createdAt: Date.now(), data });
    userNames.set(id, f.name);
  }
}
