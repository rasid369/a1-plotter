import type { HandwritingSettings, Point, Polyline } from "./types";

export const DEFAULT_HANDWRITING: HandwritingSettings = {
  enabled: false,
  amount: 45,
  slant: 5,
  seed: 42,
};

export const HANDWRITING_PRESETS: Array<{
  id: string;
  label: string;
  patch: Pick<HandwritingSettings, "amount" | "slant">;
}> = [
  { id: "neat", label: "Neat", patch: { amount: 25, slant: 3 } },
  { id: "natural", label: "Natural", patch: { amount: 50, slant: 7 } },
  { id: "expressive", label: "Expressive", patch: { amount: 85, slant: 12 } },
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Applies realistic, deterministic per-character handwriting variations to
 * already-scaled Hershey glyph strokes (bed space, Y up, baseline y = 0, glyph x = 0..advance).
 */
export function humanizeGlyphStrokes(
  strokes: Polyline[],
  opts: {
    size: number;
    advance: number;
    charIndex: number;
    lineIndex: number;
    settings: HandwritingSettings;
    baselineWander: number;
  },
): { strokes: Polyline[]; advanceDelta: number; nextWander: number } {
  const { size, advance, charIndex, lineIndex, settings } = opts;
  const k = Math.max(0, Math.min(100, settings.amount)) / 100;
  const hash =
    (Math.imul(settings.seed | 0, 2654435761) ^
      Math.imul(lineIndex + 1, 2246822519) ^
      Math.imul(charIndex + 1, 3266489917)) >>>
    0;
  const rng = mulberry32(hash);

  // Gentle baseline drift across words + micro per-character vertical jitter
  const maxWander = size * 0.075 * k;
  const nextWander = Math.max(
    -maxWander,
    Math.min(maxWander, opts.baselineWander * 0.78 + (rng() - 0.5) * size * 0.045 * k),
  );
  const dy = nextWander + (rng() - 0.5) * size * 0.055 * k;
  const sx = 1 + (rng() - 0.5) * 0.13 * k;
  const sy = 1 + (rng() - 0.5) * 0.15 * k;

  const slantDeg =
    Math.max(-25, Math.min(35, settings.slant + (rng() - 0.5) * 7 * k));
  const slantTan = Math.tan((slantDeg * Math.PI) / 180);

  const rotRad = (((rng() - 0.5) * 5.5 * k) * Math.PI) / 180;
  const cos = Math.cos(rotRad);
  const sin = Math.sin(rotRad);
  const pivotX = advance * 0.5;
  const pivotY = size * 0.4;
  const wobbleAmp = size * 0.022 * k;
  const maxSeg = Math.max(0.6, size * 0.28);

  const transformed: Polyline[] = strokes.map((stroke) => {
    // Subdivide long segments slightly so hand tremor looks organic
    const dense: Point[] = [];
    for (let i = 0; i < stroke.length; i++) {
      const p = stroke[i];
      if (i > 0 && k > 0.05) {
        const prev = stroke[i - 1];
        const segLen = Math.hypot(p.x - prev.x, p.y - prev.y);
        if (segLen > maxSeg) {
          const steps = Math.min(4, Math.ceil(segLen / maxSeg));
          for (let j = 1; j < steps; j++) {
            const t = j / steps;
            dense.push({
              x: prev.x + (p.x - prev.x) * t + (rng() - 0.5) * wobbleAmp,
              y: prev.y + (p.y - prev.y) * t + (rng() - 0.5) * wobbleAmp,
            });
          }
        }
      }
      dense.push({
        x: p.x + (rng() - 0.5) * wobbleAmp * 0.6,
        y: p.y + (rng() - 0.5) * wobbleAmp * 0.6,
      });
    }

    return dense.map((p) => {
      const lx = (p.x - pivotX) * sx;
      const ly = (p.y - pivotY) * sy;
      const rx = lx * cos - ly * sin + pivotX;
      const ry = lx * sin + ly * cos + pivotY;
      return {
        x: rx + ry * slantTan,
        y: ry + dy,
      };
    });
  });

  const advanceDelta = (rng() - 0.5) * size * 0.12 * k;
  return { strokes: transformed, advanceDelta, nextWander };
}
