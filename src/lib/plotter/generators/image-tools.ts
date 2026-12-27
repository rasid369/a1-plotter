import {
  marchingSquares,
  projectPoint,
  renderHeightFieldScanlines,
  v3,
  type Camera3D,
} from "../threed";
import type { Polyline } from "../types";
import { bool, num, str, type GeneratorTool, type GreyImage } from "./types";

const DEG = Math.PI / 180;

function sampleHeightGrid(
  img: GreyImage,
  rows: number,
  cols: number,
  angleDeg: number,
  invert: boolean,
  smoothing: number,
  floor: number,
): number[][] {
  const rad = angleDeg * DEG;
  const ca = Math.cos(rad);
  const sa = Math.sin(rad);
  const raw: number[][] = [];
  for (let r = 0; r < rows; r++) {
    const v = r / Math.max(1, rows - 1) - 0.5;
    const row: number[] = [];
    for (let c = 0; c < cols; c++) {
      const u = c / Math.max(1, cols - 1) - 0.5;
      const ru = u * ca - v * sa + 0.5;
      const rv = u * sa + v * ca + 0.5;
      if (ru < 0 || ru > 1 || rv < 0 || rv > 1) {
        row.push(0);
        continue;
      }
      const ix = Math.min(img.width - 1, Math.max(0, Math.round(ru * (img.width - 1))));
      const iy = Math.min(img.height - 1, Math.max(0, Math.round(rv * (img.height - 1))));
      const bright = img.data[iy * img.width + ix] / 255;
      const h = invert ? 1 - bright : bright;
      row.push(h <= floor ? 0 : (h - floor) / Math.max(0.05, 1 - floor));
    }
    raw.push(row);
  }

  const passes = Math.max(0, Math.min(4, Math.round(smoothing)));
  let cur = raw;
  for (let pass = 0; pass < passes; pass++) {
    const next: number[][] = [];
    for (let r = 0; r < rows; r++) {
      const row: number[] = [];
      for (let c = 0; c < cols; c++) {
        let sum = 0;
        let cnt = 0;
        for (let dr = -1; dr <= 1; dr++) {
          const rr = r + dr;
          if (rr < 0 || rr >= rows) continue;
          for (let dc = -1; dc <= 1; dc++) {
            const cc = c + dc;
            if (cc < 0 || cc >= cols) continue;
            sum += cur[rr][cc];
            cnt++;
          }
        }
        row.push(sum / cnt);
      }
      next.push(row);
    }
    cur = next;
  }
  return cur;
}

export const embossTool: GeneratorTool = {
  id: "emboss",
  group: "image",
  label: "Emboss",
  description: "Read an imported image as a height map and draw it as 3D relief lines, mesh, contours, or bars.",
  needsImage: true,
  parametric: true,
  shuffleKeys: ["mode", "relief", "lines", "angle", "rotate", "tilt", "invert"],
  presets: [
    {
      id: "joy-lines",
      label: "Joy Plot Lines",
      values: { mode: "lines", relief: 0.42, lines: 60, angle: 0, rotate: 0, tilt: 42, invert: false },
    },
    {
      id: "topo-contours",
      label: "Topo Contours",
      values: { mode: "topography", relief: 0.35, lines: 18, smoothing: 2, invert: false },
    },
    {
      id: "mesh-relief",
      label: "Mesh Relief",
      values: { mode: "mesh", relief: 0.38, lines: 34, rotate: 24, tilt: 38, invert: false },
    },
    {
      id: "bar-scan",
      label: "Bar Scan",
      values: { mode: "bars", relief: 0.45, lines: 48, angle: 0, invert: false },
    },
  ],
  params: [
    {
      id: "mode",
      label: "Surface mode",
      type: "select",
      default: "lines",
      options: [
        { value: "lines", label: "Relief lines" },
        { value: "mesh", label: "Deformed mesh" },
        { value: "topography", label: "Topography" },
        { value: "bars", label: "Bars" },
      ],
    },
    { id: "relief", label: "Relief height", type: "number", default: 0.4, min: 0.05, max: 1.5, step: 0.05, digits: 2 },
    { id: "lines", label: "Lines", type: "number", default: 56, min: 6, max: 120, step: 2 },
    { id: "invert", label: "Invert height", type: "toggle", default: false },
    { id: "angle", label: "Image angle", type: "number", default: 0, min: -180, max: 180, step: 5, suffix: "°", advanced: true },
    {
      id: "rotate",
      label: "View yaw",
      type: "number",
      default: 0,
      min: -75,
      max: 75,
      step: 5,
      suffix: "°",
      advanced: true,
      when: (p) => str(p, "mode") === "lines" || str(p, "mode") === "mesh",
    },
    {
      id: "tilt",
      label: "View pitch",
      type: "number",
      default: 42,
      min: 10,
      max: 80,
      step: 4,
      suffix: "°",
      advanced: true,
      when: (p) => str(p, "mode") === "lines" || str(p, "mode") === "mesh",
    },
    { id: "smoothing", label: "Smoothing", type: "number", default: 1, min: 0, max: 4, step: 1, advanced: true },
    { id: "floor", label: "Floor threshold", type: "number", default: 0.05, min: 0, max: 0.8, step: 0.05, digits: 2, advanced: true },
  ],
  run: (p, ctx) => {
    const img = ctx.image;
    if (!img) return [];
    const mode = str(p, "mode");
    const lines = Math.max(4, Math.round(num(p, "lines")));
    const relief = num(p, "relief");
    const invert = bool(p, "invert");
    const angle = num(p, "angle");
    const smoothing = num(p, "smoothing");
    const floor = num(p, "floor");
    const aspect = img.width / Math.max(1, img.height);
    const width = aspect >= 1 ? 1.6 : 1.6 * aspect;
    const depth = aspect >= 1 ? 1.6 / aspect : 1.6;

    if (mode === "topography") {
      const res = Math.min(120, Math.max(36, lines * 3));
      const cols = aspect >= 1 ? res : Math.max(24, Math.round(res * aspect));
      const rows = aspect >= 1 ? Math.max(24, Math.round(res / aspect)) : res;
      const grid = sampleHeightGrid(img, rows, cols, angle, invert, Math.max(1, smoothing), floor);
      const count = Math.min(40, Math.max(3, lines));
      const levels = Array.from({ length: count }, (_, i) => (i + 0.5) / count);
      return marchingSquares(grid, levels, width, depth);
    }

    if (mode === "bars") {
      const cols = Math.min(120, Math.max(12, lines));
      const rows = Math.max(12, Math.round(cols / Math.max(0.4, aspect)));
      const grid = sampleHeightGrid(img, rows, cols, angle, invert, smoothing, floor);
      const out: Polyline[] = [];
      const dx = width / cols;
      const dy = depth / rows;
      for (let r = 0; r < rows; r++) {
        const baseY = (0.5 - (r + 0.5) / rows) * depth;
        for (let c = 0; c < cols; c++) {
          const h = grid[r][c];
          if (h < 0.04) continue;
          const x = ((c + 0.5) / cols - 0.5) * width;
          const halfH = Math.min(dy * 0.48, h * dy * (0.45 + relief * 0.8));
          const halfW = dx * 0.34;
          out.push([
            { x: x - halfW, y: baseY - halfH },
            { x: x + halfW, y: baseY - halfH },
            { x: x + halfW, y: baseY + halfH },
            { x: x - halfW, y: baseY + halfH },
            { x: x - halfW, y: baseY - halfH },
          ]);
        }
      }
      return out;
    }

    if (mode === "mesh") {
      const rows = Math.min(72, Math.max(8, lines));
      const cols = Math.min(72, Math.max(8, Math.round(rows * aspect)));
      const grid = sampleHeightGrid(img, rows, cols, angle, invert, smoothing, floor);
      const cam: Camera3D = { yaw: num(p, "rotate"), pitch: num(p, "tilt"), perspective: 0.14 };
      const out: Polyline[] = [];
      for (let r = 0; r < rows; r++) {
        const z = (r / (rows - 1) - 0.5) * depth;
        const line: Polyline = [];
        for (let c = 0; c < cols; c++) {
          const x = (c / (cols - 1) - 0.5) * width;
          const pt = projectPoint(v3(x, grid[r][c] * relief, z), cam);
          line.push({ x: pt.x, y: pt.y });
        }
        out.push(line);
      }
      for (let c = 0; c < cols; c++) {
        const x = (c / (cols - 1) - 0.5) * width;
        const line: Polyline = [];
        for (let r = 0; r < rows; r++) {
          const z = (r / (rows - 1) - 0.5) * depth;
          const pt = projectPoint(v3(x, grid[r][c] * relief, z), cam);
          line.push({ x: pt.x, y: pt.y });
        }
        out.push(line);
      }
      return out;
    }

    // Default: Relief Lines (horizon-occluded scanlines)
    const cols = 120;
    const grid = sampleHeightGrid(img, lines, cols, angle, invert, smoothing, floor);
    return renderHeightFieldScanlines(grid, {
      width,
      depth,
      heightScale: relief,
      yaw: num(p, "rotate"),
      pitch: num(p, "tilt"),
      occlude: true,
    });
  },
};

export const IMAGE_TOOLS: GeneratorTool[] = [embossTool];
