import { afterEach, describe, expect, it, vi } from "vitest";
import { arInkColor, arTransform, drawArDesign, encodeWithinLimit, sendArDesign, type CanvasMatrix } from "../ar-preview";
import { calibrateBedQuad, NO_CALIBRATION } from "../bed-calibration";
import { applyHomography, homographyFromQuads, type Quad } from "../homography";
import type { PenGroup } from "../pens";
import type { Point } from "../types";

const apply = (m: CanvasMatrix, p: Point): Point => ({
  x: m[0] * p.x + m[2] * p.y + m[4],
  y: m[1] * p.x + m[3] * p.y + m[5],
});

const BED: Quad = [
  { x: 0, y: 0 },
  { x: 256, y: 0 },
  { x: 256, y: 256 },
  { x: 0, y: 256 },
];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("arTransform", () => {
  it("maps the bed top-down with the back at the top", () => {
    const m = arTransform(NO_CALIBRATION, 1024);
    expect(apply(m, { x: 0, y: 0 })).toEqual({ x: 0, y: 1024 });
    expect(apply(m, { x: 256, y: 256 })).toEqual({ x: 1024, y: 0 });
  });

  it("matches the calibrated bed photo", () => {
    const c = { x: 4, y: -3, rotation: 2.5 };
    const detected: Quad = [
      { x: 100, y: 700 },
      { x: 800, y: 650 },
      { x: 700, y: 150 },
      { x: 200, y: 180 },
    ];
    const viaPhoto = homographyFromQuads(BED, calibrateBedQuad(detected, c))!;
    const viaOverlay = homographyFromQuads(
      [
        { x: 0, y: 1024 },
        { x: 1024, y: 1024 },
        { x: 1024, y: 0 },
        { x: 0, y: 0 },
      ],
      detected,
    )!;
    const m = arTransform(c, 1024);
    for (const p of [{ x: 30, y: 40 }, { x: 200, y: 220 }]) {
      const want = applyHomography(viaPhoto, p)!;
      const got = applyHomography(viaOverlay, apply(m, p))!;
      expect(got.x).toBeCloseTo(want.x, 4);
      expect(got.y).toBeCloseTo(want.y, 4);
    }
  });
});

describe("AR image", () => {
  it("shows near-white pens as dark ink on light paper only", () => {
    expect(arInkColor("#d6e0e5", "#ffffff")).toBe("#1e293b");
    expect(arInkColor("#d6e0e5", "#111111")).toBe("#d6e0e5");
    expect(arInkColor("#ff0000", "#ffffff")).toBe("#ff0000");
  });

  it("draws each pen with its colour and width, once per repeated pass", () => {
    const strokes: [unknown, number][] = [];
    const ctx = {
      strokeStyle: "" as string | CanvasGradient | CanvasPattern,
      lineWidth: 0,
      lineCap: "butt" as CanvasLineCap,
      lineJoin: "miter" as CanvasLineJoin,
      setTransform: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: () => void strokes.push([ctx.strokeStyle, ctx.lineWidth]),
    };
    const a: PenGroup = {
      pen: { id: "a", name: "A", color: "#ff0000", tipSize: 2 },
      paths: [[{ x: 1, y: 2 }, { x: 3, y: 4 }], [{ x: 9, y: 9 }]],
    };
    const b: PenGroup = { pen: { id: "b", name: "B", color: "#0000ff" }, paths: [[{ x: 5, y: 5 }, { x: 6, y: 6 }]] };
    drawArDesign(ctx, [a, a, b], NO_CALIBRATION, 512);
    expect(strokes).toHaveLength(4);
    expect(strokes[0][1]).toBeGreaterThan(2);
    expect(strokes.slice(2)).toEqual([
      ["#ff0000", 2],
      ["#0000ff", 0.8],
    ]);
    expect(ctx.moveTo).toHaveBeenCalledTimes(4);
    expect(ctx.setTransform).toHaveBeenCalledWith(...arTransform(NO_CALIBRATION, 512));
  });

  it("shrinks the image until it fits", async () => {
    const sizes: number[] = [];
    const blob = await encodeWithinLimit(async (s) => {
      sizes.push(s);
      return new Blob([new Uint8Array(s)]);
    }, 1500);
    expect(sizes).toEqual([2048, 1024]);
    expect(blob.size).toBe(1024);
    await expect(encodeWithinLimit(async () => null)).rejects.toMatchObject({ kind: "render" });
  });
});

describe("sendArDesign", () => {
  const png = new Blob(["x"], { type: "image/png" });
  const reply = (status: number, body: unknown = {}) =>
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));

  it("posts to the configured relay", async () => {
    vi.stubEnv("NEXT_PUBLIC_RELAY_ORIGIN", "https://relay.test/");
    const session = { id: "abc", viewUrl: "https://relay.test/ar/abc#t=x", expiresAt: 1 };
    reply(201, session);
    await expect(sendArDesign(png)).resolves.toEqual(session);
    expect(fetch).toHaveBeenCalledWith("https://relay.test/v1/ar", expect.objectContaining({ method: "POST" }));
  });

  it.each([
    [404, "unsupported"],
    [429, "busy"],
    [413, "render"],
    [500, "unreachable"],
    [200, "unsupported"],
  ])("maps status %i to %s", async (status, kind) => {
    reply(status);
    await expect(sendArDesign(png)).rejects.toMatchObject({ kind });
  });

  it("reports network failures", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
    await expect(sendArDesign(png)).rejects.toMatchObject({ kind: "unreachable" });
  });
});
