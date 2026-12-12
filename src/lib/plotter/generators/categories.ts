import { curveTools } from "./patterns-curves";
import { sheetTools } from "./patterns-sheet";
import { structureTools } from "./patterns-structure";
import { generativeTools } from "./generative";
import { GENERATOR_CATEGORY_META, type GeneratorCategoryId } from "./categories-meta";
import type { GeneratorTool } from "./types";

export type { GeneratorCategoryId };

export type GeneratorCategory = {
  id: GeneratorCategoryId;
  label: string;
  tools: GeneratorTool[];
};

const TOOLS_BY_CATEGORY: Record<GeneratorCategoryId, GeneratorTool[]> = {
  curves: [...structureTools.filter((t) => t.id === "qr"), ...curveTools],
  structure: structureTools.filter((t) => t.id !== "qr"),
  sheets: sheetTools,
  generative: generativeTools,
};

export const GENERATOR_CATEGORIES: GeneratorCategory[] = GENERATOR_CATEGORY_META.map((m) => ({
  id: m.id,
  label: m.label,
  tools: TOOLS_BY_CATEGORY[m.id],
}));
