import { hersheyTextPaths } from "./hershey";
import type {
  CalibrationPattern,
  PlotterMachineSettings,
  Point,
  Polyline,
} from "./types";

export const CALIBRATION_LABELS: Record<CalibrationPattern, { name: string; hint: string }> = {
  grid: { name: "10 mm grid", hint: "100x100 mm grid to check size and straightness." },
  ruler: { name: "X/Y ruler", hint: "100 mm ruler along the X and Y axes, with labels." },
  boxes: {
    name: "Size boxes",
    hint: "10, 50 and 100 mm boxes plus a 50 mm circle to check scale and roundness.",
  },
  levelling: {
    name: "Pen height test",
    hint: "5 test points (4 corners and center, numbered 1-5) to check that pen pressure is even across the bed.",
  },
};

function rect(x0: number, y0: number, x1: number, y1: number): Polyline {
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
    { x: x0, y: y0 },
  ];
}

function circle(cx: number, cy: number, r: number, steps = 96): Polyline {
  const poly: Polyline = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    poly.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return poly;
}

function label(text: string, x: number, y: number, size = 3): Polyline[] {
  return hersheyTextPaths(text, {
    font: "futural",
    size,
    letterSpacing: 0.2,
    lineSpacing: 1,
    align: "left",
  }).map((path) => path.map((p) => ({ x: p.x + x, y: p.y + y })));
}

function cross(c: Point, arm: number): Polyline[] {
  return [
    [
      { x: c.x - arm, y: c.y },
      { x: c.x + arm, y: c.y },
    ],
    [
      { x: c.x, y: c.y - arm },
      { x: c.x, y: c.y + arm },
    ],
  ];
}

/** Pattern geometry in bed coordinates (mm, Y up). */
export function calibrationPaths(
  pattern: CalibrationPattern,
  machine: PlotterMachineSettings,
): Polyline[] {
  const cx = machine.bedWidth / 2;
  const cy = machine.bedHeight / 2;
  const out: Polyline[] = [];

  switch (pattern) {
    case "grid": {
      const x0 = cx - 50;
      const y0 = cy - 50;
      out.push(rect(x0, y0, x0 + 100, y0 + 100));
      for (let i = 1; i < 10; i++) {
        out.push([
          { x: x0 + i * 10, y: y0 },
          { x: x0 + i * 10, y: y0 + 100 },
        ]);
        out.push([
          { x: x0, y: y0 + i * 10 },
          { x: x0 + 100, y: y0 + i * 10 },
        ]);
      }
      out.push(...label("100 mm", x0, y0 + 103, 3));
      break;
    }
    case "ruler": {
      const x0 = cx - 55;
      const y0 = cy - 55;
      out.push([
        { x: x0, y: y0 },
        { x: x0 + 100, y: y0 },
      ]);
      out.push([
        { x: x0, y: y0 },
        { x: x0, y: y0 + 100 },
      ]);
      for (let i = 0; i <= 100; i++) {
        const len = i % 10 === 0 ? 6 : i % 5 === 0 ? 4 : 2;
        out.push([
          { x: x0 + i, y: y0 },
          { x: x0 + i, y: y0 - len },
        ]);
        out.push([
          { x: x0, y: y0 + i },
          { x: x0 - len, y: y0 + i },
        ]);
      }
      for (let i = 0; i <= 100; i += 10) {
        out.push(...label(String(i), x0 + i - String(i).length * 0.9, y0 - 11, 3));
        if (i > 0) out.push(...label(String(i), x0 - 7 - String(i).length * 1.8, y0 + i - 1.5, 3));
      }
      break;
    }
    case "boxes": {
      const x0 = cx - 50;
      const y0 = cy - 50;
      out.push(rect(x0, y0, x0 + 100, y0 + 100));
      out.push(rect(x0, y0, x0 + 50, y0 + 50));
      out.push(rect(x0, y0, x0 + 10, y0 + 10));
      out.push(circle(x0 + 75, y0 + 75, 25));
      out.push(
        [
          { x: x0, y: y0 },
          { x: x0 + 100, y: y0 + 100 },
        ],
        [
          { x: x0 + 100, y: y0 },
          { x: x0, y: y0 + 100 },
        ],
      );
      out.push(...label("10", x0 + 2.5, y0 + 3.5, 3));
      out.push(...label("50 mm", x0 + 12, y0 + 22, 4));
      out.push(...label("100 mm", x0 + 52, y0 + 5, 4));
      break;
    }
    case "levelling": {
      const m = machine.margin + 18;
      const points: Array<[number, number, string]> = [
        [m, m, "1"],
        [machine.bedWidth - m, m, "2"],
        [m, machine.bedHeight - m, "3"],
        [machine.bedWidth - m, machine.bedHeight - m, "4"],
        [cx, cy, "5"],
      ];
      for (const [px, py, name] of points) {
        out.push(circle(px, py, 6));
        out.push(...cross({ x: px, y: py }, 9));
        out.push(rect(px - 4, py - 4, px + 4, py + 4));
        for (let i = -3; i <= 3; i++) {
          out.push([
            { x: px - 4, y: py + i * 1.1 },
            { x: px + 4, y: py + i * 1.1 },
          ]);
        }
        out.push(...label(name, px - 4, py - 15, 3.5));
      }
      break;
    }
  }

  return out.filter((p) => p.length >= 2);
}
