export type GeneratorCategoryId =
  | "curves"
  | "structure"
  | "sheets"
  | "generative"
  | "threed"
  | "cut";

/** Light metadata only, so the tool rail does not pull in every generator. */
export const GENERATOR_CATEGORY_META: Array<{
  id: GeneratorCategoryId;
  /** English display label; translated by the UI. */
  label: string;
}> = [
  { id: "curves", label: "Math curves" },
  { id: "structure", label: "Patterns and structures" },
  { id: "sheets", label: "Sheets and image tools" },
  { id: "generative", label: "Generative" },
  { id: "threed", label: "3D Studio" },
  { id: "cut", label: "Cut Shapes" },
];
