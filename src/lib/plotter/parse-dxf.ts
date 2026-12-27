import type { SvgLayer } from "./parse-svg";
import type { Point, Polyline } from "./types";

type Pair = { code: number; value: string };

type RawEntity = {
  type: string;
  layer: string;
  colorIndex?: number;
  trueColor?: number;
  pairs: Pair[];
  vertices?: Array<{ x: number; y: number; bulge: number }>;
  closedFlag?: number;
};

type BlockDef = {
  name: string;
  baseX: number;
  baseY: number;
  entities: RawEntity[];
};

const INSUNITS_TO_MM: Record<number, number> = {
  0: 1, // Unitless -> assume mm
  1: 25.4, // Inches
  2: 304.8, // Feet
  4: 1, // Millimeters
  5: 10, // Centimeters
  6: 1000, // Meters
};

/** Standard AutoCAD Color Index (ACI) mapping for common CAD layer colors. */
const ACI_COLORS: Record<number, string> = {
  1: "#ef4444", // Red
  2: "#eab308", // Yellow
  3: "#22c55e", // Green
  4: "#06b6d4", // Cyan
  5: "#3b82f6", // Blue
  6: "#d946ef", // Magenta
  7: "#d6e0e5", // White / default
  8: "#64748b", // Dark gray
  9: "#94a3b8", // Light gray
  10: "#dc2626",
  30: "#f97316", // Orange
  40: "#f59e0b",
  50: "#84cc16",
  90: "#10b981",
  130: "#0ea5e9",
  150: "#2563eb",
  170: "#6366f1",
  200: "#a855f7",
  220: "#ec4899",
};

function aciToHex(aci?: number, trueColor?: number): string | undefined {
  if (trueColor !== undefined && trueColor >= 0) {
    return `#${(trueColor & 0xffffff).toString(16).padStart(6, "0")}`;
  }
  if (aci === undefined) return undefined;
  const idx = Math.abs(Math.trunc(aci));
  if (idx === 0 || idx === 256) return undefined;
  if (ACI_COLORS[idx]) return ACI_COLORS[idx];
  // Hue approximation for remaining ACI colors (10..249)
  if (idx >= 10 && idx <= 249) {
    const hue = ((idx - 10) / 240) * 360;
    const h = hue / 60;
    const c = 0.72;
    const x = c * (1 - Math.abs((h % 2) - 1));
    let r = 0;
    let g = 0;
    let b = 0;
    if (h < 1) [r, g, b] = [c, x, 0];
    else if (h < 2) [r, g, b] = [x, c, 0];
    else if (h < 3) [r, g, b] = [0, c, x];
    else if (h < 4) [r, g, b] = [0, x, c];
    else if (h < 5) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    const toByte = (v: number) => Math.round((v + 0.18) * 255).toString(16).padStart(2, "0");
    return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
  }
  return undefined;
}

function tokenizeDxf(text: string): Pair[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const pairs: Pair[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number.parseInt(lines[i].trim(), 10);
    if (!Number.isFinite(code)) continue;
    pairs.push({ code, value: lines[i + 1].trim() });
  }
  return pairs;
}

function num(v: string | undefined, fallback = 0): number {
  if (v === undefined) return fallback;
  const n = Number.parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
}

function bulgeArcPoints(a: Point, b: Point, bulge: number, unitScale = 1): Point[] {
  if (Math.abs(bulge) < 1e-6) return [b];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const chord = Math.hypot(dx, dy);
  if (chord < 1e-6) return [b];
  const theta = 4 * Math.atan(bulge);
  const sinHalf = Math.sin(theta / 2);
  if (Math.abs(sinHalf) < 1e-6) return [b];
  const r = Math.abs(chord / (2 * sinHalf));
  const halfAngle = theta / 2;
  const cotHalf = Math.cos(halfAngle) / Math.sin(halfAngle);
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const cx = mx - (dy * cotHalf) / 2;
  const cy = my + (dx * cotHalf) / 2;
  const startAngle = Math.atan2(a.y - cy, a.x - cx);
  const rMm = Math.max(r * unitScale, 1);
  const steps = Math.max(4, Math.min(72, Math.ceil((Math.abs(theta) * rMm) / 1.5)));
  const out: Point[] = [];
  for (let s = 1; s <= steps; s++) {
    const ang = startAngle + (theta * s) / steps;
    out.push({ x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang) });
  }
  return out;
}

function polylineFromVertices(
  verts: Array<{ x: number; y: number; bulge: number }>,
  closed: boolean,
  unitScale = 1,
): Polyline[] {
  if (verts.length < 2) return [];
  const pts: Point[] = [{ x: verts[0].x, y: verts[0].y }];
  for (let i = 0; i < verts.length - 1; i++) {
    pts.push(...bulgeArcPoints(verts[i], verts[i + 1], verts[i].bulge, unitScale));
  }
  if (closed) {
    const last = verts[verts.length - 1];
    pts.push(...bulgeArcPoints(last, verts[0], last.bulge, unitScale));
  }
  return pts.length >= 2 ? [pts] : [];
}

function evalBSpline(
  degree: number,
  knots: number[],
  ctrl: Point[],
  t: number,
): Point {
  const n = ctrl.length - 1;
  const p = Math.min(degree, n);
  let k = p;
  for (let i = p; i <= n; i++) {
    if (t >= knots[i] && t < knots[i + 1]) {
      k = i;
      break;
    }
  }
  if (t >= knots[n + 1]) k = n;

  const d: Point[] = [];
  for (let j = 0; j <= p; j++) {
    const idx = Math.max(0, Math.min(n, k - p + j));
    d.push({ x: ctrl[idx].x, y: ctrl[idx].y });
  }
  for (let r = 1; r <= p; r++) {
    for (let j = p; j >= r; j--) {
      const i = k - p + j;
      const denom = knots[i + 1 + p - r] - knots[i];
      const alpha = Math.abs(denom) < 1e-12 ? 0 : (t - knots[i]) / denom;
      d[j] = {
        x: (1 - alpha) * d[j - 1].x + alpha * d[j].x,
        y: (1 - alpha) * d[j - 1].y + alpha * d[j].y,
      };
    }
  }
  return d[p];
}

function entityToPaths(
  ent: RawEntity,
  blocks: Map<string, BlockDef>,
  unitScale = 1,
  depth = 0,
): Array<{ layer: string; color?: string; paths: Polyline[] }> {
  const get = (code: number, fallback = 0) => {
    const found = ent.pairs.find((p) => p.code === code);
    return found ? num(found.value, fallback) : fallback;
  };
  const getStr = (code: number) => ent.pairs.find((p) => p.code === code)?.value ?? "";
  const entColor = aciToHex(ent.colorIndex, ent.trueColor);

  if (ent.type === "LINE") {
    const p0: Point = { x: get(10), y: get(20) };
    const p1: Point = { x: get(11), y: get(21) };
    if (Math.hypot(p1.x - p0.x, p1.y - p0.y) < 1e-6) return [];
    return [{ layer: ent.layer, color: entColor, paths: [[p0, p1]] }];
  }

  if (ent.type === "LWPOLYLINE") {
    const verts: Array<{ x: number; y: number; bulge: number }> = [];
    let closed = false;
    for (const p of ent.pairs) {
      if (p.code === 70) {
        closed = (Math.trunc(num(p.value)) & 1) !== 0;
      } else if (p.code === 10) {
        verts.push({ x: num(p.value), y: 0, bulge: 0 });
      } else if (p.code === 20 && verts.length > 0) {
        verts[verts.length - 1].y = num(p.value);
      } else if (p.code === 42 && verts.length > 0) {
        verts[verts.length - 1].bulge = num(p.value);
      }
    }
    const paths = polylineFromVertices(verts, closed, unitScale);
    return paths.length ? [{ layer: ent.layer, color: entColor, paths }] : [];
  }

  if (ent.type === "POLYLINE") {
    const closed = ((ent.closedFlag ?? 0) & 1) !== 0;
    const paths = polylineFromVertices(ent.vertices ?? [], closed, unitScale);
    return paths.length ? [{ layer: ent.layer, color: entColor, paths }] : [];
  }

  if (ent.type === "CIRCLE") {
    const cx = get(10);
    const cy = get(20);
    const r = Math.abs(get(40));
    if (r < 1e-6) return [];
    const steps = Math.max(24, Math.min(128, Math.ceil((2 * Math.PI * r * unitScale) / 1.2)));
    const pts: Point[] = [];
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    }
    return [{ layer: ent.layer, color: entColor, paths: [pts] }];
  }

  if (ent.type === "ARC") {
    const cx = get(10);
    const cy = get(20);
    const r = Math.abs(get(40));
    if (r < 1e-6) return [];
    const startDeg = get(50);
    let endDeg = get(51);
    while (endDeg <= startDeg) endDeg += 360;
    const spanRad = ((endDeg - startDeg) * Math.PI) / 180;
    const startRad = (startDeg * Math.PI) / 180;
    const steps = Math.max(8, Math.min(128, Math.ceil((spanRad * r * unitScale) / 1.2)));
    const pts: Point[] = [];
    for (let i = 0; i <= steps; i++) {
      const a = startRad + (spanRad * i) / steps;
      pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    }
    return [{ layer: ent.layer, color: entColor, paths: [pts] }];
  }

  if (ent.type === "ELLIPSE") {
    const cx = get(10);
    const cy = get(20);
    const mx = get(11);
    const my = get(21);
    const ratio = Math.abs(get(40, 1));
    const majorLen = Math.hypot(mx, my);
    if (majorLen < 1e-6) return [];
    const rot = Math.atan2(my, mx);
    const a = majorLen;
    const b = majorLen * ratio;
    const t0 = get(41, 0);
    let t1 = get(42, Math.PI * 2);
    if (t1 <= t0) t1 += Math.PI * 2;
    const span = t1 - t0;
    const steps = Math.max(
      20,
      Math.min(128, Math.ceil((span * Math.max(a, b) * unitScale) / 1.5)),
    );
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const pts: Point[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = t0 + (span * i) / steps;
      const lx = a * Math.cos(t);
      const ly = b * Math.sin(t);
      pts.push({ x: cx + lx * cos - ly * sin, y: cy + lx * sin + ly * cos });
    }
    return [{ layer: ent.layer, color: entColor, paths: [pts] }];
  }

  if (ent.type === "SPLINE") {
    const degree = Math.max(1, Math.min(5, Math.trunc(get(71, 3))));
    const knots: number[] = [];
    const ctrl: Point[] = [];
    const fit: Point[] = [];
    for (const p of ent.pairs) {
      if (p.code === 40) knots.push(num(p.value));
      else if (p.code === 10) ctrl.push({ x: num(p.value), y: 0 });
      else if (p.code === 20 && ctrl.length > 0) ctrl[ctrl.length - 1].y = num(p.value);
      else if (p.code === 11) fit.push({ x: num(p.value), y: 0 });
      else if (p.code === 21 && fit.length > 0) fit[fit.length - 1].y = num(p.value);
    }

    if (ctrl.length >= 2) {
      const n = ctrl.length;
      const p = Math.min(degree, n - 1);
      const validKnots =
        knots.length >= n + p + 1
          ? knots
          : Array.from({ length: n + p + 1 }, (_, i) =>
              i <= p ? 0 : i >= n ? 1 : (i - p) / (n - p),
            );
      const tMin = validKnots[p];
      const tMax = validKnots[n];
      if (tMax > tMin) {
        const samples = Math.max(16, Math.min(200, n * 10));
        const pts: Point[] = [];
        for (let i = 0; i <= samples; i++) {
          const t = tMin + ((tMax - tMin) * i) / samples;
          pts.push(evalBSpline(p, validKnots, ctrl, t));
        }
        return [{ layer: ent.layer, color: entColor, paths: [pts] }];
      }
      return [{ layer: ent.layer, color: entColor, paths: [ctrl] }];
    }
    if (fit.length >= 2) {
      return [{ layer: ent.layer, color: entColor, paths: [fit] }];
    }
    return [];
  }

  if (ent.type === "INSERT" && depth < 6) {
    const blockName = getStr(2);
    const block = blocks.get(blockName);
    if (!block) return [];
    const tx = get(10);
    const ty = get(20);
    const sx = get(41, 1) || 1;
    const sy = get(42, 1) || 1;
    const rotRad = (get(50, 0) * Math.PI) / 180;
    const cos = Math.cos(rotRad);
    const sin = Math.sin(rotRad);
    const results: Array<{ layer: string; color?: string; paths: Polyline[] }> = [];
    const childScale = unitScale * Math.max(Math.abs(sx), Math.abs(sy));
    for (const child of block.entities) {
      for (const item of entityToPaths(child, blocks, childScale, depth + 1)) {
        const layer = item.layer === "0" ? ent.layer : item.layer;
        const transformed = item.paths.map((poly) =>
          poly.map((pt) => {
            const lx = (pt.x - block.baseX) * sx;
            const ly = (pt.y - block.baseY) * sy;
            return {
              x: tx + lx * cos - ly * sin,
              y: ty + lx * sin + ly * cos,
            };
          }),
        );
        results.push({ layer, color: item.color ?? entColor, paths: transformed });
      }
    }
    return results;
  }

  return [];
}

function collectEntities(pairs: Pair[], startIndex: number, stopValue: string): {
  entities: RawEntity[];
  nextIndex: number;
} {
  const entities: RawEntity[] = [];
  let i = startIndex;
  while (i < pairs.length) {
    const pair = pairs[i];
    const upper = pair.value.toUpperCase();
    if (pair.code === 0 && (upper === stopValue || upper === "ENDSEC" || upper === "EOF")) {
      return { entities, nextIndex: i };
    }
    if (pair.code !== 0) {
      i++;
      continue;
    }
    const type = pair.value.toUpperCase();
    i++;
    const entPairs: Pair[] = [];
    let layer = "0";
    let colorIndex: number | undefined;
    let trueColor: number | undefined;
    let closedFlag = 0;

    while (i < pairs.length && pairs[i].code !== 0) {
      const cur = pairs[i];
      if (cur.code === 8) layer = cur.value || "0";
      else if (cur.code === 62) colorIndex = Math.trunc(num(cur.value));
      else if (cur.code === 420) trueColor = Math.trunc(num(cur.value));
      else if (cur.code === 70) closedFlag = Math.trunc(num(cur.value));
      entPairs.push(cur);
      i++;
    }

    if (type === "POLYLINE") {
      const vertices: Array<{ x: number; y: number; bulge: number }> = [];
      while (i < pairs.length) {
        if (pairs[i].code === 0 && pairs[i].value.toUpperCase() === "SEQEND") {
          i++;
          while (i < pairs.length && pairs[i].code !== 0) i++;
          break;
        }
        if (pairs[i].code === 0 && pairs[i].value.toUpperCase() === "VERTEX") {
          i++;
          let vx = 0;
          let vy = 0;
          let vb = 0;
          while (i < pairs.length && pairs[i].code !== 0) {
            if (pairs[i].code === 10) vx = num(pairs[i].value);
            else if (pairs[i].code === 20) vy = num(pairs[i].value);
            else if (pairs[i].code === 42) vb = num(pairs[i].value);
            i++;
          }
          vertices.push({ x: vx, y: vy, bulge: vb });
        } else {
          break;
        }
      }
      entities.push({ type, layer, colorIndex, trueColor, pairs: entPairs, vertices, closedFlag });
    } else {
      entities.push({ type, layer, colorIndex, trueColor, pairs: entPairs });
    }
  }
  return { entities, nextIndex: i };
}

/**
 * Parses an ASCII DXF CAD file into millimeter polylines grouped by CAD layer.
 * Supports $INSUNITS scaling, LAYER ACI/truecolor palettes, BLOCK/INSERT,
 * LINE, LWPOLYLINE (with bulge arcs), POLYLINE/VERTEX, CIRCLE, ARC, ELLIPSE, and SPLINE.
 */
export function parseDxfLayers(text: string): SvgLayer[] {
  const pairs = tokenizeDxf(text);
  let unitScale = 1;
  const layerColors = new Map<string, string>();
  const blocks = new Map<string, BlockDef>();
  let entities: RawEntity[] = [];

  let i = 0;
  while (i < pairs.length) {
    if (pairs[i].code === 0 && pairs[i].value.toUpperCase() === "SECTION") {
      const secName = pairs[i + 1]?.code === 2 ? pairs[i + 1].value.toUpperCase() : "";
      i += 2;
      if (secName === "HEADER") {
        let curVar = "";
        while (i < pairs.length && !(pairs[i].code === 0 && pairs[i].value.toUpperCase() === "ENDSEC")) {
          if (pairs[i].code === 9) curVar = pairs[i].value.toUpperCase();
          else if (curVar === "$INSUNITS" && pairs[i].code === 70) {
            const code = Math.trunc(num(pairs[i].value));
            unitScale = INSUNITS_TO_MM[code] ?? 1;
          }
          i++;
        }
      } else if (secName === "TABLES") {
        while (i < pairs.length && !(pairs[i].code === 0 && pairs[i].value.toUpperCase() === "ENDSEC")) {
          if (pairs[i].code === 0 && pairs[i].value.toUpperCase() === "LAYER") {
            i++;
            let name = "";
            let aci: number | undefined;
            let tc: number | undefined;
            while (i < pairs.length && pairs[i].code !== 0) {
              if (pairs[i].code === 2) name = pairs[i].value;
              else if (pairs[i].code === 62) aci = Math.trunc(num(pairs[i].value));
              else if (pairs[i].code === 420) tc = Math.trunc(num(pairs[i].value));
              i++;
            }
            const hex = aciToHex(aci, tc);
            if (name && hex) layerColors.set(name, hex);
          } else {
            i++;
          }
        }
      } else if (secName === "BLOCKS") {
        while (i < pairs.length && !(pairs[i].code === 0 && pairs[i].value.toUpperCase() === "ENDSEC")) {
          if (pairs[i].code === 0 && pairs[i].value.toUpperCase() === "BLOCK") {
            i++;
            let name = "";
            let baseX = 0;
            let baseY = 0;
            while (i < pairs.length && pairs[i].code !== 0) {
              if (pairs[i].code === 2) name = pairs[i].value;
              else if (pairs[i].code === 10) baseX = num(pairs[i].value);
              else if (pairs[i].code === 20) baseY = num(pairs[i].value);
              i++;
            }
            const res = collectEntities(pairs, i, "ENDBLK");
            i = res.nextIndex;
            if (i < pairs.length && pairs[i].code === 0 && pairs[i].value.toUpperCase() === "ENDBLK") {
              i++;
              while (i < pairs.length && pairs[i].code !== 0) i++;
            }
            if (name) blocks.set(name, { name, baseX, baseY, entities: res.entities });
          } else {
            i++;
          }
        }
      } else if (secName === "ENTITIES") {
        const res = collectEntities(pairs, i, "ENDSEC");
        entities = res.entities;
        i = res.nextIndex;
      } else {
        while (i < pairs.length && !(pairs[i].code === 0 && pairs[i].value.toUpperCase() === "ENDSEC")) {
          i++;
        }
      }
    } else {
      i++;
    }
  }

  const byLayer = new Map<string, { color?: string; paths: Polyline[] }>();
  for (const ent of entities) {
    for (const item of entityToPaths(ent, blocks, unitScale)) {
      const scaled =
        unitScale === 1
          ? item.paths
          : item.paths.map((poly) =>
              poly.map((pt) => ({ x: pt.x * unitScale, y: pt.y * unitScale })),
            );
      const key = item.layer || "0";
      const bucket = byLayer.get(key) ?? {
        color: layerColors.get(key) ?? item.color,
        paths: [],
      };
      if (!bucket.color && item.color) bucket.color = item.color;
      bucket.paths.push(...scaled);
      byLayer.set(key, bucket);
    }
  }

  const layers: SvgLayer[] = [];
  for (const [name, data] of byLayer.entries()) {
    if (data.paths.length > 0) {
      layers.push({ name, color: data.color, paths: data.paths });
    }
  }
  return layers;
}

/** Convenience helper returning all DXF paths flattened in millimeter coordinates. */
export function parseDxf(text: string): Polyline[] {
  return parseDxfLayers(text).flatMap((l) => l.paths);
}
