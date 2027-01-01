import { ALIGN_BED_SIZE } from "./bed-alignment";
import type { BedCalibration } from "./bed-calibration";
import { parseHexRgb } from "./color-separation";
import { tipOf, type PenGroup } from "./pens";
import { relayOrigin } from "./photo-relay";

export const MAX_AR_BYTES = 2 * 1024 * 1024;
/** Power-of-two sizes let the phone build mipmaps. */
const AR_SIZES = [2048, 1024, 512];
/** Keeps hairlines readable once the image is shrunk on a phone screen. */
const MIN_STROKE_MM = 0.8;
const HALO_MM = 1;

function luminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/** Same rule as the editor's ink preview: near-white pens show as dark ink on light paper. */
export function arInkColor(color: string, paper: string): string {
  return luminance(paper) > 0.55 && luminance(color) > 0.78 ? "#1e293b" : color;
}

/** Carries the object thickness in the URL fragment, which never reaches the relay. */
export function arViewUrl(viewUrl: string, height: number): string {
  if (!(height > 0)) return viewUrl;
  return `${viewUrl}${viewUrl.includes("#") ? "&" : "#"}h=${height}`;
}

export type ArSession = { id: string; viewUrl: string; expiresAt: number };
export type ArErrorKind = "unreachable" | "unsupported" | "busy" | "render";

export class ArError extends Error {
  constructor(readonly kind: ArErrorKind) {
    super(`AR preview failed: ${kind}`);
    this.name = "ArError";
  }
}

export type CanvasMatrix = [number, number, number, number, number, number];

/**
 * Maps canvas millimetres (Y up) to pixels of a top-down image of the detected bed.
 * Calibration moves the photo on the canvas, so the design moves the opposite way here.
 */
export function arTransform(c: BedCalibration, size: number): CanvasMatrix {
  const k = size / ALIGN_BED_SIZE;
  const centre = ALIGN_BED_SIZE / 2;
  const a = (-c.rotation * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const dx = -c.x - centre;
  const dy = -c.y - centre;
  const ox = centre + dx * cos - dy * sin;
  const oy = centre + dx * sin + dy * cos;
  return [k * cos, -k * sin, -k * sin, -k * cos, k * ox, size - k * oy];
}

type DrawContext = Pick<
  CanvasRenderingContext2D,
  "setTransform" | "beginPath" | "moveTo" | "lineTo" | "stroke" | "strokeStyle" | "lineWidth" | "lineCap" | "lineJoin"
>;

export function drawArDesign(
  ctx: DrawContext,
  groups: readonly PenGroup[],
  c: BedCalibration,
  size: number,
  paper = "#ffffff",
) {
  ctx.setTransform(...arTransform(c, size));
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const seen = new Set<PenGroup["paths"]>();
  // Repeated passes reuse the same paths.
  const layers = groups
    .filter(({ paths }) => !seen.has(paths) && seen.add(paths))
    .map(({ pen, paths }) => ({
      paths,
      color: arInkColor(pen.color, paper),
      width: Math.max(MIN_STROKE_MM, tipOf(pen)),
    }));
  const trace = (paths: PenGroup["paths"]) => {
    ctx.beginPath();
    for (const path of paths) {
      if (path.length < 2) continue;
      ctx.moveTo(path[0].x, path[0].y);
      for (let i = 1; i < path.length; i++) ctx.lineTo(path[i].x, path[i].y);
    }
    ctx.stroke();
  };
  // A contrasting outline under all ink keeps strokes visible on light and dark surfaces.
  for (const { paths, color, width } of layers) {
    ctx.strokeStyle = luminance(color) > 0.55 ? "rgba(15, 23, 42, 0.8)" : "rgba(255, 255, 255, 0.8)";
    ctx.lineWidth = width + HALO_MM;
    trace(paths);
  }
  for (const { paths, color, width } of layers) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    trace(paths);
  }
}

type Encode = (size: number) => Promise<Blob | null>;

/** Renders at the largest size that fits the relay limit. */
export async function encodeWithinLimit(encode: Encode, limit = MAX_AR_BYTES): Promise<Blob> {
  for (const size of AR_SIZES) {
    const blob = await encode(size);
    if (!blob) break;
    if (blob.size <= limit) return blob;
  }
  throw new ArError("render");
}

export function renderArPng(groups: readonly PenGroup[], c: BedCalibration, paper?: string): Promise<Blob> {
  return encodeWithinLimit((size) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return Promise.resolve(null);
    drawArDesign(ctx, groups, c, size, paper);
    return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  });
}

/** Always uses the hosted relay: the phone camera needs HTTPS. */
export async function sendArDesign(png: Blob, signal?: AbortSignal): Promise<ArSession> {
  let res: Response;
  try {
    res = await fetch(`${relayOrigin()}/v1/ar`, {
      method: "POST",
      headers: { "Content-Type": "image/png" },
      body: png,
      signal,
    });
  } catch {
    throw new ArError("unreachable");
  }
  if (res.status === 404 || res.status === 405) throw new ArError("unsupported");
  if (res.status === 429 || res.status === 503) throw new ArError("busy");
  if (res.status === 413 || res.status === 415) throw new ArError("render");
  if (!res.ok) throw new ArError("unreachable");
  const data = (await res.json().catch(() => null)) as Partial<ArSession> | null;
  if (!data?.id || typeof data.viewUrl !== "string" || typeof data.expiresAt !== "number") {
    throw new ArError("unsupported");
  }
  return { id: data.id, viewUrl: data.viewUrl, expiresAt: data.expiresAt };
}
