export type GeneratorCategoryId = "curves" | "structure" | "sheets" | "generative";

/** Light metadata only, so the tool rail does not pull in every generator. */
export const GENERATOR_CATEGORY_META: Array<{
  id: GeneratorCategoryId;
  /** Indonesian source label; translated by the UI. */
  label: string;
}> = [
  { id: "curves", label: "Math curves" },
  { id: "structure", label: "Patterns and structures" },
  { id: "sheets", label: "Sheets and templates" },
  { id: "generative", label: "Generative" },
];
