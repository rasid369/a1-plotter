import type { Polyline } from "../types";

type ParamBase = { id: string; label: string };

export type NumberParam = ParamBase & {
  type: "number";
  default: number;
  min: number;
  max: number;
  step?: number;
  digits?: number;
  suffix?: string;
};
export type SelectParam = ParamBase & {
  type: "select";
  default: string;
  options: Array<{ value: string; label: string }>;
};
export type ToggleParam = ParamBase & { type: "toggle"; default: boolean };
export type TextParam = ParamBase & { type: "text"; default: string; multiline?: boolean };
export type SeedParam = ParamBase & { type: "seed"; default: number };

export type ParamSpec = NumberParam | SelectParam | ToggleParam | TextParam | SeedParam;
export type ParamValues = Record<string, number | string | boolean>;

export type GenContext = {
  rng: () => number;
  /** Drawing area in mm that the result will be placed in. */
  area: { w: number; h: number };
  progress: (fraction: number) => void;
  cancelled: () => boolean;
  /** Greyscale (0 = black, 255 = white) sample grid of the selected image, if any. */
  image: GreyImage | null;
};

export type GreyImage = { width: number; height: number; data: ArrayLike<number> };

export type GeneratorGroup = "pattern" | "generative";

export type GeneratorTool = {
  id: string;
  group: GeneratorGroup;
  /** Indonesian source label; translated by the UI. */
  label: string;
  params: ParamSpec[];
  /** false: the result is already in mm and is only centred; true (default): scaled to the Size field. */
  autoScale?: boolean;
  /** true: needs a selected image object (see GenContext.image). */
  needsImage?: boolean;
  run: (p: ParamValues, ctx: GenContext) => Polyline[] | Promise<Polyline[]>;
};

export function defaultValues(params: ParamSpec[]): ParamValues {
  const out: ParamValues = {};
  for (const p of params) out[p.id] = p.default;
  return out;
}

export const num = (p: ParamValues, id: string): number => Number(p[id]);
export const str = (p: ParamValues, id: string): string => String(p[id]);
export const bool = (p: ParamValues, id: string): boolean => Boolean(p[id]);

export const yieldToUi = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

export class GenerationCancelled extends Error {
  constructor() {
    super("cancelled");
  }
}

export class GenerationTooHeavy extends Error {
  constructor() {
    super("too heavy");
  }
}

export const MAX_GENERATED_POINTS = 300000;

export function totalPoints(paths: Polyline[]): number {
  let n = 0;
  for (const p of paths) n += p.length;
  return n;
}
