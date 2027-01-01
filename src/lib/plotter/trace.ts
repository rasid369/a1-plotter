import { tr } from "@/lib/i18n";
import { rasterImageBlob } from "./image-file";
import {
  DEFAULT_TRACE_SETTINGS,
  TRACE_BASE_MM,
  classifyImage,
  mergeTraceSettings,
  traceLayeredCore,
  tracePathsCore,
  type ColorImage,
  type GrayImage,
  type ImageCategory,
  type TraceLayer,
  type TracePalettePen,
} from "./trace-core";
import type { Polyline, TraceSettings } from "./types";

export {
  DEFAULT_TRACE_SETTINGS,
  TRACE_BASE_MM,
  classifyImage,
  mergeTraceSettings,
  traceLayeredCore,
};
export type { ColorImage, GrayImage, ImageCategory, TraceLayer, TracePalettePen };

/** Longest side of the working image. Larger images are downscaled, small ones upscaled up to 2x. */
const WORK_MAX_DIM = 1600;
/** Longest side of the stored RGB color image for CMYK / Color-Match separation. */
const COLOR_MAX_DIM = 900;

export type TracePreset = {
  id: string;
  label: string;
  hint: string;
  settings: Partial<TraceSettings>;
};

export const TRACE_PRESETS: TracePreset[] = [
  {
    id: "illustration",
    label: "Illustration",
    hint: "Crisp outlines, dark solid fills, and optional midtone shading for anime, manga, and cel-shaded art.",
    settings: {
      mode: "illustration",
      autoThreshold: true,
      adaptive: false,
      blur: 0.4,
      sharpen: 0.5,
      contrast: 105,
      despeckle: 5,
      smooth: 1,
      cornerAngle: 125,
      simplify: 0.45,
      minLength: 4,
      spur: 4,
      thickMin: 8,
      fillSpacing: 4,
      hatchAngle: 45,
      edgeDetail: 58,
      darkFill: true,
      midtoneShading: true,
      midtoneThreshold: 205,
      midtoneSpacing: 7,
    },
  },
  {
    id: "edges",
    label: "Clean edges",
    hint: "Single-stroke Canny line art with no solid fills — great for crisp outlines from any illustration or photo.",
    settings: {
      mode: "edges",
      blur: 0.5,
      sharpen: 0.6,
      contrast: 110,
      edgeDetail: 62,
      smooth: 1,
      cornerAngle: 125,
      simplify: 0.45,
      minLength: 5,
      spur: 4,
    },
  },
  {
    id: "ink",
    label: "Ink / line art",
    hint: "Black ink drawings or technical sketches on bright white paper.",
    settings: {
      mode: "hybrid",
      autoThreshold: true,
      adaptive: false,
      blur: 0.4,
      sharpen: 0.4,
      contrast: 105,
      despeckle: 5,
      thickMin: 7,
      fillSpacing: 4,
      smooth: 1,
      cornerAngle: 125,
      simplify: 0.45,
      minLength: 5,
      spur: 4,
    },
  },
  {
    id: "logo",
    label: "Logo",
    hint: "Bold flat shapes with clean, corner-preserving outlines.",
    settings: {
      mode: "contour",
      autoThreshold: true,
      adaptive: false,
      blur: 0.6,
      sharpen: 0.3,
      despeckle: 12,
      smooth: 2,
      cornerAngle: 120,
      simplify: 0.6,
      minLength: 10,
    },
  },
  {
    id: "pencil",
    label: "Pencil sketch",
    hint: "Thin, uneven strokes on paper: local adaptive threshold and centerline.",
    settings: {
      mode: "centerline",
      autoThreshold: true,
      adaptive: true,
      blur: 0.7,
      sharpen: 0.5,
      contrast: 145,
      despeckle: 8,
      smooth: 2,
      cornerAngle: 125,
      simplify: 0.6,
      minLength: 8,
      spur: 6,
    },
  },
  {
    id: "photo",
    label: "Photo (hatching)",
    hint: "Photos or tonal portraits: subject outlines with layered cross-hatching.",
    settings: {
      mode: "hatch",
      blur: 0.9,
      sharpen: 0.2,
      contrast: 115,
      includeOutlines: true,
      edgeDetail: 45,
      highlightClip: 86,
      hatchSpacing: 5.5,
      hatchLevels: 3,
      hatchAngle: 45,
    },
  },
  {
    id: "spiral",
    label: "Spiral portrait",
    hint: "One unbroken spiral from the center outward modulated by image brightness — zero pen lifts.",
    settings: {
      mode: "spiral",
      blur: 1.0,
      contrast: 120,
      highlightClip: 92,
      spiralSpacing: 6,
      waveAmplitude: 0.75,
      waveFrequency: 1.6,
    },
  },
  {
    id: "squiggle",
    label: "Squiggle",
    hint: "SquiggleCam-style wavy lines that oscillate wider and faster in dark tones.",
    settings: {
      mode: "squiggle",
      blur: 0.8,
      contrast: 120,
      highlightClip: 92,
      hatchAngle: 0,
      squiggleLines: 60,
      waveAmplitude: 0.75,
      waveFrequency: 1.6,
      squiggleConnect: true,
    },
  },
  {
    id: "stipple-tsp",
    label: "Stipple TSP",
    hint: "Voronoi stippling linked into a single continuous line with near-zero pen lifts.",
    settings: {
      mode: "stipple-tsp",
      blur: 0.8,
      contrast: 125,
      highlightClip: 92,
      stippleCount: 1000,
      relaxSteps: 5,
      tspConnect: true,
    },
  },
  {
    id: "topographic",
    label: "Topographic contours",
    hint: "Multi-level brightness iso-contours, like topographic map lines over the photo.",
    settings: {
      mode: "topographic",
      blur: 0.9,
      sharpen: 0.15,
      contrast: 112,
      smooth: 2,
      simplify: 0.5,
      minLength: 8,
      topoLevels: 6,
    },
  },
  {
    id: "flow-field",
    label: "Flow field",
    hint: "Streamlines follow image edges; darker areas grow longer, denser strokes.",
    settings: {
      mode: "flow-field",
      blur: 0.8,
      contrast: 118,
      highlightClip: 92,
      flowSpacing: 5,
    },
  },
  {
    id: "cmyk",
    label: "CMYK color",
    hint: "Separates a color photo into Cyan, Magenta, Yellow, and Black hatch layers at 15°/75°/0°/45°.",
    settings: {
      mode: "cmyk",
      colorSpacing: 4.5,
      colorThreshold: 0.14,
      colorGcr: 0.75,
    },
  },
  {
    id: "color-match",
    label: "Pen color match",
    hint: "Matches pixels perceptually to your active project pens and hatches each pen at a distinct angle.",
    settings: {
      mode: "color-match",
      colorSpacing: 4.5,
      colorThreshold: 0.14,
      highlightClip: 90,
    },
  },
];

/** Picks the best preset for an auto-classified image category. */
export function presetForCategory(category: ImageCategory): TracePreset {
  return TRACE_PRESETS.find((p) => p.id === category) ?? TRACE_PRESETS[0];
}

/* ---------- image store (memory + IndexedDB) ---------- */

const imageStore = new Map<string, GrayImage>();
const colorImageStore = new Map<string, ColorImage>();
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
const DB_COLOR_STORE = "color-images";

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
      if (!db.objectStoreNames.contains(DB_COLOR_STORE)) db.createObjectStore(DB_COLOR_STORE);
    };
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

async function dbPutColor(id: string, img: ColorImage) {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(DB_COLOR_STORE, "readwrite");
    tx.objectStore(DB_COLOR_STORE).put({ width: img.width, height: img.height, data: img.data }, id);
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

async function dbGetColor(id: string): Promise<ColorImage | null> {
  const db = await openDb();
  if (!db || !db.objectStoreNames.contains(DB_COLOR_STORE)) {
    db?.close();
    return null;
  }
  const result = await new Promise<ColorImage | null>((resolve) => {
    const req = db.transaction(DB_COLOR_STORE, "readonly").objectStore(DB_COLOR_STORE).get(id);
    req.onsuccess = () => {
      const v = req.result as { width: number; height: number; data: Uint8ClampedArray } | undefined;
      resolve(v ? { width: v.width, height: v.height, data: new Uint8ClampedArray(v.data) } : null);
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

export function storeColorImage(id: string, image: ColorImage) {
  colorImageStore.set(id, image);
  void dbPutColor(id, image);
  bump();
}

export function getStoredImage(id: string): GrayImage | undefined {
  return imageStore.get(id);
}

export function getStoredColorImage(id: string): ColorImage | undefined {
  return colorImageStore.get(id);
}

const loading = new Set<string>();
const loadingColor = new Set<string>();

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

export async function ensureColorImage(id: string): Promise<ColorImage | undefined> {
  const cached = colorImageStore.get(id);
  if (cached) return cached;
  if (loadingColor.has(id)) return undefined;
  loadingColor.add(id);
  try {
    const img = await dbGetColor(id);
    if (img) {
      colorImageStore.set(id, img);
      bump();
      return img;
    }
  } finally {
    loadingColor.delete(id);
  }
  return undefined;
}

/**
 * Decodes a raster image once into both a high-res GrayImage and a packed RGB
 * ColorImage for CMYK and active-pen color separation.
 */
export async function loadRasterImage(
  file: Blob,
  maxDim = WORK_MAX_DIM,
): Promise<{ gray: GrayImage; color: ColorImage }> {
  const bitmap = await createImageBitmap(await rasterImageBlob(file));
  const scale = Math.min(2, maxDim / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(2, Math.round(bitmap.width * scale));
  const height = Math.max(2, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    bitmap.close();
    throw new Error(tr("Canvas is not available in this browser."));
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const data = new Uint8Array(width * height);
  for (let i = 0; i < data.length; i++) {
    const a = rgba[i * 4 + 3] / 255;
    const lum = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    data[i] = Math.round(lum * a + 255 * (1 - a));
  }

  // Build packed RGB ColorImage (capped at COLOR_MAX_DIM for fast worker transfer)
  const cScale = Math.min(1, COLOR_MAX_DIM / Math.max(width, height));
  const cw = Math.max(2, Math.round(width * cScale));
  const ch = Math.max(2, Math.round(height * cScale));
  let cRgba = rgba;
  if (cw !== width || ch !== height) {
    const cCanvas = document.createElement("canvas");
    cCanvas.width = cw;
    cCanvas.height = ch;
    const cCtx = cCanvas.getContext("2d", { willReadFrequently: true });
    if (cCtx) {
      cCtx.imageSmoothingEnabled = true;
      cCtx.imageSmoothingQuality = "high";
      cCtx.fillStyle = "#fff";
      cCtx.fillRect(0, 0, cw, ch);
      cCtx.drawImage(bitmap, 0, 0, cw, ch);
      cRgba = cCtx.getImageData(0, 0, cw, ch).data;
    }
  }
  bitmap.close();

  const colorData = new Uint8ClampedArray(cw * ch * 3);
  for (let i = 0; i < cw * ch; i++) {
    const a = cRgba[i * 4 + 3] / 255;
    colorData[i * 3] = Math.round(cRgba[i * 4] * a + 255 * (1 - a));
    colorData[i * 3 + 1] = Math.round(cRgba[i * 4 + 1] * a + 255 * (1 - a));
    colorData[i * 3 + 2] = Math.round(cRgba[i * 4 + 2] * a + 255 * (1 - a));
  }

  return {
    gray: { width, height, data },
    color: { width: cw, height: ch, data: colorData },
  };
}

export async function loadGrayImage(file: Blob, maxDim = WORK_MAX_DIM): Promise<GrayImage> {
  const { gray } = await loadRasterImage(file, maxDim);
  return gray;
}

const urlCache = new Map<string, string>();
const colorUrlCache = new Map<string, string>();
const MAX_BACKDROP_DIM = 800;

/**
 * Photo shown behind a trace. Prefers the stored color image so the original
 * picture is what you compare against; falls back to the grayscale working copy.
 */
export function traceBackdropUrl(id: string): string | null {
  return colorImageUrl(id) ?? grayImageUrl(id);
}

/** Downscaled JPEG of the stored color photo, or null when color data was never saved. */
export function colorImageUrl(id: string): string | null {
  const cached = colorUrlCache.get(id);
  if (cached) return cached;
  const img = colorImageStore.get(id);
  if (!img || typeof document === "undefined") return null;
  const scale = Math.min(1, MAX_BACKDROP_DIM / Math.max(img.width, img.height));
  const dw = Math.max(2, Math.round(img.width * scale));
  const dh = Math.max(2, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = dw;
  canvas.height = dh;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const out = ctx.createImageData(dw, dh);
  const rx = img.width / dw;
  const ry = img.height / dh;
  for (let y = 0; y < dh; y++) {
    const sy = Math.min(img.height - 1, Math.floor((y + 0.5) * ry)) * img.width;
    const row = y * dw;
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(img.width - 1, Math.floor((x + 0.5) * rx));
      const si = (sy + sx) * 3;
      const di = (row + x) * 4;
      out.data[di] = img.data[si];
      out.data[di + 1] = img.data[si + 1];
      out.data[di + 2] = img.data[si + 2];
      out.data[di + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  const url = canvas.toDataURL("image/jpeg", 0.86);
  colorUrlCache.set(id, url);
  return url;
}

/** Downscaled JPEG data URL of the working image, for the faint on-canvas backdrop. */
export function grayImageUrl(id: string): string | null {
  const cached = urlCache.get(id);
  if (cached) return cached;
  const img = imageStore.get(id);
  if (!img || typeof document === "undefined") return null;
  const scale = Math.min(1, MAX_BACKDROP_DIM / Math.max(img.width, img.height));
  const dw = Math.max(2, Math.round(img.width * scale));
  const dh = Math.max(2, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = dw;
  canvas.height = dh;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const out = ctx.createImageData(dw, dh);
  const rx = img.width / dw;
  const ry = img.height / dh;
  for (let y = 0; y < dh; y++) {
    const sy = Math.min(img.height - 1, Math.floor((y + 0.5) * ry)) * img.width;
    const row = y * dw;
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(img.width - 1, Math.floor((x + 0.5) * rx));
      const v = img.data[sy + sx];
      const di = (row + x) * 4;
      out.data[di] = out.data[di + 1] = out.data[di + 2] = v;
      out.data[di + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  const url = canvas.toDataURL("image/jpeg", 0.82);
  urlCache.set(id, url);
  return url;
}

/* ---------- tracing (single-flight coalesced worker with main-thread fallback) ---------- */

type Pending =
  | { kind: "paths"; resolve: (p: Polyline[] | null) => void; reject: (e: Error) => void; key: string }
  | { kind: "layers"; resolve: (l: TraceLayer[] | null) => void; reject: (e: Error) => void; key: string };

type QueuedPathsJob = {
  imageId: string;
  settings: Partial<TraceSettings>;
  palette?: TracePalettePen[];
  resolve: (p: Polyline[] | null) => void;
  reject: (e: Error) => void;
};

let worker: Worker | null = null;
let workerFailed = false;
let nextId = 1;
const pending = new Map<number, Pending>();
const latestByKey = new Map<string, number>();
const inFlightPathsByKey = new Map<string, number>();
const queuedPathsByKey = new Map<string, QueuedPathsJob>();
const sentImages = new Set<string>();
const sentColorImages = new Set<string>();

function ensureImageSent(w: Worker, imageId: string, img: GrayImage) {
  if (!sentImages.has(imageId)) {
    w.postMessage({ type: "image", imageId, image: img });
    sentImages.add(imageId);
  }
  const color = colorImageStore.get(imageId);
  if (color && !sentColorImages.has(imageId)) {
    w.postMessage({ type: "colorImage", imageId, image: color });
    sentColorImages.add(imageId);
  }
}

function dispatchQueuedPaths(key: string) {
  const nextJob = queuedPathsByKey.get(key);
  if (!nextJob) {
    inFlightPathsByKey.delete(key);
    return;
  }
  queuedPathsByKey.delete(key);
  const img = imageStore.get(nextJob.imageId);
  if (!img) {
    inFlightPathsByKey.delete(key);
    nextJob.resolve(null);
    return;
  }
  const w = getWorker();
  const id = nextId++;
  latestByKey.set(key, id);
  if (!w) {
    inFlightPathsByKey.delete(key);
    try {
      nextJob.resolve(
        tracePathsCore(img, nextJob.settings, {
          colorImage: colorImageStore.get(nextJob.imageId),
          palette: nextJob.palette,
        }),
      );
    } catch (err) {
      nextJob.reject(err instanceof Error ? err : new Error(String(err)));
    }
    return;
  }
  inFlightPathsByKey.set(key, id);
  ensureImageSent(w, nextJob.imageId, img);
  pending.set(id, {
    kind: "paths",
    resolve: nextJob.resolve,
    reject: nextJob.reject,
    key,
  });
  w.postMessage({
    type: "trace",
    id,
    imageId: nextJob.imageId,
    settings: nextJob.settings,
    palette: nextJob.palette,
  });
}

function getWorker(): Worker | null {
  if (workerFailed || typeof Worker === "undefined") return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL("./trace.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (
      e: MessageEvent<{ id: number; paths?: Polyline[]; layers?: TraceLayer[]; error?: string }>,
    ) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (p.kind === "paths") {
        const hasQueued = queuedPathsByKey.has(p.key);
        if (hasQueued || latestByKey.get(p.key) !== e.data.id) {
          p.resolve(null);
        } else if (e.data.error) {
          p.reject(new Error(tr(e.data.error)));
        } else {
          p.resolve(e.data.paths ?? []);
        }
        if (inFlightPathsByKey.get(p.key) === e.data.id) {
          dispatchQueuedPaths(p.key);
        }
      } else if (latestByKey.get(p.key) !== e.data.id) {
        p.resolve(null);
      } else if (e.data.error) {
        p.reject(new Error(tr(e.data.error)));
      } else {
        p.resolve(e.data.layers ?? []);
      }
    };
    worker.onerror = () => {
      workerFailed = true;
      worker = null;
      sentImages.clear();
      sentColorImages.clear();
      inFlightPathsByKey.clear();
      for (const [id, p] of pending) {
        pending.delete(id);
        p.reject(new Error(tr("Trace worker failed.")));
      }
      for (const [key, q] of queuedPathsByKey) {
        queuedPathsByKey.delete(key);
        const img = imageStore.get(q.imageId);
        if (!img) q.resolve(null);
        else {
          try {
            q.resolve(
              tracePathsCore(img, q.settings, {
                colorImage: colorImageStore.get(q.imageId),
                palette: q.palette,
              }),
            );
          } catch (err) {
            q.reject(err instanceof Error ? err : new Error(String(err)));
          }
        }
      }
    };
    return worker;
  } catch {
    workerFailed = true;
    return null;
  }
}

/** Synchronous trace on the calling thread. */
export function tracePaths(
  img: GrayImage,
  settings: Partial<TraceSettings>,
  extra?: { colorImage?: ColorImage; palette?: TracePalettePen[] },
): Polyline[] {
  return tracePathsCore(img, settings, extra);
}

/**
 * Trace in a background worker using single-flight coalescing per `key`.
 * While a trace is running, only the newest pending request is kept so dragging
 * sliders never builds up a multi-second FIFO backlog. Superseded calls resolve to null.
 */
export async function tracePathsAsync(
  key: string,
  imageId: string,
  settings: Partial<TraceSettings>,
  palette?: TracePalettePen[],
): Promise<Polyline[] | null> {
  const img = imageStore.get(imageId);
  if (!img) return null;
  const extra = { colorImage: colorImageStore.get(imageId), palette };
  const w = getWorker();
  if (!w) {
    const id = nextId++;
    latestByKey.set(key, id);
    await new Promise((r) => setTimeout(r, 0));
    return latestByKey.get(key) === id ? tracePathsCore(img, settings, extra) : null;
  }

  // If a trace for this key is already running, supersede any queued job and wait
  if (inFlightPathsByKey.has(key)) {
    const prevQueued = queuedPathsByKey.get(key);
    if (prevQueued) prevQueued.resolve(null);
    return new Promise<Polyline[] | null>((resolve, reject) => {
      queuedPathsByKey.set(key, { imageId, settings, palette, resolve, reject });
    });
  }

  const id = nextId++;
  latestByKey.set(key, id);
  inFlightPathsByKey.set(key, id);
  ensureImageSent(w, imageId, img);
  return new Promise<Polyline[] | null>((resolve, reject) => {
    pending.set(id, { kind: "paths", resolve, reject, key });
    w.postMessage({ type: "trace", id, imageId, settings, palette });
  }).catch((err: Error) => {
    if (workerFailed && latestByKey.get(key) === id) {
      return tracePathsCore(img, settings, extra);
    }
    throw err;
  });
}

/** Trace into separated semantic or color layers for multi-pen splitting. */
export async function traceLayersAsync(
  imageId: string,
  settings: Partial<TraceSettings>,
  palette?: TracePalettePen[],
): Promise<TraceLayer[] | null> {
  const img = imageStore.get(imageId);
  if (!img) return null;
  const extra = { colorImage: colorImageStore.get(imageId), palette };
  const key = `layers-${imageId}`;
  const w = getWorker();
  const id = nextId++;
  latestByKey.set(key, id);
  if (!w) {
    await new Promise((r) => setTimeout(r, 0));
    return latestByKey.get(key) === id ? traceLayeredCore(img, settings, extra) : null;
  }
  ensureImageSent(w, imageId, img);
  return new Promise<TraceLayer[] | null>((resolve, reject) => {
    pending.set(id, { kind: "layers", resolve, reject, key });
    w.postMessage({ type: "traceLayers", id, imageId, settings, palette });
  }).catch((err: Error) => {
    if (workerFailed && latestByKey.get(key) === id) {
      return traceLayeredCore(img, settings, extra);
    }
    throw err;
  });
}
