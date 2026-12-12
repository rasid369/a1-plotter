import { makeNoise } from "../rng";
import type { Point, Polyline } from "../types";
import { contourLines } from "./patterns-structure";
import {
  DEG,
  TAU,
  chainFast,
  circlePath,
  seedParam,
} from "./util";
import {
  GenerationCancelled,
  MAX_GENERATED_POINTS,
  bool,
  num,
  str,
  yieldToUi,
  type GenContext,
  type GeneratorTool,
} from "./types";

/** Awaits the UI every `every` iterations and reports progress; throws when cancelled. */
async function tick(ctx: GenContext, i: number, total: number, every: number) {
  if (i % every !== 0) return;
  ctx.progress(Math.min(1, i / total));
  await yieldToUi();
  if (ctx.cancelled()) throw new GenerationCancelled();
}

const growth: GeneratorTool = {
  id: "growth",
  group: "generative",
  label: "Growth (garis tumbuh)",
  params: [
    { id: "iterations", label: "Iterasi", type: "number", default: 260, min: 40, max: 1200, step: 10 },
    { id: "maxNodes", label: "Maks. titik", type: "number", default: 2500, min: 200, max: 8000, step: 100 },
    { id: "repel", label: "Tolakan", type: "number", default: 1, min: 0.2, max: 3, step: 0.1, digits: 1 },
    { id: "trail", label: "Jejak (jumlah cincin)", type: "number", default: 1, min: 1, max: 24, step: 1 },
    seedParam(),
  ],
  run: async (p, ctx) => {
    const iterations = num(p, "iterations");
    const maxNodes = num(p, "maxNodes");
    const repel = num(p, "repel");
    const trail = Math.round(num(p, "trail"));
    const maxEdge = 0.1;
    const radius = 0.22;
    let nodes: Point[] = Array.from({ length: 36 }, (_, i) => ({
      x: Math.cos((i / 36) * TAU) * 0.6,
      y: Math.sin((i / 36) * TAU) * 0.6,
    }));
    const rings: Polyline[] = [];
    const every = Math.max(1, Math.floor(iterations / trail));
    for (let it = 1; it <= iterations; it++) {
      const n = nodes.length;
      const cell = radius;
      const grid = new Map<number, number[]>();
      const key = (x: number, y: number) => Math.floor(x / cell) * 73856093 + Math.floor(y / cell) * 19349663;
      nodes.forEach((q, i) => {
        const k = key(q.x, q.y);
        const l = grid.get(k);
        if (l) l.push(i);
        else grid.set(k, [i]);
      });
      const fx = new Float64Array(n);
      const fy = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const a = nodes[(i + n - 1) % n];
        const b = nodes[(i + 1) % n];
        const q = nodes[i];
        fx[i] += ((a.x + b.x) / 2 - q.x) * 0.5;
        fy[i] += ((a.y + b.y) / 2 - q.y) * 0.5;
        const gx = Math.floor(q.x / cell);
        const gy = Math.floor(q.y / cell);
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const l = grid.get(((gx + dx) * 73856093) + ((gy + dy) * 19349663));
            if (!l) continue;
            for (const j of l) {
              if (j === i) continue;
              const ex = q.x - nodes[j].x;
              const ey = q.y - nodes[j].y;
              const d2 = ex * ex + ey * ey;
              if (d2 > radius * radius || d2 < 1e-12) continue;
              const d = Math.sqrt(d2);
              const f = ((radius - d) / radius) * 0.045 * repel;
              fx[i] += (ex / d) * f;
              fy[i] += (ey / d) * f;
            }
          }
        fx[i] += (ctx.rng() - 0.5) * 0.002;
        fy[i] += (ctx.rng() - 0.5) * 0.002;
      }
      const next: Point[] = [];
      for (let i = 0; i < n; i++) {
        const q = { x: nodes[i].x + fx[i], y: nodes[i].y + fy[i] };
        next.push(q);
      }
      const grown: Point[] = [];
      for (let i = 0; i < n; i++) {
        const a = next[i];
        const b = next[(i + 1) % n];
        grown.push(a);
        if (Math.hypot(a.x - b.x, a.y - b.y) > maxEdge && grown.length + (n - i) < maxNodes) {
          grown.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        }
      }
      nodes = grown;
      if (it % every === 0 && rings.length < trail - 1) rings.push([...nodes, nodes[0]]);
      await tick(ctx, it, iterations, 4);
    }
    rings.push([...nodes, nodes[0]]);
    return rings;
  },
};

const turing: GeneratorTool = {
  id: "turing",
  group: "generative",
  label: "Turing (reaksi-difusi)",
  params: [
    { id: "preset", label: "Pola", type: "select", default: "worms", options: [
      { value: "spots", label: "Bintik" },
      { value: "worms", label: "Cacing" },
      { value: "maze", label: "Labirin" },
      { value: "coral", label: "Karang" },
    ] },
    { id: "grid", label: "Resolusi grid", type: "number", default: 110, min: 40, max: 200, step: 10 },
    { id: "steps", label: "Langkah simulasi", type: "number", default: 5000, min: 1000, max: 20000, step: 500 },
    { id: "levels", label: "Jumlah kontur", type: "number", default: 2, min: 1, max: 6, step: 1 },
    seedParam(),
  ],
  run: async (p, ctx) => {
    const presets: Record<string, [number, number]> = {
      spots: [0.035, 0.065],
      worms: [0.078, 0.061],
      maze: [0.029, 0.057],
      coral: [0.0545, 0.062],
    };
    const [F, K] = presets[str(p, "preset")] ?? presets.worms;
    const N = Math.round(num(p, "grid"));
    const steps = Math.round(num(p, "steps"));
    const U = new Float32Array(N * N).fill(1);
    const V = new Float32Array(N * N);
    for (let k = 0; k < 14; k++) {
      const cx = Math.floor(ctx.rng() * (N - 12)) + 6;
      const cy = Math.floor(ctx.rng() * (N - 12)) + 6;
      for (let y = -3; y <= 3; y++)
        for (let x = -3; x <= 3; x++) {
          V[(cy + y) * N + cx + x] = 0.5 + ctx.rng() * 0.1;
          U[(cy + y) * N + cx + x] = 0.25;
        }
    }
    let U2 = new Float32Array(N * N);
    let V2 = new Float32Array(N * N);
    let u = U;
    let v = V;
    const Du = 0.16;
    const Dv = 0.08;
    for (let s = 1; s <= steps; s++) {
      for (let y = 0; y < N; y++) {
        const ym = ((y + N - 1) % N) * N;
        const yp = ((y + 1) % N) * N;
        const yy = y * N;
        for (let x = 0; x < N; x++) {
          const xm = (x + N - 1) % N;
          const xp = (x + 1) % N;
          const i = yy + x;
          const uu = u[i];
          const vv = v[i];
          const lu = u[ym + x] + u[yp + x] + u[yy + xm] + u[yy + xp] - 4 * uu;
          const lv = v[ym + x] + v[yp + x] + v[yy + xm] + v[yy + xp] - 4 * vv;
          const r = uu * vv * vv;
          U2[i] = uu + Du * lu - r + F * (1 - uu);
          V2[i] = vv + Dv * lv + r - (F + K) * vv;
        }
      }
      [u, U2] = [U2, u];
      [v, V2] = [V2, v];
      await tick(ctx, s, steps, 100);
    }
    const field = new Float32Array((N + 1) * (N + 1));
    for (let y = 0; y <= N; y++)
      for (let x = 0; x <= N; x++) field[y * (N + 1) + x] = v[(y % N) * N + (x % N)];
    let lo = Infinity;
    let hi = -Infinity;
    for (const f of field) {
      lo = Math.min(lo, f);
      hi = Math.max(hi, f);
    }
    const levels = Math.round(num(p, "levels"));
    const out: Polyline[] = [];
    for (let l = 0; l < levels; l++) {
      const t = lo + (hi - lo) * (0.28 + (l * 0.16) / Math.max(1, levels));
      out.push(...contourLines(field, N, N, t - 1e-9, t + 1e-9, 1));
    }
    return out;
  },
};

const crystal: GeneratorTool = {
  id: "crystal",
  group: "generative",
  label: "Crystal (DLA)",
  params: [
    { id: "particles", label: "Jumlah partikel", type: "number", default: 1800, min: 200, max: 8000, step: 100 },
    { id: "stick", label: "Peluang menempel", type: "number", default: 0.9, min: 0.1, max: 1, step: 0.05, digits: 2 },
    { id: "symmetry", label: "Simetri", type: "number", default: 1, min: 1, max: 12, step: 1 },
    seedParam(),
  ],
  run: async (p, ctx) => {
    const total = Math.round(num(p, "particles"));
    const stick = num(p, "stick");
    const sym = Math.round(num(p, "symmetry"));
    const S = 420;
    const grid = new Int32Array(S * S).fill(-1);
    const px: number[] = [];
    const py: number[] = [];
    const parent: number[] = [];
    const c = S / 2;
    const place = (x: number, y: number, par: number) => {
      grid[y * S + x] = px.length;
      px.push(x);
      py.push(y);
      parent.push(par);
    };
    place(c, c, -1);
    let rMax = 2;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    let guard = 0;
    while (px.length < total && guard++ < total * 400) {
      const a = ctx.rng() * TAU;
      const launch = rMax + 6;
      let x = Math.round(c + Math.cos(a) * launch);
      let y = Math.round(c + Math.sin(a) * launch);
      for (let step = 0; step < 40000; step++) {
        const d = dirs[Math.floor(ctx.rng() * 4)];
        x += d[0];
        y += d[1];
        const dx = x - c;
        const dy = y - c;
        const r2 = dx * dx + dy * dy;
        if (r2 > (launch + 12) * (launch + 12) || x < 2 || y < 2 || x >= S - 2 || y >= S - 2) break;
        if (r2 > (rMax + 3) * (rMax + 3)) continue;
        let hit = -1;
        for (const e of dirs) {
          const g = grid[(y + e[1]) * S + x + e[0]];
          if (g >= 0) {
            hit = g;
            break;
          }
        }
        if (hit >= 0 && grid[y * S + x] < 0 && ctx.rng() < stick) {
          place(x, y, hit);
          rMax = Math.max(rMax, Math.sqrt(r2));
          break;
        }
      }
      await tick(ctx, px.length, total, 25);
      if (rMax > c - 14) break;
    }
    const segs: Array<[Point, Point]> = [];
    for (let i = 1; i < px.length; i++) {
      const j = parent[i];
      for (let k = 0; k < sym; k++) {
        const a = (k / sym) * TAU;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const f = (x: number, y: number): Point => ({
          x: (x - c) * ca - (y - c) * sa,
          y: (x - c) * sa + (y - c) * ca,
        });
        segs.push([f(px[i], py[i]), f(px[j], py[j])]);
      }
    }
    return chainFast(segs, 100);
  },
};

const marbling: GeneratorTool = {
  id: "marbling",
  group: "generative",
  label: "Marbling",
  params: [
    { id: "lines", label: "Jumlah garis", type: "number", default: 70, min: 10, max: 200, step: 1 },
    { id: "drops", label: "Tetes tinta", type: "number", default: 6, min: 0, max: 40, step: 1 },
    { id: "combs", label: "Sapuan sisir", type: "number", default: 3, min: 0, max: 12, step: 1 },
    { id: "radius", label: "Ukuran tetes", type: "number", default: 0.14, min: 0.05, max: 0.5, step: 0.01, digits: 2 },
    seedParam(),
  ],
  run: async (p, ctx) => {
    const n = Math.round(num(p, "lines"));
    const drops = Math.round(num(p, "drops"));
    const combs = Math.round(num(p, "combs"));
    const R = num(p, "radius");
    const per = 400;
    const paths: Polyline[] = [];
    for (let i = 0; i < n; i++) {
      const y = i / (n - 1);
      paths.push(Array.from({ length: per + 1 }, (_, k) => ({ x: k / per, y })));
    }
    const ops: Array<(q: Point) => Point> = [];
    for (let d = 0; d < drops; d++) {
      const cx = ctx.rng();
      const cy = ctx.rng();
      const r = R * (0.4 + ctx.rng() * 0.8);
      ops.push((q) => {
        const dx = q.x - cx;
        const dy = q.y - cy;
        const d2 = dx * dx + dy * dy || 1e-9;
        const f = Math.sqrt(1 + (r * r) / d2);
        return { x: cx + dx * f, y: cy + dy * f };
      });
    }
    for (let c = 0; c < combs; c++) {
      const vertical = ctx.rng() < 0.5;
      const pos = ctx.rng();
      const amp = 0.08 + ctx.rng() * 0.12;
      const sharp = 0.02 + ctx.rng() * 0.05;
      ops.push((q) => {
        const dist = (vertical ? q.x : q.y) - pos;
        const w = amp * Math.exp(-Math.abs(dist) / sharp) * Math.sign(dist || 1) * 0.5;
        return vertical ? { x: q.x, y: q.y + w } : { x: q.x + w, y: q.y };
      });
    }
    let cur = paths;
    for (let o = 0; o < ops.length; o++) {
      cur = cur.map((path) => path.map(ops[o]));
      await tick(ctx, o + 1, ops.length, 1);
    }
    return cur;
  },
};

const spinArt: GeneratorTool = {
  id: "spin-art",
  group: "generative",
  label: "Spin Art",
  params: [
    { id: "arms", label: "Jumlah lengan", type: "number", default: 120, min: 10, max: 400, step: 5 },
    { id: "twist", label: "Putaran", type: "number", default: 1.2, min: 0, max: 6, step: 0.1, digits: 1 },
    { id: "curve", label: "Kelengkungan", type: "number", default: 1.6, min: 0.5, max: 4, step: 0.1, digits: 1 },
    { id: "wobble", label: "Goyangan", type: "number", default: 0.25, min: 0, max: 1, step: 0.05, digits: 2 },
    { id: "rings", label: "Cincin tengah kosong", type: "number", default: 0.08, min: 0, max: 0.5, step: 0.01, digits: 2 },
    seedParam(),
  ],
  run: (p, ctx) => {
    const arms = Math.round(num(p, "arms"));
    const twist = num(p, "twist") * TAU;
    const curve = num(p, "curve");
    const wob = num(p, "wobble");
    const hole = num(p, "rings");
    const noise = makeNoise(ctx.rng);
    const out: Polyline[] = [];
    for (let a = 0; a < arms; a++) {
      const a0 = (a / arms) * TAU;
      const reach = 0.55 + ctx.rng() * 0.45;
      const phase = ctx.rng() * 100;
      const path: Polyline = [];
      for (let k = 0; k <= 120; k++) {
        const t = k / 120;
        const r = hole + (reach - hole) * t;
        const ang = a0 + twist * Math.pow(t, curve) + noise(t * 3, phase) * wob * t;
        path.push({ x: Math.cos(ang) * r, y: Math.sin(ang) * r });
      }
      out.push(path);
    }
    return out;
  },
};

const fern: GeneratorTool = {
  id: "fern",
  group: "generative",
  label: "Fern (IFS)",
  params: [
    { id: "preset", label: "Bentuk", type: "select", default: "fern", options: [
      { value: "fern", label: "Pakis" },
      { value: "tree", label: "Pohon fraktal" },
      { value: "frond", label: "Daun palma" },
    ] },
    { id: "depth", label: "Kedalaman", type: "number", default: 9, min: 3, max: 14, step: 1 },
    { id: "detail", label: "Ukuran terkecil", type: "number", default: 0.012, min: 0.003, max: 0.05, step: 0.001, digits: 3 },
    { id: "bend", label: "Lengkung", type: "number", default: 0, min: -20, max: 20, step: 1, suffix: "deg" },
  ],
  run: (p) => {
    type M = [number, number, number, number, number, number];
    const apply = (m: M, x: number, y: number): Point => ({
      x: m[0] * x + m[1] * y + m[4],
      y: m[2] * x + m[3] * y + m[5],
    });
    const mul = (a: M, b: M): M => [
      a[0] * b[0] + a[1] * b[2],
      a[0] * b[1] + a[1] * b[3],
      a[2] * b[0] + a[3] * b[2],
      a[2] * b[1] + a[3] * b[3],
      a[0] * b[4] + a[1] * b[5] + a[4],
      a[2] * b[4] + a[3] * b[5] + a[5],
    ];
    const bend = num(p, "bend") * DEG;
    const cb = Math.cos(bend);
    const sb = Math.sin(bend);
    const presets: Record<string, M[]> = {
      fern: [
        [0.85 * cb, 0.04 - 0.85 * sb * 0, -0.04 + 0.85 * sb, 0.85 * cb, 0, 1.6],
        [0.2, -0.26, 0.23, 0.22, 0, 1.6],
        [-0.15, 0.28, 0.26, 0.24, 0, 0.44],
      ],
      tree: [
        [0.7 * cb, -0.7 * sb, 0.7 * sb, 0.7 * cb, 0, 1],
        [0.55 * Math.cos(0.5), -0.55 * Math.sin(0.5), 0.55 * Math.sin(0.5), 0.55 * Math.cos(0.5), 0, 0.8],
        [0.55 * Math.cos(-0.5), -0.55 * Math.sin(-0.5), 0.55 * Math.sin(-0.5), 0.55 * Math.cos(-0.5), 0, 0.8],
      ],
      frond: [
        [0.9 * cb, -0.9 * sb, 0.9 * sb, 0.9 * cb, 0, 0.9],
        [0.35 * Math.cos(1.1), -0.35 * Math.sin(1.1), 0.35 * Math.sin(1.1), 0.35 * Math.cos(1.1), 0, 0.5],
        [0.35 * Math.cos(-1.1), -0.35 * Math.sin(-1.1), 0.35 * Math.sin(-1.1), 0.35 * Math.cos(-1.1), 0, 0.5],
      ],
    };
    const maps = presets[str(p, "preset")] ?? presets.fern;
    const maxDepth = num(p, "depth");
    const minLen = num(p, "detail");
    const out: Polyline[] = [];
    const stack: Array<{ m: M; d: number }> = [{ m: [1, 0, 0, 1, 0, 0], d: 0 }];
    let guard = 0;
    while (stack.length && guard++ < 120000) {
      const { m, d } = stack.pop()!;
      const a = apply(m, 0, 0);
      const b = apply(m, 0, 1);
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < minLen || d > maxDepth) continue;
      out.push([a, b]);
      for (const f of maps) stack.push({ m: mul(m, f), d: d + 1 });
    }
    return out;
  },
};

const circuit: GeneratorTool = {
  id: "circuit",
  group: "generative",
  label: "Circuit (jalur sirkuit)",
  params: [
    { id: "traces", label: "Jumlah jalur", type: "number", default: 90, min: 5, max: 400, step: 5 },
    { id: "cells", label: "Ukuran grid", type: "number", default: 60, min: 20, max: 140, step: 5 },
    { id: "turn", label: "Peluang belok", type: "number", default: 0.18, min: 0, max: 0.6, step: 0.02, digits: 2 },
    { id: "pads", label: "Bantalan di ujung", type: "toggle", default: true },
    seedParam(),
  ],
  run: (p, ctx) => {
    const N = Math.round(num(p, "cells"));
    const traces = Math.round(num(p, "traces"));
    const turn = num(p, "turn");
    const pads = bool(p, "pads");
    const occ = new Uint8Array(N * N);
    const D = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
    const free = (x: number, y: number) => x > 0 && y > 0 && x < N - 1 && y < N - 1 && !occ[y * N + x];
    const out: Polyline[] = [];
    for (let t = 0; t < traces; t++) {
      let x = 1 + Math.floor(ctx.rng() * (N - 2));
      let y = 1 + Math.floor(ctx.rng() * (N - 2));
      if (!free(x, y)) continue;
      let dir = Math.floor(ctx.rng() * 8);
      const path: Polyline = [{ x, y }];
      occ[y * N + x] = 1;
      for (let s = 0; s < N * 2; s++) {
        let nd = dir;
        if (ctx.rng() < turn) nd = (dir + (ctx.rng() < 0.5 ? 1 : 7)) % 8;
        let moved = false;
        for (const cand of [nd, (nd + 1) % 8, (nd + 7) % 8]) {
          const nx = x + D[cand][0];
          const ny = y + D[cand][1];
          const diagBlock = D[cand][0] !== 0 && D[cand][1] !== 0 && (occ[y * N + nx] && occ[ny * N + x]);
          if (free(nx, ny) && !diagBlock) {
            x = nx;
            y = ny;
            dir = cand;
            occ[y * N + x] = 1;
            path.push({ x, y });
            moved = true;
            break;
          }
        }
        if (!moved) break;
      }
      if (path.length > 2) {
        const simp: Polyline = [path[0]];
        for (let i = 1; i < path.length - 1; i++) {
          const a = path[i - 1];
          const b = path[i];
          const c = path[i + 1];
          if ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) !== 0) simp.push(b);
        }
        simp.push(path[path.length - 1]);
        out.push(simp);
        if (pads) {
          out.push(circlePath(path[0].x, path[0].y, 0.38, 12));
          out.push(circlePath(path[path.length - 1].x, path[path.length - 1].y, 0.38, 12));
        }
      }
    }
    return out;
  },
};

const attractor: GeneratorTool = {
  id: "attractor",
  group: "generative",
  label: "Attractor",
  params: [
    { id: "type", label: "Jenis", type: "select", default: "lorenz", options: [
      { value: "lorenz", label: "Lorenz" },
      { value: "clifford", label: "Clifford" },
      { value: "dejong", label: "De Jong" },
      { value: "aizawa", label: "Aizawa" },
    ] },
    { id: "points", label: "Jumlah titik", type: "number", default: 12000, min: 1000, max: 120000, step: 1000 },
    { id: "a", label: "Parameter a", type: "number", default: -1.4, min: -3, max: 3, step: 0.05, digits: 2 },
    { id: "b", label: "Parameter b", type: "number", default: 1.6, min: -3, max: 3, step: 0.05, digits: 2 },
    { id: "c", label: "Parameter c", type: "number", default: 1, min: -3, max: 3, step: 0.05, digits: 2 },
    { id: "d", label: "Parameter d", type: "number", default: 0.7, min: -3, max: 3, step: 0.05, digits: 2 },
  ],
  run: (p) => {
    const type = str(p, "type");
    const n = Math.min(MAX_GENERATED_POINTS - 10, Math.round(num(p, "points")));
    const [a, b, c, d] = [num(p, "a"), num(p, "b"), num(p, "c"), num(p, "d")];
    const path: Polyline = [];
    if (type === "lorenz") {
      let x = 0.1;
      let y = 0;
      let z = 0;
      const dt = 0.005;
      for (let i = 0; i < n; i++) {
        const dx = 10 * (y - x);
        const dy = x * (28 - z) - y;
        const dz = x * y - (8 / 3) * z;
        x += dx * dt;
        y += dy * dt;
        z += dz * dt;
        path.push({ x, y: z });
      }
    } else if (type === "aizawa") {
      let x = 0.1;
      let y = 0;
      let z = 0;
      const dt = 0.01;
      for (let i = 0; i < n; i++) {
        const dx = (z - 0.7) * x - 3.5 * y;
        const dy = 3.5 * x + (z - 0.7) * y;
        const dz = 0.6 + 0.95 * z - (z * z * z) / 3 - (x * x + y * y) * (1 + 0.25 * z) + 0.1 * z * x * x * x;
        x += dx * dt;
        y += dy * dt;
        z += dz * dt;
        path.push({ x: x + z * 0.3, y: y + z * 0.5 });
      }
    } else {
      let x = 0.1;
      let y = 0.1;
      for (let i = 0; i < n; i++) {
        const nx =
          type === "clifford"
            ? Math.sin(a * y) + c * Math.cos(a * x)
            : Math.sin(a * y) - Math.cos(b * x);
        const ny =
          type === "clifford"
            ? Math.sin(b * x) + d * Math.cos(b * y)
            : Math.sin(c * x) - Math.cos(d * y);
        x = nx;
        y = ny;
        path.push({ x, y });
      }
    }
    return [path];
  },
};

const meander: GeneratorTool = {
  id: "meander",
  group: "generative",
  label: "Meander (sungai berkelok)",
  params: [
    { id: "angle", label: "Sudut belok maksimum", type: "number", default: 110, min: 20, max: 140, step: 5, suffix: "deg" },
    { id: "cycles", label: "Jumlah lengkungan", type: "number", default: 4, min: 1, max: 12, step: 1 },
    { id: "banks", label: "Jumlah garis paralel", type: "number", default: 5, min: 1, max: 24, step: 1 },
    { id: "gap", label: "Jarak antar garis", type: "number", default: 0.06, min: 0.01, max: 0.3, step: 0.01, digits: 2 },
    { id: "skew", label: "Kemiringan bentuk", type: "number", default: 0.05, min: -0.3, max: 0.3, step: 0.01, digits: 2 },
  ],
  run: (p) => {
    const w = num(p, "angle") * DEG;
    const cycles = num(p, "cycles");
    const banks = Math.round(num(p, "banks"));
    const gap = num(p, "gap");
    const skew = num(p, "skew");
    const M = 1400;
    const pts: Point[] = [{ x: 0, y: 0 }];
    const ds = 1 / M;
    for (let i = 1; i <= M; i++) {
      const s = (i / M) * cycles * TAU;
      const th = w * Math.sin(s) + w * w * w * (skew * Math.cos(3 * s) - skew * 0.7 * Math.sin(3 * s));
      const q = pts[i - 1];
      pts.push({ x: q.x + Math.cos(th) * ds * cycles, y: q.y + Math.sin(th) * ds * cycles });
    }
    const out: Polyline[] = [];
    for (let k = 0; k < banks; k++) {
      const off = (k - (banks - 1) / 2) * gap;
      out.push(
        pts.map((q, i) => {
          const a = pts[Math.max(0, i - 1)];
          const b = pts[Math.min(pts.length - 1, i + 1)];
          const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          return { x: q.x - ((b.y - a.y) / len) * off, y: q.y + ((b.x - a.x) / len) * off };
        }),
      );
    }
    return out;
  },
};

const wake: GeneratorTool = {
  id: "wake",
  group: "generative",
  label: "Wake (riak jejak kapal)",
  params: [
    { id: "count", label: "Jumlah gelombang", type: "number", default: 36, min: 6, max: 120, step: 1 },
    { id: "speed", label: "Rasio kecepatan", type: "number", default: 0.34, min: 0.1, max: 0.9, step: 0.01, digits: 2 },
    { id: "sway", label: "Lekukan jalur", type: "number", default: 0.25, min: 0, max: 1, step: 0.05, digits: 2 },
    { id: "clip", label: "Hanya sisi belakang", type: "toggle", default: true },
  ],
  run: (p) => {
    const n = Math.round(num(p, "count"));
    const speed = num(p, "speed");
    const sway = num(p, "sway");
    const clip = bool(p, "clip");
    const out: Polyline[] = [];
    const ship = (t: number): Point => ({ x: t, y: Math.sin(t * 3) * sway * 0.2 });
    for (let i = 0; i < n; i++) {
      const t = (i / n) * 2;
      const c = ship(t);
      const r = (2 - t) * speed;
      const ring: Polyline = [];
      for (let k = 0; k <= 90; k++) {
        const a = (k / 90) * TAU;
        const q = { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r };
        if (clip && q.x > 2 - 0.0001 + 0) continue;
        ring.push(q);
      }
      if (ring.length > 1) out.push(ring);
    }
    out.push(Array.from({ length: 81 }, (_, k) => ship((k / 80) * 2)));
    return out;
  },
};

const deflection: GeneratorTool = {
  id: "deflection",
  group: "generative",
  label: "Deflection (aliran terbelok)",
  params: [
    { id: "lines", label: "Jumlah garis alir", type: "number", default: 60, min: 10, max: 200, step: 1 },
    { id: "obstacles", label: "Jumlah penghalang", type: "number", default: 4, min: 1, max: 14, step: 1 },
    { id: "size", label: "Ukuran penghalang", type: "number", default: 0.18, min: 0.05, max: 0.4, step: 0.01, digits: 2 },
    { id: "show", label: "Gambar penghalang", type: "toggle", default: true },
    seedParam(),
  ],
  run: (p, ctx) => {
    const lines = Math.round(num(p, "lines"));
    const count = Math.round(num(p, "obstacles"));
    const size = num(p, "size");
    const obs: Array<{ x: number; y: number; r: number }> = [];
    for (let i = 0, guard = 0; i < count && guard < 400; guard++) {
      const o = { x: (ctx.rng() - 0.5) * 1.3, y: (ctx.rng() - 0.5) * 1.1, r: size * (0.5 + ctx.rng() * 0.7) };
      if (obs.every((q) => Math.hypot(q.x - o.x, q.y - o.y) > q.r + o.r + 0.05)) {
        obs.push(o);
        i++;
      }
    }
    const vel = (x: number, y: number): [number, number] => {
      let vx = 1;
      let vy = 0;
      for (const o of obs) {
        const dx = x - o.x;
        const dy = y - o.y;
        const r2 = Math.max(dx * dx + dy * dy, o.r * o.r * 0.25);
        const k = (o.r * o.r) / (r2 * r2);
        vx += k * (dy * dy - dx * dx);
        vy += k * (-2 * dx * dy);
      }
      return [vx, vy];
    };
    const out: Polyline[] = [];
    for (let i = 0; i < lines; i++) {
      let x = -1;
      let y = -0.75 + (1.5 * i) / (lines - 1);
      const path: Polyline = [{ x, y }];
      for (let s = 0; s < 1600 && x < 1; s++) {
        const [vx, vy] = vel(x, y);
        const m = Math.hypot(vx, vy) || 1;
        const h = 0.0035;
        const [mx, my] = vel(x + (vx / m) * h * 0.5, y + (vy / m) * h * 0.5);
        const mm = Math.hypot(mx, my) || 1;
        x += (mx / mm) * h;
        y += (my / mm) * h;
        if (obs.some((o) => Math.hypot(x - o.x, y - o.y) < o.r * 0.98)) break;
        path.push({ x, y });
      }
      if (path.length > 1) out.push(path);
    }
    if (bool(p, "show")) for (const o of obs) out.push(circlePath(o.x, o.y, o.r, 48));
    return out;
  },
};

const bloom: GeneratorTool = {
  id: "bloom",
  group: "generative",
  label: "Bloom (phyllotaxis)",
  params: [
    { id: "style", label: "Gaya", type: "select", default: "petals", options: [
      { value: "petals", label: "Kelopak" },
      { value: "circles", label: "Lingkaran" },
      { value: "spirals", label: "Garis spiral" },
    ] },
    { id: "count", label: "Jumlah elemen", type: "number", default: 220, min: 20, max: 1200, step: 10 },
    { id: "angle", label: "Sudut emas", type: "number", default: 137.508, min: 90, max: 180, step: 0.001, digits: 3, suffix: "deg" },
    { id: "lag", label: "Jarak spiral", type: "number", default: 21, min: 2, max: 89, step: 1 },
  ],
  run: (p) => {
    const style = str(p, "style");
    const n = Math.round(num(p, "count"));
    const ga = num(p, "angle") * DEG;
    const lag = Math.round(num(p, "lag"));
    const at = (i: number): Point => {
      const r = Math.sqrt(i) / Math.sqrt(n);
      return { x: Math.cos(i * ga) * r, y: Math.sin(i * ga) * r };
    };
    const out: Polyline[] = [];
    if (style === "spirals") {
      for (let s = 0; s < lag; s++) {
        const path: Polyline = [];
        for (let i = s; i < n; i += lag) path.push(at(i));
        if (path.length > 1) out.push(path);
      }
      return out;
    }
    for (let i = 1; i < n; i++) {
      const c = at(i);
      const r = Math.sqrt(i) / Math.sqrt(n);
      const size = (0.4 + r * 0.6) * (1.7 / Math.sqrt(n));
      if (style === "circles") out.push(circlePath(c.x, c.y, size * 0.5, 14));
      else {
        const a = i * ga;
        const petal: Polyline = [];
        for (let k = 0; k <= 16; k++) {
          const t = (k / 16) * TAU;
          const lx = Math.cos(t) * size * 0.9;
          const ly = Math.sin(t) * size * 0.4;
          petal.push({ x: c.x + lx * Math.cos(a) - ly * Math.sin(a), y: c.y + lx * Math.sin(a) + ly * Math.cos(a) });
        }
        out.push(petal);
      }
    }
    return out;
  },
};

const pebbles: GeneratorTool = {
  id: "pebbles",
  group: "generative",
  label: "Pebbles (kerikil)",
  params: [
    { id: "count", label: "Jumlah maksimum", type: "number", default: 260, min: 20, max: 1500, step: 10 },
    { id: "min", label: "Radius minimum", type: "number", default: 0.02, min: 0.005, max: 0.1, step: 0.005, digits: 3 },
    { id: "max", label: "Radius maksimum", type: "number", default: 0.12, min: 0.03, max: 0.4, step: 0.005, digits: 3 },
    { id: "rough", label: "Ketidakteraturan", type: "number", default: 0.12, min: 0, max: 0.4, step: 0.01, digits: 2 },
    { id: "shape", label: "Wadah", type: "select", default: "circle", options: [
      { value: "circle", label: "Lingkaran" },
      { value: "square", label: "Persegi" },
    ] },
    seedParam(),
  ],
  run: async (p, ctx) => {
    const count = Math.round(num(p, "count"));
    const rMin = num(p, "min");
    const rMax = Math.max(rMin + 0.001, num(p, "max"));
    const rough = num(p, "rough");
    const circle = str(p, "shape") === "circle";
    const noise = makeNoise(ctx.rng);
    const placed: Array<{ x: number; y: number; r: number }> = [];
    const attempts = count * 60;
    for (let t = 0; t < attempts && placed.length < count; t++) {
      const r = rMin + (rMax - rMin) * Math.pow(ctx.rng(), 2.2);
      const x = ctx.rng() * 2 - 1;
      const y = ctx.rng() * 2 - 1;
      if (circle ? Math.hypot(x, y) + r > 1 : Math.abs(x) + r > 1 || Math.abs(y) + r > 1) continue;
      if (placed.some((q) => Math.hypot(q.x - x, q.y - y) < q.r + r + 0.006)) continue;
      placed.push({ x, y, r });
      await tick(ctx, t, attempts, 400);
    }
    return placed.map((o, idx) => {
      const path: Polyline = [];
      for (let k = 0; k <= 36; k++) {
        const a = (k / 36) * TAU;
        const wob = 1 + noise(Math.cos(a) * 1.3 + idx * 7.1, Math.sin(a) * 1.3 + idx * 3.3) * rough;
        path.push({ x: o.x + Math.cos(a) * o.r * wob, y: o.y + Math.sin(a) * o.r * wob });
      }
      path[path.length - 1] = { ...path[0] };
      return path;
    });
  },
};

export const generativeTools: GeneratorTool[] = [
  growth,
  turing,
  crystal,
  marbling,
  spinArt,
  fern,
  circuit,
  attractor,
  meander,
  wake,
  deflection,
  bloom,
  pebbles,
];
