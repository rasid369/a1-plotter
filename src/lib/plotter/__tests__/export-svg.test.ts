// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { generatePlotterSvg } from "../export-svg";
import { DEFAULT_MACHINE } from "../machine-defaults";
import { parseSvgLayers } from "../parse-svg";
import type { Pen, Polyline } from "../types";

const pen1: Pen = { id: "p1", name: "Black", color: "#111111", tipSize: 0.4 };
const pen2: Pen = { id: "p2", name: "Red", color: "#d62828", tipSize: 0.7 };

describe("generatePlotterSvg", () => {
  it("exports multi-layer millimeter SVG with flipped Y and round-trips through parseSvgLayers", () => {
    const line1: Polyline = [
      { x: 10, y: 20 },
      { x: 80, y: 20 },
    ];
    const line2: Polyline = [
      { x: 30, y: 100 },
      { x: 60, y: 140 },
    ];
    const svg = generatePlotterSvg(
      [
        { pen: pen1, paths: [line1] },
        { pen: pen2, paths: [line2] },
      ],
      { machine: DEFAULT_MACHINE, title: "Test Plot" },
    );

    expect(svg).toContain(`width="256mm" height="256mm" viewBox="0 0 256 256"`);
    expect(svg).toContain(`inkscape:label="1 - Black"`);
    expect(svg).toContain(`inkscape:label="2 - Red"`);
    expect(svg).toContain(`stroke="#111111" stroke-width="0.4"`);
    expect(svg).toContain(`stroke="#d62828" stroke-width="0.7"`);

    const parsed = parseSvgLayers(svg);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].color).toBe("#111111");
    expect(parsed[1].color).toBe("#d62828");
    // Bed Y=20 flips to SVG Y = 256 - 20 = 236
    expect(parsed[0].paths[0][0]).toEqual({ x: 10, y: 236 });
    expect(parsed[1].paths[0][1]).toEqual({ x: 60, y: 116 });
  });

  it("merges multiple buckets of the same pen and includes an optional cut layer", () => {
    const svg = generatePlotterSvg(
      [
        { pen: pen1, paths: [[{ x: 1, y: 1 }, { x: 10, y: 1 }]] },
        { pen: pen1, paths: [[{ x: 1, y: 5 }, { x: 10, y: 5 }]] },
      ],
      {
        machine: DEFAULT_MACHINE,
        cutPaths: [[{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }, { x: 0, y: 0 }]],
      },
    );

    expect(svg.match(/inkscape:groupmode="layer"/g)).toHaveLength(2);
    expect(svg).toContain(`id="cut-layer"`);
    expect(svg).toContain(`stroke-dasharray="2 1"`);
  });
});
