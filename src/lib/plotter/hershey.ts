import data from "./hershey-data.json";
import { humanizeGlyphStrokes } from "./handwriting";
import type { HandwritingSettings, Point, Polyline, TextAlign } from "./types";

type GlyphTuple = [string, number];
type FontMap = Record<string, { name: string; chars: GlyphTuple[] }>;

const FONT_DATA = data as unknown as FontMap;

export const HERSHEY_FONTS = Object.entries(FONT_DATA).map(([id, f]) => ({
  id,
  name: f.name,
}));

export const DEFAULT_HERSHEY_FONT = "futural";

/** Hershey glyphs use y-down coordinates with the baseline at y=22 and caps at y=1. */
const BASELINE = 22;
export const CAP_HEIGHT = 21;
export const LINE_HEIGHT = 33;
export const SPACE_ADVANCE = 16;

type ParsedGlyph = { strokes: Polyline[]; advance: number };

const glyphCache = new Map<string, ParsedGlyph>();

function parseGlyph(d: string, o: number): ParsedGlyph {
  const strokes: Polyline[] = [];
  let current: Polyline | null = null;
  const re = /([ML])|(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d))) {
    if (m[1] === "M") {
      current = [];
      strokes.push(current);
    } else if (m[2] !== undefined && current) {
      current.push({ x: Number(m[2]), y: Number(m[3]) });
    }
  }
  return { strokes: strokes.filter((s) => s.length >= 1), advance: o * 2 };
}

function getGlyph(fontId: string, ch: string): ParsedGlyph | null {
  const font = FONT_DATA[fontId];
  if (!font) return null;
  const idx = ch.charCodeAt(0) - 33;
  const raw = font.chars[idx];
  if (!raw) return null;
  const key = `${fontId}:${idx}`;
  let g = glyphCache.get(key);
  if (!g) {
    g = parseGlyph(raw[0], raw[1]);
    glyphCache.set(key, g);
  }
  return g;
}

export type HersheyTextOptions = {
  font: string;
  /** Cap height in mm. */
  size: number;
  /** Extra spacing between letters in mm. */
  letterSpacing: number;
  /** Line spacing multiplier. */
  lineSpacing: number;
  align: TextAlign;
  /** Optional realistic handwriting humanizer variations. */
  handwriting?: HandwritingSettings;
};

export type HersheyMeasureOptions = Pick<HersheyTextOptions, "font" | "size" | "letterSpacing">;

/** Width in mm of a single line, matching the layout used by hersheyTextPaths. */
export function hersheyLineWidth(text: string, opts: HersheyMeasureOptions): number {
  const fontId = FONT_DATA[opts.font] ? opts.font : DEFAULT_HERSHEY_FONT;
  const s = Math.max(0.1, opts.size) / CAP_HEIGHT;
  let x = 0;
  let count = 0;
  for (const ch of text) {
    const g = ch === " " ? null : getGlyph(fontId, ch);
    x += (g ? g.advance : SPACE_ADVANCE) * s + opts.letterSpacing;
    count++;
  }
  return count > 0 ? Math.max(0, x - opts.letterSpacing) : 0;
}

/** Gap in mm between two words laid out as separate single-line strings. */
export function hersheyWordGap(opts: HersheyMeasureOptions): number {
  const s = Math.max(0.1, opts.size) / CAP_HEIGHT;
  return SPACE_ADVANCE * s + 2 * opts.letterSpacing;
}

/** Returns bed-space polylines (Y up) with the first baseline at y = 0 and x starting at 0. */
export function hersheyTextPaths(text: string, opts: HersheyTextOptions): Polyline[] {
  const fontId = FONT_DATA[opts.font] ? opts.font : DEFAULT_HERSHEY_FONT;
  const s = Math.max(0.1, opts.size) / CAP_HEIGHT;
  const lines = text.replace(/\r\n/g, "\n").split("\n");

  const hw = opts.handwriting?.enabled ? opts.handwriting : null;
  const laidOut = lines.map((line, lineIndex) => {
    let x = 0;
    let wander = 0;
    const strokes: Polyline[] = [];
    let count = 0;
    for (let ci = 0; ci < line.length; ci++) {
      const ch = line[ci];
      if (ch === " ") {
        x += SPACE_ADVANCE * s + opts.letterSpacing;
        wander *= 0.6;
        count++;
        continue;
      }
      const g = getGlyph(fontId, ch);
      if (!g) {
        x += SPACE_ADVANCE * s + opts.letterSpacing;
        count++;
        continue;
      }
      const glyphAdv = g.advance * s;
      const localStrokes = g.strokes.map((stroke) =>
        stroke.map((p) => ({ x: p.x * s, y: (BASELINE - p.y) * s })),
      );
      if (hw) {
        const res = humanizeGlyphStrokes(localStrokes, {
          size: Math.max(0.1, opts.size),
          advance: glyphAdv,
          charIndex: ci,
          lineIndex,
          settings: hw,
          baselineWander: wander,
        });
        wander = res.nextWander;
        for (const stroke of res.strokes) {
          strokes.push(stroke.map((p) => ({ x: x + p.x, y: p.y })));
        }
        x += Math.max(glyphAdv * 0.65, glyphAdv + res.advanceDelta) + opts.letterSpacing;
      } else {
        for (const stroke of localStrokes) {
          strokes.push(stroke.map((p) => ({ x: x + p.x, y: p.y })));
        }
        x += glyphAdv + opts.letterSpacing;
      }
      count++;
    }
    const width = count > 0 ? Math.max(0, x - opts.letterSpacing) : 0;
    return { strokes, width };
  });

  const maxWidth = Math.max(0, ...laidOut.map((l) => l.width));
  const out: Polyline[] = [];
  laidOut.forEach((line, i) => {
    const dx =
      opts.align === "left" || opts.align === "justify"
        ? 0
        : opts.align === "center"
          ? (maxWidth - line.width) / 2
          : maxWidth - line.width;
    const dy = -i * LINE_HEIGHT * s * Math.max(0.2, opts.lineSpacing);
    for (const stroke of line.strokes) {
      const moved: Point[] = stroke.map((p) => ({ x: p.x + dx, y: p.y + dy }));
      // A one-point stroke (dot) becomes a tiny tick so the pen touches down.
      if (moved.length === 1) moved.push({ x: moved[0].x + 0.05, y: moved[0].y });
      out.push(moved);
    }
  });
  return out;
}

/** Fonts whose glyphs do not follow ASCII letters; the UI shows a key map for them. */
export function isChartFont(fontId: string): boolean {
  return !!FONT_DATA[fontId]?.name.includes("key map");
}

export type FontChartEntry = { ch: string; d: string; advance: number };

export function fontChart(fontId: string): FontChartEntry[] {
  const font = FONT_DATA[fontId];
  if (!font) return [];
  return font.chars
    .map(([d, o], i) => ({ ch: String.fromCharCode(33 + i), d, advance: o * 2 }))
    .filter((e) => e.d.trim().length > 0 && e.ch.charCodeAt(0) <= 126);
}
