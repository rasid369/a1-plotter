import { boundsOf } from "./geometry";
import { clipPolyline, edgesOf } from "./shape-ops";
import type { Point, Polyline } from "./types";

export const MAX_COPIES = 500;
export const MAX_POINTS = 300000;
const MAX_DASHES = 100000;

const DEG = Math.PI / 180;

function centerOf(paths: Polyline[]): Point {
  const b = boundsOf(paths);
  return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
}

function pointCount(paths: Polyline[]): number {
  let n = 0;
  for (const p of paths) n += p.length;
  return n;
}

type CopyXf = {
  /** Point scale and rotation are applied about. */
  pivot: Point;
  scale?: number;
  rotRad?: number;
  tx?: number;
  ty?: number;
};

function transformCopy(paths: Polyline[], xf: CopyXf): Polyline[] {
  const s = xf.scale ?? 1;
  const cos = Math.cos(xf.rotRad ?? 0);
  const sin = Math.sin(xf.rotRad ?? 0);
  const tx = xf.tx ?? 0;
  const ty = xf.ty ?? 0;
  return paths.map((path) =>
    path.map((p) => {
      const x = (p.x - xf.pivot.x) * s;
      const y = (p.y - xf.pivot.y) * s;
      return {
        x: xf.pivot.x + x * cos - y * sin + tx,
        y: xf.pivot.y + x * sin + y * cos + ty,
      };
    }),
  );
}

function rotateAbout(p: Point, c: Point, rad: number): Point {
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const x = p.x - c.x;
  const y = p.y - c.y;
  return { x: c.x + x * cos - y * sin, y: c.y + x * sin + y * cos };
}

function reflectAbout(p: Point, c: Point, axisRad: number): Point {
  const cos = Math.cos(2 * axisRad);
  const sin = Math.sin(2 * axisRad);
  const x = p.x - c.x;
  const y = p.y - c.y;
  return { x: c.x + x * cos + y * sin, y: c.y + x * sin - y * cos };
}

function mapPaths(paths: Polyline[], fn: (p: Point) => Point): Polyline[] {
  return paths.map((path) => path.map(fn));
}

/* ----------------------------------------------------------- linear array */

export type LinearArrayOptions = {
  countX: number;
  countY: number;
  /** "gap": space between copies. "pitch": distance between copy centres. */
  spacingMode: "gap" | "pitch";
  spacingX: number;
  spacingY: number;
  /** Rotation of the whole grid, degrees. */
  angle: number;
  /** Extra rotation added per copy, degrees. */
  rotatePerCopy: number;
  /** Size multiplier per copy, percent (100 = unchanged). */
  scalePerCopy: number;
  /** Shift every other row by half a pitch. */
  brick: boolean;
};

export function linearArray(
  paths: Polyline[],
  o: LinearArrayOptions,
): Polyline[] | null {
  const nx = Math.max(1, Math.round(o.countX));
  const ny = Math.max(1, Math.round(o.countY));
  if (nx * ny > MAX_COPIES) return null;
  const b = boundsOf(paths);
  const c = centerOf(paths);
  const px = o.spacingMode === "gap" ? b.maxX - b.minX + o.spacingX : o.spacingX;
  const py = o.spacingMode === "gap" ? b.maxY - b.minY + o.spacingY : o.spacingY;
  const grid = o.angle * DEG;
  const gc = Math.cos(grid);
  const gs = Math.sin(grid);
  const out: Polyline[] = [];
  let n = 0;
  for (let iy = 0; iy < ny; iy++) {
    for (let ix = 0; ix < nx; ix++, n++) {
      const dx = ix * px + (o.brick && iy % 2 === 1 ? px / 2 : 0);
      const dy = iy * py;
      out.push(
        ...transformCopy(paths, {
          pivot: c,
          scale: Math.pow(Math.max(0.01, o.scalePerCopy / 100), n),
          rotRad: o.rotatePerCopy * n * DEG,
          tx: dx * gc - dy * gs,
          ty: dx * gs + dy * gc,
        }),
      );
    }
  }
  return pointCount(out) > MAX_POINTS ? null : out;
}

/* ----------------------------------------------------------- radial array */

export type RadialArrayOptions = {
  count: number;
  /** Total angle covered, degrees (360 = full circle). */
  sweep: number;
  startAngle: number;
  /** Rotation centre relative to the object centre, mm. */
  pivotX: number;
  pivotY: number;
  /** Turn each copy with the circle; off keeps the original orientation. */
  rotateCopies: boolean;
  scalePerCopy: number;
};

export function radialArray(
  paths: Polyline[],
  o: RadialArrayOptions,
): Polyline[] | null {
  const count = Math.max(1, Math.round(o.count));
  if (count > MAX_COPIES) return null;
  const c = centerOf(paths);
  const pivot = { x: c.x + o.pivotX, y: c.y + o.pivotY };
  const full = Math.abs(o.sweep) >= 360;
  const step = count > 1 ? o.sweep / (full ? count : count - 1) : 0;
  const out: Polyline[] = [];
  for (let i = 0; i < count; i++) {
    const rad = (o.startAngle + step * i) * DEG;
    const moved = mapPaths(paths, (p) => rotateAbout(p, pivot, rad));
    const cm = rotateAbout(c, pivot, rad);
    out.push(
      ...transformCopy(moved, {
        pivot: cm,
        scale: Math.pow(Math.max(0.01, o.scalePerCopy / 100), i),
        rotRad: o.rotateCopies ? 0 : -rad,
      }),
    );
  }
  return pointCount(out) > MAX_POINTS ? null : out;
}

/* ----------------------------------------------------------- spiral array */

export type SpiralArrayOptions = {
  count: number;
  startRadius: number;
  endRadius: number;
  turns: number;
  startAngle: number;
  /** Turn each copy to follow the spiral angle. */
  rotateCopies: boolean;
  /** Extra rotation added per copy, degrees. */
  rotatePerCopy: number;
  scaleStart: number;
  scaleEnd: number;
};

export function spiralArray(
  paths: Polyline[],
  o: SpiralArrayOptions,
): Polyline[] | null {
  const count = Math.max(2, Math.round(o.count));
  if (count > MAX_COPIES) return null;
  const c = centerOf(paths);
  const out: Polyline[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const angle = o.startAngle + o.turns * 360 * t;
    const r = o.startRadius + (o.endRadius - o.startRadius) * t;
    const s = Math.max(
      0.01,
      (o.scaleStart + (o.scaleEnd - o.scaleStart) * t) / 100,
    );
    out.push(
      ...transformCopy(paths, {
        pivot: c,
        scale: s,
        rotRad:
          ((o.rotateCopies ? angle - o.startAngle : 0) + o.rotatePerCopy * i) *
          DEG,
        tx: r * Math.cos(angle * DEG),
        ty: r * Math.sin(angle * DEG),
      }),
    );
  }
  return pointCount(out) > MAX_POINTS ? null : out;
}

/* ----------------------------------------------------------- mirror array */

export type MirrorAxis = "vertical" | "horizontal" | "both" | "custom";

export type MirrorArrayOptions = {
  mode: "axis" | "kaleidoscope";
  axis: MirrorAxis;
  /** Axis angle in degrees for the custom axis (and kaleidoscope), 0 = horizontal. */
  angle: number;
  /** Axis distance from the object centre, mm. */
  offset: number;
  /** Kaleidoscope: number of rotational slices. */
  slices: number;
  /** Kaleidoscope: centre relative to the object centre, mm. */
  pivotX: number;
  pivotY: number;
};

export function mirrorArray(
  paths: Polyline[],
  o: MirrorArrayOptions,
): Polyline[] | null {
  const c = centerOf(paths);
  const out: Polyline[] = [...paths];

  if (o.mode === "axis") {
    const reflect = (src: Polyline[], axisDeg: number): Polyline[] => {
      const phi = axisDeg * DEG;
      const point = {
        x: c.x - Math.sin(phi) * o.offset,
        y: c.y + Math.cos(phi) * o.offset,
      };
      return mapPaths(src, (p) => reflectAbout(p, point, phi));
    };
    if (o.axis === "both") {
      const v = reflect(paths, 90);
      const h = reflect(paths, 0);
      out.push(...v, ...h, ...reflect(v, 0));
    } else {
      const deg =
        o.axis === "vertical" ? 90 : o.axis === "horizontal" ? 0 : o.angle;
      out.push(...reflect(paths, deg));
    }
    return pointCount(out) > MAX_POINTS ? null : out;
  }

  const n = Math.max(2, Math.min(64, Math.round(o.slices)));
  const k = { x: c.x + o.pivotX, y: c.y + o.pivotY };
  const axis = o.angle * DEG;
  out.length = 0;
  for (let i = 0; i < n; i++) {
    const rad = ((2 * Math.PI) / n) * i;
    out.push(...mapPaths(paths, (p) => rotateAbout(p, k, rad)));
    out.push(
      ...mapPaths(paths, (p) => rotateAbout(reflectAbout(p, k, axis), k, rad)),
    );
  }
  return pointCount(out) > MAX_POINTS ? null : out;
}

/* ----------------------------------------------------------------- dashes */

export type DashStart = "start" | "center" | "symmetric";

export type DashOptions = {
  dash: number;
  gap: number;
  /** Shift of the pattern along the path, mm. */
  offset: number;
  start: DashStart;
};

function isClosedPath(path: Polyline): boolean {
  if (path.length < 4) return false;
  const a = path[0];
  const b = path[path.length - 1];
  return Math.hypot(a.x - b.x, a.y - b.y) <= 0.05;
}

function subPath(path: Polyline, cum: number[], a: number, b: number): Polyline {
  const find = (d: number): number => {
    let lo = 0;
    let hi = cum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] >= d) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  };
  const at = (d: number, idx: number): Point => {
    const i = Math.max(1, idx);
    const seg = cum[i] - cum[i - 1];
    const t = seg > 0 ? (d - cum[i - 1]) / seg : 0;
    return {
      x: path[i - 1].x + (path[i].x - path[i - 1].x) * t,
      y: path[i - 1].y + (path[i].y - path[i - 1].y) * t,
    };
  };
  const ia = find(a);
  const ib = find(b);
  const out: Polyline = [at(a, ia)];
  for (let i = ia; i < ib; i++) out.push(path[i]);
  out.push(at(b, ib));
  return out;
}

export function dashPaths(paths: Polyline[], o: DashOptions): Polyline[] | null {
  const dash = Math.max(0.05, o.dash);
  const gap = Math.max(0, o.gap);
  const out: Polyline[] = [];
  for (const path of paths) {
    if (path.length < 2) continue;
    const cum = [0];
    for (let i = 1; i < path.length; i++) {
      cum.push(
        cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y),
      );
    }
    const L = cum[cum.length - 1];
    if (L <= 0) continue;
    let d = dash;
    let g = gap;
    let phase = o.offset;
    const closed = isClosedPath(path);
    if (o.start === "symmetric") {
      if (closed) {
        const n = Math.max(1, Math.round(L / (dash + gap)));
        g = Math.max(0, L / n - dash);
        d = Math.min(dash, L / n);
      } else {
        let n = Math.max(1, Math.round((L + gap) / (dash + gap)));
        if (n * dash > L) n = Math.max(1, Math.floor(L / dash));
        g = n > 1 ? Math.max(0, (L - n * dash) / (n - 1)) : 0;
      }
    } else if (o.start === "center") {
      phase += L / 2 - dash / 2;
    }
    const period = d + g;
    const first = Math.floor((0 - phase - d) / period);
    for (let k = first; ; k++) {
      const a = phase + k * period;
      if (a >= L) break;
      const b = a + d;
      const ca = Math.max(0, a);
      const cb = Math.min(L, b);
      if (cb - ca > 1e-6) {
        out.push(subPath(path, cum, ca, cb));
        if (out.length > MAX_DASHES) return null;
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------- mask */

export type MaskOptions = {
  keep: "inside" | "outside";
};

export function maskPaths(
  paths: Polyline[],
  maskRings: Polyline[],
  o: MaskOptions,
): Polyline[] {
  const edges = edgesOf(maskRings);
  const out: Polyline[] = [];
  for (const path of paths) {
    if (path.length < 2) continue;
    out.push(...clipPolyline(path, edges, o.keep === "outside"));
  }
  return out;
}

/* ------------------------------------------------------------ distortions */

/** Splits long segments so distortions bend straight lines smoothly. */
export function resample(paths: Polyline[], step: number): Polyline[] | null {
  const out: Polyline[] = [];
  let total = 0;
  for (const path of paths) {
    if (path.length < 2) continue;
    const res: Polyline = [path[0]];
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1];
      const b = path[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const n = Math.max(1, Math.ceil(len / step));
      for (let k = 1; k <= n; k++) {
        res.push({
          x: a.x + ((b.x - a.x) * k) / n,
          y: a.y + ((b.y - a.y) * k) / n,
        });
      }
    }
    total += res.length;
    if (total > MAX_POINTS) return null;
    out.push(res);
  }
  return out;
}

const RESAMPLE_STEP = 0.4;

export type BowOptions = {
  /** Axis the shape bends along; points are pushed perpendicular to it. */
  axis: "x" | "y";
  amount: number;
  curve: "parabola" | "sine";
};

export function bowPaths(paths: Polyline[], o: BowOptions): Polyline[] | null {
  const src = resample(paths, RESAMPLE_STEP);
  if (!src) return null;
  const b = boundsOf(src);
  const w = Math.max(1e-6, b.maxX - b.minX);
  const h = Math.max(1e-6, b.maxY - b.minY);
  const shape = (u: number) =>
    o.curve === "sine" ? Math.sin(Math.PI * u) : 1 - (2 * u - 1) ** 2;
  return mapPaths(src, (p) =>
    o.axis === "x"
      ? { x: p.x, y: p.y + o.amount * shape((p.x - b.minX) / w) }
      : { x: p.x + o.amount * shape((p.y - b.minY) / h), y: p.y },
  );
}

export type RadialFieldOptions = {
  /** Effect radius in mm; 0 picks half the object diagonal. */
  radius: number;
  /** Effect centre relative to the object centre, mm. */
  centerX: number;
  centerY: number;
};

export type BulgeOptions = RadialFieldOptions & {
  /** Percent; positive magnifies the centre, negative pinches it. */
  strength: number;
};

function fieldOf(paths: Polyline[], o: RadialFieldOptions) {
  const b = boundsOf(paths);
  const c = { x: (b.minX + b.maxX) / 2 + o.centerX, y: (b.minY + b.maxY) / 2 + o.centerY };
  const R =
    o.radius > 0
      ? o.radius
      : Math.max(1, Math.hypot(b.maxX - b.minX, b.maxY - b.minY) / 2);
  return { c, R };
}

export function bulgePaths(
  paths: Polyline[],
  o: BulgeOptions,
): Polyline[] | null {
  const src = resample(paths, RESAMPLE_STEP);
  if (!src) return null;
  const { c, R } = fieldOf(src, o);
  const s = o.strength / 100;
  const e = s >= 0 ? 1 / (1 + s) : 1 - s;
  return mapPaths(src, (p) => {
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    const d = Math.hypot(dx, dy);
    if (d >= R || d < 1e-9) return p;
    const nd = R * Math.pow(d / R, e);
    const k = nd / d;
    return { x: c.x + dx * k, y: c.y + dy * k };
  });
}

export type SwirlOptions = RadialFieldOptions & {
  /** Rotation at the centre, degrees (negative turns the other way). */
  angle: number;
  falloff: "linear" | "smooth" | "none";
};

export function swirlPaths(
  paths: Polyline[],
  o: SwirlOptions,
): Polyline[] | null {
  const src = resample(paths, RESAMPLE_STEP);
  if (!src) return null;
  const { c, R } = fieldOf(src, o);
  return mapPaths(src, (p) => {
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    if (d >= R) return p;
    const t = 1 - d / R;
    const f =
      o.falloff === "none" ? 1 : o.falloff === "smooth" ? t * t * (3 - 2 * t) : t;
    return rotateAbout(p, c, o.angle * DEG * f);
  });
}

export type RippleOptions = {
  kind: "linear" | "radial";
  amplitude: number;
  wavelength: number;
  /** Linear: direction the wave travels, degrees. Displacement is perpendicular to it. */
  direction: number;
  /** Phase shift, degrees. */
  phase: number;
  /** Radial: centre relative to the object centre, mm. */
  centerX: number;
  centerY: number;
};

export function ripplePaths(
  paths: Polyline[],
  o: RippleOptions,
): Polyline[] | null {
  const src = resample(paths, Math.min(RESAMPLE_STEP, Math.max(0.1, o.wavelength / 16)));
  if (!src) return null;
  const wl = Math.max(0.2, o.wavelength);
  const ph = o.phase * DEG;
  const b = boundsOf(src);
  const c = { x: (b.minX + b.maxX) / 2 + o.centerX, y: (b.minY + b.maxY) / 2 + o.centerY };
  const dir = o.direction * DEG;
  const ux = Math.cos(dir);
  const uy = Math.sin(dir);
  return mapPaths(src, (p) => {
    if (o.kind === "linear") {
      const along = (p.x - c.x) * ux + (p.y - c.y) * uy;
      const disp = o.amplitude * Math.sin((2 * Math.PI * along) / wl + ph);
      return { x: p.x - uy * disp, y: p.y + ux * disp };
    }
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-9) return p;
    const disp = o.amplitude * Math.sin((2 * Math.PI * d) / wl + ph);
    return { x: p.x + (dx / d) * disp, y: p.y + (dy / d) * disp };
  });
}

/* ------------------------------------------------------------- dispatcher */

export type ModifierKind =
  | "linear"
  | "radial"
  | "spiral"
  | "mirror"
  | "dashes"
  | "bow"
  | "bulge"
  | "swirl"
  | "ripple";

export const MODIFIER_LABELS: Record<ModifierKind, string> = {
  linear: "Array linear",
  radial: "Array radial",
  spiral: "Array spiral",
  mirror: "Array cermin",
  dashes: "Garis putus",
  bow: "Bow",
  bulge: "Bulge",
  swirl: "Swirl",
  ripple: "Ripple",
};

export type ModifierParams = {
  linear: LinearArrayOptions;
  radial: RadialArrayOptions;
  spiral: SpiralArrayOptions;
  mirror: MirrorArrayOptions;
  dashes: DashOptions;
  bow: BowOptions;
  bulge: BulgeOptions;
  swirl: SwirlOptions;
  ripple: RippleOptions;
};

export const DEFAULT_MODIFIER_PARAMS: ModifierParams = {
  linear: {
    countX: 3,
    countY: 3,
    spacingMode: "gap",
    spacingX: 5,
    spacingY: 5,
    angle: 0,
    rotatePerCopy: 0,
    scalePerCopy: 100,
    brick: false,
  },
  radial: {
    count: 8,
    sweep: 360,
    startAngle: 0,
    pivotX: 0,
    pivotY: -20,
    rotateCopies: true,
    scalePerCopy: 100,
  },
  spiral: {
    count: 24,
    startRadius: 5,
    endRadius: 50,
    turns: 3,
    startAngle: 0,
    rotateCopies: false,
    rotatePerCopy: 0,
    scaleStart: 100,
    scaleEnd: 100,
  },
  mirror: {
    mode: "axis",
    axis: "vertical",
    angle: 0,
    offset: 0,
    slices: 6,
    pivotX: 0,
    pivotY: 0,
  },
  dashes: { dash: 3, gap: 2, offset: 0, start: "start" },
  bow: { axis: "x", amount: 15, curve: "parabola" },
  bulge: { strength: 100, radius: 0, centerX: 0, centerY: 0 },
  swirl: { angle: 180, radius: 0, centerX: 0, centerY: 0, falloff: "smooth" },
  ripple: {
    kind: "linear",
    amplitude: 2,
    wavelength: 10,
    direction: 0,
    phase: 0,
    centerX: 0,
    centerY: 0,
  },
};

/** Runs one modifier on the placed paths of a single object; null means too heavy. */
export function runModifier<K extends ModifierKind>(
  kind: K,
  paths: Polyline[],
  params: ModifierParams[K],
): Polyline[] | null {
  const src = paths.filter((p) => p.length >= 2);
  if (!src.length) return [];
  switch (kind) {
    case "linear":
      return linearArray(src, params as LinearArrayOptions);
    case "radial":
      return radialArray(src, params as RadialArrayOptions);
    case "spiral":
      return spiralArray(src, params as SpiralArrayOptions);
    case "mirror":
      return mirrorArray(src, params as MirrorArrayOptions);
    case "dashes":
      return dashPaths(src, params as DashOptions);
    case "bow":
      return bowPaths(src, params as BowOptions);
    case "bulge":
      return bulgePaths(src, params as BulgeOptions);
    case "swirl":
      return swirlPaths(src, params as SwirlOptions);
    case "ripple":
      return ripplePaths(src, params as RippleOptions);
  }
  return [];
}
