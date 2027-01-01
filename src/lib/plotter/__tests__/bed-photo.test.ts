import { describe, expect, it } from "vitest";
import { DEFAULT_BED_PHOTO_OPACITY, clampBedPhotoOpacity } from "../bed-photo";
import { DEFAULT_MACHINE } from "../machine-defaults";
import { parseProject, serializeProject } from "../project";

describe("clampBedPhotoOpacity", () => {
  it("keeps a value inside 0 to 1", () => {
    expect(clampBedPhotoOpacity(0.45)).toBe(0.45);
  });

  it("clamps values outside 0 to 1 and falls back when the value is not a number", () => {
    expect(clampBedPhotoOpacity(-1)).toBe(0);
    expect(clampBedPhotoOpacity(2)).toBe(1);
    expect(clampBedPhotoOpacity(Number.NaN)).toBe(DEFAULT_BED_PHOTO_OPACITY);
  });
});

describe("saving the bed photo overlay", () => {
  const base = { name: "t", objects: [] };

  it("round-trips image id and opacity", () => {
    const text = serializeProject(
      { ...base, bedPhoto: { imageId: "bed1", opacity: 0.3 } },
      DEFAULT_MACHINE,
    );
    expect(parseProject(text).doc.bedPhoto).toEqual({ imageId: "bed1", opacity: 0.3 });
  });

  it("keeps a valid alignment camera and drops a broken one", () => {
    const text = serializeProject(
      { ...base, bedPhoto: { imageId: "bed1", opacity: 0.3, camera: { x: 40, y: -80, z: 420 } } },
      DEFAULT_MACHINE,
    );
    expect(parseProject(text).doc.bedPhoto).toEqual({
      imageId: "bed1",
      opacity: 0.3,
      camera: { x: 40, y: -80, z: 420 },
    });
    const broken = JSON.stringify({
      version: 1,
      app: "a1-plotter",
      doc: { name: "t", objects: [], bedPhoto: { imageId: "bed1", opacity: 0.3, camera: { x: 1, y: 2, z: 0 } } },
      machine: DEFAULT_MACHINE,
    });
    expect(parseProject(broken).doc.bedPhoto).toEqual({ imageId: "bed1", opacity: 0.3 });
  });

  it("drops a missing or invalid overlay and clamps opacity", () => {
    expect(parseProject(serializeProject(base, DEFAULT_MACHINE)).doc.bedPhoto).toBeUndefined();
    const wild = JSON.stringify({
      version: 1,
      app: "a1-plotter",
      doc: { name: "t", objects: [], bedPhoto: { imageId: "bed1", opacity: 4 } },
      machine: DEFAULT_MACHINE,
    });
    expect(parseProject(wild).doc.bedPhoto).toEqual({ imageId: "bed1", opacity: 1 });
    const broken = JSON.stringify({
      version: 1,
      app: "a1-plotter",
      doc: { name: "t", objects: [], bedPhoto: { opacity: 0.2 } },
      machine: DEFAULT_MACHINE,
    });
    expect(parseProject(broken).doc.bedPhoto).toBeUndefined();
  });
});
