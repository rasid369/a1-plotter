import { textPaths } from "./text-engine";
import { boxTextLayout } from "./text-box";
import type { Point, Polyline, TextSource } from "./types";

const STEP = 0.4;

function densify(stroke: Polyline): Polyline {
  const out: Point[] = [stroke[0]];
  for (let i = 1; i < stroke.length; i++) {
    const a = stroke[i - 1];
    const b = stroke[i];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / STEP));
    for (let k = 1; k <= n; k++) {
      out.push({
        x: a.x + ((b.x - a.x) * k) / n,
        y: a.y + ((b.y - a.y) * k) / n,
      });
    }
  }
  return out;
}

function singleLine(source: TextSource): Polyline[] {
  const text = source.text.replace(/\r?\n/g, " ");
  return textPaths(text, { ...source, align: "left" }).map(densify);
}

function xRange(strokes: Polyline[]): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const s of strokes) {
    for (const p of s) {
      if (p.x < min) min = p.x;
      if (p.x > max) max = p.x;
    }
  }
  return min === Infinity ? { min: 0, max: 0 } : { min, max };
}

export function circleTextPaths(source: TextSource): Polyline[] {
  const strokes = singleLine(source);
  const { min, max } = xRange(strokes);
  const mid = (min + max) / 2;
  const R = Math.max(1, source.radius ?? 30);
  const rot = ((source.startAngle ?? 0) * Math.PI) / 180;
  const inside = !!source.inside;
  return strokes.map((stroke) =>
    stroke.map((p) => {
      const s = p.x - mid;
      if (!inside) {
        const phi = Math.PI / 2 - rot - s / R;
        const r = R + p.y;
        return { x: r * Math.cos(phi), y: r * Math.sin(phi) };
      }
      const phi = -Math.PI / 2 - rot + s / R;
      const r = R - p.y;
      return { x: r * Math.cos(phi), y: r * Math.sin(phi) };
    }),
  );
}

export function longestPath(paths: Polyline[]): Polyline | null {
  let best: Polyline | null = null;
  let bestLen = 0;
  for (const path of paths) {
    let len = 0;
    for (let i = 1; i < path.length; i++)
      len += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    if (len > bestLen) {
      bestLen = len;
      best = path;
    }
  }
  return best;
}

type Walker = {
  total: number;
  at: (s: number) => { p: Point; nx: number; ny: number };
};

function makeWalker(path: Polyline): Walker {
  const cum = [0];
  for (let i = 1; i < path.length; i++) {
    cum.push(
      cum[i - 1] +
        Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y),
    );
  }
  const total = cum[cum.length - 1];
  let hint = 1;
  return {
    total,
    at(s) {
      const t = Math.min(total, Math.max(0, s));
      if (hint >= cum.length || cum[hint - 1] > t) hint = 1;
      while (hint < cum.length - 1 && cum[hint] < t) hint++;
      const a = path[hint - 1];
      const b = path[hint];
      const seg = cum[hint] - cum[hint - 1] || 1;
      const u = (t - cum[hint - 1]) / seg;
      const tx = (b.x - a.x) / seg;
      const ty = (b.y - a.y) / seg;
      return {
        p: { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u },
        nx: -ty,
        ny: tx,
      };
    },
  };
}

/** Bends single-line text along a guide polyline given in bed coordinates (Y up). */
export function pathTextPaths(
  source: TextSource,
  guide: Polyline | null,
): Polyline[] {
  if (!guide || guide.length < 2) return singleLine(source);
  const walker = makeWalker(source.pathReverse ? [...guide].reverse() : guide);
  const offset = source.pathOffset ?? 0;
  const out: Polyline[] = [];
  for (const stroke of singleLine(source)) {
    let current: Point[] = [];
    for (const p of stroke) {
      const s = p.x + offset;
      if (s < 0 || s > walker.total) {
        if (current.length >= 2) out.push(current);
        current = [];
        continue;
      }
      const w = walker.at(s);
      current.push({ x: w.p.x + w.nx * p.y, y: w.p.y + w.ny * p.y });
    }
    if (current.length >= 2) out.push(current);
  }
  return out;
}

export function textLayoutPaths(
  source: TextSource,
  guide?: Polyline | null,
): Polyline[] {
  if (source.layout === "circle") return circleTextPaths(source);
  if (source.layout === "path") return pathTextPaths(source, guide ?? null);
  if (source.boxWidth !== undefined) return boxTextLayout(source).paths;
  return textPaths(source.text, source);
}
