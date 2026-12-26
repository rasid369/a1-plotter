import { describe, expect, it } from "vitest";
import {
  IMAGE_FILE_ACCEPT,
  isSupportedRasterImage,
  looksLikeHeic,
  rasterImageBlob,
} from "../image-file";

function file(name: string, type: string, bytes: number[] = [0, 1, 2, 3]): File {
  return new File([new Uint8Array(bytes)], name, { type });
}

function heicHeader(brand: string): number[] {
  const chars = (s: string) => [...s].map((c) => c.charCodeAt(0));
  return [0, 0, 0, 24, ...chars("ftyp"), ...chars(brand), 0, 0, 0, 0];
}

describe("isSupportedRasterImage", () => {
  it("accepts HEIC and HEIF by extension even when the MIME type is empty", () => {
    expect(isSupportedRasterImage(file("bed.HEIC", ""))).toBe(true);
    expect(isSupportedRasterImage(file("photo.heif", ""))).toBe(true);
  });

  it("accepts HEIC by MIME type", () => {
    expect(isSupportedRasterImage(file("photo", "image/heic"))).toBe(true);
    expect(isSupportedRasterImage(file("photo", "image/heif"))).toBe(true);
  });

  it("still accepts the existing raster formats", () => {
    expect(isSupportedRasterImage(file("a.png", "image/png"))).toBe(true);
    expect(isSupportedRasterImage(file("a.jpg", "image/jpeg"))).toBe(true);
  });

  it("rejects non-image files", () => {
    expect(isSupportedRasterImage(file("notes.txt", "text/plain"))).toBe(false);
  });
});

describe("looksLikeHeic", () => {
  it("detects a HEIC brand in the file header", async () => {
    expect(await looksLikeHeic(file("photo.bin", "", heicHeader("heic")))).toBe(true);
    expect(await looksLikeHeic(file("photo.bin", "", heicHeader("mif1")))).toBe(true);
  });

  it("does not treat a JPEG header as HEIC", async () => {
    expect(await looksLikeHeic(file("photo.jpg", "image/jpeg", [0xff, 0xd8, 0xff, 0xe0]))).toBe(false);
  });
});

describe("IMAGE_FILE_ACCEPT", () => {
  it("lists HEIC and HEIF for the file picker", () => {
    expect(IMAGE_FILE_ACCEPT).toMatch(/\.heic/);
    expect(IMAGE_FILE_ACCEPT).toMatch(/\.heif/);
    expect(IMAGE_FILE_ACCEPT).toMatch(/image\/heic/);
  });
});

describe("rasterImageBlob", () => {
  it("returns a JPEG or PNG unchanged", async () => {
    const jpeg = file("photo.jpg", "image/jpeg", [0xff, 0xd8, 0xff, 0xe0]);
    expect(await rasterImageBlob(jpeg)).toBe(jpeg);
  });
});
