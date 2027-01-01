import { describe, expect, it } from "vitest";
import { EMPTY_DOCUMENT } from "@/lib/plotter/document";
import { DEFAULT_MACHINE } from "@/lib/plotter/machine-defaults";
import type { SvgLayer } from "@/lib/plotter/parse-svg";
import { parseHexRgb } from "@/lib/plotter/color-separation";
import { EDITOR_BED_HEX, canvasPreviewStroke } from "@/lib/plotter/preview-stroke";
import {
  MAX_SVG_IMPORT_PENS,
  appendSplitSvgObjects,
  createSingleLayerSvgObject,
  prepareSplitSvgObjects,
} from "@/lib/plotter/svg-import";
import type { PlotDocument } from "@/lib/plotter/types";

const sampleLayers: SvgLayer[] = [
  {
    name: "Red",
    color: "#ff0000",
    paths: [
      [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
      ],
    ],
  },
  {
    name: "Blue",
    color: "#0000ff",
    paths: [
      [
        { x: 0, y: 20 },
        { x: 40, y: 20 },
      ],
      [
        { x: 40, y: 20 },
        { x: 40, y: 40 },
      ],
    ],
  },
];

describe("svg-import helpers", () => {
  it("merges all layers into one single SVG object without splitting", () => {
    const obj = createSingleLayerSvgObject("poster", sampleLayers, DEFAULT_MACHINE);
    expect(obj.name).toBe("poster");
    expect(obj.source).toEqual({ type: "svg" });
    expect(obj.rawPaths).toHaveLength(3);
    expect(obj.penId).toBeUndefined();
  });

  it("splits layers into aligned objects and assigns separate pens", () => {
    const { objects, layers } = prepareSplitSvgObjects("poster", sampleLayers, DEFAULT_MACHINE);
    expect(objects).toHaveLength(2);
    expect(objects[0].name).toBe("poster — Red");
    expect(objects[1].name).toBe("poster — Blue");

    const next = appendSplitSvgObjects(EMPTY_DOCUMENT, objects, layers);
    expect(next.objects).toHaveLength(2);
    expect(next.pens).toHaveLength(2);
    expect(next.pens?.[0].color).toBe("#ff0000");
    expect(next.pens?.[1].color).toBe("#0000ff");
    expect(next.objects[0].penId).toBe(next.pens?.[0].id);
    expect(next.objects[1].penId).toBe(next.pens?.[1].id);
  });

  it("reuses existing matching pen colors and preserves prior objects", () => {
    const existing: PlotDocument = {
      name: "Work",
      objects: [
        createSingleLayerSvgObject("base", [sampleLayers[0]], DEFAULT_MACHINE),
      ],
      pens: [
        { id: "p-red", name: "Red pen", color: "#ff0000" },
        { id: "p-green", name: "Green pen", color: "#00ff00" },
      ],
    };

    const { objects, layers } = prepareSplitSvgObjects("overlay", sampleLayers, DEFAULT_MACHINE);
    const next = appendSplitSvgObjects(existing, objects, layers);

    expect(next.objects).toHaveLength(3);
    expect(next.objects[1].penId).toBe("p-red");
    expect(next.pens).toHaveLength(3);
    expect(next.objects[2].penId).toBe(next.pens?.[2].id);
    expect(next.pens?.[2].color).toBe("#0000ff");
  });

  it("caps auto-created pens at MAX_SVG_IMPORT_PENS and reuses pens for extra layers", () => {
    const manyLayers: SvgLayer[] = Array.from({ length: MAX_SVG_IMPORT_PENS + 2 }, (_, idx) => ({
      name: `Layer ${idx + 1}`,
      color: `#${String(idx + 1).padStart(2, "0")}55aa`,
      paths: [
        [
          { x: idx * 5, y: 0 },
          { x: idx * 5 + 4, y: 10 },
        ],
      ],
    }));

    const { objects, layers } = prepareSplitSvgObjects("rainbow", manyLayers, DEFAULT_MACHINE);
    const next = appendSplitSvgObjects(EMPTY_DOCUMENT, objects, layers);

    expect(next.objects).toHaveLength(MAX_SVG_IMPORT_PENS + 2);
    expect(next.pens).toHaveLength(MAX_SVG_IMPORT_PENS);
    expect(next.objects[MAX_SVG_IMPORT_PENS].penId).toBe(next.pens?.[0].id);
  });

  it("is deterministic across repeated calls with the same inputs", () => {
    const { objects, layers } = prepareSplitSvgObjects("poster", sampleLayers, DEFAULT_MACHINE);
    const first = appendSplitSvgObjects(EMPTY_DOCUMENT, objects, layers);
    const second = appendSplitSvgObjects(EMPTY_DOCUMENT, objects, layers);
    expect(second).toEqual(first);
  });

  it("keeps later Pen 1 drawings preview-visible after a dark SVG split", () => {
    const darkLayers: SvgLayer[] = [
      {
        name: "Ink",
        color: "#111111",
        paths: [
          [
            { x: 0, y: 0 },
            { x: 30, y: 0 },
          ],
        ],
      },
    ];
    const { objects, layers } = prepareSplitSvgObjects(
      "dark-logo",
      darkLayers,
      DEFAULT_MACHINE,
    );
    const next = appendSplitSvgObjects(EMPTY_DOCUMENT, objects, layers);
    const pen1 = next.pens?.[0];
    expect(pen1?.color.toLowerCase()).toBe("#111111");

    const preview = canvasPreviewStroke(pen1!.color, EDITOR_BED_HEX);
    const [r, g, b] = parseHexRgb(preview);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    expect(lum).toBeGreaterThan(0.55);
  });
});

