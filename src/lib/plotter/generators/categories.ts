import { curveTools } from "./patterns-curves";
import { sheetTools } from "./patterns-sheet";
import { structureTools } from "./patterns-structure";
import { generativeTools } from "./generative";
import { THREED_CORE_TOOLS } from "./threed-tools";
import { shapeStudio3dTool } from "./threed-studio";
import { IMAGE_TOOLS } from "./image-tools";
import { CUT_TOOLS } from "./cut-tools";
import { GENERATOR_CATEGORY_META, type GeneratorCategoryId } from "./categories-meta";
import type { GeneratorTool } from "./types";

export type { GeneratorCategoryId };

export type GeneratorCategory = {
  id: GeneratorCategoryId;
  label: string;
  tools: GeneratorTool[];
};

export const threedTools: GeneratorTool[] = [
  THREED_CORE_TOOLS[0], // Volume
  shapeStudio3dTool, // 3D Shape Studio
  ...THREED_CORE_TOOLS.slice(1), // Solid, Relief, Extrusion, Rendered Solid, 3D Letters
];

const TOOLS_BY_CATEGORY: Record<GeneratorCategoryId, GeneratorTool[]> = {
  curves: [...structureTools.filter((t) => t.id === "qr"), ...curveTools],
  structure: structureTools.filter((t) => t.id !== "qr"),
  sheets: [...IMAGE_TOOLS, ...sheetTools],
  generative: generativeTools,
  threed: threedTools,
  cut: CUT_TOOLS,
};

export const GENERATOR_CATEGORIES: GeneratorCategory[] = GENERATOR_CATEGORY_META.map((m) => ({
  id: m.id,
  label: m.label,
  tools: TOOLS_BY_CATEGORY[m.id],
}));
