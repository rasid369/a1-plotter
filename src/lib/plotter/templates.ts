import { tr } from "@/lib/i18n";
import {
  bedCenter,
  createCalibrationObject,
  createShapeObject,
  createTextObject,
  DEFAULT_TEXT_SOURCE,
} from "./document";
import { rawCenter } from "./transform";
import type { PlotDocument, PlotObject, PlotterMachineSettings, Point, TextSource } from "./types";

/**
 * Starter projects. Each one is built from the same primitives the editor offers
 * (text, shapes, calibration patterns), so it works with any bed size and needs no
 * bundled files. User-facing text goes through `tr()` with English source strings.
 */
export type TemplateDef = {
  id: string;
  /** English display name; translated when shown. */
  name: string;
  /** One-line English description; translated when shown. */
  description: string;
  build: (machine: PlotterMachineSettings) => PlotObject[];
};

function text(at: Point, value: string, size: number, extra: Partial<TextSource> = {}): PlotObject {
  return createTextObject(at, {
    ...DEFAULT_TEXT_SOURCE,
    text: value,
    size,
    align: "center",
    ...extra,
  });
}

/**
 * Text curved around `center`. Circle-layout paths are generated around the origin while the
 * object pivots on its own bounding box, so shift the pivot to keep the circle centered.
 */
function circleText(center: Point, value: string, size: number, extra: Partial<TextSource>): PlotObject {
  const obj = text(center, value, size, { layout: "circle", ...extra });
  const pivot = rawCenter(obj.rawPaths);
  return { ...obj, transform: { ...obj.transform, x: center.x + pivot.x, y: center.y + pivot.y } };
}

export const TEMPLATES: readonly TemplateDef[] = [
  {
    id: "hello",
    name: "Hello, plotter",
    description: "A big two-line greeting. The quickest way to see your first drawing.",
    build: (m) => [text(bedCenter(m), "Hello,\nplotter!", 24, { lineSpacing: 1.3 })],
  },
  {
    id: "name-badge",
    name: "Name badge",
    description: "A 90 x 60 mm badge with a double border. Replace NAME with your own.",
    build: (m) => {
      const c = bedCenter(m);
      return [
        createShapeObject("rect", c, 90, 60),
        createShapeObject("rect", c, 84, 54),
        text({ x: c.x, y: c.y + 15 }, "HELLO", 8),
        text({ x: c.x, y: c.y + 4 }, "my name is", 4.5),
        text({ x: c.x, y: c.y - 10 }, "NAME", 10),
        createShapeObject("line", { x: c.x, y: c.y - 20 }, 66, 1),
      ];
    },
  },
  {
    id: "greeting-card",
    name: "Greeting card",
    description: "A 120 x 80 mm card with a star and a short message.",
    build: (m) => {
      const c = bedCenter(m);
      return [
        createShapeObject("rect", c, 120, 80),
        createShapeObject("star", { x: c.x, y: c.y + 22 }, 22, 22),
        text({ x: c.x, y: c.y - 4 }, "Happy Birthday!", 8),
        text({ x: c.x, y: c.y - 20 }, "Drawn with a Bambu Lab A1", 4),
      ];
    },
  },
  {
    id: "concentric",
    name: "Twisting squares",
    description: "Twelve nested squares, each turned a little. Great for testing line quality.",
    build: (m) => {
      const c = bedCenter(m);
      return Array.from({ length: 12 }, (_, i) =>
        createShapeObject("rect", c, 110 - i * 8, 110 - i * 8, i * 7),
      );
    },
  },
  {
    id: "stamp",
    name: "Round stamp",
    description: "A circular badge with text curved along the ring.",
    build: (m) => {
      const c = bedCenter(m);
      return [
        createShapeObject("ellipse", c, 104, 104),
        createShapeObject("ellipse", c, 66, 66),
        text(c, "A1", 20),
        circleText(c, "PEN PLOTTER", 8, { radius: 38, startAngle: 0 }),
        circleText(c, "BAMBU LAB", 8, { radius: 46, startAngle: 0, inside: true }),
      ];
    },
  },
  {
    id: "spiral",
    name: "Spiral",
    description: "A single continuous spiral inside a circle. Plots quickly and looks great.",
    build: (m) => {
      const c = bedCenter(m);
      const spiral = createShapeObject("spiral", c, 110, 110);
      return [createShapeObject("ellipse", c, 120, 120), spiral];
    },
  },
  {
    id: "calibration-grid",
    name: "Calibration grid",
    description: "A 10 mm grid for checking scale and squareness before a real job.",
    build: (m) => [createCalibrationObject("grid", m)],
  },
];

export function getTemplate(id: string): TemplateDef | undefined {
  return TEMPLATES.find((t) => t.id === id);
}

/** A fresh document (new object ids every call) for the template. */
export function buildTemplateDocument(
  template: TemplateDef,
  machine: PlotterMachineSettings,
): PlotDocument {
  return { name: tr(template.name), objects: template.build(machine) };
}
