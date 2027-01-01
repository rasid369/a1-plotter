import { describe, expect, it } from "vitest";
import { DEFAULT_MACHINE } from "../defaults";
import { createShapeObject, EMPTY_DOCUMENT } from "../document";
import { DEFAULT_PAPER } from "../paper";
import { makeThumbnail } from "../project-library";
import type { PlotDocument } from "../types";

describe("Project Library Visual Thumbnails", () => {
  it("renders paper sheet color, multi-pen strokes, and dashed cut layers in thumbnail SVG", () => {
    const drawObj = {
      ...createShapeObject("rect", { x: 128, y: 128 }, 40, 40),
      penId: "pen-red",
    };
    const cutObj = {
      ...createShapeObject("ellipse", { x: 128, y: 128 }, 50, 50),
      role: "cut" as const,
      penId: "pen-red",
    };
    const doc: PlotDocument = {
      ...EMPTY_DOCUMENT,
      name: "Gallery test",
      paper: { ...DEFAULT_PAPER, preset: "a5", color: "#f5ecd7" },
      pens: [{ id: "pen-red", name: "Red", color: "#ef4444", tipSize: 0.7 }],
      objects: [drawObj, cutObj],
    };

    const url = makeThumbnail(doc, DEFAULT_MACHINE);
    expect(url.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
    const svg = decodeURIComponent(url.slice("data:image/svg+xml;charset=utf-8,".length));
    expect(svg).toContain('fill="#f5ecd7"');
    expect(svg).toContain('stroke="#ef4444"');
    expect(svg).toContain('stroke="#f97316"');
    expect(svg).toContain('stroke-dasharray="4 3"');
  });

  it("maps low-contrast light pen color on white paper to crisp dark ink in thumbnail", () => {
    const obj = createShapeObject("rect", { x: 128, y: 128 }, 30, 30);
    const doc: PlotDocument = {
      ...EMPTY_DOCUMENT,
      paper: { ...DEFAULT_PAPER, color: "#ffffff" },
      objects: [obj],
    };
    const url = makeThumbnail(doc, DEFAULT_MACHINE);
    const svg = decodeURIComponent(url.slice("data:image/svg+xml;charset=utf-8,".length));
    expect(svg).toContain('stroke="#1e293b"');
  });

  it("maps near-black pen color on the dark bed to a light preview stroke", () => {
    const obj = {
      ...createShapeObject("rect", { x: 128, y: 128 }, 30, 30),
      penId: "pen-black",
    };
    const doc: PlotDocument = {
      ...EMPTY_DOCUMENT,
      pens: [{ id: "pen-black", name: "Black", color: "#111111" }],
      objects: [obj],
    };
    const url = makeThumbnail(doc, DEFAULT_MACHINE);
    const svg = decodeURIComponent(url.slice("data:image/svg+xml;charset=utf-8,".length));
    expect(svg).toContain('stroke="#d6e0e5"');
    expect(svg).not.toContain('stroke="#111111"');
  });
});
