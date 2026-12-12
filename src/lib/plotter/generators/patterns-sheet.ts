import type { Polyline } from "../types";
import {
  DEG,
  arcPath,
  circlePath,
  line,
  rectPath,
  seedParam,
  textPaths,
} from "./util";
import { num, str, bool, type GeneratorTool } from "./types";

const MONTHS: Record<string, string[]> = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  id: ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"],
};
const DAYS: Record<string, string[]> = {
  en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  id: ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"],
};

const calendar: GeneratorTool = {
  id: "calendar",
  group: "pattern",
  label: "Calendar",
  autoScale: false,
  params: [
    { id: "year", label: "Tahun", type: "number", default: new Date().getFullYear(), min: 1900, max: 2200, step: 1 },
    { id: "month", label: "Bulan", type: "number", default: new Date().getMonth() + 1, min: 1, max: 12, step: 1 },
    { id: "lang", label: "Bahasa nama", type: "select", default: "en", options: [
      { value: "en", label: "English" },
      { value: "id", label: "Indonesia" },
    ] },
    { id: "sunday", label: "Mulai dari Minggu", type: "toggle", default: false },
    { id: "cell", label: "Ukuran sel", type: "number", default: 20, min: 8, max: 60, step: 1, suffix: "mm" },
  ],
  run: (p) => {
    const year = num(p, "year");
    const month = num(p, "month") - 1;
    const lang = str(p, "lang") === "id" ? "id" : "en";
    const sunday = bool(p, "sunday");
    const cell = num(p, "cell");
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const first = new Date(year, month, 1).getDay();
    const offset = sunday ? first : (first + 6) % 7;
    const weeks = Math.ceil((offset + daysInMonth) / 7);
    const W = cell * 7;
    const titleH = cell * 0.9;
    const headH = cell * 0.55;
    const out: Polyline[] = [];
    const titleY = -titleH + cell * 0.2;
    out.push(...textPaths(`${MONTHS[lang][month]} ${year}`, W / 2, titleY, cell * 0.45, "center"));
    const top = -titleH;
    const days = sunday ? [DAYS[lang][6], ...DAYS[lang].slice(0, 6)] : DAYS[lang];
    for (let c = 0; c < 7; c++) {
      out.push(...textPaths(days[c], c * cell + cell / 2, top - headH + cell * 0.14, cell * 0.2, "center"));
    }
    const gridTop = top - headH;
    out.push(rectPath(0, gridTop - weeks * cell, W, weeks * cell));
    for (let c = 1; c < 7; c++) out.push(line(c * cell, gridTop, c * cell, gridTop - weeks * cell));
    for (let r = 1; r <= weeks; r++) out.push(line(0, gridTop - r * cell, W, gridTop - r * cell));
    out.push(line(0, gridTop, W, gridTop));
    for (let d = 1; d <= daysInMonth; d++) {
      const idx = offset + d - 1;
      const c = idx % 7;
      const r = Math.floor(idx / 7);
      out.push(...textPaths(String(d), c * cell + cell * 0.12, gridTop - r * cell - cell * 0.35, cell * 0.22));
    }
    return out;
  },
};

const dial: GeneratorTool = {
  id: "dial",
  group: "pattern",
  label: "Dial (skala bulat)",
  autoScale: false,
  params: [
    { id: "radius", label: "Radius", type: "number", default: 50, min: 10, max: 120, step: 1, suffix: "mm" },
    { id: "sweep", label: "Rentang sudut", type: "number", default: 270, min: 30, max: 360, step: 5, suffix: "deg" },
    { id: "majors", label: "Tanda besar", type: "number", default: 10, min: 2, max: 60, step: 1 },
    { id: "minors", label: "Tanda kecil per interval", type: "number", default: 4, min: 0, max: 20, step: 1 },
    { id: "from", label: "Angka awal", type: "number", default: 0, min: -1000, max: 1000, step: 1 },
    { id: "to", label: "Angka akhir", type: "number", default: 100, min: -1000, max: 1000, step: 1 },
    { id: "numbers", label: "Tampilkan angka", type: "toggle", default: true },
    { id: "rim", label: "Lingkaran luar", type: "toggle", default: true },
  ],
  run: (p) => {
    const R = num(p, "radius");
    const sweep = num(p, "sweep") * DEG;
    const majors = num(p, "majors");
    const minors = num(p, "minors");
    const a0 = Math.PI / 2 + sweep / 2;
    const out: Polyline[] = [];
    const at = (u: number) => a0 - u * sweep;
    const full = Math.abs(num(p, "sweep") - 360) < 0.1;
    const steps = full ? majors : majors;
    for (let i = 0; i <= steps; i++) {
      if (full && i === steps) break;
      const a = at(i / majors);
      out.push(line(Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86, Math.cos(a) * R, Math.sin(a) * R));
      if (bool(p, "numbers")) {
        const v = num(p, "from") + ((num(p, "to") - num(p, "from")) * i) / majors;
        const label = String(Math.round(v * 100) / 100);
        out.push(...textPaths(label, Math.cos(a) * R * 0.7, Math.sin(a) * R * 0.7 - R * 0.035, R * 0.075, "center"));
      }
      if (i < majors && minors > 0) {
        for (let m = 1; m <= minors; m++) {
          const u = (i + m / (minors + 1)) / majors;
          const b = at(u);
          out.push(line(Math.cos(b) * R * 0.93, Math.sin(b) * R * 0.93, Math.cos(b) * R, Math.sin(b) * R));
        }
      }
    }
    if (bool(p, "rim")) {
      out.push(full ? circlePath(0, 0, R, 120) : arcPath(0, 0, R, a0 - sweep, a0, Math.max(24, Math.round(sweep / DEG / 3))));
    }
    return out;
  },
};

const draftingSheet: GeneratorTool = {
  id: "drafting-sheet",
  group: "pattern",
  label: "Drafting Sheet",
  autoScale: false,
  params: [
    { id: "inset", label: "Jarak bingkai", type: "number", default: 4, min: 0, max: 30, step: 0.5, digits: 1, suffix: "mm" },
    { id: "double", label: "Bingkai ganda", type: "toggle", default: true },
    { id: "grid", label: "Jarak grid", type: "number", default: 10, min: 0, max: 50, step: 1, suffix: "mm" },
    { id: "title", label: "Kotak judul", type: "toggle", default: true },
    { id: "name", label: "Judul", type: "text", default: "DRAWING" },
    { id: "author", label: "Nama", type: "text", default: "" },
    { id: "zones", label: "Penanda zona", type: "toggle", default: true },
  ],
  run: (p, ctx) => {
    const W = ctx.area.w;
    const H = ctx.area.h;
    const inset = num(p, "inset");
    const x0 = -W / 2 + inset;
    const y0 = -H / 2 + inset;
    const w = W - inset * 2;
    const h = H - inset * 2;
    const out: Polyline[] = [rectPath(x0, y0, w, h)];
    const g = 1.2;
    if (bool(p, "double")) out.push(rectPath(x0 + g, y0 + g, w - 2 * g, h - 2 * g));
    const gridStep = num(p, "grid");
    if (gridStep > 0) {
      const ix = x0 + g * 2;
      const iy = y0 + g * 2;
      for (let x = ix + gridStep; x < x0 + w - g * 2; x += gridStep) out.push(line(x, iy, x, iy + 1.5));
      for (let y = iy + gridStep; y < y0 + h - g * 2; y += gridStep) out.push(line(ix, y, ix + 1.5, y));
    }
    if (bool(p, "zones")) {
      const zx = Math.max(2, Math.round(w / 40));
      const zy = Math.max(2, Math.round(h / 40));
      for (let i = 1; i < zx; i++) {
        const x = x0 + (w * i) / zx;
        out.push(line(x, y0, x, y0 + g));
        out.push(line(x, y0 + h - g, x, y0 + h));
      }
      for (let i = 1; i < zy; i++) {
        const y = y0 + (h * i) / zy;
        out.push(line(x0, y, x0 + g, y));
        out.push(line(x0 + w - g, y, x0 + w, y));
      }
    }
    if (bool(p, "title")) {
      const tw = Math.min(w * 0.55, 90);
      const th = 16;
      const tx = x0 + w - tw - g;
      const ty = y0 + g;
      out.push(rectPath(tx, ty, tw, th));
      out.push(line(tx, ty + th / 2, tx + tw, ty + th / 2));
      out.push(...textPaths(str(p, "name"), tx + 2, ty + th * 0.55, 5.5));
      out.push(...textPaths(str(p, "author"), tx + 2, ty + 2.2, 3.5));
    }
    return out;
  },
};

const plotFrame: GeneratorTool = {
  id: "plot-frame",
  group: "pattern",
  label: "Plot Frame",
  autoScale: false,
  params: [
    { id: "style", label: "Gaya", type: "select", default: "double", options: [
      { value: "single", label: "Tunggal" },
      { value: "double", label: "Ganda" },
      { value: "rounded", label: "Sudut membulat" },
      { value: "corners", label: "Hanya sudut" },
    ] },
    { id: "inset", label: "Jarak dari tepi", type: "number", default: 3, min: 0, max: 40, step: 0.5, digits: 1, suffix: "mm" },
    { id: "gap", label: "Jarak antar garis", type: "number", default: 2, min: 0.5, max: 10, step: 0.5, digits: 1, suffix: "mm" },
    { id: "radius", label: "Radius sudut", type: "number", default: 6, min: 0, max: 40, step: 0.5, digits: 1, suffix: "mm" },
    { id: "marks", label: "Tanda registrasi", type: "toggle", default: true },
  ],
  run: (p, ctx) => {
    const W = ctx.area.w;
    const H = ctx.area.h;
    const style = str(p, "style");
    const inset = num(p, "inset");
    const gap = num(p, "gap");
    const rad = num(p, "radius");
    const out: Polyline[] = [];
    const frame = (i: number, round: boolean): Polyline => {
      const x = -W / 2 + i;
      const y = -H / 2 + i;
      const w = W - 2 * i;
      const h = H - 2 * i;
      const r = Math.min(rad, w / 2, h / 2);
      if (!round || r < 0.1) return rectPath(x, y, w, h);
      const path: Polyline = [
        ...arcPath(x + w - r, y + r, r, -Math.PI / 2, 0, 10),
        ...arcPath(x + w - r, y + h - r, r, 0, Math.PI / 2, 10),
        ...arcPath(x + r, y + h - r, r, Math.PI / 2, Math.PI, 10),
        ...arcPath(x + r, y + r, r, Math.PI, Math.PI * 1.5, 10),
      ];
      path.push({ ...path[0] });
      return path;
    };
    if (style === "corners") {
      const len = Math.min(W, H) * 0.12;
      const x0 = -W / 2 + inset;
      const y0 = -H / 2 + inset;
      const x1 = W / 2 - inset;
      const y1 = H / 2 - inset;
      for (const [cx, cy, sx, sy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x1, y1, -1, -1], [x0, y1, 1, -1]] as const) {
        out.push([{ x: cx + sx * len, y: cy }, { x: cx, y: cy }, { x: cx, y: cy + sy * len }]);
      }
    } else {
      out.push(frame(inset, style === "rounded" || style === "double"));
      if (style === "double") out.push(frame(inset + gap, true));
    }
    if (bool(p, "marks")) {
      const m = Math.max(1, inset * 0.45);
      for (const [cx, cy] of [[-W / 2 + m + 0.5, -H / 2 + m + 0.5], [W / 2 - m - 0.5, -H / 2 + m + 0.5], [W / 2 - m - 0.5, H / 2 - m - 0.5], [-W / 2 + m + 0.5, H / 2 - m - 0.5]]) {
        out.push(line(cx - m, cy, cx + m, cy));
        out.push(line(cx, cy - m, cx, cy + m));
      }
    }
    return out;
  },
};

const stipple: GeneratorTool = {
  id: "stipple",
  group: "pattern",
  label: "Stipple (titik dari gambar)",
  needsImage: true,
  params: [
    { id: "dots", label: "Jumlah titik", type: "number", default: 3000, min: 200, max: 20000, step: 100 },
    { id: "dotSize", label: "Ukuran titik maksimum", type: "number", default: 0.5, min: 0.1, max: 1.2, step: 0.05, digits: 2 },
    { id: "gamma", label: "Gamma kontras", type: "number", default: 1.2, min: 0.4, max: 3, step: 0.1, digits: 1 },
    { id: "variable", label: "Ukuran titik mengikuti gelap", type: "toggle", default: true },
    seedParam(),
  ],
  run: (p, ctx) => {
    const img = ctx.image;
    if (!img) return [];
    const target = num(p, "dots");
    const gamma = num(p, "gamma");
        const variable = bool(p, "variable");
    const aspect = img.width / img.height;
    const W = aspect >= 1 ? 1 : aspect;
    const H = aspect >= 1 ? 1 / aspect : 1;
    const tone = (x: number, y: number) => {
      const ix = Math.min(img.width - 1, Math.max(0, Math.floor((x / W) * img.width)));
      const iy = Math.min(img.height - 1, Math.max(0, Math.floor((1 - y / H) * img.height)));
      return Math.pow(1 - img.data[iy * img.width + ix] / 255, gamma);
    };
    const out: Polyline[] = [];
    const minDist = 0.5 * Math.sqrt((W * H) / target);
    const maxRadius = minDist * num(p, "dotSize");
    const cellSize = minDist;
    const gw = Math.ceil(W / cellSize) + 1;
    const gh = Math.ceil(H / cellSize) + 1;
    const grid = new Map<number, Array<[number, number]>>();
    const near = (x: number, y: number, d: number) => {
      const gx = Math.floor(x / cellSize);
      const gy = Math.floor(y / cellSize);
      const reach = Math.ceil(d / cellSize);
      for (let j = Math.max(0, gy - reach); j <= Math.min(gh, gy + reach); j++)
        for (let i = Math.max(0, gx - reach); i <= Math.min(gw, gx + reach); i++) {
          const cell = grid.get(j * (gw + 1) + i);
          if (!cell) continue;
          for (const [px, py] of cell) if ((px - x) ** 2 + (py - y) ** 2 < d * d) return true;
        }
      return false;
    };
    const attempts = target * 40;
    let placed = 0;
    for (let k = 0; k < attempts && placed < target; k++) {
      const x = ctx.rng() * W;
      const y = ctx.rng() * H;
      const t = tone(x, y);
      if (ctx.rng() > t) continue;
      const d = minDist * (2.2 - 1.6 * t);
      if (near(x, y, d)) continue;
      const key = Math.floor(y / cellSize) * (gw + 1) + Math.floor(x / cellSize);
      const cell = grid.get(key);
      if (cell) cell.push([x, y]);
      else grid.set(key, [[x, y]]);
      placed++;
      const r = variable ? maxRadius * (0.35 + 0.65 * t) : maxRadius;
      out.push(circlePath(x, y, Math.max(minDist * 0.05, r), 6));
    }
    return out;
  },
};

export const sheetTools: GeneratorTool[] = [calendar, dial, draftingSheet, plotFrame, stipple];
