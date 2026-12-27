import { roundCoord } from "./geometry";
import { tipOf } from "./pens";
import type { Pen, PlotterMachineSettings, Polyline } from "./types";

export type SvgExportGroup = {
  pen: Pen;
  paths: Polyline[];
};

export type ExportSvgOptions = {
  machine: PlotterMachineSettings;
  cutPaths?: Polyline[];
  title?: string;
};

function fmt(n: number): string {
  return String(roundCoord(n, 3));
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function pathToD(path: Polyline, bedHeight: number): string {
  const parts: string[] = [];
  for (let i = 0; i < path.length; i++) {
    const x = fmt(path[i].x);
    const y = fmt(bedHeight - path[i].y);
    parts.push(i === 0 ? `M${x} ${y}` : `L${x} ${y}`);
  }
  return parts.join(" ");
}

/**
 * Generates an Inkscape-compatible multi-layer SVG in millimeter units.
 * Bed Y-up coordinates are flipped into SVG Y-down space so re-importing preserves layout 1:1.
 */
export function generatePlotterSvg(
  groups: SvgExportGroup[],
  opts: ExportSvgOptions,
): string {
  const w = opts.machine.bedWidth;
  const h = opts.machine.bedHeight;

  // Merge buckets belonging to the same pen while keeping pen order.
  const merged: SvgExportGroup[] = [];
  const byPen = new Map<string, SvgExportGroup>();
  for (const g of groups) {
    const drawable = g.paths.filter((p) => p.length >= 2);
    if (!drawable.length) continue;
    let target = byPen.get(g.pen.id);
    if (!target) {
      target = { pen: g.pen, paths: [] };
      byPen.set(g.pen.id, target);
      merged.push(target);
    }
    target.paths.push(...drawable);
  }

  const lines: string[] = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${fmt(w)}mm" height="${fmt(h)}mm" viewBox="0 0 ${fmt(w)} ${fmt(h)}">`,
  ];

  if (opts.title?.trim()) {
    lines.push(`  <title>${escapeXml(opts.title.trim())}</title>`);
  }

  merged.forEach((group, idx) => {
    const layerId = `pen-${idx + 1}`;
    const label = `${idx + 1} - ${group.pen.name}`;
    const width = fmt(tipOf(group.pen));
    lines.push(
      `  <g id="${layerId}" inkscape:groupmode="layer" inkscape:label="${escapeXml(label)}" fill="none" stroke="${escapeXml(group.pen.color)}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">`,
    );
    for (const path of group.paths) {
      lines.push(`    <path d="${pathToD(path, h)}"/>`);
    }
    lines.push("  </g>");
  });

  const cutDrawable = (opts.cutPaths ?? []).filter((p) => p.length >= 2);
  if (cutDrawable.length) {
    lines.push(
      `  <g id="cut-layer" inkscape:groupmode="layer" inkscape:label="Cut" fill="none" stroke="#f97316" stroke-width="0.3" stroke-dasharray="2 1" stroke-linecap="round" stroke-linejoin="round">`,
    );
    for (const path of cutDrawable) {
      lines.push(`    <path d="${pathToD(path, h)}"/>`);
    }
    lines.push("  </g>");
  }

  lines.push("</svg>");
  lines.push("");
  return lines.join("\n");
}
