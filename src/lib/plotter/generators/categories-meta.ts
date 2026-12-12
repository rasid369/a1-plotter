export type GeneratorCategoryId = "curves" | "structure" | "sheets" | "generative";

/** Light metadata only, so the tool rail does not pull in every generator. */
export const GENERATOR_CATEGORY_META: Array<{
  id: GeneratorCategoryId;
  /** Indonesian source label; translated by the UI. */
  label: string;
}> = [
  { id: "curves", label: "Kurva matematis" },
  { id: "structure", label: "Pola dan struktur" },
  { id: "sheets", label: "Lembar dan template" },
  { id: "generative", label: "Generatif" },
];
