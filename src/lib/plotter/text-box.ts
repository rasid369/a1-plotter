import {
  textLineWidth,
  textPaths,
  textPitchRatio,
  textWordGap,
} from "./text-engine";
import { rawBounds } from "./transform";
import type { PlotObject, Point, Polyline, TextSource } from "./types";

/** Descender depth below the baseline, as a fraction of the cap height. */
const DESCENT = 0.4;
const MIN_BOX = 2;

export type TextBoxLayout = {
  paths: Polyline[];
  width: number;
  height: number;
  /** Height the text needs, ignoring a fixed box height. */
  naturalHeight: number;
  lines: number;
  /** Lines that do not fit in a fixed-height box and are not drawn. */
  hidden: number;
};

type Line = { words: string[]; last: boolean };

function splitLongWord(word: string, maxW: number, source: TextSource): string[] {
  const pieces: string[] = [];
  let cur = "";
  for (const ch of word) {
    if (cur && textLineWidth(cur + ch, source) > maxW) {
      pieces.push(cur);
      cur = ch;
    } else {
      cur += ch;
    }
  }
  if (cur) pieces.push(cur);
  return pieces;
}

function wrapParagraph(paragraph: string, maxW: number, source: TextSource): Line[] {
  const words = paragraph.split(/\s+/).filter(Boolean);
  if (!words.length) return [{ words: [], last: true }];
  const gap = textWordGap(source);
  const widthOf = (ws: string[]) =>
    ws.reduce((n, w) => n + textLineWidth(w, source), 0) + gap * Math.max(0, ws.length - 1);

  const lines: Line[] = [];
  let cur: string[] = [];
  const queue = [...words];
  while (queue.length) {
    const w = queue.shift()!;
    if (widthOf([...cur, w]) <= maxW) {
      cur.push(w);
      continue;
    }
    if (cur.length) {
      lines.push({ words: cur, last: false });
      cur = [];
      queue.unshift(w);
      continue;
    }
    const pieces = splitLongWord(w, maxW, source);
    if (pieces.length <= 1) {
      cur = [w];
      continue;
    }
    for (const piece of pieces.slice(0, -1)) lines.push({ words: [piece], last: false });
    cur = [pieces[pieces.length - 1]];
  }
  if (cur.length) lines.push({ words: cur, last: true });
  if (lines.length) lines[lines.length - 1].last = true;
  return lines;
}

/** The text as it wraps in the box, one string per visible line. */
export function wrappedLines(source: TextSource): string[] {
  const W = Math.max(MIN_BOX, source.boxWidth ?? MIN_BOX);
  return source.text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .flatMap((para) => wrapParagraph(para, W, source))
    .map((l) => l.words.join(" "));
}

/** Lays out area text: word wrap to the box width, alignment, justify and vertical placement. */
export function boxTextLayout(source: TextSource): TextBoxLayout {
  const size = Math.max(0.1, source.size);
  const W = Math.max(MIN_BOX, source.boxWidth ?? MIN_BOX);
  const pitch = textPitchRatio(source.font) * size * Math.max(0.2, source.lineSpacing);
  const gap = textWordGap(source);

  const lines = source.text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .flatMap((para) => wrapParagraph(para, W, source));

  const natural = size + (lines.length - 1) * pitch + size * DESCENT;
  const H = source.boxHeight !== undefined ? Math.max(MIN_BOX, source.boxHeight) : natural;
  const free = H - natural;
  const offset =
    source.boxHeight === undefined
      ? 0
      : source.vAlign === "middle"
        ? free / 2
        : source.vAlign === "bottom"
          ? free
          : 0;

  const paths: Polyline[] = [];
  let hidden = 0;
  lines.forEach((line, i) => {
    const baseline = -(offset + size + i * pitch);
    if (baseline - size * 0.3 < -H - 1e-6 || baseline > 1e-6) {
      if (line.words.length) hidden++;
      return;
    }
    if (!line.words.length) return;
    const widths = line.words.map((w) => textLineWidth(w, source));
    const total = widths.reduce((a, b) => a + b, 0) + gap * (line.words.length - 1);
    let g = gap;
    let x = 0;
    if (source.align === "center") x = (W - total) / 2;
    else if (source.align === "right") x = W - total;
    else if (source.align === "justify" && !line.last && line.words.length > 1) {
      g = gap + (W - total) / (line.words.length - 1);
    }
    line.words.forEach((word, wi) => {
      const wordSource = source.handwriting?.enabled
        ? {
            ...source,
            align: "left" as const,
            handwriting: {
              ...source.handwriting,
              seed: (source.handwriting.seed + i * 97 + wi * 31) | 0,
            },
          }
        : { ...source, align: "left" as const };
      const strokes = textPaths(word, wordSource);
      for (const st of strokes) {
        paths.push(st.map((p) => ({ x: p.x + x, y: p.y + baseline })));
      }
      x += widths[wi] + g;
    });
  });

  // One-point paths pin the box corners to the object bounds; they are never plotted.
  paths.push([{ x: 0, y: 0 }], [{ x: W, y: -H }]);
  return { paths, width: W, height: H, naturalHeight: natural, lines: lines.length, hidden };
}

export function isAreaText(source: TextSource): boolean {
  return (
    (source.layout ?? "line") === "line" &&
    source.boxWidth !== undefined
  );
}

export function isLineText(source: TextSource): boolean {
  return (source.layout ?? "line") === "line";
}

type Dir = -1 | 0 | 1;

function fixedRawPoint(
  b: { minX: number; maxX: number; minY: number; maxY: number },
  dx: Dir,
  dy: Dir,
  topWhenFlat: boolean,
): Point {
  return {
    x: dx === 1 ? b.minX : dx === -1 ? b.maxX : (b.minX + b.maxX) / 2,
    y: dy === 1 ? b.minY : dy === -1 ? b.maxY : topWhenFlat ? b.maxY : (b.minY + b.maxY) / 2,
  };
}

function placePoint(obj: Pick<PlotObject, "rawPaths" | "transform">, p: Point): Point {
  const b = rawBounds(obj.rawPaths);
  const c = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
  const t = obj.transform;
  const sx = (t.scaleX / 100) * (t.flipX ? -1 : 1);
  const sy = (t.scaleY / 100) * (t.flipY ? -1 : 1);
  const rad = (t.rotationDeg * Math.PI) / 180;
  const lx = (p.x - c.x) * sx;
  const ly = (p.y - c.y) * sy;
  return {
    x: lx * Math.cos(rad) - ly * Math.sin(rad) + t.x,
    y: lx * Math.sin(rad) + ly * Math.cos(rad) + t.y,
  };
}

export type TextResize = {
  /** Requested size in mm after the drag (placed space). */
  newW: number;
  newH: number;
  /** Size in mm when the drag started. */
  w0: number;
  h0: number;
  dx: Dir;
  dy: Dir;
};

/**
 * Resizing a straight text object with the frame handles changes the text box (area text)
 * or the font size (point text); the object transform never gets a scale.
 */
export function resizeTextObject(
  obj: PlotObject,
  r: TextResize,
  makePaths: (source: TextSource) => Polyline[],
): PlotObject {
  if (obj.source.type !== "text") return obj;
  const src = obj.source;
  const t = obj.transform;
  const bake = Math.abs(t.scaleY - 100) > 0.5 ? t.scaleY / 100 : 1;

  const baked: TextSource = {
    ...src,
    size: src.size * bake,
    letterSpacing: src.letterSpacing * bake,
  };
  let next: TextSource;
  if (src.boxWidth !== undefined) {
    next = {
      ...baked,
      boxWidth: Math.max(MIN_BOX, r.newW),
      boxHeight:
        r.dy !== 0 || src.boxHeight !== undefined
          ? Math.max(MIN_BOX, r.dy !== 0 ? r.newH : r.h0)
          : undefined,
    };
  } else {
    const fx = r.w0 > 1e-9 ? r.newW / r.w0 : 1;
    const fy = r.h0 > 1e-9 ? r.newH / r.h0 : 1;
    const f = r.dx !== 0 && r.dy !== 0 ? Math.max(fx, fy) : r.dx !== 0 ? fx : fy;
    next = {
      ...baked,
      size: Math.max(1, baked.size * f),
      letterSpacing: baked.letterSpacing * f,
    };
  }

  const rawPaths = makePaths(next);
  const area = next.boxWidth !== undefined;
  const oldFixed = placePoint(
    obj,
    fixedRawPoint(rawBounds(obj.rawPaths), r.dx, r.dy, area),
  );
  const newB = rawBounds(rawPaths);
  const fixedNew = fixedRawPoint(newB, r.dx, r.dy, area);
  const c = { x: (newB.minX + newB.maxX) / 2, y: (newB.minY + newB.maxY) / 2 };
  const sx = t.flipX ? -1 : 1;
  const sy = t.flipY ? -1 : 1;
  const rad = (t.rotationDeg * Math.PI) / 180;
  const lx = (fixedNew.x - c.x) * sx;
  const ly = (fixedNew.y - c.y) * sy;
  return {
    ...obj,
    source: next,
    rawPaths,
    transform: {
      ...t,
      scaleX: 100,
      scaleY: 100,
      x: oldFixed.x - (lx * Math.cos(rad) - ly * Math.sin(rad)),
      y: oldFixed.y - (lx * Math.sin(rad) + ly * Math.cos(rad)),
    },
  };
}
