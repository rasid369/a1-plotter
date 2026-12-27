import { tr } from "@/lib/i18n";
import { parseSVG, makeAbsolute } from "svg-path-parser";
import { simplifyPath } from "./geometry";
import type { Point, Polyline } from "./types";

const DEG = Math.PI / 180;

function num(v: string | null | undefined, fallback = 0): number {
  if (v == null || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function sampleCubic(
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point,
  steps: number,
): Point[] {
  const out: Point[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push({
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
    });
  }
  return out;
}

function sampleQuad(p0: Point, p1: Point, p2: Point, steps: number): Point[] {
  const out: Point[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push({
      x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
      y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
    });
  }
  return out;
}

function sampleArc(
  from: Point,
  rx: number,
  ry: number,
  phiDeg: number,
  largeArc: boolean,
  sweep: boolean,
  to: Point,
  steps: number,
): Point[] {
  // Endpoint -> center parameterization (SVG spec)
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (rx < 1e-9 || ry < 1e-9) return [to];

  const phi = phiDeg * DEG;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const dx = (from.x - to.x) / 2;
  const dy = (from.y - to.y) / 2;
  const x1p = cosPhi * dx + sinPhi * dy;
  const y1p = -sinPhi * dx + cosPhi * dy;

  let rxs = rx * rx;
  let rys = ry * ry;
  const x1ps = x1p * x1p;
  const y1ps = y1p * y1p;
  const lambda = x1ps / rxs + y1ps / rys;
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
    rxs = rx * rx;
    rys = ry * ry;
  }

  const sign = largeArc === sweep ? -1 : 1;
  const numVal = rxs * rys - rxs * y1ps - rys * x1ps;
  const den = rxs * y1ps + rys * x1ps;
  const c = sign * Math.sqrt(Math.max(0, numVal / den));
  const cxp = (c * rx * y1p) / ry;
  const cyp = (-c * ry * x1p) / rx;
  const cx = cosPhi * cxp - sinPhi * cyp + (from.x + to.x) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (from.y + to.y) / 2;

  const angle = (u: Point, v: Point) => {
    const n = Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y);
    if (n === 0) return 0;
    const d = Math.max(-1, Math.min(1, (u.x * v.x + u.y * v.y) / n));
    const a = Math.acos(d);
    return u.x * v.y - u.y * v.x < 0 ? -a : a;
  };

  const v1 = { x: (x1p - cxp) / rx, y: (y1p - cyp) / ry };
  const v2 = { x: (-x1p - cxp) / rx, y: (-y1p - cyp) / ry };
  const theta1 = angle({ x: 1, y: 0 }, v1);
  let dTheta = angle(v1, v2);
  if (!sweep && dTheta > 0) dTheta -= 2 * Math.PI;
  if (sweep && dTheta < 0) dTheta += 2 * Math.PI;

  const out: Point[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const theta = theta1 + dTheta * t;
    const x = Math.cos(theta) * rx;
    const y = Math.sin(theta) * ry;
    out.push({
      x: cosPhi * x - sinPhi * y + cx,
      y: sinPhi * x + cosPhi * y + cy,
    });
  }
  return out;
}

function pathDToPolylines(d: string, curveSteps = 12): Polyline[] {
  const cmds = makeAbsolute(parseSVG(d));
  const paths: Polyline[] = [];
  let current: Polyline = [];
  let cursor: Point = { x: 0, y: 0 };
  let start: Point = { x: 0, y: 0 };
  let lastCode = "";
  let lastCp: Point | null = null;

  const pushPoint = (p: Point) => {
    if (!current.length) current.push({ ...p });
    else {
      const last = current[current.length - 1];
      if (Math.hypot(last.x - p.x, last.y - p.y) > 1e-6) current.push({ ...p });
    }
  };

  const flush = () => {
    if (current.length >= 2) paths.push(simplifyPath(current));
    current = [];
  };

  for (const cmd of cmds) {
    switch (cmd.code) {
      case "M": {
        flush();
        cursor = { x: cmd.x, y: cmd.y };
        start = { ...cursor };
        current = [{ ...cursor }];
        lastCp = null;
        break;
      }
      case "L": {
        cursor = { x: cmd.x, y: cmd.y };
        pushPoint(cursor);
        lastCp = null;
        break;
      }
      case "H": {
        cursor = { x: cmd.x, y: cursor.y };
        pushPoint(cursor);
        lastCp = null;
        break;
      }
      case "V": {
        cursor = { x: cursor.x, y: cmd.y };
        pushPoint(cursor);
        lastCp = null;
        break;
      }
      case "C": {
        const cp2 = { x: cmd.x2, y: cmd.y2 };
        const pts = sampleCubic(
          cursor,
          { x: cmd.x1, y: cmd.y1 },
          cp2,
          { x: cmd.x, y: cmd.y },
          curveSteps,
        );
        for (const p of pts) pushPoint(p);
        cursor = { x: cmd.x, y: cmd.y };
        lastCp = cp2;
        break;
      }
      case "S": {
        const cp1 =
          (lastCode === "C" || lastCode === "S") && lastCp
            ? { x: 2 * cursor.x - lastCp.x, y: 2 * cursor.y - lastCp.y }
            : { ...cursor };
        const cp2 = { x: cmd.x2, y: cmd.y2 };
        const pts = sampleCubic(cursor, cp1, cp2, { x: cmd.x, y: cmd.y }, curveSteps);
        for (const p of pts) pushPoint(p);
        cursor = { x: cmd.x, y: cmd.y };
        lastCp = cp2;
        break;
      }
      case "Q": {
        const cp1 = { x: cmd.x1, y: cmd.y1 };
        const pts = sampleQuad(cursor, cp1, { x: cmd.x, y: cmd.y }, curveSteps);
        for (const p of pts) pushPoint(p);
        cursor = { x: cmd.x, y: cmd.y };
        lastCp = cp1;
        break;
      }
      case "T": {
        const cp1: Point =
          (lastCode === "Q" || lastCode === "T") && lastCp
            ? { x: 2 * cursor.x - lastCp.x, y: 2 * cursor.y - lastCp.y }
            : { ...cursor };
        const pts = sampleQuad(cursor, cp1, { x: cmd.x, y: cmd.y }, curveSteps);
        for (const p of pts) pushPoint(p);
        cursor = { x: cmd.x, y: cmd.y };
        lastCp = cp1;
        break;
      }
      case "A": {
        const pts = sampleArc(
          cursor,
          cmd.rx,
          cmd.ry,
          cmd.xAxisRotation,
          Boolean(cmd.largeArc),
          Boolean(cmd.sweep),
          { x: cmd.x, y: cmd.y },
          Math.max(curveSteps, 16),
        );
        for (const p of pts) pushPoint(p);
        cursor = { x: cmd.x, y: cmd.y };
        lastCp = null;
        break;
      }
      case "Z": {
        pushPoint(start);
        flush();
        cursor = { ...start };
        lastCp = null;
        break;
      }
      default:
        lastCp = null;
        break;
    }
    lastCode = cmd.code;
  }
  flush();
  return paths;
}

function parsePointsAttr(value: string): Point[] {
  const nums = value
    .trim()
    .replace(/,/g, " ")
    .split(/\s+/)
    .map(Number)
    .filter((n) => Number.isFinite(n));
  const pts: Point[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    pts.push({ x: nums[i], y: nums[i + 1] });
  }
  return pts;
}

/* ----------------------------------------------------------- 2D affine matrix */

type Matrix = { a: number; b: number; c: number; d: number; e: number; f: number };

const IDENTITY: Matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

/** Returns "outer after inner": a point passes through `inner` first, then `outer`. */
function compose(outer: Matrix, inner: Matrix): Matrix {
  return {
    a: outer.a * inner.a + outer.c * inner.b,
    b: outer.b * inner.a + outer.d * inner.b,
    c: outer.a * inner.c + outer.c * inner.d,
    d: outer.b * inner.c + outer.d * inner.d,
    e: outer.a * inner.e + outer.c * inner.f + outer.e,
    f: outer.b * inner.e + outer.d * inner.f + outer.f,
  };
}

function translateMatrix(tx: number, ty: number): Matrix {
  return { a: 1, b: 0, c: 0, d: 1, e: tx, f: ty };
}

/** Parses an SVG transform attribute with full matrix/translate/scale/rotate/skewX/skewY support. */
function parseTransformList(value: string): Matrix {
  let total = IDENTITY;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(value))) {
    const fn = m[1].toLowerCase();
    const args = m[2]
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (!args.length || args.some((n) => !Number.isFinite(n))) continue;

    let step: Matrix | null = null;
    if (fn === "matrix" && args.length >= 6) {
      step = { a: args[0], b: args[1], c: args[2], d: args[3], e: args[4], f: args[5] };
    } else if (fn === "translate") {
      step = translateMatrix(args[0], args[1] ?? 0);
    } else if (fn === "scale") {
      step = { a: args[0], b: 0, c: 0, d: args[1] ?? args[0], e: 0, f: 0 };
    } else if (fn === "rotate") {
      const rad = args[0] * DEG;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const rot: Matrix = { a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 };
      if (args.length >= 3) {
        step = compose(
          translateMatrix(args[1], args[2]),
          compose(rot, translateMatrix(-args[1], -args[2])),
        );
      } else {
        step = rot;
      }
    } else if (fn === "skewx") {
      step = { a: 1, b: 0, c: Math.tan(args[0] * DEG), d: 1, e: 0, f: 0 };
    } else if (fn === "skewy") {
      step = { a: 1, b: Math.tan(args[0] * DEG), c: 0, d: 1, e: 0, f: 0 };
    }

    if (step) total = compose(total, step);
  }
  return total;
}

function applyMatrix(p: Point, m: Matrix): Point {
  return {
    x: m.a * p.x + m.c * p.y + m.e,
    y: m.b * p.x + m.d * p.y + m.f,
  };
}

/* ----------------------------------------------------------- physical units */

const PHYSICAL_MM: Record<string, number> = {
  mm: 1,
  cm: 10,
  in: 25.4,
  pt: 25.4 / 72,
  pc: 25.4 / 6,
};

function parsePhysicalLengthMm(raw: string | null): number | null {
  if (!raw) return null;
  const m = /^\s*([+-]?\d+(?:\.\d+)?)\s*(mm|cm|in|pt|pc)\s*$/i.exec(raw);
  if (!m) return null;
  const value = Number(m[1]);
  const factor = PHYSICAL_MM[m[2].toLowerCase()];
  if (!Number.isFinite(value) || value <= 0 || !factor) return null;
  return value * factor;
}

/**
 * Computes a root mm scale matrix when `<svg>` defines both a `viewBox` and explicit
 * physical dimensions (`mm`, `cm`, `in`, `pt`, `pc`). Unitless/px SVGs stay 1 user unit = 1 mm.
 */
function rootUnitMatrix(root: Element): Matrix {
  const vbRaw = root.getAttribute("viewBox");
  if (!vbRaw) return IDENTITY;
  const vb = vbRaw
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (vb.length !== 4 || vb.some((n) => !Number.isFinite(n))) return IDENTITY;
  const vbW = vb[2];
  const vbH = vb[3];
  if (vbW <= 0 || vbH <= 0) return IDENTITY;

  const wMm = parsePhysicalLengthMm(root.getAttribute("width"));
  const hMm = parsePhysicalLengthMm(root.getAttribute("height"));
  if (wMm === null && hMm === null) return IDENTITY;

  const sx = wMm !== null ? wMm / vbW : hMm! / vbH;
  const sy = hMm !== null ? hMm / vbH : sx;
  return { a: sx, b: 0, c: 0, d: sy, e: 0, f: 0 };
}

/* ----------------------------------------------------------- colors & layers */

const NAMED_COLORS: Record<string, string> = {
  black: "#000000",
  white: "#ffffff",
  red: "#ff0000",
  green: "#008000",
  lime: "#00ff00",
  blue: "#0000ff",
  yellow: "#ffff00",
  cyan: "#00ffff",
  aqua: "#00ffff",
  magenta: "#ff00ff",
  fuchsia: "#ff00ff",
  orange: "#ffa500",
  purple: "#800080",
  violet: "#ee82ee",
  indigo: "#4b0082",
  pink: "#ffc0cb",
  brown: "#a52a2a",
  gray: "#808080",
  grey: "#808080",
  silver: "#c0c0c0",
  maroon: "#800000",
  olive: "#808000",
  teal: "#008080",
  navy: "#000080",
  gold: "#ffd700",
  crimson: "#dc143c",
  coral: "#ff7f50",
  turquoise: "#40e0d0",
};

const HEX_LABELS: Record<string, string> = {
  "#000000": "Black",
  "#ffffff": "White",
  "#ff0000": "Red",
  "#008000": "Green",
  "#00ff00": "Green",
  "#0000ff": "Blue",
  "#ffff00": "Yellow",
  "#00ffff": "Cyan",
  "#ff00ff": "Magenta",
  "#ffa500": "Orange",
  "#800080": "Purple",
  "#808080": "Gray",
};

function toHexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, "0");
}

function normalizeColor(raw: string | null | undefined): string | null | "none" {
  if (!raw) return null;
  const v = raw.trim().toLowerCase();
  if (!v || v === "inherit" || v === "currentcolor") return null;
  if (v === "none" || v === "transparent" || v.startsWith("url(")) return "none";

  const hex3 = /^#([0-9a-f]{3})$/.exec(v);
  if (hex3) {
    const [r, g, b] = hex3[1];
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  const hex6 = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(v);
  if (hex6) {
    if (hex6[2] === "00") return "none";
    return `#${hex6[1]}`;
  }
  const rgb = /^rgba?\(\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(
    v,
  );
  if (rgb) {
    const parseChannel = (s: string) =>
      s.endsWith("%") ? (Number(s.slice(0, -1)) / 100) * 255 : Number(s);
    if (rgb[4] !== undefined) {
      const a = rgb[4].endsWith("%") ? Number(rgb[4].slice(0, -1)) / 100 : Number(rgb[4]);
      if (a <= 0) return "none";
    }
    return `#${toHexByte(parseChannel(rgb[1]))}${toHexByte(parseChannel(rgb[2]))}${toHexByte(parseChannel(rgb[3]))}`;
  }
  if (v in NAMED_COLORS) return NAMED_COLORS[v];
  return null;
}

function parseStyleMap(style: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!style) return out;
  for (const part of style.split(";")) {
    const idx = part.indexOf(":");
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim().toLowerCase();
    const val = part.slice(idx + 1).trim();
    if (key && val) out[key] = val;
  }
  return out;
}

function isHiddenElement(el: Element, styleMap: Record<string, string>): boolean {
  const disp = (styleMap.display ?? el.getAttribute("display") ?? "").trim().toLowerCase();
  if (disp === "none") return true;
  const vis = (styleMap.visibility ?? el.getAttribute("visibility") ?? "").trim().toLowerCase();
  if (vis === "hidden" || vis === "collapse") return true;
  const opRaw = styleMap.opacity ?? el.getAttribute("opacity");
  if (opRaw !== null && opRaw !== undefined && opRaw.trim() !== "") {
    const op = Number(opRaw);
    if (Number.isFinite(op) && op <= 0) return true;
  }
  return false;
}

const SKIP_CONTAINERS = new Set([
  "defs",
  "clippath",
  "mask",
  "symbol",
  "pattern",
  "marker",
  "title",
  "desc",
  "metadata",
  "style",
  "script",
]);

function inkscapeLayerLabel(el: Element): string | null {
  const mode =
    el.getAttribute("inkscape:groupmode") ??
    el.getAttributeNS?.("http://www.inkscape.org/namespaces/inkscape", "groupmode");
  if (mode !== "layer") return null;
  const label =
    el.getAttribute("inkscape:label") ??
    el.getAttributeNS?.("http://www.inkscape.org/namespaces/inkscape", "label") ??
    el.getAttribute("id");
  return label?.trim() || null;
}

/* ----------------------------------------------------------- shape geometry */

function rectToPolyline(el: Element): Polyline | null {
  const x = num(el.getAttribute("x"));
  const y = num(el.getAttribute("y"));
  const w = num(el.getAttribute("width"));
  const h = num(el.getAttribute("height"));
  if (w <= 0 || h <= 0) return null;

  const rxAttr = el.getAttribute("rx");
  const ryAttr = el.getAttribute("ry");
  let rx = rxAttr !== null ? Math.max(0, num(rxAttr)) : ryAttr !== null ? Math.max(0, num(ryAttr)) : 0;
  let ry = ryAttr !== null ? Math.max(0, num(ryAttr)) : rx;
  rx = Math.min(rx, w / 2);
  ry = Math.min(ry, h / 2);

  if (rx <= 1e-6 || ry <= 1e-6) {
    return [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
      { x, y },
    ];
  }

  const steps = 8;
  const corners = [
    { cx: x + w - rx, cy: y + ry, a0: -Math.PI / 2, a1: 0 },
    { cx: x + w - rx, cy: y + h - ry, a0: 0, a1: Math.PI / 2 },
    { cx: x + rx, cy: y + h - ry, a0: Math.PI / 2, a1: Math.PI },
    { cx: x + rx, cy: y + ry, a0: Math.PI, a1: Math.PI * 1.5 },
  ];
  const pts: Point[] = [];
  for (const corner of corners) {
    for (let i = 0; i <= steps; i++) {
      const a = corner.a0 + ((corner.a1 - corner.a0) * i) / steps;
      pts.push({
        x: corner.cx + Math.cos(a) * rx,
        y: corner.cy + Math.sin(a) * ry,
      });
    }
  }
  pts.push({ ...pts[0] });
  return pts;
}

function elementPolylines(el: Element): Polyline[] {
  const tag = (el.localName || el.tagName).toLowerCase();
  switch (tag) {
    case "path": {
      const d = el.getAttribute("d");
      return d ? pathDToPolylines(d) : [];
    }
    case "polyline": {
      const pts = parsePointsAttr(el.getAttribute("points") || "");
      return pts.length >= 2 ? [pts] : [];
    }
    case "polygon": {
      const pts = parsePointsAttr(el.getAttribute("points") || "");
      if (pts.length < 2) return [];
      pts.push({ ...pts[0] });
      return [pts];
    }
    case "line":
      return [
        [
          { x: num(el.getAttribute("x1")), y: num(el.getAttribute("y1")) },
          { x: num(el.getAttribute("x2")), y: num(el.getAttribute("y2")) },
        ],
      ];
    case "rect": {
      const poly = rectToPolyline(el);
      return poly ? [poly] : [];
    }
    case "circle": {
      const cx = num(el.getAttribute("cx"));
      const cy = num(el.getAttribute("cy"));
      const r = num(el.getAttribute("r"));
      if (r <= 0) return [];
      const steps = Math.max(24, Math.ceil(2 * Math.PI * r));
      const poly: Polyline = [];
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        poly.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
      }
      return [poly];
    }
    case "ellipse": {
      const cx = num(el.getAttribute("cx"));
      const cy = num(el.getAttribute("cy"));
      const rx = num(el.getAttribute("rx"));
      const ry = num(el.getAttribute("ry"));
      if (rx <= 0 || ry <= 0) return [];
      const steps = 48;
      const poly: Polyline = [];
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        poly.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
      }
      return [poly];
    }
    default:
      return [];
  }
}

/* ----------------------------------------------------------- public API */

export type SvgLayer = {
  name: string;
  color?: string;
  paths: Polyline[];
};

type WalkState = {
  matrix: Matrix;
  stroke: string | null | "none";
  fill: string | null | "none";
  layerName: string | null;
};

type CollectedItem = {
  paths: Polyline[];
  color: string | null;
  layerName: string | null;
};

function labelForColor(hex: string): string {
  return HEX_LABELS[hex] ?? hex.toUpperCase();
}

/**
 * Parses an SVG into grouped layers (by distinct stroke/fill color, or by Inkscape layer
 * when explicit layers exist). Supports full 2D SVG transforms and physical mm/cm/in units.
 */
export function parseSvgLayers(svgText: string): SvgLayer[] {
  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  if (doc.querySelector("parsererror")) {
    throw new Error(tr("Invalid SVG or it could not be parsed."));
  }

  const root = doc.documentElement;
  const items: CollectedItem[] = [];

  const walk = (el: Element, parent: WalkState) => {
    const tag = (el.localName || el.tagName).toLowerCase();
    if (SKIP_CONTAINERS.has(tag)) return;

    const styleMap = parseStyleMap(el.getAttribute("style"));
    if (isHiddenElement(el, styleMap)) return;

    const localTf = el.getAttribute("transform");
    const matrix = localTf ? compose(parent.matrix, parseTransformList(localTf)) : parent.matrix;

    const strokeAttr = normalizeColor(styleMap.stroke ?? el.getAttribute("stroke"));
    const fillAttr = normalizeColor(styleMap.fill ?? el.getAttribute("fill"));
    const stroke = strokeAttr !== null ? strokeAttr : parent.stroke;
    const fill = fillAttr !== null ? fillAttr : parent.fill;
    const layerName = inkscapeLayerLabel(el) ?? parent.layerName;

    const rawPolys = elementPolylines(el);
    if (rawPolys.length) {
      const placed = rawPolys
        .filter((poly) => poly.length >= 2)
        .map((poly) => simplifyPath(poly.map((p) => applyMatrix(p, matrix))));
      if (placed.length) {
        const effectiveColor =
          stroke && stroke !== "none"
            ? stroke
            : fill && fill !== "none"
              ? fill
              : null;
        items.push({ paths: placed, color: effectiveColor, layerName });
      }
    }

    for (let i = 0; i < el.children.length; i++) {
      walk(el.children[i], { matrix, stroke, fill, layerName });
    }
  };

  walk(root, {
    matrix: rootUnitMatrix(root),
    stroke: null,
    fill: null,
    layerName: null,
  });

  if (!items.length) {
    throw new Error(tr("No paths or lines found in the SVG."));
  }

  const distinctColors = new Set(items.map((it) => it.color ?? ""));
  const distinctNamedLayers = new Set(
    items.map((it) => it.layerName).filter((n): n is string => Boolean(n)),
  );

  // Split by color when multiple colors exist; otherwise by explicit Inkscape layers.
  if (distinctColors.size > 1) {
    const groups = new Map<
      string,
      { color?: string; layerNames: Set<string>; paths: Polyline[] }
    >();
    for (const it of items) {
      const key = it.color ?? "";
      let entry = groups.get(key);
      if (!entry) {
        entry = {
          color: it.color ?? undefined,
          layerNames: new Set(),
          paths: [],
        };
        groups.set(key, entry);
      }
      if (it.layerName) entry.layerNames.add(it.layerName);
      entry.paths.push(...it.paths);
    }
    return [...groups.values()].map((g, idx) => ({
      name:
        g.layerNames.size === 1
          ? [...g.layerNames][0]
          : g.color
            ? labelForColor(g.color)
            : `Layer ${idx + 1}`,
      color: g.color,
      paths: g.paths,
    }));
  }

  if (distinctNamedLayers.size > 1) {
    const groups = new Map<string, { color?: string; paths: Polyline[] }>();
    for (const it of items) {
      const key = it.layerName ?? "Layer";
      let entry = groups.get(key);
      if (!entry) {
        entry = { color: it.color ?? undefined, paths: [] };
        groups.set(key, entry);
      }
      entry.paths.push(...it.paths);
    }
    return [...groups.entries()].map(([name, g]) => ({
      name,
      color: g.color,
      paths: g.paths,
    }));
  }

  const onlyColor = items.find((it) => it.color)?.color ?? undefined;
  const onlyLayer = items.find((it) => it.layerName)?.layerName ?? "Layer 1";
  return [
    {
      name: onlyLayer,
      color: onlyColor,
      paths: items.flatMap((it) => it.paths),
    },
  ];
}

export function parseSvgText(svgText: string): Polyline[] {
  return parseSvgLayers(svgText).flatMap((l) => l.paths);
}
