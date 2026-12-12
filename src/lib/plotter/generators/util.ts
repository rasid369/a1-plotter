import {
  DEFAULT_HERSHEY_FONT,
  hersheyLineWidth,
  hersheyTextPaths,
} from "../hershey";
import type { Point, Polyline } from "../types";
import type { ParamSpec } from "./types";

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const seedParam = (): ParamSpec => ({
  id: "seed",
  label: "Seed",
  type: "seed",
  default: 1,
});

export function circlePath(cx: number, cy: number, r: number, steps = 64): Polyline {
  const out: Polyline = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * TAU;
    out.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return out;
}

export function arcPath(
  cx: number,
  cy: number,
  r: number,
  a0: number,
  a1: number,
  steps = 24,
): Polyline {
  const out: Polyline = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    out.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return out;
}

export function rectPath(x: number, y: number, w: number, h: number): Polyline {
  return [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
    { x, y },
  ];
}

export function line(x0: number, y0: number, x1: number, y1: number): Polyline {
  return [
    { x: x0, y: y0 },
    { x: x1, y: y1 },
  ];
}

/** Collects segments, drops duplicates and chains them into fewer polylines. */
export class SegmentSet {
  private seen = new Set<string>();
  private segs: Array<[Point, Point]> = [];

  private key(p: Point) {
    return `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)}`;
  }

  add(a: Point, b: Point) {
    const ka = this.key(a);
    const kb = this.key(b);
    if (ka === kb) return;
    const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
    if (this.seen.has(k)) return;
    this.seen.add(k);
    this.segs.push([a, b]);
  }

  paths(): Polyline[] {
    return chainFast(this.segs, 1000);
  }
}

export function textPaths(
  text: string,
  x: number,
  y: number,
  size: number,
  align: "left" | "center" | "right" = "left",
): Polyline[] {
  const opts = {
    font: DEFAULT_HERSHEY_FONT,
    size,
    letterSpacing: size * 0.12,
    lineSpacing: 1,
    align: "left" as const,
  };
  const w = hersheyLineWidth(text, opts);
  const dx = align === "center" ? -w / 2 : align === "right" ? -w : 0;
  return hersheyTextPaths(text, opts).map((p) =>
    p.map((pt) => ({ x: pt.x + x + dx, y: pt.y + y })),
  );
}

export function mod(a: number, n: number) {
  return ((a % n) + n) % n;
}

export function gcd(a: number, b: number): number {
  a = Math.abs(Math.round(a));
  b = Math.abs(Math.round(b));
  while (b) [a, b] = [b, a % b];
  return a || 1;
}

/** Linear-time chaining of segments whose end points coincide after rounding to 1/q. */
export function chainFast(segs: Array<[Point, Point]>, q = 1000): Polyline[] {
  const key = (p: Point) => `${Math.round(p.x * q)},${Math.round(p.y * q)}`;
  const keys = segs.map(([a, b]) => [key(a), key(b)] as const);
  const ends = new Map<string, number[]>();
  const add = (k: string, i: number) => {
    const l = ends.get(k);
    if (l) l.push(i);
    else ends.set(k, [i]);
  };
  keys.forEach(([ka, kb], i) => {
    if (ka === kb) return;
    add(ka, i);
    add(kb, i);
  });
  const used = new Uint8Array(segs.length);
  const extend = (path: Polyline, startKey: string) => {
    let k = startKey;
    for (;;) {
      const list = ends.get(k);
      const next = list?.find((i) => !used[i]);
      if (next === undefined) return;
      used[next] = 1;
      const [a, b] = segs[next];
      const [ka] = keys[next];
      if (ka === k) {
        path.push(b);
        k = keys[next][1];
      } else {
        path.push(a);
        k = ka;
      }
    }
  };
  const out: Polyline[] = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i] || keys[i][0] === keys[i][1]) continue;
    used[i] = 1;
    const fwd: Polyline = [segs[i][0], segs[i][1]];
    extend(fwd, keys[i][1]);
    const back: Polyline = [];
    extend(back, keys[i][0]);
    out.push(back.length ? [...back.reverse(), ...fwd] : fwd);
  }
  return out;
}
