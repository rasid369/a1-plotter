import { parseHexRgb } from "./color-separation";

export const EDITOR_BED_HEX = "#11181c";

const PREVIEW_DARK_INK = "#1e293b";
const PREVIEW_LIGHT_INK = "#d6e0e5";

export function hexLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}


export function canvasPreviewStroke(color: string, surfaceHex: string): string {
  const surfaceL = hexLuminance(surfaceHex);
  const inkL = hexLuminance(color);
  if (surfaceL > 0.55 && inkL > 0.78) return PREVIEW_DARK_INK;
  if (surfaceL <= 0.55 && inkL < 0.28) return PREVIEW_LIGHT_INK;
  return color;
}
