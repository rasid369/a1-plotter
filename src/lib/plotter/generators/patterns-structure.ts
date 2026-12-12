import qrcode from "qrcode-generator";
import { makeNoise } from "../rng";
import type { Point, Polyline } from "../types";
import { DEG, SegmentSet, chainFast, arcPath, circlePath, rectPath, seedParam } from "./util";
import {
  GenerationTooHeavy,
  num,
  str,
  type GeneratorTool,
} from "./types";

type QrLevel = "L" | "M" | "Q" | "H";

function qrTool(): GeneratorTool {
  return {
    id: "qr",
    group: "pattern",
    label: "QR Code",
    params: [
      { id: "text", label: "Isi", type: "text", default: "https://example.com", multiline: true },
      { id: "ecc", label: "Koreksi galat", type: "select", default: "M", options: [
        { value: "L", label: "Rendah (L)" },
        { value: "M", label: "Sedang (M)" },
        { value: "Q", label: "Tinggi (Q)" },
        { value: "H", label: "Sangat tinggi (H)" },
      ] },
      { id: "style", label: "Gaya modul", type: "select", default: "fill", options: [
        { value: "fill", label: "Isi garis" },
        { value: "outline", label: "Garis tepi" },
        { value: "dots", label: "Titik" },
      ] },
      { id: "density", label: "Kerapatan isi", type: "number", default: 4, min: 2, max: 10, step: 1 },
    ],
    run: (p) => {
      const text = str(p, "text") || " ";
      const q = qrcode(0, str(p, "ecc") as QrLevel);
      q.addData(text);
      q.make();
      const n = q.getModuleCount();
      const style = str(p, "style");
      const density = num(p, "density");
      const out: Polyline[] = [];
      const row = (r: number) => (n - 1 - r);
      for (let r = 0; r < n; r++) {
        let c = 0;
        while (c < n) {
          if (!q.isDark(r, c)) {
            c++;
            continue;
          }
          let e = c;
          while (e + 1 < n && q.isDark(r, e + 1)) e++;
          const y = row(r);
          if (style === "dots") {
            for (let k = c; k <= e; k++) out.push(circlePath(k + 0.5, y + 0.5, 0.42, 14));
          } else if (style === "outline") {
            out.push(rectPath(c, y, e - c + 1, 1));
          } else {
            for (let k = 0; k < density; k++) {
              const yy = y + (k + 0.5) / density;
              out.push([{ x: c + 0.04, y: yy }, { x: e + 0.96, y: yy }]);
            }
          }
          c = e + 1;
        }
      }
      return out;
    },
  };
}

const patternMaker: GeneratorTool = {
  id: "pattern-maker",
  group: "pattern",
  label: "Pattern Maker",
  params: [
    { id: "kind", label: "Pola", type: "select", default: "truchet", options: [
      { value: "truchet", label: "Truchet (busur)" },
      { value: "hex", label: "Heksagon" },
      { value: "brick", label: "Bata" },
      { value: "weave", label: "Anyaman" },
      { value: "triangle", label: "Segitiga" },
    ] },
    { id: "cols", label: "Kolom", type: "number", default: 12, min: 2, max: 60, step: 1 },
    { id: "rows", label: "Baris", type: "number", default: 12, min: 2, max: 60, step: 1 },
    seedParam(),
  ],
  run: (p, ctx) => {
    const kind = str(p, "kind");
    const cols = num(p, "cols");
    const rows = num(p, "rows");
    if (kind === "truchet") {
      const out: Polyline[] = [];
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const flip = ctx.rng() < 0.5;
          const x = i;
          const y = j;
          if (flip) {
            out.push(arcPath(x, y, 0.5, 0, Math.PI / 2, 12));
            out.push(arcPath(x + 1, y + 1, 0.5, Math.PI, Math.PI * 1.5, 12));
          } else {
            out.push(arcPath(x + 1, y, 0.5, Math.PI / 2, Math.PI, 12));
            out.push(arcPath(x, y + 1, 0.5, -Math.PI / 2, 0, 12));
          }
        }
      }
      return out;
    }
    const set = new SegmentSet();
    const seg = (ax: number, ay: number, bx: number, by: number) =>
      set.add({ x: ax, y: ay }, { x: bx, y: by });
    if (kind === "hex") {
      const w = Math.sqrt(3);
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const cx = i * w + (j % 2 ? w / 2 : 0);
          const cy = j * 1.5;
          for (let k = 0; k < 6; k++) {
            const a0 = (k * 60 + 30) * DEG;
            const a1 = ((k + 1) * 60 + 30) * DEG;
            seg(cx + Math.cos(a0), cy + Math.sin(a0), cx + Math.cos(a1), cy + Math.sin(a1));
          }
        }
      }
    } else if (kind === "brick") {
      const W = 2;
      for (let j = 0; j <= rows; j++) seg(0, j, cols * W, j);
      for (let j = 0; j < rows; j++) {
        const off = j % 2 ? 1 : 0;
        for (let i = 0; i <= cols; i++) {
          const x = i * W + off;
          if (x > 0 && x < cols * W) seg(x, j, x, j + 1);
        }
        if (!off) {
          seg(0, j, 0, j + 1);
          seg(cols * W, j, cols * W, j + 1);
        }
      }
    } else if (kind === "weave") {
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const horizontal = (i + j) % 2 === 0;
          for (let k = 0; k < 4; k++) {
            const t = (k + 0.5) / 4;
            if (horizontal) seg(i, j + t, i + 1, j + t);
            else seg(i + t, j, i + t, j + 1);
          }
        }
      }
    } else {
      const h = Math.sqrt(3) / 2;
      for (let j = 0; j <= rows; j++) {
        const y = j * h;
        seg(0, y, cols + (j % 2 ? 0.5 : 0), y);
      }
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i <= cols; i++) {
          const x = i + (j % 2 ? 0.5 : 0);
          seg(x, j * h, x + 0.5, (j + 1) * h);
          seg(x, j * h, x - 0.5, (j + 1) * h);
        }
      }
    }
    return set.paths();
  },
};

type HeightFn = (x: number, y: number) => number;

function heightField(kind: string, noise: ReturnType<typeof makeNoise>, freq: number): HeightFn {
  switch (kind) {
    case "ripple":
      return (x, y) => Math.cos(Math.hypot(x, y) * freq * 6) / (1 + Math.hypot(x, y) * 3);
    case "saddle":
      return (x, y) => (x * x - y * y) * 1.2;
    case "waves":
      return (x, y) => Math.sin(x * freq * 5) * Math.cos(y * freq * 5) * 0.5;
    default:
      return (x, y) => noise(x * freq * 2, y * freq * 2) * 0.9;
  }
}

/** Projects a (x, y, z) point onto the page. y grows towards the back. */
function project(x: number, y: number, z: number, tilt: number, yaw: number) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const rx = x * c - y * s;
  const ry = x * s + y * c;
  return { x: rx, y: ry * Math.sin(tilt) + z * Math.cos(tilt), depth: ry };
}

const surfaceGrid: GeneratorTool = {
  id: "surface-grid",
  group: "pattern",
  label: "Surface Grid",
  params: [
    { id: "fn", label: "Permukaan", type: "select", default: "ripple", options: [
      { value: "ripple", label: "Riak" },
      { value: "waves", label: "Gelombang" },
      { value: "saddle", label: "Pelana" },
      { value: "noise", label: "Noise" },
    ] },
    { id: "lines", label: "Jumlah garis", type: "number", default: 40, min: 8, max: 120, step: 1 },
    { id: "height", label: "Tinggi", type: "number", default: 0.8, min: 0.1, max: 3, step: 0.05, digits: 2 },
    { id: "freq", label: "Frekuensi", type: "number", default: 1, min: 0.2, max: 4, step: 0.1, digits: 1 },
    { id: "tilt", label: "Kemiringan pandang", type: "number", default: 45, min: 10, max: 80, step: 1, suffix: "deg" },
    { id: "yaw", label: "Putaran", type: "number", default: 0, min: -90, max: 90, step: 1, suffix: "deg" },
    { id: "columns", label: "Garis kolom", type: "toggle", default: true },
    seedParam(),
  ],
  run: (p, ctx) => {
    const n = num(p, "lines");
    const hgt = num(p, "height");
    const tilt = num(p, "tilt") * DEG;
    const yaw = num(p, "yaw") * DEG;
    const withCols = Boolean(p.columns);
    const f = heightField(str(p, "fn"), makeNoise(ctx.rng), num(p, "freq"));
    return meshWithHorizon(n, 4, (x, y) => f(x, y) * hgt, tilt, yaw, withCols);
  },
};

function meshWithHorizon(
  n: number,
  samplesPerCell: number,
  z: HeightFn,
  tilt: number,
  yaw: number,
  withCols: boolean,
): Polyline[] {
  const m = n * samplesPerCell;
  const buckets = 600;
  const horizon = new Float32Array(buckets).fill(-Infinity);
  const span = 3.2;
  const bucketOf = (x: number) =>
    Math.max(0, Math.min(buckets - 1, Math.round(((x + span / 2) / span) * (buckets - 1))));
  const visible = (x: number, y: number) => y >= horizon[bucketOf(x)] - 1e-6;
  const out: Polyline[] = [];

  const pt = (gx: number, gy: number) => {
    const wx = (gx / m) * 2 - 1;
    const wy = (gy / m) * 2 - 1;
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    return project(wx, wy, z(wx * c - wy * sn, wx * sn + wy * c), tilt, 0);
  };

  const rowOrder: number[] = [];
  for (let j = 0; j <= n; j++) rowOrder.push(j);

  let prevRow: ReturnType<typeof pt>[] | null = null;
  for (const j of rowOrder) {
    const gy = (j / n) * m;
    const cur: ReturnType<typeof pt>[] = [];
    for (let i = 0; i <= m; i++) cur.push(pt(i, gy));

    let run: Polyline = [];
    for (const q of cur) {
      if (visible(q.x, q.y)) run.push({ x: q.x, y: q.y });
      else {
        if (run.length > 1) out.push(run);
        run = [];
      }
    }
    if (run.length > 1) out.push(run);

    if (withCols && prevRow) {
      for (let i = 0; i <= m; i += samplesPerCell) {
        const a = prevRow[i];
        const b = cur[i];
        const steps = 6;
        let seg: Polyline = [];
        for (let s = 0; s <= steps; s++) {
          const u = s / steps;
          const sx = a.x + (b.x - a.x) * u;
          const sy = a.y + (b.y - a.y) * u;
          if (visible(sx, sy)) seg.push({ x: sx, y: sy });
          else {
            if (seg.length > 1) out.push(seg);
            seg = [];
          }
        }
        if (seg.length > 1) out.push(seg);
      }
    }

    for (let i = 0; i < cur.length - 1; i++) {
      const a = cur[i];
      const b = cur[i + 1];
      const lo = bucketOf(Math.min(a.x, b.x));
      const hi = bucketOf(Math.max(a.x, b.x));
      for (let k = lo; k <= hi; k++) {
        const t = hi === lo ? 0 : (k - lo) / (hi - lo);
        const yy = a.y + (b.y - a.y) * (a.x <= b.x ? t : 1 - t);
        if (yy > horizon[k]) horizon[k] = yy;
      }
    }
    prevRow = cur;
  }
  return out;
}

const terrain: GeneratorTool = {
  id: "terrain",
  group: "pattern",
  label: "Terrain",
  params: [
    { id: "mode", label: "Gaya", type: "select", default: "ridges", options: [
      { value: "ridges", label: "Garis punggung" },
      { value: "contour", label: "Kontur" },
    ] },
    { id: "lines", label: "Jumlah garis/level", type: "number", default: 36, min: 6, max: 120, step: 1 },
    { id: "scale", label: "Skala noise", type: "number", default: 1.4, min: 0.3, max: 6, step: 0.1, digits: 1 },
    { id: "height", label: "Tinggi (punggung)", type: "number", default: 0.9, min: 0.1, max: 3, step: 0.05, digits: 2 },
    seedParam(),
  ],
  run: (p, ctx) => {
    const noise = makeNoise(ctx.rng);
    const scale = num(p, "scale");
    const fbm = (x: number, y: number) =>
      noise(x * scale, y * scale) * 0.65 + noise(x * scale * 2.1, y * scale * 2.1) * 0.25 +
      noise(x * scale * 4.3, y * scale * 4.3) * 0.1;
    const n = num(p, "lines");
    if (str(p, "mode") === "ridges") {
      const hgt = num(p, "height");
      const m = n * 6;
      const buckets = 500;
      const horizon = new Float32Array(buckets).fill(-Infinity);
      const out: Polyline[] = [];
      for (let j = 0; j < n; j++) {
        const gy = j / (n - 1);
        let run: Polyline = [];
        const pts: Point[] = [];
        for (let i = 0; i <= m; i++) {
          const gx = i / m;
          const taper = Math.sin(gx * Math.PI);
          const z = fbm(gx * 2 - 1, gy * 2 - 1) * hgt * (0.3 + 0.7 * taper);
          pts.push({ x: gx * 2 - 1, y: (1 - gy) * 1.4 * -1 + z });
        }
        for (const q of pts) {
          const b = Math.max(0, Math.min(buckets - 1, Math.round(((q.x + 1) / 2) * (buckets - 1))));
          if (q.y >= horizon[b]) run.push(q);
          else {
            if (run.length > 1) out.push(run);
            run = [];
          }
        }
        if (run.length > 1) out.push(run);
        for (const q of pts) {
          const b = Math.max(0, Math.min(buckets - 1, Math.round(((q.x + 1) / 2) * (buckets - 1))));
          if (q.y > horizon[b]) horizon[b] = q.y;
        }
      }
      return out;
    }
    const res = 90;
    const field: number[] = [];
    let lo = Infinity;
    let hi = -Infinity;
    for (let j = 0; j <= res; j++)
      for (let i = 0; i <= res; i++) {
        const v = fbm((i / res) * 2 - 1, (j / res) * 2 - 1);
        field.push(v);
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
    return contourLines(field, res, res, lo, hi, n);
  },
};

export function contourLines(
  field: ArrayLike<number>,
  w: number,
  h: number,
  lo: number,
  hi: number,
  levels: number,
): Polyline[] {
  const segs: Array<[Point, Point]> = [];
  const at = (i: number, j: number) => field[j * (w + 1) + i];
  for (let l = 1; l <= levels; l++) {
    const t = lo + ((hi - lo) * l) / (levels + 1);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const v = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
        const px = [i, i + 1, i + 1, i];
        const py = [j, j, j + 1, j + 1];
        const hits: Point[] = [];
        for (let k = 0; k < 4; k++) {
          const k2 = (k + 1) % 4;
          if (v[k] < t !== v[k2] < t) {
            const u = (t - v[k]) / (v[k2] - v[k]);
            hits.push({ x: px[k] + (px[k2] - px[k]) * u, y: py[k] + (py[k2] - py[k]) * u });
          }
        }
        if (hits.length === 2) segs.push([hits[0], hits[1]]);
        else if (hits.length === 4) {
          segs.push([hits[0], hits[1]]);
          segs.push([hits[2], hits[3]]);
        }
      }
    }
  }
  return chainFast(segs, 10000);
}

type LSystem = {
  axiom: string;
  rules: Record<string, string>;
  angle: number;
  draw: string;
  maxIter: number;
  defaultIter: number;
};

const L_SYSTEMS: Record<string, LSystem> = {
  tree: { draw: "F", axiom: "X", rules: { X: "F[+X][-X]FX", F: "FF" }, angle: 25, maxIter: 7, defaultIter: 6 },
  plant: { draw: "F", axiom: "X", rules: { X: "F+[[X]-X]-F[-FX]+X", F: "FF" }, angle: 25, maxIter: 6, defaultIter: 5 },
  koch: { draw: "F", axiom: "F++F++F", rules: { F: "F-F++F-F" }, angle: 60, maxIter: 6, defaultIter: 4 },
  sierpinski: { draw: "AB", axiom: "A", rules: { A: "B-A-B", B: "A+B+A" }, angle: 60, maxIter: 9, defaultIter: 6 },
  hilbert: { draw: "F", axiom: "A", rules: { A: "+BF-AFA-FB+", B: "-AF+BFB+FA-" }, angle: 90, maxIter: 7, defaultIter: 5 },
  dragon: { draw: "F", axiom: "FX", rules: { X: "X+YF+", Y: "-FX-Y" }, angle: 90, maxIter: 14, defaultIter: 11 },
};

const recursion: GeneratorTool = {
  id: "recursion",
  group: "pattern",
  label: "Recursion (L-system)",
  params: [
    { id: "preset", label: "Bentuk", type: "select", default: "tree", options: [
      { value: "tree", label: "Pohon" },
      { value: "plant", label: "Tanaman" },
      { value: "koch", label: "Kepingan Koch" },
      { value: "sierpinski", label: "Segitiga Sierpinski" },
      { value: "hilbert", label: "Kurva Hilbert" },
      { value: "dragon", label: "Kurva naga" },
    ] },
    { id: "iter", label: "Iterasi", type: "number", default: 5, min: 1, max: 14, step: 1 },
    { id: "angle", label: "Sudut tambahan", type: "number", default: 0, min: -20, max: 20, step: 1, suffix: "deg" },
  ],
  run: (p) => {
    const sys = L_SYSTEMS[str(p, "preset")] ?? L_SYSTEMS.tree;
    const iter = Math.min(sys.maxIter, num(p, "iter"));
    let s = sys.axiom;
    for (let i = 0; i < iter; i++) {
      let next = "";
      for (const ch of s) next += sys.rules[ch] ?? ch;
      s = next;
      if (s.length > 1_500_000) throw new GenerationTooHeavy();
    }
    const angle = (sys.angle + num(p, "angle")) * DEG;
    const out: Polyline[] = [];
    let x = 0;
    let y = 0;
    let dir = Math.PI / 2;
    let cur: Polyline = [{ x, y }];
    const stack: Array<{ x: number; y: number; dir: number }> = [];
    const flush = () => {
      if (cur.length > 1) out.push(cur);
    };
    for (const ch of s) {
      if (sys.draw.includes(ch)) {
        x += Math.cos(dir);
        y += Math.sin(dir);
        cur.push({ x, y });
      } else if (ch === "+") dir += angle;
      else if (ch === "-") dir -= angle;
      else if (ch === "[") stack.push({ x, y, dir });
      else if (ch === "]") {
        flush();
        const st = stack.pop();
        if (st) {
          x = st.x;
          y = st.y;
          dir = st.dir;
        }
        cur = [{ x, y }];
      }
    }
    flush();
    return out;
  },
};

export const structureTools: GeneratorTool[] = [
  qrTool(),
  patternMaker,
  surfaceGrid,
  terrain,
  recursion,
];
