import { patternTools } from "./patterns";
import { generativeTools } from "./generative";
import type { GeneratorGroup, GeneratorTool } from "./types";

export const GENERATOR_TOOLS: GeneratorTool[] = [...patternTools, ...generativeTools];

export function toolsOf(group: GeneratorGroup): GeneratorTool[] {
  return GENERATOR_TOOLS.filter((t) => t.group === group);
}

export function toolById(id: string): GeneratorTool | undefined {
  return GENERATOR_TOOLS.find((t) => t.id === id);
}
