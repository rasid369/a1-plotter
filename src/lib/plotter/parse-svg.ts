import { tr } from "@/lib/i18n";
import { parseSVG, makeAbsolute } from "svg-path-parser";
import { simplifyPath } from "./geometry";
import type { Point, Polyline } from "./types";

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
  // Endpoint → center parameterization (SVG spec)
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (rx < 1e-9 || ry < 1e-9) return [to];

  const phi = (phiDeg * Math.PI) / 180;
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
  const num = rxs * rys - rxs * y1ps - rys * x1ps;
  const den = rxs * y1ps + rys * x1ps;
  const c = sign * Math.sqrt(Math.max(0, num / den));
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
        break;
      }
      case "L": {
        cursor = { x: cmd.x, y: cmd.y };
        pushPoint(cursor);
        break;
      }
      case "H": {
        cursor = { x: cmd.x, y: cursor.y };
        pushPoint(cursor);
        break;
      }
      case "V": {
        cursor = { x: cursor.x, y: cmd.y };
        pushPoint(cursor);
        break;
      }
      case "C": {
        const pts = sampleCubic(
          cursor,
          { x: cmd.x1, y: cmd.y1 },
          { x: cmd.x2, y: cmd.y2 },
          { x: cmd.x, y: cmd.y },
          curveSteps,
        );
        for (const p of pts) pushPoint(p);
        cursor = { x: cmd.x, y: cmd.y };
        break;
      }
      case "S": {
        const pts = sampleCubic(
          cursor,
          { x: cmd.x2, y: cmd.y2 },
          { x: cmd.x2, y: cmd.y2 },
          { x: cmd.x, y: cmd.y },
          curveSteps,
        );
        for (const p of pts) pushPoint(p);
        cursor = { x: cmd.x, y: cmd.y };
        break;
      }
      case "Q": {
        const pts = sampleQuad(
          cursor,
          { x: cmd.x1, y: cmd.y1 },
          { x: cmd.x, y: cmd.y },
          curveSteps,
        );
        for (const p of pts) pushPoint(p);
        cursor = { x: cmd.x, y: cmd.y };
        break;
      }
      case "T": {
        const pts = sampleQuad(cursor, cursor, { x: cmd.x, y: cmd.y }, curveSteps);
        for (const p of pts) pushPoint(p);
        cursor = { x: cmd.x, y: cmd.y };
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
        break;
      }
      case "Z": {
        pushPoint(start);
        flush();
        cursor = { ...start };
        break;
      }
      default:
        break;
    }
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

function getTransformScale(el: Element): { sx: number; sy: number; tx: number; ty: number } {
  // Best-effort: only handle translate() and scale() in transform attribute / nested.
  let sx = 1;
  let sy = 1;
  let tx = 0;
  let ty = 0;
  let node: Element | null = el;
  while (node) {
    const t = node.getAttribute?.("transform");
    if (t) {
      const translate = /translate\(\s*([-\d.]+)[ ,]+([-\d.]+)\s*\)/g;
      const scale = /scale\(\s*([-\d.]+)(?:[ ,]+([-\d.]+))?\s*\)/g;
      let m: RegExpExecArray | null;
      while ((m = translate.exec(t))) {
        tx += Number(m[1]) * sx;
        ty += Number(m[2]) * sy;
      }
      while ((m = scale.exec(t))) {
        const a = Number(m[1]);
        const b = m[2] != null ? Number(m[2]) : a;
        sx *= a;
        sy *= b;
      }
    }
    node = node.parentElement;
  }
  return { sx, sy, tx, ty };
}

function applyLocal(p: Point, xform: { sx: number; sy: number; tx: number; ty: number }): Point {
  return { x: p.x * xform.sx + xform.tx, y: p.y * xform.sy + xform.ty };
}

export function parseSvgText(svgText: string): Polyline[] {
  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  if (doc.querySelector("parsererror")) {
    throw new Error(tr("SVG tidak valid / gagal di-parse."));
  }

  const paths: Polyline[] = [];
  const root = doc.documentElement;

  // Convert SVG user units: if viewBox exists, coordinates are already in user space.
  // We treat 1 user unit = 1 mm (common for plotter SVGs). Optional width in mm can rescale later via UI.

  const add = (poly: Polyline, el: Element) => {
    if (poly.length < 2) return;
    const xform = getTransformScale(el);
    paths.push(poly.map((p) => applyLocal(p, xform)));
  };

  root.querySelectorAll("path").forEach((el) => {
    const d = el.getAttribute("d");
    if (!d) return;
    for (const poly of pathDToPolylines(d)) add(poly, el);
  });

  root.querySelectorAll("polyline").forEach((el) => {
    const pts = parsePointsAttr(el.getAttribute("points") || "");
    add(pts, el);
  });

  root.querySelectorAll("polygon").forEach((el) => {
    const pts = parsePointsAttr(el.getAttribute("points") || "");
    if (pts.length >= 2) {
      pts.push({ ...pts[0] });
      add(pts, el);
    }
  });

  root.querySelectorAll("line").forEach((el) => {
    add(
      [
        { x: num(el.getAttribute("x1")), y: num(el.getAttribute("y1")) },
        { x: num(el.getAttribute("x2")), y: num(el.getAttribute("y2")) },
      ],
      el,
    );
  });

  root.querySelectorAll("rect").forEach((el) => {
    const x = num(el.getAttribute("x"));
    const y = num(el.getAttribute("y"));
    const w = num(el.getAttribute("width"));
    const h = num(el.getAttribute("height"));
    add(
      [
        { x, y },
        { x: x + w, y },
        { x: x + w, y: y + h },
        { x, y: y + h },
        { x, y },
      ],
      el,
    );
  });

  root.querySelectorAll("circle").forEach((el) => {
    const cx = num(el.getAttribute("cx"));
    const cy = num(el.getAttribute("cy"));
    const r = num(el.getAttribute("r"));
    const steps = Math.max(24, Math.ceil(2 * Math.PI * r));
    const poly: Polyline = [];
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      poly.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    add(poly, el);
  });

  root.querySelectorAll("ellipse").forEach((el) => {
    const cx = num(el.getAttribute("cx"));
    const cy = num(el.getAttribute("cy"));
    const rx = num(el.getAttribute("rx"));
    const ry = num(el.getAttribute("ry"));
    const steps = 48;
    const poly: Polyline = [];
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      poly.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
    }
    add(poly, el);
  });

  if (!paths.length) {
    throw new Error(tr("Tidak menemukan path/garis di SVG."));
  }

  return paths.map((p) => simplifyPath(p));
}
