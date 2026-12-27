import type { Polyline, TraceSettings } from "./types";

export type ColorImage = {
  width: number;
  height: number;
  /** Packed RGB (3 bytes per pixel), already alpha-composited onto white paper. */
  data: Uint8ClampedArray;
};

export type TracePalettePen = {
  id: string;
  name: string;
  color: string;
};

export type ColorSeparationLayer = {
  key: string;
  label: string;
  defaultColor: string;
  penId?: string;
  paths: Polyline[];
};

export type ScanLinesFn = (
  w: number,
  h: number,
  spacing: number,
  angleDeg: number,
  inside: (x: number, y: number) => boolean,
  minRun?: number,
) => Polyline[];

export function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) return [r, g, b];
  } else if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) return [r, g, b];
  }
  return [17, 17, 17];
}

function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

/** Converts sRGB (0..255) to CIE Lab (D65) for perceptually accurate pen matching. */
export function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  const rl = srgbToLinear(r);
  const gl = srgbToLinear(g);
  const bl = srgbToLinear(b);

  const x = (rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375) / 0.95047;
  const y = rl * 0.2126729 + gl * 0.7151522 + bl * 0.072175;
  const z = (rl * 0.0193339 + gl * 0.119192 + bl * 0.9503041) / 1.08883;

  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function labDist2(a: [number, number, number], b: [number, number, number]): number {
  const dl = a[0] - b[0];
  const da = a[1] - b[1];
  const db = a[2] - b[2];
  return dl * dl + da * da + db * db;
}

/** Converts sRGB (0..255) to CMYK (0..1) with configurable Gray Component Replacement. */
export function rgbToCmyk(
  r: number,
  g: number,
  b: number,
  gcr = 0.75,
): [number, number, number, number] {
  const c0 = 1 - Math.max(0, Math.min(255, r)) / 255;
  const m0 = 1 - Math.max(0, Math.min(255, g)) / 255;
  const y0 = 1 - Math.max(0, Math.min(255, b)) / 255;
  const kRaw = Math.min(c0, m0, y0);
  if (kRaw >= 0.999) return [0, 0, 0, 1];
  const k = kRaw * Math.max(0, Math.min(1, gcr));
  const denom = Math.max(1e-4, 1 - k);
  return [
    Math.max(0, Math.min(1, (c0 - k) / denom)),
    Math.max(0, Math.min(1, (m0 - k) / denom)),
    Math.max(0, Math.min(1, (y0 - k) / denom)),
    Math.max(0, Math.min(1, k)),
  ];
}

function hatchChannel(
  density: Float32Array,
  cw: number,
  ch: number,
  outW: number,
  outH: number,
  spacingPx: number,
  angleDeg: number,
  minCut: number,
  scanLines: ScanLinesFn,
): Polyline[] {
  const sx = cw / outW;
  const sy = ch / outH;
  const sample = (x: number, y: number): number => {
    const xi = Math.round(x * sx);
    const yi = Math.round(y * sy);
    if (xi < 0 || yi < 0 || xi >= cw || yi >= ch) return 0;
    return density[yi * cw + xi];
  };
  const minRun = Math.max(2, spacingPx * 0.45);
  const paths: Polyline[] = [];

  // Level 1: primary screen angle for all ink above threshold
  paths.push(
    ...scanLines(
      outW,
      outH,
      spacingPx,
      angleDeg,
      (x, y) => sample(x, y) > minCut,
      minRun,
    ),
  );

  // Level 2: denser pass for rich shadows/saturated regions
  const highCut = minCut + (1 - minCut) * 0.52;
  const denseSp = Math.max(1.5, spacingPx * 0.58);
  paths.push(
    ...scanLines(
      outW,
      outH,
      denseSp,
      angleDeg,
      (x, y) => sample(x, y) > highCut,
      minRun,
    ),
  );

  return paths;
}

const CMYK_CHANNELS: Array<{
  key: string;
  label: string;
  color: string;
  angle: number;
  index: 0 | 1 | 2 | 3;
}> = [
  { key: "cyan", label: "Cyan", color: "#06b6d4", angle: 15, index: 0 },
  { key: "magenta", label: "Magenta", color: "#ec4899", angle: 75, index: 1 },
  { key: "yellow", label: "Yellow", color: "#eab308", angle: 0, index: 2 },
  { key: "key", label: "Black (Key)", color: "#111111", angle: 45, index: 3 },
];

/**
 * Separates a color image into 4 CMYK halftone/hatch layers using classic
 * screen angles (Cyan 15 deg, Magenta 75 deg, Yellow 0 deg, Key 45 deg).
 */
export function traceCmykLayers(
  color: ColorImage,
  outW: number,
  outH: number,
  spacingPx: number,
  s: TraceSettings,
  scanLines: ScanLinesFn,
): ColorSeparationLayer[] {
  const { width: cw, height: ch, data } = color;
  const n = cw * ch;
  const gcr = Math.max(0, Math.min(1, s.colorGcr ?? 0.75));
  const minCut = Math.max(0.05, Math.min(0.6, s.colorThreshold ?? 0.14));
  const invert = Boolean(s.invert);
  const channels = [
    new Float32Array(n),
    new Float32Array(n),
    new Float32Array(n),
    new Float32Array(n),
  ];

  for (let i = 0; i < n; i++) {
    let r = data[i * 3];
    let g = data[i * 3 + 1];
    let b = data[i * 3 + 2];
    if (invert) {
      r = 255 - r;
      g = 255 - g;
      b = 255 - b;
    }
    const [c, m, y, k] = rgbToCmyk(r, g, b, gcr);
    channels[0][i] = c;
    channels[1][i] = m;
    channels[2][i] = y;
    channels[3][i] = k;
  }

  const layers: ColorSeparationLayer[] = [];
  for (const chInfo of CMYK_CHANNELS) {
    const paths = hatchChannel(
      channels[chInfo.index],
      cw,
      ch,
      outW,
      outH,
      spacingPx,
      chInfo.angle,
      minCut,
      scanLines,
    );
    if (paths.length) {
      layers.push({
        key: chInfo.key,
        label: chInfo.label,
        defaultColor: chInfo.color,
        paths,
      });
    }
  }
  return layers;
}

const MATCH_ANGLES = [15, 75, 135, 45, 0, 60, 105, 165];

/**
 * Separates a color image by assigning each non-paper pixel to the perceptually
 * closest active project pen (in CIE Lab space) and hatching each pen at a distinct angle.
 */
export function traceColorMatchLayers(
  color: ColorImage,
  palette: TracePalettePen[],
  outW: number,
  outH: number,
  spacingPx: number,
  s: TraceSettings,
  scanLines: ScanLinesFn,
): ColorSeparationLayer[] {
  const active = palette.length
    ? palette
    : [{ id: "pen-1", name: "Pen 1", color: "#111111" }];
  const { width: cw, height: ch, data } = color;
  const n = cw * ch;
  const whiteLab = rgbToLab(255, 255, 255);
  const penLabs = active.map((p) => {
    const [r, g, b] = parseHexRgb(p.color);
    return rgbToLab(r, g, b);
  });

  const clipLum = (Math.max(50, Math.min(100, s.highlightClip ?? 90)) / 100) * 255;
  const minCut = Math.max(0.05, Math.min(0.6, s.colorThreshold ?? 0.14));
  const invert = Boolean(s.invert);
  const buffers = active.map(() => new Float32Array(n));

  for (let i = 0; i < n; i++) {
    let r = data[i * 3];
    let g = data[i * 3 + 1];
    let b = data[i * 3 + 2];
    if (invert) {
      r = 255 - r;
      g = 255 - g;
      b = 255 - b;
    }
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum >= clipLum) continue;

    const pxLab = rgbToLab(r, g, b);
    const dWhite = labDist2(pxLab, whiteLab);
    let bestIdx = -1;
    let bestDist = dWhite; // Paper stays blank if pixel is closer to white paper than any pen

    for (let p = 0; p < penLabs.length; p++) {
      const d = labDist2(pxLab, penLabs[p]);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = p;
      }
    }

    if (bestIdx >= 0) {
      const darkness = Math.max(0, Math.min(1, 1 - lum / Math.max(1, clipLum)));
      const chromaBoost = Math.min(1, Math.sqrt(dWhite) / 70);
      buffers[bestIdx][i] = Math.max(darkness, chromaBoost * 0.85);
    }
  }

  const layers: ColorSeparationLayer[] = [];
  for (let p = 0; p < active.length; p++) {
    const pen = active[p];
    const angle = MATCH_ANGLES[p % MATCH_ANGLES.length];
    const paths = hatchChannel(
      buffers[p],
      cw,
      ch,
      outW,
      outH,
      spacingPx,
      angle,
      minCut,
      scanLines,
    );
    if (paths.length) {
      layers.push({
        key: `pen-${pen.id}`,
        label: pen.name,
        defaultColor: pen.color,
        penId: pen.id,
        paths,
      });
    }
  }
  return layers;
}
