import type { GeneratorTool } from "./types";
import { curveTools } from "./patterns-curves";
import { sheetTools } from "./patterns-sheet";
import { structureTools } from "./patterns-structure";

export const patternTools: GeneratorTool[] = [
  ...structureTools.filter((t) => t.id === "qr"),
  ...curveTools,
  ...structureTools.filter((t) => t.id !== "qr"),
  ...sheetTools,
];
