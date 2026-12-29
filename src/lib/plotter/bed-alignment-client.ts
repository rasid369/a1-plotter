import {
  BED_MARKERS,
  detectBedAlignment,
  scaleBedAlignment,
  type BedAlignment,
} from "./bed-alignment";
import { BED_PHOTO_MAX_DIM, loadColorImage } from "./bed-photo";
import type { RgbaImage } from "./homography";

const RETRY_MAX_DIM = 2600;

function inWorker(img: RgbaImage): Promise<BedAlignment | null> {
  if (typeof Worker === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL("./bed-alignment.worker.ts", import.meta.url), { type: "module" });
    } catch {
      resolve(null);
      return;
    }
    const done = (result: BedAlignment | null) => {
      worker.terminate();
      resolve(result);
    };
    worker.onmessage = (e: MessageEvent<{ result?: BedAlignment }>) => done(e.data.result ?? null);
    worker.onerror = (e) => {
      e.preventDefault();
      done(null);
    };
    try {
      worker.postMessage(img);
    } catch {
      done(null);
    }
  });
}

async function detect(img: RgbaImage): Promise<BedAlignment> {
  const result = await inWorker(img);
  if (result) return result;
  await new Promise((r) => setTimeout(r, 0));
  return detectBedAlignment(img);
}

/** Detects the bed corners in `src`, retrying on a larger decode of `file` when markers are missing. */
export async function findBedAlignment(file: Blob, src: RgbaImage): Promise<BedAlignment> {
  const first = await detect(src);
  if (first.quad && first.markers.length === BED_MARKERS.length) return first;
  if (first.markers.length === 0) return first;
  if (first.failure === "cropped" || Math.max(src.width, src.height) < BED_PHOTO_MAX_DIM) return first;
  try {
    const large = await loadColorImage(file, RETRY_MAX_DIM);
    if (large.width <= src.width) return first;
    const second = scaleBedAlignment(await detect(large), src.width / large.width, src.height / large.height);
    if (first.quad) return second.quad && second.markers.length > first.markers.length ? second : first;
    return second.quad || second.markers.length > first.markers.length ? second : first;
  } catch {
    return first;
  }
}
