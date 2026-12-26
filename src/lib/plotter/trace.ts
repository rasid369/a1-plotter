import { tr } from "@/lib/i18n";
import { rasterImageBlob } from "./image-file";
import {
  DEFAULT_TRACE_SETTINGS,
  TRACE_BASE_MM,
  mergeTraceSettings,
  tracePathsCore,
  type GrayImage,
} from "./trace-core";
import type { Polyline, TraceSettings } from "./types";

export { DEFAULT_TRACE_SETTINGS, TRACE_BASE_MM, mergeTraceSettings };
export type { GrayImage };

/** Longest side of the working image. Larger images are downscaled, small ones upscaled up to 2x. */
const WORK_MAX_DIM = 1400;

export const TRACE_PRESETS: Array<{
  id: string;
  label: string;
  hint: string;
  settings: Partial<TraceSettings>;
}> = [
  {
    id: "ink",
    label: "Ink / line art",
    hint: "Ink drawings or black sketches on white.",
    settings: {
      mode: "hybrid",
      autoThreshold: true,
      adaptive: false,
      blur: 0.8,
      despeckle: 6,
      thickMin: 7,
      fillSpacing: 4,
      smooth: 1,
      simplify: 0.6,
      minLength: 6,
    },
  },
  {
    id: "logo",
    label: "Logo",
    hint: "Bold shapes with clean outlines.",
    settings: {
      mode: "contour",
      autoThreshold: true,
      adaptive: false,
      blur: 1,
      despeckle: 12,
      smooth: 2,
      simplify: 0.8,
      minLength: 12,
    },
  },
  {
    id: "pencil",
    label: "Pencil sketch",
    hint: "Thin, uneven strokes: local threshold and centerline.",
    settings: {
      mode: "centerline",
      autoThreshold: true,
      adaptive: true,
      blur: 1,
      contrast: 140,
      despeckle: 10,
      smooth: 2,
      simplify: 0.8,
      minLength: 10,
      spur: 6,
    },
  },
  {
    id: "photo",
    label: "Photo (hatching)",
    hint: "Photos or tonal images: layered hatching.",
    settings: {
      mode: "hatch",
      blur: 1.5,
      contrast: 120,
      hatchSpacing: 4,
      hatchLevels: 4,
      hatchAngle: 45,
    },
  },
];

/* ---------- image store (memory + IndexedDB) ---------- */

const imageStore = new Map<string, GrayImage>();
const listeners = new Set<() => void>();
let storeVersion = 0;

function bump() {
  storeVersion++;
  listeners.forEach((l) => l());
}

export function subscribeImages(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getImagesVersion(): number {
  return storeVersion;
}

const DB_NAME = "a1plot-images";
const DB_STORE = "images";

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(DB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

async function dbPut(id: string, img: GrayImage) {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(DB_STORE, "readwrite");
    tx.objectStore(DB_STORE).put({ width: img.width, height: img.height, data: img.data }, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
    tx.onabort = () => resolve();
  });
  db.close();
}

async function dbGet(id: string): Promise<GrayImage | null> {
  const db = await openDb();
  if (!db) return null;
  const result = await new Promise<GrayImage | null>((resolve) => {
    const req = db.transaction(DB_STORE, "readonly").objectStore(DB_STORE).get(id);
    req.onsuccess = () => {
      const v = req.result as { width: number; height: number; data: Uint8Array } | undefined;
      resolve(v ? { width: v.width, height: v.height, data: new Uint8Array(v.data) } : null);
    };
    req.onerror = () => resolve(null);
  });
  db.close();
  return result;
}

export function storeImage(id: string, image: GrayImage) {
  imageStore.set(id, image);
  void dbPut(id, image);
  bump();
}

export function getStoredImage(id: string): GrayImage | undefined {
  return imageStore.get(id);
}

const loading = new Set<string>();

/** Load a previously stored image back from IndexedDB (after a page reload). */
export async function ensureImage(id: string): Promise<GrayImage | undefined> {
  const cached = imageStore.get(id);
  if (cached) return cached;
  if (loading.has(id)) return undefined;
  loading.add(id);
  try {
    const img = await dbGet(id);
    if (img) {
      imageStore.set(id, img);
      bump();
      return img;
    }
  } finally {
    loading.delete(id);
  }
  return undefined;
}

export async function loadGrayImage(file: Blob, maxDim = WORK_MAX_DIM): Promise<GrayImage> {
  const bitmap = await createImageBitmap(await rasterImageBlob(file));
  const scale = Math.min(2, maxDim / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(2, Math.round(bitmap.width * scale));
  const height = Math.max(2, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error(tr("Canvas is not available in this browser."));
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const data = new Uint8Array(width * height);
  for (let i = 0; i < data.length; i++) {
    const a = rgba[i * 4 + 3] / 255;
    const lum = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    data[i] = Math.round(lum * a + 255 * (1 - a));
  }
  return { width, height, data };
}

const urlCache = new Map<string, string>();

/** PNG data URL of the working image, for the on-canvas backdrop. */
export function grayImageUrl(id: string): string | null {
  const cached = urlCache.get(id);
  if (cached) return cached;
  const img = imageStore.get(id);
  if (!img || typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const out = ctx.createImageData(img.width, img.height);
  for (let i = 0; i < img.data.length; i++) {
    out.data[i * 4] = out.data[i * 4 + 1] = out.data[i * 4 + 2] = img.data[i];
    out.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
  const url = canvas.toDataURL("image/png");
  urlCache.set(id, url);
  return url;
}

/* ---------- tracing (worker with main-thread fallback) ---------- */

type Pending = { resolve: (p: Polyline[] | null) => void; reject: (e: Error) => void; key: string };

let worker: Worker | null = null;
let workerFailed = false;
let nextId = 1;
const pending = new Map<number, Pending>();
const latestByKey = new Map<string, number>();
const sentImages = new Set<string>();

function getWorker(): Worker | null {
  if (workerFailed || typeof Worker === "undefined") return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL("./trace.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; paths?: Polyline[]; error?: string }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (latestByKey.get(p.key) !== e.data.id) p.resolve(null);
      else if (e.data.error) p.reject(new Error(tr(e.data.error)));
      else p.resolve(e.data.paths ?? []);
    };
    worker.onerror = () => {
      workerFailed = true;
      worker = null;
      sentImages.clear();
      for (const [id, p] of pending) {
        pending.delete(id);
        p.reject(new Error(tr("Trace worker failed.")));
      }
    };
    return worker;
  } catch {
    workerFailed = true;
    return null;
  }
}

/** Synchronous trace on the calling thread. */
export function tracePaths(img: GrayImage, settings: Partial<TraceSettings>): Polyline[] {
  return tracePathsCore(img, settings);
}

/**
 * Trace in a background worker. A newer call with the same `key` supersedes older ones,
 * which then resolve to null.
 */
export async function tracePathsAsync(
  key: string,
  imageId: string,
  settings: Partial<TraceSettings>,
): Promise<Polyline[] | null> {
  const img = imageStore.get(imageId);
  if (!img) return null;
  const w = getWorker();
  const id = nextId++;
  latestByKey.set(key, id);
  if (!w) {
    await new Promise((r) => setTimeout(r, 0));
    return latestByKey.get(key) === id ? tracePathsCore(img, settings) : null;
  }
  if (!sentImages.has(imageId)) {
    w.postMessage({ type: "image", imageId, image: img });
    sentImages.add(imageId);
  }
  return new Promise<Polyline[] | null>((resolve, reject) => {
    pending.set(id, { resolve, reject, key });
    w.postMessage({ type: "trace", id, imageId, settings });
  }).catch((err: Error) => {
    if (workerFailed && latestByKey.get(key) === id) return tracePathsCore(img, settings);
    throw err;
  });
}
