import { FALLBACK_OUTLINE_FONT, getOutlineFont, isOutlineFontId } from "./fonts";
import {
  CAP_HEIGHT,
  LINE_HEIGHT,
  hersheyLineWidth,
  hersheyTextPaths,
  hersheyWordGap,
  type HersheyMeasureOptions,
} from "./hershey";
import {
  outlineEmRatio,
  outlineLineWidth,
  outlinePitchRatio,
  outlineTextPaths,
  outlineWordGap,
  type OutlineTextOptions,
} from "./outline-text";
import type { HandwritingSettings, Polyline } from "./types";

/** Everything the text engine reads from a text source. */
export type EngineTextOptions = OutlineTextOptions & {
  handwriting?: HandwritingSettings;
};

function outlineFontFor(id: string) {
  if (!isOutlineFontId(id)) return null;
  return getOutlineFont(id) ?? getOutlineFont(FALLBACK_OUTLINE_FONT);
}

export function textLineWidth(text: string, o: HersheyMeasureOptions): number {
  const font = outlineFontFor(o.font);
  return font ? outlineLineWidth(font, text, o) : hersheyLineWidth(text, o);
}

export function textWordGap(o: HersheyMeasureOptions): number {
  const font = outlineFontFor(o.font);
  return font ? outlineWordGap(font, o) : hersheyWordGap(o);
}

/** Line pitch divided by the text size at line spacing 1. */
export function textPitchRatio(fontId: string): number {
  const font = outlineFontFor(fontId);
  return font ? outlinePitchRatio(font) : LINE_HEIGHT / CAP_HEIGHT;
}

/** Em size divided by text size, for showing sizes in points. */
export function textEmRatio(fontId: string): number {
  const font = outlineFontFor(fontId);
  return font ? outlineEmRatio(font) : LINE_HEIGHT / CAP_HEIGHT;
}

export function textPaths(text: string, o: EngineTextOptions): Polyline[] {
  const font = outlineFontFor(o.font);
  return font ? outlineTextPaths(font, text, o) : hersheyTextPaths(text, o);
}
