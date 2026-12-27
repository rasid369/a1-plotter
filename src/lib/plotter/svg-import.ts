import { createAlignedSvgObjects, createImportObject } from "./document";
import type { SvgLayer } from "./parse-svg";
import { PEN_COLORS, getPens } from "./pens";
import type { Pen, PlotDocument, PlotObject, PlotterMachineSettings } from "./types";

export const MAX_SVG_IMPORT_PENS = 8;

export type SvgImportMode = "single" | "separate";

export type PendingSvgImport = {
  id: string;
  fileName: string;
  baseName: string;
  layers: SvgLayer[];
  /** True for Y-down sources (SVG); false for Y-up sources (DXF). Defaults to true. */
  flipY?: boolean;
};

export function createSingleLayerSvgObject(
  baseName: string,
  layers: SvgLayer[],
  machine: PlotterMachineSettings,
  flipY = true,
): PlotObject {
  const allPaths = layers.flatMap((layer) => layer.paths);
  return createImportObject(baseName, "svg", allPaths, machine, flipY);
}

export function prepareSplitSvgObjects(
  baseName: string,
  layers: SvgLayer[],
  machine: PlotterMachineSettings,
  flipY = true,
): { objects: PlotObject[]; layers: SvgLayer[] } {
  const validLayers = layers.filter((layer) => layer.paths.length > 0);
  const objects = createAlignedSvgObjects(
    baseName,
    validLayers.map((layer) => ({ name: layer.name, paths: layer.paths })),
    machine,
    flipY,
  );
  return { objects, layers: validLayers };
}

/**
 * Pure document reducer helper that assigns or creates pens for pre-built aligned
 * SVG objects and appends them to the document. Deterministic under React StrictMode.
 */
export function appendSplitSvgObjects(
  curDoc: PlotDocument,
  baseObjects: PlotObject[],
  layers: SvgLayer[],
): PlotDocument {
  if (!baseObjects.length) return curDoc;
  const nextPens: Pen[] = getPens(curDoc).map((p) => ({ ...p }));
  const defaultEmpty = !curDoc.pens && curDoc.objects.length === 0;
  const usedPenIds = new Set<string>();

  const created = baseObjects.map((obj, idx) => {
    const layer = layers[idx];
    const wantColor = layer?.color?.toLowerCase();
    let pen: Pen | undefined;

    if (defaultEmpty && idx === 0 && nextPens[0]) {
      if (wantColor) nextPens[0] = { ...nextPens[0], color: wantColor };
      pen = nextPens[0];
    } else if (wantColor) {
      pen = nextPens.find(
        (p) => p.color.toLowerCase() === wantColor && !usedPenIds.has(p.id),
      );
    }

    if (!pen && nextPens.length < MAX_SVG_IMPORT_PENS) {
      pen = {
        id: `pen-${obj.id}`,
        name: layer?.name ?? `Layer ${idx + 1}`,
        color: wantColor ?? PEN_COLORS[nextPens.length % PEN_COLORS.length],
      };
      nextPens.push(pen);
    }

    if (!pen) {
      pen = nextPens[idx % nextPens.length];
    }

    usedPenIds.add(pen.id);
    return { ...obj, penId: pen.id };
  });

  return {
    ...curDoc,
    objects: [...curDoc.objects, ...created],
    pens: nextPens,
  };
}
