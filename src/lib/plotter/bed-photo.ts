import { tr } from "@/lib/i18n";
import type { CameraPosition } from "./bed-alignment";
import { warpQuadToRect, type Quad, type RgbaImage } from "./homography";
import { rasterImageBlob } from "./image-file";

export const DEFAULT_BED_PHOTO_OPACITY = 0.45;
export const BED_PHOTO_MAX_DIM = 1400;
export const BED_PHOTO_OUT_MAX = 1024;

export type BedPhotoSettings = {
  imageId: string;
  opacity: number;
  /** Camera used to align the photo, in canvas millimetres. */
  camera?: CameraPosition;
};

function parseCamera(v: unknown): CameraPosition | undefined {
  if (!v || typeof v !== "object") return undefined;
  const rec = v as { x?: unknown; y?: unknown; z?: unknown };
  if (
    typeof rec.x !== "number" ||
    typeof rec.y !== "number" ||
    typeof rec.z !== "number" ||
    !Number.isFinite(rec.x) ||
    !Number.isFinite(rec.y) ||
    !Number.isFinite(rec.z) ||
    rec.z <= 0
  ) {
    return undefined;
  }
  return { x: rec.x, y: rec.y, z: rec.z };
}

export function clampBedPhotoOpacity(v: number): number {
  if (!Number.isFinite(v)) return DEFAULT_BED_PHOTO_OPACITY;
  return Math.min(1, Math.max(0, v));
}

export function parseBedPhoto(v: unknown): BedPhotoSettings | undefined {
  if (!v || typeof v !== "object") return undefined;
  const rec = v as { imageId?: unknown; opacity?: unknown; camera?: unknown };
  if (typeof rec.imageId !== "string" || !rec.imageId) return undefined;
  const opacity =
    typeof rec.opacity === "number" ? clampBedPhotoOpacity(rec.opacity) : DEFAULT_BED_PHOTO_OPACITY;
  const camera = parseCamera(rec.camera);
  return camera ? { imageId: rec.imageId, opacity, camera } : { imageId: rec.imageId, opacity };
}

export function bedPhotoOutputSize(
  bedW: number,
  bedH: number,
  maxDim = BED_PHOTO_OUT_MAX,
): { w: number; h: number } {
  const scale = Math.min(1, maxDim / Math.max(bedW, bedH, 1));
  return {
    w: Math.max(2, Math.round(bedW * scale * 4)),
    h: Math.max(2, Math.round(bedH * scale * 4)),
  };
}

/* ---------- colour image store (memory + IndexedDB) ---------- */

const photoStore = new Map<string, RgbaImage>();
const listeners = new Set<() => void>();
let storeVersion = 0;

function bump() {
  storeVersion++;
  listeners.forEach((l) => l());
}

export function subscribeBedPhotos(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getBedPhotosVersion(): number {
  return storeVersion;
}

const DB_NAME = "a1plot-bed-photos";
const DB_STORE = "photos";

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(DB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

async function dbPut(id: string, img: RgbaImage) {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(DB_STORE, "readwrite");
    tx.objectStore(DB_STORE).put(
      { width: img.width, height: img.height, data: img.data },
      id,
    );
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
    tx.onabort = () => resolve();
  });
  db.close();
}

async function dbGet(id: string): Promise<RgbaImage | null> {
  const db = await openDb();
  if (!db) return null;
  const result = await new Promise<RgbaImage | null>((resolve) => {
    const req = db.transaction(DB_STORE, "readonly").objectStore(DB_STORE).get(id);
    req.onsuccess = () => {
      const v = req.result as { width: number; height: number; data: Uint8ClampedArray } | undefined;
      resolve(
        v
          ? { width: v.width, height: v.height, data: new Uint8ClampedArray(v.data) }
          : null,
      );
    };
    req.onerror = () => resolve(null);
  });
  db.close();
  return result;
}

export function storeBedPhoto(id: string, image: RgbaImage) {
  photoStore.set(id, image);
  urlCache.delete(id);
  void dbPut(id, image);
  bump();
}

export function getBedPhoto(id: string): RgbaImage | undefined {
  return photoStore.get(id);
}

const loading = new Set<string>();

export async function ensureBedPhoto(id: string): Promise<RgbaImage | undefined> {
  const cached = photoStore.get(id);
  if (cached) return cached;
  if (loading.has(id)) return undefined;
  loading.add(id);
  try {
    const img = await dbGet(id);
    if (img) {
      photoStore.set(id, img);
      bump();
      return img;
    }
  } finally {
    loading.delete(id);
  }
  return undefined;
}

export async function loadColorImage(file: Blob, maxDim = BED_PHOTO_MAX_DIM): Promise<RgbaImage> {
  if (typeof createImageBitmap !== "function") {
    throw new Error(tr("Canvas is not available in this browser."));
  }
  const bitmap = await createImageBitmap(await rasterImageBlob(file));
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(2, Math.round(bitmap.width * scale));
  const height = Math.max(2, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error(tr("Canvas is not available in this browser."));
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const rgba = ctx.getImageData(0, 0, width, height);
  return { width, height, data: new Uint8ClampedArray(rgba.data) };
}

const urlCache = new Map<string, string>();

export function bedPhotoUrl(id: string): string | null {
  const cached = urlCache.get(id);
  if (cached) return cached;
  const img = photoStore.get(id);
  if (!img || typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const pixels = new Uint8ClampedArray(img.data);
  ctx.putImageData(new ImageData(pixels, img.width, img.height), 0, 0);
  const url = canvas.toDataURL("image/jpeg", 0.86);
  urlCache.set(id, url);
  return url;
}

export function rectifyBedPhoto(
  src: RgbaImage,
  quad: Quad,
  bedW: number,
  bedH: number,
): RgbaImage | null {
  const size = bedPhotoOutputSize(bedW, bedH);
  return warpQuadToRect(src, quad, size.w, size.h);
}
