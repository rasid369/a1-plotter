import { boundsOf, pathLength, simplifyPath } from "./geometry";
import { MAX_POINTS, resample } from "./modifiers";
import { makeNoise, makeRng } from "./rng";
import { closedRings, fillRings, offsetPaths, type FillKind } from "./shape-ops";
import type { Point, Polyline } from "./types";
import type { ParamSpec, ParamValues } from "./generators/types";
import { bool, num, str } from "./generators/types";

const DEG = Math.PI / 180;

export type AdvModifierTool = {
  id: string;
  label: string;
  /** Short plain-English explanation shown below the selector. */
  description?: string;
  /** One-click parameter presets for common outcomes. */
  presets?: Array<{ id: string; label: string; values: Partial<ParamValues> }>;
  params: ParamSpec[];
  /** "each": every selected object on its own. "pair": the first two selected objects. */
  input: "each" | "pair";
  /** Result is inserted below the source ("under") or replaces/accompanies it ("normal"). */
  layer?: "under" | "normal";
  /** Param that defaults to the pen tip width when the pen has a custom tip. */
  tipParam?: string;
  /** Returns null when the result would be too heavy. */
  run: (inputs: Polyline[][], p: ParamValues) => Polyline[] | null;
};

const seed = (): ParamSpec => ({ id: "seed", label: "Seed", type: "seed", default: 1 });

function tooHeavy(paths: Polyline[]): boolean {
  let n = 0;
  for (const p of paths) n += p.length;
  return n > MAX_POINTS;
}

function chaikin(path: Polyline, iterations: number): Polyline {
  let cur = path;
  const closed =
    cur.length > 2 &&
    Math.hypot(cur[0].x - cur[cur.length - 1].x, cur[0].y - cur[cur.length - 1].y) < 1e-6;
  for (let it = 0; it < iterations; it++) {
    const next: Polyline = closed ? [] : [cur[0]];
    for (let i = 1; i < cur.length; i++) {
      const a = cur[i - 1];
      const b = cur[i];
      next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
      next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    if (closed) next.push({ ...next[0] });
    else next.push(cur[cur.length - 1]);
    cur = next;
    if (cur.length > MAX_POINTS) break;
  }
  return cur;
}

function joinNear(paths: Polyline[], tol: number): Polyline[] | null {
  if (paths.length > 4000) return null;
  const rest = paths.map((p) => p.slice());
  const out: Polyline[] = [];
  const d = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  while (rest.length) {
    let cur = rest.pop()!;
    for (;;) {
      let bi = -1;
      let bestD = tol;
      let rev = false;
      let atHead = false;
      for (let i = 0; i < rest.length; i++) {
        const q = rest[i];
        const tail = cur[cur.length - 1];
        const head = cur[0];
        const cand: Array<[number, boolean, boolean]> = [
          [d(tail, q[0]), false, false],
          [d(tail, q[q.length - 1]), true, false],
          [d(head, q[q.length - 1]), false, true],
          [d(head, q[0]), true, true],
        ];
        for (const [dd, r, h] of cand) {
          if (dd <= bestD) {
            bestD = dd;
            bi = i;
            rev = r;
            atHead = h;
          }
        }
      }
      if (bi < 0) break;
      let q = rest.splice(bi, 1)[0];
      if (rev) q = q.slice().reverse();
      cur = atHead ? [...q, ...cur] : [...cur, ...q];
    }
    out.push(cur);
  }
  return out;
}

const lineEdit: AdvModifierTool = {
  id: "line-edit",
  label: "Line Edit",
  description: "Clean up, smooth, join, or add a hand-drawn jitter to existing lines.",
  presets: [
    { id: "clean", label: "Clean up", values: { op: "simplify", amount: 0.25 } },
    { id: "smooth", label: "Smooth", values: { op: "smooth", amount: 2 } },
    { id: "sketch", label: "Sketchy", values: { op: "jitter", amount: 0.45 } },
  ],
  input: "each",
  params: [
    { id: "op", label: "Operation", type: "select", default: "simplify", options: [
      { value: "simplify", label: "Simplify points" },
      { value: "smooth", label: "Smooth corners" },
      { value: "jitter", label: "Jitter (hand drawn)" },
      { value: "join", label: "Join nearby ends" },
      { value: "prune", label: "Remove short lines" },
      { value: "reverse", label: "Reverse direction" },
    ] },
    { id: "amount", label: "Count", type: "number", default: 0.2, min: 0, max: 50, step: 0.05, digits: 2 },
    seed(),
  ],
  run: ([paths], p) => {
    const op = str(p, "op");
    const amount = num(p, "amount");
    switch (op) {
      case "simplify":
        return paths.map((x) => simplifyPath(x, amount));
      case "smooth":
        return paths.map((x) => chaikin(x, Math.max(1, Math.min(6, Math.round(amount)))));
      case "jitter": {
        const res = resample(paths, 0.6);
        if (!res) return null;
        const noise = makeNoise(makeRng(num(p, "seed")));
        return res.map((x) =>
          x.map((pt) => ({
            x: pt.x + noise(pt.x * 0.4, pt.y * 0.4) * amount,
            y: pt.y + noise(pt.x * 0.4 + 31.7, pt.y * 0.4 - 17.3) * amount,
          })),
        );
      }
      case "join":
        return joinNear(paths, amount);
      case "prune":
        return paths.filter((x) => pathLength(x) >= amount);
      default:
        return paths.map((x) => x.slice().reverse());
    }
  },
};

const hatch: AdvModifierTool = {
  id: "hatch",
  label: "Hatch",
  description: "Artistic hatching inside closed shapes with optional outline.",
  presets: [
    { id: "fine", label: "Fine 45°", values: { kind: "lines", spacing: 0.8, angle: 45, outline: true } },
    { id: "cross", label: "Crosshatch", values: { kind: "grid", spacing: 1.4, angle: 45, outline: true } },
    { id: "spiral", label: "Spiral", values: { kind: "spiral", spacing: 1.5, angle: 0, outline: false } },
  ],
  tipParam: "spacing",
  input: "each",
  params: [
    { id: "kind", label: "Fill pattern", type: "select", default: "lines", options: [
      { value: "lines", label: "Line" },
      { value: "grid", label: "Cross grid" },
      { value: "hexagon", label: "Hexagon" },
      { value: "spiral", label: "Spiral" },
    ] },
    { id: "spacing", label: "Spacing", type: "number", default: 1.2, min: 0.1, max: 20, step: 0.05, digits: 2, suffix: "mm" },
    { id: "angle", label: "Angle", type: "number", default: 45, min: 0, max: 180, step: 5, suffix: "deg" },
    { id: "outline", label: "Include outline", type: "toggle", default: true },
  ],
  run: ([paths], p) => {
    const rings = closedRings(paths);
    if (!rings.length) return [];
    const res = fillRings(rings, {
      kind: str(p, "kind") as FillKind,
      spacing: num(p, "spacing"),
      angle: num(p, "angle"),
      connect: true,
      autoAngle: false,
    });
    if (!res) return null;
    return bool(p, "outline") ? [...rings, ...res] : res;
  },
};

const underlay: AdvModifierTool = {
  id: "underlay",
  label: "Underlay / Overlay",
  description: "Adds concentric halo rings behind or inside a shape.",
  presets: [
    { id: "halo", label: "Soft halo", values: { direction: "out", distance: 1.2, count: 3, fill: false } },
    { id: "echo", label: "Dense echo", values: { direction: "out", distance: 0.8, count: 6, fill: false } },
    { id: "inset", label: "Inset rings", values: { direction: "in", distance: 1.2, count: 3, fill: false } },
  ],
  tipParam: "distance",
  input: "each",
  layer: "under",
  params: [
    { id: "direction", label: "Direction", type: "select", default: "out", options: [
      { value: "out", label: "Underlay (rings outward)" },
      { value: "in", label: "Overlay (rings inward)" },
    ] },
    { id: "distance", label: "Ring spacing", type: "number", default: 1, min: 0.1, max: 20, step: 0.05, digits: 2, suffix: "mm" },
    { id: "count", label: "Ring count", type: "number", default: 3, min: 1, max: 30, step: 1 },
    { id: "fill", label: "Line fill inside", type: "toggle", default: false },
  ],
  run: ([paths], p) => {
    const dir = str(p, "direction") === "in" ? -1 : 1;
    const res = offsetPaths(paths, {
      distance: dir * num(p, "distance"),
      count: num(p, "count"),
      join: "round",
    });
    if (!bool(p, "fill")) return res;
    const rings = closedRings(paths);
    const hatchRes = fillRings(rings, { kind: "lines", spacing: num(p, "distance"), angle: 45, connect: true, autoAngle: false });
    return hatchRes ? [...res, ...hatchRes] : null;
  },
};

function resampleRing(path: Polyline, n: number): Polyline {
  const lens: number[] = [0];
  for (let i = 1; i < path.length; i++)
    lens.push(lens[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
  const total = lens[lens.length - 1] || 1;
  const out: Polyline = [];
  let j = 1;
  for (let k = 0; k <= n; k++) {
    const d = (total * k) / n;
    while (j < path.length - 1 && lens[j] < d) j++;
    const seg = lens[j] - lens[j - 1] || 1;
    const t = Math.min(1, Math.max(0, (d - lens[j - 1]) / seg));
    out.push({
      x: path[j - 1].x + (path[j].x - path[j - 1].x) * t,
      y: path[j - 1].y + (path[j].y - path[j - 1].y) * t,
    });
  }
  return out;
}

const morph: AdvModifierTool = {
  id: "morph",
  label: "Morph / Loft",
  description: "Blends between two selected paths with smooth in-between steps.",
  presets: [
    { id: "clean", label: "8 steps", values: { steps: 8, ends: true } },
    { id: "dense", label: "20 steps", values: { steps: 20, ends: true } },
  ],
  input: "pair",
  params: [
    { id: "steps", label: "In-between steps", type: "number", default: 12, min: 1, max: 100, step: 1 },
    { id: "ends", label: "Include start and end shapes", type: "toggle", default: true },
  ],
  run: ([a, b], p) => {
    const pa = a.reduce((m, x) => (pathLength(x) > pathLength(m) ? x : m), a[0]);
    const pb = b.reduce((m, x) => (pathLength(x) > pathLength(m) ? x : m), b[0]);
    if (!pa || !pb) return [];
    const n = 240;
    const ra = resampleRing(pa, n);
    const rb = resampleRing(pb, n);
    const steps = Math.round(num(p, "steps"));
    const out: Polyline[] = [];
    const lo = bool(p, "ends") ? 0 : 1;
    const hi = bool(p, "ends") ? steps + 1 : steps;
    for (let s = lo; s <= hi; s++) {
      const t = s / (steps + 1);
      out.push(ra.map((pt, i) => ({ x: pt.x + (rb[i].x - pt.x) * t, y: pt.y + (rb[i].y - pt.y) * t })));
    }
    return tooHeavy(out) ? null : out;
  },
};

const anamorph: AdvModifierTool = {
  id: "anamorph",
  label: "Anamorph",
  description: "Warps artwork into a curved arc, polar ring, or perspective tilt.",
  presets: [
    { id: "mirror", label: "Cylinder arc", values: { mode: "cylinder", arc: 180, inner: 0.3, taper: 0.5 } },
    { id: "ring", label: "Polar ring", values: { mode: "polar", arc: 360, inner: 0.35, taper: 0.5 } },
    { id: "tilt", label: "Perspective", values: { mode: "perspective", arc: 180, inner: 0.3, taper: 0.55 } },
  ],
  input: "each",
  params: [
    { id: "mode", label: "Type", type: "select", default: "cylinder", options: [
      { value: "cylinder", label: "Cylinder mirror" },
      { value: "polar", label: "Circular (polar)" },
      { value: "perspective", label: "Perspective" },
    ] },
    { id: "arc", label: "Arc angle", type: "number", default: 180, min: 30, max: 360, step: 5, suffix: "deg" },
    { id: "inner", label: "Inner radius", type: "number", default: 0.3, min: 0, max: 0.9, step: 0.05, digits: 2 },
    { id: "taper", label: "Taper", type: "number", default: 0.5, min: 0, max: 0.95, step: 0.05, digits: 2 },
  ],
  run: ([paths], p) => {
    const res = resample(paths, 0.5);
    if (!res) return null;
    const b = boundsOf(res);
    const w = Math.max(1e-6, b.maxX - b.minX);
    const h = Math.max(1e-6, b.maxY - b.minY);
    const mode = str(p, "mode");
    const arc = num(p, "arc") * DEG;
    const inner = num(p, "inner");
    const taper = num(p, "taper");
    const R = Math.max(w, h) / 2;
    return res.map((path) =>
      path.map((pt) => {
        const u = (pt.x - b.minX) / w;
        const v = (pt.y - b.minY) / h;
        if (mode === "perspective") {
          const scale = 1 - taper * v;
          return { x: b.minX + w / 2 + (u - 0.5) * w * scale, y: b.minY + v * h * (1 - taper * 0.3 * v) };
        }
        const along = mode === "polar" ? v : u;
        const across = mode === "polar" ? u : v;
        const a = Math.PI / 2 + arc / 2 - along * arc;
        const r = (inner + (1 - inner) * across) * R * 1.4;
        return { x: b.minX + w / 2 + Math.cos(a) * r, y: b.minY + Math.sin(a) * r };
      }),
    );
  },
};

const shatter: AdvModifierTool = {
  id: "shatter",
  label: "Shatter",
  description: "Splits lines into grid tiles and scatters them outward.",
  presets: [
    { id: "subtle", label: "Gentle crack", values: { cols: 5, rows: 5, spread: 2.5, rotate: 8, explode: true } },
    { id: "burst", label: "Explode", values: { cols: 8, rows: 8, spread: 8, rotate: 28, explode: true } },
  ],
  input: "each",
  params: [
    { id: "cols", label: "Fragment columns", type: "number", default: 6, min: 1, max: 30, step: 1 },
    { id: "rows", label: "Fragment rows", type: "number", default: 6, min: 1, max: 30, step: 1 },
    { id: "spread", label: "Spread", type: "number", default: 4, min: 0, max: 50, step: 0.5, digits: 1, suffix: "mm" },
    { id: "rotate", label: "Random rotation", type: "number", default: 15, min: 0, max: 180, step: 1, suffix: "deg" },
    { id: "explode", label: "Move away from centre", type: "toggle", default: true },
    seed(),
  ],
  run: ([paths], p) => {
    const res = resample(paths, 0.6);
    if (!res) return null;
    const b = boundsOf(res);
    const w = Math.max(1e-6, b.maxX - b.minX);
    const h = Math.max(1e-6, b.maxY - b.minY);
    const cols = Math.round(num(p, "cols"));
    const rows = Math.round(num(p, "rows"));
    const rng = makeRng(num(p, "seed"));
    const cx = b.minX + w / 2;
    const cy = b.minY + h / 2;
    const xf = new Map<number, { dx: number; dy: number; rot: number; ox: number; oy: number }>();
    const cellOf = (pt: Point) => {
      const i = Math.min(cols - 1, Math.max(0, Math.floor(((pt.x - b.minX) / w) * cols)));
      const j = Math.min(rows - 1, Math.max(0, Math.floor(((pt.y - b.minY) / h) * rows)));
      return j * cols + i;
    };
    const get = (k: number) => {
      let t = xf.get(k);
      if (!t) {
        const i = k % cols;
        const j = Math.floor(k / cols);
        const ox = b.minX + ((i + 0.5) / cols) * w;
        const oy = b.minY + ((j + 0.5) / rows) * h;
        const spread = num(p, "spread");
        let dx = (rng() - 0.5) * 2 * spread;
        let dy = (rng() - 0.5) * 2 * spread;
        if (bool(p, "explode")) {
          const vx = ox - cx;
          const vy = oy - cy;
          const len = Math.hypot(vx, vy) || 1;
          const f = (len / (Math.hypot(w, h) / 2)) * spread;
          dx += (vx / len) * f;
          dy += (vy / len) * f;
        }
        t = { dx, dy, rot: (rng() - 0.5) * 2 * num(p, "rotate") * DEG, ox, oy };
        xf.set(k, t);
      }
      return t;
    };
    const out: Polyline[] = [];
    for (const path of res) {
      let cur: Polyline = [];
      let curCell = -1;
      for (const pt of path) {
        const k = cellOf(pt);
        const t = get(k);
        const c = Math.cos(t.rot);
        const s = Math.sin(t.rot);
        const x = pt.x - t.ox;
        const y = pt.y - t.oy;
        const q = { x: t.ox + x * c - y * s + t.dx, y: t.oy + x * s + y * c + t.dy };
        if (k !== curCell && cur.length) {
          if (cur.length > 1) out.push(cur);
          cur = [];
        }
        curCell = k;
        cur.push(q);
      }
      if (cur.length > 1) out.push(cur);
    }
    return out;
  },
};

const droop: AdvModifierTool = {
  id: "droop",
  label: "Droop",
  description: "Pulls upper paths downward as if affected by gravity.",
  presets: [
    { id: "subtle", label: "Subtle", values: { amount: 6, power: 1.5, sag: true } },
    { id: "heavy", label: "Heavy", values: { amount: 22, power: 1.8, sag: true } },
  ],
  input: "each",
  params: [
    { id: "amount", label: "Drop amount", type: "number", default: 10, min: 0, max: 100, step: 0.5, digits: 1, suffix: "mm" },
    { id: "power", label: "Curvature", type: "number", default: 1.5, min: 0.3, max: 5, step: 0.1, digits: 1 },
    { id: "sag", label: "Sag in the middle", type: "toggle", default: true },
  ],
  run: ([paths], p) => {
    const res = resample(paths, 0.5);
    if (!res) return null;
    const b = boundsOf(res);
    const w = Math.max(1e-6, b.maxX - b.minX);
    const h = Math.max(1e-6, b.maxY - b.minY);
    const amount = num(p, "amount");
    const power = num(p, "power");
    const sag = bool(p, "sag");
    return res.map((path) =>
      path.map((pt) => {
        const rise = Math.pow((pt.y - b.minY) / h, power);
        const across = sag ? Math.sin(((pt.x - b.minX) / w) * Math.PI) : 1;
        return { x: pt.x, y: pt.y - amount * rise * (0.25 + 0.75 * across) };
      }),
    );
  },
};

function pathKey(path: Polyline): string {
  const a = path[0];
  const b = path[path.length - 1];
  const lo = path[Math.floor((path.length - 1) / 2)];
  const hi = path[Math.ceil((path.length - 1) / 2)];
  const mx = (lo.x + hi.x) * 0.5;
  const my = (lo.y + hi.y) * 0.5;
  const p1 = `${Math.round(a.x * 5)},${Math.round(a.y * 5)}`;
  const p2 = `${Math.round(b.x * 5)},${Math.round(b.y * 5)}`;
  const pm = `${Math.round(mx * 5)},${Math.round(my * 5)}`;
  return p1 < p2 ? `${p1}|${pm}|${p2}|${path.length}` : `${p2}|${pm}|${p1}|${path.length}`;
}

const lineFilter: AdvModifierTool = {
  id: "line-filter",
  label: "Filter",
  description: "Remove tiny specks, drop duplicate overlapping lines, or thin dense plots.",
  presets: [
    {
      id: "dedupe",
      label: "Clean & dedupe",
      values: { minLength: 0.6, maxLength: 0, keepEvery: 1, keepPercent: 100, dropDuplicates: true },
    },
    {
      id: "thin-half",
      label: "Thin 50%",
      values: { minLength: 0.5, maxLength: 0, keepEvery: 2, keepPercent: 100, dropDuplicates: true },
    },
    {
      id: "organic-drop",
      label: "Organic fade",
      values: { minLength: 0.5, maxLength: 0, keepEvery: 1, keepPercent: 65, dropDuplicates: false },
    },
  ],
  input: "each",
  params: [
    { id: "minLength", label: "Min length", hint: "Drops paths shorter than this (0 = off).", type: "number", default: 0.6, min: 0, max: 200, step: 0.2, digits: 1, suffix: "mm" },
    { id: "maxLength", label: "Max length", hint: "Drops paths longer than this (0 = no limit).", type: "number", default: 0, min: 0, max: 2000, step: 5, digits: 0, suffix: "mm" },
    { id: "keepEvery", label: "Keep every Nth", type: "number", default: 1, min: 1, max: 20, step: 1, advanced: true },
    { id: "keepPercent", label: "Random keep", type: "number", default: 100, min: 5, max: 100, step: 5, suffix: "%", advanced: true },
    { id: "dropDuplicates", label: "Drop duplicate lines", hint: "Removes overlapping identical lines so the pen does not re-draw them.", type: "toggle", default: true },
    { ...seed(), advanced: true },
  ],
  run: ([paths], p) => {
    const minL = num(p, "minLength");
    const maxL = num(p, "maxLength");
    const stride = Math.max(1, Math.round(num(p, "keepEvery")));
    const pct = Math.max(0, Math.min(100, num(p, "keepPercent"))) / 100;
    const dedupe = bool(p, "dropDuplicates");
    const rng = makeRng(num(p, "seed"));
    const seen = new Set<string>();
    const out: Polyline[] = [];
    let idx = 0;
    for (const path of paths) {
      if (path.length < 2) continue;
      const len = pathLength(path);
      if (minL > 0 && len < minL) continue;
      if (maxL > 0 && len > maxL) continue;
      if (dedupe) {
        const key = pathKey(path);
        if (seen.has(key)) continue;
        seen.add(key);
      }
      if (idx++ % stride !== 0) continue;
      if (pct < 1 && rng() > pct) continue;
      out.push(path);
    }
    return out;
  },
};

export const ADV_MODIFIERS: AdvModifierTool[] = [
  lineEdit,
  lineFilter,
  hatch,
  underlay,
  morph,
  anamorph,
  shatter,
  droop,
];

export const PEN_PALETTES: Array<{ id: string; label: string; colors: string[] }> = [
  { id: "classic", label: "Classic", colors: ["#111111", "#d62828", "#1d4ed8", "#15803d", "#f59e0b", "#7c3aed"] },
  { id: "pastel", label: "Pastel", colors: ["#f8a5c2", "#a2d2ff", "#b9fbc0", "#ffd6a5", "#cdb4db", "#fdffb6"] },
  { id: "earth", label: "Earth", colors: ["#3d2b1f", "#8c5a2b", "#b08968", "#606c38", "#283618", "#bc6c25"] },
  { id: "ocean", label: "Ocean", colors: ["#03045e", "#0077b6", "#00b4d8", "#90e0ef", "#2a9d8f", "#264653"] },
  { id: "sunset", label: "Sunset", colors: ["#370617", "#9d0208", "#e85d04", "#faa307", "#ffd60a", "#6a040f"] },
  { id: "mono", label: "Monochrome", colors: ["#000000", "#333333", "#666666", "#999999"] },
];
