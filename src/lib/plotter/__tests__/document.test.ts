import { describe, expect, it } from "vitest";
import {
  convertGeneratorToPaths,
  createAlignedSvgObjects,
  createGeneratorObject,
  createImportObject,
  createNewProjectDocument,
  stateAfterClosingActiveProject,
} from "@/lib/plotter/document";
import { DEFAULT_MACHINE } from "@/lib/plotter/machine-defaults";
import { parseProject, serializeProject } from "@/lib/plotter/project";
import { placeObject } from "@/lib/plotter/transform";
import type { PlotDocument } from "@/lib/plotter/types";

describe("createNewProjectDocument", () => {
  it("clears objects and repeat while carrying over Machine tab settings as clones", () => {
    const current: PlotDocument = {
      name: "Existing poster",
      objects: [
        {
          id: "obj-1",
          name: "Box",
          source: { type: "shape", shape: "rect", count: 4 },
          rawPaths: [
            [
              { x: 0, y: 0 },
              { x: 80, y: 0 },
              { x: 80, y: 60 },
              { x: 0, y: 60 },
              { x: 0, y: 0 },
            ],
          ],
          transform: {
            x: 128,
            y: 128,
            scaleX: 100,
            scaleY: 100,
            rotationDeg: 0,
            flipX: false,
            flipY: false,
          },
          visible: true,
          locked: false,
        },
      ],
      paper: {
        preset: "a5",
        landscape: false,
        width: 148,
        height: 210,
        margin: 10,
        offsetX: 4,
        offsetY: -2,
        color: "#ffffff",
      },
      pens: [
        { id: "pen-black", name: "Black 0.5", color: "#111111", downZ: -0.4 },
        { id: "pen-red", name: "Red 0.3", color: "#dc2626", passes: 2 },
      ],
      hop: {
        enabled: true,
        threshold: 25,
        nearZ: 1.5,
        farZ: 4,
      },
      bedPhoto: {
        imageId: "bed-img-1",
        opacity: 0.65,
      },
      repeat: {
        count: 3,
        pause: true,
      },
    };

    const next = createNewProjectDocument(current, "Untitled project");

    expect(next.name).toBe("Untitled project");
    expect(next.objects).toEqual([]);
    expect(next.repeat).toBeUndefined();

    expect(next.paper).toEqual(current.paper);
    expect(next.paper).not.toBe(current.paper);

    expect(next.pens).toEqual(current.pens);
    expect(next.pens).not.toBe(current.pens);
    expect(next.pens?.[0]).not.toBe(current.pens?.[0]);

    expect(next.hop).toEqual(current.hop);
    expect(next.hop).not.toBe(current.hop);

    expect(next.bedPhoto).toEqual(current.bedPhoto);
    expect(next.bedPhoto).not.toBe(current.bedPhoto);
  });

  it("omits optional Machine tab fields when absent on the current project", () => {
    const next = createNewProjectDocument(
      { name: "Minimal", objects: [] },
      "Untitled project",
    );

    expect(next).toEqual({
      name: "Untitled project",
      objects: [],
    });
  });
});

describe("stateAfterClosingActiveProject", () => {
  it("keeps Machine tab settings and document Machine fields, like New Project", () => {
    const current: PlotDocument = {
      name: "Active poster",
      objects: [
        {
          id: "obj-1",
          name: "Box",
          source: { type: "shape", shape: "rect", count: 4 },
          rawPaths: [
            [
              { x: 0, y: 0 },
              { x: 20, y: 0 },
            ],
          ],
          transform: {
            x: 40,
            y: 40,
            scaleX: 100,
            scaleY: 100,
            rotationDeg: 0,
            flipX: false,
            flipY: false,
          },
          visible: true,
          locked: false,
        },
      ],
      paper: {
        preset: "a5",
        landscape: false,
        width: 148,
        height: 210,
        margin: 8,
        offsetX: 0,
        offsetY: 0,
        color: "#f4efe4",
      },
      pens: [{ id: "pen-1", name: "Pen 1", color: "#d6e0e5" }],
    };
    const machine = {
      ...DEFAULT_MACHINE,
      penDownZ: -1.4,
      nozzleDistance: 28,
      nozzleOffsetX: -3,
      drawSpeed: 42,
    };

    const next = stateAfterClosingActiveProject(
      current,
      machine,
      "Untitled project",
    );

    expect(next.doc.objects).toEqual([]);
    expect(next.doc.paper).toEqual(current.paper);
    expect(next.doc.pens).toEqual(current.pens);
    expect(next.machine).toBe(machine);
    expect(next.machine.penDownZ).toBe(-1.4);
    expect(next.machine.drawSpeed).toBe(42);
    expect(next.machine).not.toEqual(DEFAULT_MACHINE);
  });
});


describe("parametric generator objects", () => {
  const samplePaths = [
    [
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 40, y: 20 },
      { x: 0, y: 20 },
      { x: 0, y: 0 },
    ],
  ];

  it("creates a live generator object with optional cut role and converts cleanly to paths", () => {
    const obj = createGeneratorObject(
      "Cut Shapes",
      "cut-shapes",
      { shape: "rounded", width: 80, height: 50 },
      80,
      samplePaths,
      { role: "cut" },
    );
    expect(obj.source.type).toBe("generator");
    expect(obj.role).toBe("cut");
    if (obj.source.type === "generator") {
      expect(obj.source.toolId).toBe("cut-shapes");
      expect(obj.source.params.shape).toBe("rounded");
    }

    const frozen = convertGeneratorToPaths(obj);
    expect(frozen.source.type).toBe("freehand");
    expect(frozen.role).toBe("cut");
    expect(frozen.rawPaths).toEqual(obj.rawPaths);
  });

  it("preserves doc.cut export settings across serializeProject / parseProject", () => {
    const doc: PlotDocument = {
      name: "Tag sheet",
      objects: [],
      cut: { includeInMain: true, downZ: -2.5, speed: 600, passes: 2 },
    };
    const parsed = parseProject(serializeProject(doc, DEFAULT_MACHINE));
    expect(parsed.doc.cut).toEqual(doc.cut);
  });
});

describe("createAlignedSvgObjects", () => {
  it("keeps split SVG layers registered identically to a single combined import", () => {
    const left = [[{ x: 0, y: 0 }, { x: 20, y: 10 }]];
    const right = [[{ x: 80, y: 30 }, { x: 100, y: 40 }]];
    const combined = createImportObject("art", "svg", [...left, ...right], DEFAULT_MACHINE);
    const split = createAlignedSvgObjects(
      "art",
      [
        { name: "Red", paths: left, penId: "pen-red" },
        { name: "Blue", paths: right, penId: "pen-blue" },
      ],
      DEFAULT_MACHINE,
    );

    expect(split).toHaveLength(2);
    expect(split[0].penId).toBe("pen-red");
    expect(split[1].penId).toBe("pen-blue");
    const combinedPlaced = placeObject(combined);
    const splitPlaced = [...placeObject(split[0]), ...placeObject(split[1])];
    expect(splitPlaced).toEqual(combinedPlaced);
  });
});
