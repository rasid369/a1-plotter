import ClipperLib from "clipper-lib";
import type { Font, Glyph, PathCommand } from "opentype.js";
import type { HersheyTextOptions } from "./hershey";
import { fillRings } from "./shape-ops";
import type { Point, Polyline } from "./types";

const SCALE = 1000;
/** Longest straight piece used when flattening a curve, in mm. */
const CURVE_STEP = 0.35;
const DEFAULT_FILL_SPACING = 0.4;

export type TextRender = "outline" | "fill";

export type OutlineTextOptions = HersheyTextOptions & {
  render?: TextRender;
  /** Distance between hatch lines for the filled mode, mm. */
  fillSpacing?: number;
  /** Width of the pen line in mm; outlines are pulled inward by half of it. */
  penWidth?: number;
};

export type OutlineMeasureOptions = Pick<
  OutlineTextOptions,
  "size" | "letterSpacing"
>;

type IntPath = Array<{ X: number; Y: number }>;

function capUnits(font: Font): number {
  const fromTable = font.tables.os2?.sCapHeight;
  if (fromTable && fromTable > 0) return fromTable;
  const h = font.charToGlyph("H");
  const ys = h
    .getPath(0, 0, font.unitsPerEm)
    .commands.flatMap((c) => ("y" in c ? [-c.y] : []));
  const top = ys.length ? Math.max(...ys) : 0;
  return top > 0 ? top : font.unitsPerEm * 0.7;
}

function mmPerUnit(font: Font, size: number): number {
  return Math.max(0.1, size) / capUnits(font);
}

/** Line pitch divided by cap height, from the font's own vertical metrics. */
export function outlinePitchRatio(font: Font): number {
  const span = font.ascender - font.descender;
  return (span > 0 ? span : font.unitsPerEm * 1.2) / capUnits(font);
}

/** Em size divided by cap height. */
export function outlineEmRatio(font: Font): number {
  return font.unitsPerEm / capUnits(font);
}

function advanceOf(glyph: Glyph): number {
  return glyph.advanceWidth ?? 0;
}

type Placed = { glyph: Glyph; x: number };

function layoutLine(
  font: Font,
  text: string,
  s: number,
  letterSpacing: number,
): { placed: Placed[]; width: number } {
  const glyphs = Array.from(text, (ch) => font.charToGlyph(ch));
  const placed: Placed[] = [];
  let x = 0;
  glyphs.forEach((g, i) => {
    placed.push({ glyph: g, x });
    let kern = 0;
    if (i + 1 < glyphs.length) kern = font.getKerningValue(g, glyphs[i + 1]);
    x += (advanceOf(g) + kern) * s + letterSpacing;
  });
  return {
    placed,
    width: glyphs.length ? Math.max(0, x - letterSpacing) : 0,
  };
}

export function outlineLineWidth(
  font: Font,
  text: string,
  opts: OutlineMeasureOptions,
): number {
  return layoutLine(font, text, mmPerUnit(font, opts.size), opts.letterSpacing)
    .width;
}

export function outlineWordGap(
  font: Font,
  opts: OutlineMeasureOptions,
): number {
  const s = mmPerUnit(font, opts.size);
  const space = advanceOf(font.charToGlyph(" "));
  return (space > 0 ? space : font.unitsPerEm * 0.25) * s + 2 * opts.letterSpacing;
}

function flatten(
  commands: PathCommand[],
  ox: number,
  s: number,
): Array<Array<{ x: number; y: number }>> {
  const contours: Array<Array<{ x: number; y: number }>> = [];
  let cur: Array<{ x: number; y: number }> = [];
  let px = 0;
  let py = 0;
  const pt = (x: number, y: number) => ({ x: ox + x * s, y: -y * s });
  const close = () => {
    if (cur.length >= 3) contours.push(cur);
    cur = [];
  };
  for (const c of commands) {
    if (c.type === "M") {
      close();
      cur = [pt(c.x, c.y)];
      px = c.x;
      py = c.y;
    } else if (c.type === "L") {
      cur.push(pt(c.x, c.y));
      px = c.x;
      py = c.y;
    } else if (c.type === "Q") {
      const len =
        (Math.hypot(c.x1 - px, c.y1 - py) + Math.hypot(c.x - c.x1, c.y - c.y1)) * s;
      const n = Math.max(3, Math.min(32, Math.ceil(len / CURVE_STEP)));
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        const u = 1 - t;
        cur.push(
          pt(
            u * u * px + 2 * u * t * c.x1 + t * t * c.x,
            u * u * py + 2 * u * t * c.y1 + t * t * c.y,
          ),
        );
      }
      px = c.x;
      py = c.y;
    } else if (c.type === "C") {
      const len =
        (Math.hypot(c.x1 - px, c.y1 - py) +
          Math.hypot(c.x2 - c.x1, c.y2 - c.y1) +
          Math.hypot(c.x - c.x2, c.y - c.y2)) *
        s;
      const n = Math.max(4, Math.min(40, Math.ceil(len / CURVE_STEP)));
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        const u = 1 - t;
        cur.push(
          pt(
            u * u * u * px + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t * t * t * c.x,
            u * u * u * py + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t * t * t * c.y,
          ),
        );
      }
      px = c.x;
      py = c.y;
    } else {
      close();
    }
  }
  close();
  return contours;
}

function toInt(ring: Array<{ x: number; y: number }>): IntPath {
  return ring.map((p) => ({ X: Math.round(p.x * SCALE), Y: Math.round(p.y * SCALE) }));
}

/** Merges overlapping glyph contours with the nonzero rule so holes stay holes. */
function union(contours: Array<Array<{ x: number; y: number }>>): IntPath[] {
  const c = new ClipperLib.Clipper();
  c.AddPaths(contours.map(toInt), ClipperLib.PolyType.ptSubject, true);
  const out: IntPath[] = [];
  c.Execute(
    ClipperLib.ClipType.ctUnion,
    out,
    ClipperLib.PolyFillType.pftNonZero,
    ClipperLib.PolyFillType.pftNonZero,
  );
  return out.filter((p) => p.length >= 3);
}

function shrink(paths: IntPath[], by: number): IntPath[] {
  const co = new ClipperLib.ClipperOffset(2, 0.02 * SCALE);
  co.AddPaths(paths, ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon);
  const res: IntPath[] = [];
  co.Execute(res, -by * SCALE);
  return res.filter((p) => p.length >= 3);
}

function openRing(path: IntPath): Polyline {
  return path.map((p) => ({ x: p.X / SCALE, y: p.Y / SCALE }));
}

function closedRing(ring: Polyline): Polyline {
  return [...ring, { ...ring[0] }];
}

function lineRings(
  font: Font,
  placed: Placed[],
  s: number,
  opts: OutlineTextOptions,
): Polyline[] {
  const contours = placed.flatMap(({ glyph, x }) =>
    flatten(glyph.getPath(0, 0, font.unitsPerEm).commands, x, s),
  );
  if (!contours.length) return [];
  let paths = union(contours);
  const pen = opts.penWidth ?? 0;
  if (pen > 0) {
    const inner = shrink(paths, pen / 2);
    if (inner.length) paths = inner;
  }
  return paths.map(openRing).filter((r) => r.length >= 3);
}

/** Bed-space polylines (Y up), first baseline at y = 0, x starting at 0. */
export function outlineTextPaths(
  font: Font,
  text: string,
  opts: OutlineTextOptions,
): Polyline[] {
  const s = mmPerUnit(font, opts.size);
  const size = Math.max(0.1, opts.size);
  const pitch = outlinePitchRatio(font) * size * Math.max(0.2, opts.lineSpacing);
  const lines = text.replace(/\r\n/g, "\n").split("\n");

  const laid = lines.map((line) => {
    const { placed, width } = layoutLine(font, line, s, opts.letterSpacing);
    return { line, placed, width };
  });
  const maxWidth = Math.max(0, ...laid.map((l) => l.width));
  const out: Polyline[] = [];

  laid.forEach((l, i) => {
    const dx =
      opts.align === "left" || opts.align === "justify"
        ? 0
        : opts.align === "center"
          ? (maxWidth - l.width) / 2
          : maxWidth - l.width;
    const dy = -i * pitch;
    const rings = lineRings(font, l.placed, s, opts);
    const move = (p: Point): Point => ({ x: p.x + dx, y: p.y + dy });
    for (const r of rings) out.push(closedRing(r.map(move)));
    if (opts.render === "fill" && rings.length) {
      const spacing = Math.max(
        0.2,
        opts.fillSpacing ?? opts.penWidth ?? DEFAULT_FILL_SPACING,
      );
      const hatch = fillRings(rings, {
        kind: "lines",
        spacing,
        angle: 45,
        connect: true,
        autoAngle: false,
      });
      for (const h of hatch ?? []) out.push(h.map(move));
    }
  });
  return out;
}
