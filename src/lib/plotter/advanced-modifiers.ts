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
  input: "each",
  params: [
    { id: "op", label: "Operasi", type: "select", default: "simplify", options: [
      { value: "simplify", label: "Sederhanakan titik" },
      { value: "smooth", label: "Haluskan sudut" },
      { value: "jitter", label: "Goyangkan (tangan)" },
      { value: "join", label: "Gabungkan ujung berdekatan" },
      { value: "prune", label: "Hapus garis pendek" },
      { value: "reverse", label: "Balik arah" },
    ] },
    { id: "amount", label: "Jumlah", type: "number", default: 0.2, min: 0, max: 50, step: 0.05, digits: 2 },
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
  tipParam: "spacing",
  input: "each",
  params: [
    { id: "kind", label: "Pola isi", type: "select", default: "lines", options: [
      { value: "lines", label: "Garis" },
      { value: "grid", label: "Kisi silang" },
      { value: "hexagon", label: "Heksagon" },
      { value: "spiral", label: "Spiral" },
    ] },
    { id: "spacing", label: "Jarak", type: "number", default: 1.2, min: 0.1, max: 20, step: 0.05, digits: 2, suffix: "mm" },
    { id: "angle", label: "Sudut", type: "number", default: 45, min: 0, max: 180, step: 5, suffix: "deg" },
    { id: "outline", label: "Sertakan garis tepi", type: "toggle", default: true },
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
  tipParam: "distance",
  input: "each",
  layer: "under",
  params: [
    { id: "direction", label: "Arah", type: "select", default: "out", options: [
      { value: "out", label: "Underlay (cincin keluar)" },
      { value: "in", label: "Overlay (cincin ke dalam)" },
    ] },
    { id: "distance", label: "Jarak cincin", type: "number", default: 1, min: 0.1, max: 20, step: 0.05, digits: 2, suffix: "mm" },
    { id: "count", label: "Jumlah cincin", type: "number", default: 3, min: 1, max: 30, step: 1 },
    { id: "fill", label: "Isi garis di dalam", type: "toggle", default: false },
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
  input: "pair",
  params: [
    { id: "steps", label: "Langkah antara", type: "number", default: 12, min: 1, max: 100, step: 1 },
    { id: "ends", label: "Sertakan bentuk awal dan akhir", type: "toggle", default: true },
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
  input: "each",
  params: [
    { id: "mode", label: "Jenis", type: "select", default: "cylinder", options: [
      { value: "cylinder", label: "Cermin silinder" },
      { value: "polar", label: "Melingkar (polar)" },
      { value: "perspective", label: "Perspektif" },
    ] },
    { id: "arc", label: "Sudut busur", type: "number", default: 180, min: 30, max: 360, step: 5, suffix: "deg" },
    { id: "inner", label: "Radius dalam", type: "number", default: 0.3, min: 0, max: 0.9, step: 0.05, digits: 2 },
    { id: "taper", label: "Penyempitan", type: "number", default: 0.5, min: 0, max: 0.95, step: 0.05, digits: 2 },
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
  input: "each",
  params: [
    { id: "cols", label: "Kolom pecahan", type: "number", default: 6, min: 1, max: 30, step: 1 },
    { id: "rows", label: "Baris pecahan", type: "number", default: 6, min: 1, max: 30, step: 1 },
    { id: "spread", label: "Sebaran", type: "number", default: 4, min: 0, max: 50, step: 0.5, digits: 1, suffix: "mm" },
    { id: "rotate", label: "Rotasi acak", type: "number", default: 15, min: 0, max: 180, step: 1, suffix: "deg" },
    { id: "explode", label: "Menjauh dari pusat", type: "toggle", default: true },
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
  input: "each",
  params: [
    { id: "amount", label: "Jumlah turun", type: "number", default: 10, min: 0, max: 100, step: 0.5, digits: 1, suffix: "mm" },
    { id: "power", label: "Kelengkungan", type: "number", default: 1.5, min: 0.3, max: 5, step: 0.1, digits: 1 },
    { id: "sag", label: "Melorot di tengah", type: "toggle", default: true },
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

export const ADV_MODIFIERS: AdvModifierTool[] = [
  lineEdit,
  hatch,
  underlay,
  morph,
  anamorph,
  shatter,
  droop,
];

export const PEN_PALETTES: Array<{ id: string; label: string; colors: string[] }> = [
  { id: "classic", label: "Klasik", colors: ["#111111", "#d62828", "#1d4ed8", "#15803d", "#f59e0b", "#7c3aed"] },
  { id: "pastel", label: "Pastel", colors: ["#f8a5c2", "#a2d2ff", "#b9fbc0", "#ffd6a5", "#cdb4db", "#fdffb6"] },
  { id: "earth", label: "Bumi", colors: ["#3d2b1f", "#8c5a2b", "#b08968", "#606c38", "#283618", "#bc6c25"] },
  { id: "ocean", label: "Laut", colors: ["#03045e", "#0077b6", "#00b4d8", "#90e0ef", "#2a9d8f", "#264653"] },
  { id: "sunset", label: "Senja", colors: ["#370617", "#9d0208", "#e85d04", "#faa307", "#ffd60a", "#6a040f"] },
  { id: "mono", label: "Monokrom", colors: ["#000000", "#333333", "#666666", "#999999"] },
];
