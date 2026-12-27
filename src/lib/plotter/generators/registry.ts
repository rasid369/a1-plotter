import { patternTools } from "./patterns";
import { generativeTools } from "./generative";
import { threedTools } from "./categories";
import { IMAGE_TOOLS } from "./image-tools";
import { CUT_TOOLS } from "./cut-tools";
import type { GeneratorGroup, GeneratorTool } from "./types";

export const GENERATOR_TOOLS: GeneratorTool[] = [
  ...patternTools,
  ...generativeTools,
  ...threedTools,
  ...IMAGE_TOOLS,
  ...CUT_TOOLS,
];

export function toolsOf(group: GeneratorGroup): GeneratorTool[] {
  return GENERATOR_TOOLS.filter((t) => t.group === group);
}

export function toolById(id: string): GeneratorTool | undefined {
  return GENERATOR_TOOLS.find((t) => t.id === id);
}
