import { describe, expect, it } from "vitest";
import {
  applyHomography,
  homographyFromQuads,
  isDegenerateQuad,
  warpQuadToRect,
  type Quad,
  type RgbaImage,
} from "../homography";

const unitSquare: Quad = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
];

function solid(width: number, height: number, rgba: [number, number, number, number]): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = rgba[0];
    data[i * 4 + 1] = rgba[1];
    data[i * 4 + 2] = rgba[2];
    data[i * 4 + 3] = rgba[3];
  }
  return { width, height, data };
}

function pixel(img: RgbaImage, x: number, y: number): [number, number, number, number] {
  const i = (y * img.width + x) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
}

describe("isDegenerateQuad", () => {
  it("rejects four nearly collinear points", () => {
    expect(
      isDegenerateQuad([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 20, y: 0 },
        { x: 30, y: 0.01 },
      ]),
    ).toBe(true);
  });

  it("accepts a normal perspective quad", () => {
    expect(
      isDegenerateQuad([
        { x: 12, y: 80 },
        { x: 90, y: 70 },
        { x: 100, y: 10 },
        { x: 8, y: 18 },
      ]),
    ).toBe(false);
  });
});

describe("homographyFromQuads", () => {
  it("maps each source corner onto the matching destination corner", () => {
    const src: Quad = [
      { x: 12, y: 80 },
      { x: 90, y: 70 },
      { x: 100, y: 10 },
      { x: 8, y: 18 },
    ];
    const dst: Quad = [
      { x: 0, y: 100 },
      { x: 100, y: 100 },
      { x: 100, y: 0 },
      { x: 0, y: 0 },
    ];
    const h = homographyFromQuads(src, dst);
    expect(h).not.toBeNull();
    for (let i = 0; i < 4; i++) {
      const p = applyHomography(h!, src[i]);
      expect(p).not.toBeNull();
      expect(p!.x).toBeCloseTo(dst[i].x, 5);
      expect(p!.y).toBeCloseTo(dst[i].y, 5);
    }
  });

  it("returns null for a degenerate source quad", () => {
    expect(
      homographyFromQuads(
        [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 2, y: 0 },
          { x: 3, y: 0 },
        ],
        unitSquare,
      ),
    ).toBeNull();
  });
});

describe("warpQuadToRect", () => {
  it("keeps corner colours when a tilted quad is flattened to a rectangle", () => {
    const src = solid(40, 40, [0, 0, 0, 255]);
    const paint = (x: number, y: number, rgba: [number, number, number, number]) => {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= src.width || yy >= src.height) continue;
          const i = (yy * src.width + xx) * 4;
          src.data[i] = rgba[0];
          src.data[i + 1] = rgba[1];
          src.data[i + 2] = rgba[2];
          src.data[i + 3] = rgba[3];
        }
      }
    };
    // Front-left, front-right, back-right, back-left of a skewed bed photo.
    const quad: Quad = [
      { x: 6, y: 32 },
      { x: 34, y: 30 },
      { x: 36, y: 6 },
      { x: 4, y: 8 },
    ];
    paint(6, 32, [255, 0, 0, 255]);
    paint(34, 30, [0, 255, 0, 255]);
    paint(36, 6, [0, 0, 255, 255]);
    paint(4, 8, [255, 255, 0, 255]);

    const out = warpQuadToRect(src, quad, 20, 20);
    expect(out).not.toBeNull();
    expect(out!.width).toBe(20);
    expect(out!.height).toBe(20);
    // Destination image is Y-down: top is the back of the bed, bottom is the front.
    expect(pixel(out!, 0, 19)[0]).toBeGreaterThan(200);
    expect(pixel(out!, 19, 19)[1]).toBeGreaterThan(200);
    expect(pixel(out!, 19, 0)[2]).toBeGreaterThan(200);
    expect(pixel(out!, 0, 0)[0]).toBeGreaterThan(200);
    expect(pixel(out!, 0, 0)[1]).toBeGreaterThan(200);
  });

  it("returns null when the source quad is degenerate", () => {
    const src = solid(8, 8, [10, 20, 30, 255]);
    expect(
      warpQuadToRect(
        src,
        [
          { x: 0, y: 0 },
          { x: 2, y: 0 },
          { x: 4, y: 0 },
          { x: 6, y: 0 },
        ],
        8,
        8,
      ),
    ).toBeNull();
  });
});
