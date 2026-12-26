import { tr } from "@/lib/i18n";

/** File picker filter for every photo upload in the editor. */
export const IMAGE_FILE_ACCEPT =
  ".png,.jpg,.jpeg,.webp,.gif,.bmp,.heic,.heif,image/png,image/jpeg,image/webp,image/gif,image/bmp,image/heic,image/heif";

const RASTER_EXT = /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i;
const HEIC_EXT = /\.(heic|heif)$/i;
const HEIC_BRANDS = new Set([
  "heic",
  "heix",
  "hevc",
  "hevx",
  "heim",
  "heis",
  "hevm",
  "hevs",
  "mif1",
  "msf1",
  "miaf",
]);

function fileName(file: Blob): string {
  return file instanceof File ? file.name : "";
}

/** True when the file is a raster photo the editor can decode, including HEIC. */
export function isSupportedRasterImage(file: File): boolean {
  if (RASTER_EXT.test(file.name)) return true;
  return file.type.startsWith("image/");
}

/** True when the bytes, name, or MIME type indicate a HEIC/HEIF photo. */
export async function looksLikeHeic(file: Blob): Promise<boolean> {
  const name = fileName(file);
  if (HEIC_EXT.test(name)) return true;
  const type = file.type.toLowerCase();
  if (type.includes("heic") || type.includes("heif")) return true;
  const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (header.length < 12) return false;
  const tag = String.fromCharCode(header[4], header[5], header[6], header[7]);
  if (tag !== "ftyp") return false;
  const brand = String.fromCharCode(header[8], header[9], header[10], header[11]).toLowerCase();
  return HEIC_BRANDS.has(brand);
}

async function canDecodeNatively(file: Blob): Promise<boolean> {
  if (typeof createImageBitmap !== "function") return false;
  try {
    const bitmap = await createImageBitmap(file);
    bitmap.close();
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns a blob the browser can draw. HEIC/HEIF is converted to JPEG when the
 * browser cannot decode it, which is the usual case on Windows.
 */
export async function rasterImageBlob(file: Blob): Promise<Blob> {
  if (!(await looksLikeHeic(file))) return file;
  if (await canDecodeNatively(file)) return file;
  try {
    const { heicTo } = await import("heic-to");
    return await heicTo({ blob: file, type: "image/jpeg", quality: 0.92 });
  } catch {
    throw new Error(tr("The photo could not be read."));
  }
}
