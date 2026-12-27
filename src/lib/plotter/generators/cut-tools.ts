import { offsetPaths } from "../shape-ops";
import type { Point, Polyline } from "../types";
import { num, str, type GeneratorTool } from "./types";

const TAU = Math.PI * 2;

function circleRing(cx: number, cy: number, rx: number, ry: number, steps = 72): Polyline {
  const pts: Polyline = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * TAU;
    pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
  }
  return pts;
}

function roundedRect(w: number, h: number, rRaw: number, cornerSteps = 10): Polyline {
  const hw = w / 2;
  const hh = h / 2;
  const r = Math.max(0, Math.min(rRaw, hw, hh));
  if (r < 0.05) {
    return [
      { x: -hw, y: -hh },
      { x: hw, y: -hh },
      { x: hw, y: hh },
      { x: -hw, y: hh },
      { x: -hw, y: -hh },
    ];
  }
  const corners: Array<{ cx: number; cy: number; a0: number; a1: number }> = [
    { cx: hw - r, cy: -hh + r, a0: -Math.PI / 2, a1: 0 },
    { cx: hw - r, cy: hh - r, a0: 0, a1: Math.PI / 2 },
    { cx: -hw + r, cy: hh - r, a0: Math.PI / 2, a1: Math.PI },
    { cx: -hw + r, cy: -hh + r, a0: Math.PI, a1: Math.PI * 1.5 },
  ];
  const pts: Point[] = [];
  for (const c of corners) {
    for (let i = 0; i <= cornerSteps; i++) {
      const a = c.a0 + ((c.a1 - c.a0) * i) / cornerSteps;
      pts.push({ x: c.cx + Math.cos(a) * r, y: c.cy + Math.sin(a) * r });
    }
  }
  pts.push({ ...pts[0] });
  return pts;
}

function ticketRect(w: number, h: number, rRaw: number, cornerSteps = 10): Polyline {
  const hw = w / 2;
  const hh = h / 2;
  const r = Math.max(1, Math.min(rRaw, hw * 0.45, hh * 0.45));
  // Concave quarter-circle notches at each corner
  const corners: Array<{ cx: number; cy: number; a0: number; a1: number }> = [
    { cx: hw, cy: -hh, a0: Math.PI, a1: Math.PI * 0.5 },
    { cx: hw, cy: hh, a0: -Math.PI * 0.5, a1: -Math.PI },
    { cx: -hw, cy: hh, a0: 0, a1: -Math.PI * 0.5 },
    { cx: -hw, cy: -hh, a0: Math.PI * 0.5, a1: 0 },
  ];
  const pts: Point[] = [];
  for (const c of corners) {
    for (let i = 0; i <= cornerSteps; i++) {
      const a = c.a0 + ((c.a1 - c.a0) * i) / cornerSteps;
      pts.push({ x: c.cx + Math.cos(a) * r, y: c.cy + Math.sin(a) * r });
    }
  }
  pts.push({ ...pts[0] });
  return pts;
}

function archShape(w: number, h: number, steps = 40): Polyline {
  const hw = w / 2;
  const hh = h / 2;
  const r = Math.min(hw, h * 0.5);
  const archCy = hh - r;
  const pts: Point[] = [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
  ];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI;
    pts.push({ x: Math.cos(a) * hw, y: archCy + Math.sin(a) * r });
  }
  pts.push({ x: -hw, y: -hh });
  return pts;
}

function tagShape(w: number, h: number, bevelRaw: number): Polyline {
  const hw = w / 2;
  const hh = h / 2;
  const bevel = Math.max(2, Math.min(bevelRaw || w * 0.24, hw * 0.85, hh * 0.55));
  return [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh - bevel },
    { x: hw - bevel, y: hh },
    { x: -hw + bevel, y: hh },
    { x: -hw, y: hh - bevel },
    { x: -hw, y: -hh },
  ];
}

function polygonShape(w: number, h: number, sides: number, star: boolean): Polyline {
  const n = Math.max(3, Math.round(sides));
  const rx = w / 2;
  const ry = h / 2;
  const total = star ? n * 2 : n;
  const pts: Point[] = [];
  for (let i = 0; i <= total; i++) {
    const a = Math.PI / 2 + (i / total) * TAU;
    const scale = star && i % 2 === 1 ? 0.46 : 1;
    pts.push({ x: Math.cos(a) * rx * scale, y: Math.sin(a) * ry * scale });
  }
  return pts;
}

function heartShape(w: number, h: number, steps = 96): Polyline {
  const raw: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * TAU;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y =
      13 * Math.cos(t) -
      5 * Math.cos(2 * t) -
      2 * Math.cos(3 * t) -
      Math.cos(4 * t);
    raw.push({ x, y });
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of raw) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const sx = w / Math.max(1e-4, maxX - minX);
  const sy = h / Math.max(1e-4, maxY - minY);
  return raw.map((p) => ({ x: (p.x - cx) * sx, y: (p.y - cy) * sy }));
}

function scallopedCoaster(w: number, h: number, lobes: number, steps = 160): Polyline {
  const n = Math.max(6, Math.round(lobes));
  const rx = w / 2;
  const ry = h / 2;
  const pts: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * TAU;
    const wave = 0.94 + 0.06 * Math.cos(a * n);
    pts.push({ x: Math.cos(a) * rx * wave, y: Math.sin(a) * ry * wave });
  }
  return pts;
}

export const cutShapesTool: GeneratorTool = {
  id: "cut-shapes",
  group: "cut",
  label: "Cut Shapes",
  description: "Parametric cut-out outlines (tags, coasters, cards, badges) for a drag knife or separate cut pass.",
  autoScale: false,
  parametric: true,
  defaultRole: "cut",
  shuffleKeys: ["shape", "cornerRadius", "points"],
  presets: [
    {
      id: "gift-tag",
      label: "Gift Tag",
      values: { shape: "tag", width: 50, height: 90, cornerRadius: 12, holeDiameter: 5, holeMargin: 9, innerBorder: 0 },
    },
    {
      id: "coaster-90",
      label: "90mm Coaster",
      values: { shape: "coaster", width: 90, height: 90, points: 16, holeDiameter: 0, innerBorder: 5 },
    },
    {
      id: "business-card",
      label: "Business Card",
      values: { shape: "rounded", width: 85, height: 55, cornerRadius: 4, holeDiameter: 0, innerBorder: 0 },
    },
    {
      id: "sticker-badge",
      label: "Sticker Badge",
      values: { shape: "ticket", width: 70, height: 48, cornerRadius: 7, holeDiameter: 0, innerBorder: 3 },
    },
  ],
  params: [
    {
      id: "shape",
      label: "Shape",
      type: "select",
      default: "rounded",
      options: [
        { value: "rounded", label: "Rounded rectangle" },
        { value: "rectangle", label: "Rectangle" },
        { value: "circle", label: "Circle / oval" },
        { value: "tag", label: "Tag (with hole)" },
        { value: "coaster", label: "Scalloped coaster" },
        { value: "hexagon", label: "Polygon" },
        { value: "star", label: "Star" },
        { value: "heart", label: "Heart" },
        { value: "arch", label: "Arch" },
        { value: "ticket", label: "Ticket" },
      ],
    },
    { id: "width", label: "Width", type: "number", default: 60, min: 5, max: 240, step: 1, suffix: "mm" },
    { id: "height", label: "Height", type: "number", default: 40, min: 5, max: 240, step: 1, suffix: "mm" },
    {
      id: "cornerRadius",
      label: "Corner radius",
      type: "number",
      default: 6,
      min: 0,
      max: 60,
      step: 0.5,
      digits: 1,
      suffix: "mm",
      when: (p) => {
        const s = str(p, "shape");
        return s === "rounded" || s === "tag" || s === "ticket";
      },
    },
    {
      id: "points",
      label: "Points / sides",
      type: "number",
      default: 6,
      min: 3,
      max: 24,
      step: 1,
      when: (p) => {
        const s = str(p, "shape");
        return s === "hexagon" || s === "star" || s === "coaster";
      },
    },
    {
      id: "holeDiameter",
      label: "Hole diameter",
      hint: "Top punch/lanyard hole diameter (Tag defaults to 5 mm when set to 0).",
      type: "number",
      default: 0,
      min: 0,
      max: 25,
      step: 0.5,
      digits: 1,
      suffix: "mm",
      advanced: true,
    },
    {
      id: "holeMargin",
      label: "Hole distance from top",
      type: "number",
      default: 8,
      min: 2,
      max: 60,
      step: 0.5,
      digits: 1,
      suffix: "mm",
      advanced: true,
      when: (p) => num(p, "holeDiameter") > 0 || str(p, "shape") === "tag",
    },
    {
      id: "innerBorder",
      label: "Inner border inset",
      hint: "Adds a concentric inner outline inset by this distance (0 = off).",
      type: "number",
      default: 0,
      min: 0,
      max: 30,
      step: 0.5,
      digits: 1,
      suffix: "mm",
      advanced: true,
    },
  ],
  run: (p) => {
    const shape = str(p, "shape");
    const w = Math.max(5, num(p, "width"));
    const h = Math.max(5, num(p, "height"));
    const r = num(p, "cornerRadius");
    const pts = Math.round(num(p, "points"));
    const holeD = num(p, "holeDiameter");
    const holeMargin = num(p, "holeMargin");
    const inner = num(p, "innerBorder");

    let outer: Polyline;
    switch (shape) {
      case "rectangle":
        outer = roundedRect(w, h, 0);
        break;
      case "circle":
        outer = circleRing(0, 0, w / 2, h / 2, 84);
        break;
      case "tag":
        outer = tagShape(w, h, r);
        break;
      case "coaster":
        outer = scallopedCoaster(w, h, Math.max(8, pts));
        break;
      case "hexagon":
        outer = polygonShape(w, h, pts, false);
        break;
      case "star":
        outer = polygonShape(w, h, pts, true);
        break;
      case "heart":
        outer = heartShape(w, h);
        break;
      case "arch":
        outer = archShape(w, h);
        break;
      case "ticket":
        outer = ticketRect(w, h, r);
        break;
      default:
        outer = roundedRect(w, h, r);
    }

    const out: Polyline[] = [outer];

    const effectiveHoleD = holeD > 0 ? holeD : shape === "tag" ? 5 : 0;
    if (effectiveHoleD > 0) {
      const hr = Math.min(effectiveHoleD / 2, Math.min(w, h) * 0.25);
      const hy = h / 2 - Math.max(hr + 1, holeMargin);
      out.push(circleRing(0, hy, hr, hr, 36));
    }

    if (inner > 0.2) {
      const inset = offsetPaths([outer], { distance: -inner, count: 1, join: "round" });
      out.push(...inset);
    }

    return out;
  },
};

export const CUT_TOOLS: GeneratorTool[] = [cutShapesTool];
