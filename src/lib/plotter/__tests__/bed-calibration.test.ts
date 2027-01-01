import { afterEach, describe, expect, it, vi } from "vitest";
import {
  calibrateBedPoint,
  calibrateBedQuad,
  expandBedQuad,
  loadBedCalibration,
  MAX_CALIBRATION_ROTATION,
  MAX_CALIBRATION_SHIFT,
  NO_CALIBRATION,
  parseBedCalibration,
  saveBedCalibration,
} from "../bed-calibration";
import type { Quad } from "../homography";

// One pixel per millimetre, image Y down.
const quad: Quad = [
  { x: 0, y: 256 },
  { x: 256, y: 256 },
  { x: 256, y: 0 },
  { x: 0, y: 0 },
];

afterEach(() => vi.unstubAllGlobals());

describe("bed calibration", () => {
  it("leaves the quad alone without correction", () => {
    expect(calibrateBedQuad(quad, NO_CALIBRATION)).toBe(quad);
  });

  it("moves the photo right and back for positive shifts", () => {
    const out = calibrateBedQuad(quad, { x: 2, y: 3, rotation: 0 });
    expect(out[0].x).toBeCloseTo(-2, 6);
    expect(out[0].y).toBeCloseTo(259, 6);
  });

  it("moves a bed point with the same calibration as the photo", () => {
    const shifted = calibrateBedPoint({ x: 40, y: 50 }, { x: 2, y: 3, rotation: 0 });
    expect(shifted).toEqual({ x: 42, y: 53 });
    const turned = calibrateBedPoint({ x: 128, y: 128 }, { x: 0, y: 0, rotation: 2 });
    expect(turned.x).toBeCloseTo(128, 6);
    expect(turned.y).toBeCloseTo(128, 6);
  });

  it("turns the photo counter-clockwise around the centre", () => {
    const out = calibrateBedQuad(quad, { x: 0, y: 0, rotation: 2 });
    // The sampled frame turns the other way: the back-right sample moves down.
    expect(out[2].y).toBeGreaterThan(0);
    expect((out[0].x + out[2].x) / 2).toBeCloseTo(128, 6);
    expect((out[0].y + out[2].y) / 2).toBeCloseTo(128, 6);
  });

  it("expands the quad by a margin", () => {
    const out = expandBedQuad(quad, 10);
    expect(out[0].x).toBeCloseTo(-10, 6);
    expect(out[2].y).toBeCloseTo(-10, 6);
  });

  it("clamps and sanitizes values", () => {
    expect(parseBedCalibration({ x: 99, y: "1", rotation: -50 })).toEqual({
      x: MAX_CALIBRATION_SHIFT,
      y: 0,
      rotation: -MAX_CALIBRATION_ROTATION,
    });
    expect(parseBedCalibration(null)).toEqual(NO_CALIBRATION);
  });

  it("persists in local storage", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    saveBedCalibration({ x: 1.5, y: -0.4, rotation: 0.25 });
    expect(loadBedCalibration()).toEqual({ x: 1.5, y: -0.4, rotation: 0.25 });
    saveBedCalibration(NO_CALIBRATION);
    expect(store.size).toBe(0);
    expect(loadBedCalibration()).toEqual(NO_CALIBRATION);
  });
});
