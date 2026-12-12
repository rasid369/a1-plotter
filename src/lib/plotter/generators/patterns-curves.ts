import type { Polyline } from "../types";
import { DEG, TAU, circlePath, gcd, seedParam } from "./util";
import { MAX_GENERATED_POINTS, num, str, type GeneratorTool } from "./types";

const sample = (n: number, f: (t: number) => { x: number; y: number }) => {
  const out: Polyline = [];
  for (let i = 0; i <= n; i++) out.push(f(i / n));
  return out;
};

export const curveTools: GeneratorTool[] = [
  {
    id: "spirograph",
    group: "pattern",
    label: "Spirograph",
    params: [
      { id: "mode", label: "Jenis roda", type: "select", default: "hypo", options: [
        { value: "hypo", label: "Di dalam (hypotrochoid)" },
        { value: "epi", label: "Di luar (epitrochoid)" },
      ] },
      { id: "R", label: "Jari-jari tetap", type: "number", default: 100, min: 5, max: 400, step: 1 },
      { id: "r", label: "Jari-jari roda", type: "number", default: 37, min: 1, max: 400, step: 1 },
      { id: "d", label: "Jarak pena", type: "number", default: 60, min: 0, max: 400, step: 1 },
    ],
    run: (p) => {
      const R = num(p, "R");
      const r = Math.max(1, num(p, "r"));
      const d = num(p, "d");
      const epi = str(p, "mode") === "epi";
      const turns = r / gcd(R, r);
      const n = Math.min(20000, Math.round(turns * 360));
      return [
        sample(n, (u) => {
          const t = u * turns * TAU;
          return epi
            ? {
                x: (R + r) * Math.cos(t) - d * Math.cos(((R + r) / r) * t),
                y: (R + r) * Math.sin(t) - d * Math.sin(((R + r) / r) * t),
              }
            : {
                x: (R - r) * Math.cos(t) + d * Math.cos(((R - r) / r) * t),
                y: (R - r) * Math.sin(t) - d * Math.sin(((R - r) / r) * t),
              };
        }),
      ];
    },
  },
  {
    id: "lissajous",
    group: "pattern",
    label: "Lissajous",
    params: [
      { id: "a", label: "Frekuensi X", type: "number", default: 3, min: 1, max: 30, step: 1 },
      { id: "b", label: "Frekuensi Y", type: "number", default: 2, min: 1, max: 30, step: 1 },
      { id: "phase", label: "Fase", type: "number", default: 90, min: 0, max: 360, step: 5, suffix: "deg" },
      { id: "copies", label: "Jumlah lapisan", type: "number", default: 1, min: 1, max: 40, step: 1 },
    ],
    run: (p) => {
      const a = num(p, "a");
      const b = num(p, "b");
      const ph = num(p, "phase") * DEG;
      const copies = num(p, "copies");
      const out: Polyline[] = [];
      for (let c = 0; c < copies; c++) {
        const shift = (c / copies) * (Math.PI / Math.max(a, b));
        out.push(
          sample(2400, (u) => ({
            x: Math.sin(a * u * TAU + ph + shift),
            y: Math.sin(b * u * TAU),
          })),
        );
      }
      return out;
    },
  },
  {
    id: "rose",
    group: "pattern",
    label: "Rose (kurva mawar)",
    params: [
      { id: "n", label: "Pembilang k", type: "number", default: 5, min: 1, max: 40, step: 1 },
      { id: "d", label: "Penyebut k", type: "number", default: 3, min: 1, max: 40, step: 1 },
      { id: "layers", label: "Jumlah lapisan", type: "number", default: 1, min: 1, max: 20, step: 1 },
    ],
    run: (p) => {
      const n = num(p, "n");
      const d = num(p, "d");
      const layers = num(p, "layers");
      const k = n / d;
      const turns = (n * d) % 2 === 0 ? 2 * d : d;
      const out: Polyline[] = [];
      for (let l = 0; l < layers; l++) {
        const scale = 1 - (l / layers) * 0.8;
        out.push(
          sample(Math.min(8000, turns * 200), (u) => {
            const t = u * turns * Math.PI;
            const r = Math.cos(k * t) * scale;
            return { x: r * Math.cos(t), y: r * Math.sin(t) };
          }),
        );
      }
      return out;
    },
  },
  {
    id: "superformula",
    group: "pattern",
    label: "Superformula",
    params: [
      { id: "m", label: "Simetri (m)", type: "number", default: 6, min: 0, max: 24, step: 1 },
      { id: "n1", label: "n1", type: "number", default: 1, min: 0.1, max: 40, step: 0.1, digits: 1 },
      { id: "n2", label: "n2", type: "number", default: 1, min: 0.1, max: 40, step: 0.1, digits: 1 },
      { id: "n3", label: "n3", type: "number", default: 1, min: 0.1, max: 40, step: 0.1, digits: 1 },
      { id: "layers", label: "Jumlah lapisan", type: "number", default: 8, min: 1, max: 60, step: 1 },
    ],
    run: (p) => {
      const m = num(p, "m");
      const n1 = num(p, "n1");
      const n2 = num(p, "n2");
      const n3 = num(p, "n3");
      const layers = num(p, "layers");
      const out: Polyline[] = [];
      for (let l = 1; l <= layers; l++) {
        const s = l / layers;
        out.push(
          sample(720, (u) => {
            const t = u * TAU;
            const c = Math.abs(Math.cos((m * t) / 4));
            const sn = Math.abs(Math.sin((m * t) / 4));
            const r = Math.pow(Math.pow(c, n2) + Math.pow(sn, n3), -1 / n1) * s;
            return { x: r * Math.cos(t), y: r * Math.sin(t) };
          }),
        );
      }
      return out;
    },
  },
  {
    id: "harmonograph",
    group: "pattern",
    label: "Harmonograph",
    params: [
      { id: "f1", label: "Frekuensi 1", type: "number", default: 2.01, min: 0.5, max: 8, step: 0.01, digits: 2 },
      { id: "f2", label: "Frekuensi 2", type: "number", default: 3, min: 0.5, max: 8, step: 0.01, digits: 2 },
      { id: "f3", label: "Frekuensi 3", type: "number", default: 3.01, min: 0.5, max: 8, step: 0.01, digits: 2 },
      { id: "f4", label: "Frekuensi 4", type: "number", default: 2, min: 0.5, max: 8, step: 0.01, digits: 2 },
      { id: "damp", label: "Redaman", type: "number", default: 0.004, min: 0.0005, max: 0.05, step: 0.0005, digits: 4 },
      { id: "duration", label: "Durasi", type: "number", default: 200, min: 20, max: 600, step: 10 },
      seedParam(),
    ],
    run: (p, ctx) => {
      const f = [num(p, "f1"), num(p, "f2"), num(p, "f3"), num(p, "f4")];
      const damp = num(p, "damp");
      const dur = num(p, "duration");
      const ph = [0, 1, 2, 3].map(() => ctx.rng() * TAU);
      const n = Math.min(MAX_GENERATED_POINTS - 10, Math.round(dur * 40));
      return [
        sample(n, (u) => {
          const t = u * dur;
          const e1 = Math.exp(-damp * t);
          return {
            x: Math.sin(f[0] * t + ph[0]) * e1 + Math.sin(f[1] * t + ph[1]) * e1,
            y: Math.sin(f[2] * t + ph[2]) * e1 + Math.sin(f[3] * t + ph[3]) * e1,
          };
        }),
      ];
    },
  },
  {
    id: "guilloche",
    group: "pattern",
    label: "Guilloche",
    params: [
      { id: "rings", label: "Jumlah cincin", type: "number", default: 24, min: 2, max: 120, step: 1 },
      { id: "amp", label: "Amplitudo", type: "number", default: 0.1, min: 0, max: 0.5, step: 0.01, digits: 2 },
      { id: "waves", label: "Gelombang", type: "number", default: 9, min: 1, max: 60, step: 1 },
      { id: "shift", label: "Pergeseran fase", type: "number", default: 8, min: 0, max: 90, step: 1, suffix: "deg" },
      { id: "waves2", label: "Gelombang kedua", type: "number", default: 0, min: 0, max: 60, step: 1 },
    ],
    run: (p) => {
      const rings = num(p, "rings");
      const amp = num(p, "amp");
      const w = num(p, "waves");
      const w2 = num(p, "waves2");
      const shift = num(p, "shift") * DEG;
      const out: Polyline[] = [];
      for (let i = 0; i < rings; i++) {
        const base = 0.3 + (0.7 * i) / rings;
        out.push(
          sample(900, (u) => {
            const t = u * TAU;
            const r =
              base +
              amp * Math.sin(w * t + i * shift) +
              (w2 ? amp * 0.5 * Math.sin(w2 * t - i * shift) : 0);
            return { x: r * Math.cos(t), y: r * Math.sin(t) };
          }),
        );
      }
      return out;
    },
  },
  {
    id: "moire",
    group: "pattern",
    label: "Moire",
    params: [
      { id: "mode", label: "Jenis", type: "select", default: "lines", options: [
        { value: "lines", label: "Garis" },
        { value: "circles", label: "Lingkaran" },
      ] },
      { id: "count", label: "Jumlah garis", type: "number", default: 60, min: 5, max: 300, step: 1 },
      { id: "angle", label: "Sudut set kedua", type: "number", default: 4, min: 0, max: 90, step: 0.5, digits: 1, suffix: "deg" },
      { id: "offset", label: "Offset set kedua", type: "number", default: 0.15, min: 0, max: 1, step: 0.01, digits: 2 },
    ],
    run: (p) => {
      const n = num(p, "count");
      const mode = str(p, "mode");
      const angle = num(p, "angle") * DEG;
      const off = num(p, "offset");
      const out: Polyline[] = [];
      if (mode === "circles") {
        for (let i = 1; i <= n; i++) {
          const r = i / n;
          out.push(circlePath(0, 0, r, 90));
          out.push(circlePath(off * (1 / n) * 10 * Math.cos(angle), off * (1 / n) * 10 * Math.sin(angle), r, 90));
        }
        return out;
      }
      const cs = Math.cos(angle);
      const sn = Math.sin(angle);
      for (let i = 0; i < n; i++) {
        const x = -1 + (2 * i) / (n - 1);
        out.push([{ x, y: -1 }, { x, y: 1 }]);
        const x2 = x + off * (2 / n);
        const a = { x: x2, y: -1 };
        const b = { x: x2, y: 1 };
        out.push([a, b].map((q) => ({ x: q.x * cs - q.y * sn, y: q.x * sn + q.y * cs })));
      }
      return out;
    },
  },
  {
    id: "loom",
    group: "pattern",
    label: "Loom (string art)",
    params: [
      { id: "shape", label: "Bentuk bingkai", type: "select", default: "circle", options: [
        { value: "circle", label: "Lingkaran" },
        { value: "square", label: "Persegi" },
      ] },
      { id: "pins", label: "Jumlah paku", type: "number", default: 120, min: 6, max: 400, step: 1 },
      { id: "mult", label: "Pengali", type: "number", default: 2, min: 2, max: 200, step: 1 },
      { id: "mode", label: "Mode", type: "select", default: "table", options: [
        { value: "table", label: "Tabel perkalian" },
        { value: "chain", label: "Rantai bertahap" },
      ] },
    ],
    run: (p) => {
      const n = num(p, "pins");
      const mult = num(p, "mult");
      const square = str(p, "shape") === "square";
      const pin = (i: number) => {
        const a = (i / n) * TAU;
        if (!square) return { x: Math.cos(a), y: Math.sin(a) };
        const c = Math.cos(a);
        const s = Math.sin(a);
        const m = Math.max(Math.abs(c), Math.abs(s));
        return { x: c / m, y: s / m };
      };
      if (str(p, "mode") === "chain") {
        const path = [pin(0)];
        let i = 0;
        for (let k = 0; k < n * 2; k++) {
          i = (i + mult) % n;
          path.push(pin(i));
          if (i === 0) break;
        }
        return [path];
      }
      const out: Polyline[] = [];
      for (let i = 0; i < n; i++) out.push([pin(i), pin((i * mult) % n)]);
      return out.filter((l) => l[0].x !== l[1].x || l[0].y !== l[1].y);
    },
  },
  {
    id: "coil",
    group: "pattern",
    label: "Coil",
    params: [
      { id: "shape", label: "Jalur", type: "select", default: "line", options: [
        { value: "line", label: "Garis lurus" },
        { value: "circle", label: "Lingkaran" },
        { value: "wave", label: "Gelombang" },
      ] },
      { id: "loops", label: "Jumlah putaran", type: "number", default: 24, min: 2, max: 200, step: 1 },
      { id: "radius", label: "Radius lilitan", type: "number", default: 0.16, min: 0.02, max: 0.6, step: 0.01, digits: 2 },
      { id: "lean", label: "Kemiringan", type: "number", default: 0.6, min: 0, max: 1.5, step: 0.05, digits: 2 },
    ],
    run: (p) => {
      const loops = num(p, "loops");
      const rad = num(p, "radius");
      const lean = num(p, "lean");
      const shape = str(p, "shape");
      const n = loops * 48;
      return [
        sample(n, (u) => {
          const t = u * loops * TAU;
          const lx = Math.cos(t) * rad;
          const ly = Math.sin(t) * rad * (1 - lean * 0.5);
          if (shape === "circle") {
            const a = u * TAU;
            const R = 1;
            return { x: (R + ly) * Math.cos(a) + lx * 0, y: (R + ly) * Math.sin(a) + lx };
          }
          const x = -1 + 2 * u + lx;
          const y = shape === "wave" ? Math.sin(u * TAU * 2) * 0.35 + ly : ly;
          return { x, y };
        }),
      ];
    },
  },
  {
    id: "tally",
    group: "pattern",
    label: "Tally (tanda hitung)",
    params: [
      { id: "count", label: "Jumlah hitungan", type: "number", default: 50, min: 1, max: 500, step: 1 },
      { id: "group", label: "Isi per kelompok", type: "number", default: 5, min: 2, max: 10, step: 1 },
      { id: "cols", label: "Kelompok per baris", type: "number", default: 5, min: 1, max: 20, step: 1 },
      { id: "jitter", label: "Goyangan tangan", type: "number", default: 0.08, min: 0, max: 0.4, step: 0.01, digits: 2 },
      seedParam(),
    ],
    run: (p, ctx) => {
      const count = num(p, "count");
      const g = num(p, "group");
      const cols = num(p, "cols");
      const j = num(p, "jitter");
      const out: Polyline[] = [];
      const r = () => (ctx.rng() - 0.5) * 2 * j;
      const gw = g * 0.5 + 0.6;
      let drawn = 0;
      for (let k = 0; drawn < count; k++) {
        const ox = (k % cols) * gw;
        const oy = -Math.floor(k / cols) * 1.8;
        const inGroup = Math.min(g, count - drawn);
        const strokes = Math.min(inGroup, g - 1);
        for (let s = 0; s < strokes; s++) {
          const x = ox + s * 0.5;
          out.push([{ x: x + r(), y: oy + r() }, { x: x + r(), y: oy + 1.4 + r() }]);
        }
        if (inGroup >= g) {
          const w = (g - 1) * 0.5;
          out.push([{ x: ox - 0.25 + r(), y: oy + 0.2 + r() }, { x: ox + w + 0.25 + r(), y: oy + 1.2 + r() }]);
        }
        drawn += inGroup;
      }
      return out;
    },
  },
];
