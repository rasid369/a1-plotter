import type { ObjectRole, Polyline } from "../types";
import { randomSeed } from "../rng";

export type ParamValues = Record<string, number | string | boolean>;

type ParamBase = {
  id: string;
  label: string;
  /** Optional tooltip explanation shown beside the label. */
  hint?: string;
  /** When true, tucked inside the collapsible "More options" section. */
  advanced?: boolean;
  /** Optional predicate to hide parameters that do not apply to the current mode. */
  when?: (values: ParamValues) => boolean;
};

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

export type GeneratorPreset = {
  id: string;
  label: string;
  values: Partial<ParamValues>;
};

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

export type GeneratorGroup = "pattern" | "generative" | "threed" | "image" | "cut";

export type GeneratorTool = {
  id: string;
  group: GeneratorGroup;
  /** English display label; translated by the UI. */
  label: string;
  /** Short plain-English explanation shown in a tooltip or subtitle. */
  description?: string;
  params: ParamSpec[];
  /** One-click parameter presets for fast beginner-friendly results. */
  presets?: GeneratorPreset[];
  /** Parameter IDs randomized by the Shuffle button. */
  shuffleKeys?: string[];
  /** false: the result is already in mm and is only centred; true (default): scaled to the Size field. */
  autoScale?: boolean;
  /** true: needs a selected image object (see GenContext.image). */
  needsImage?: boolean;
  /** When set, newly created objects start with this role (e.g. "cut" for Cut Shapes). */
  defaultRole?: ObjectRole;
  /** When true, added objects remain live-editable as GeneratorSource in the Object tab. */
  parametric?: boolean;
  run: (p: ParamValues, ctx: GenContext) => Polyline[] | Promise<Polyline[]>;
};

export function defaultValues(params: ParamSpec[]): ParamValues {
  const out: ParamValues = {};
  for (const p of params) out[p.id] = p.default;
  return out;
}

/** Randomizes a tool's shuffleable parameters within their valid bounds. */
export function shuffleToolValues(
  tool: GeneratorTool,
  current: ParamValues,
): ParamValues {
  const keys =
    tool.shuffleKeys && tool.shuffleKeys.length > 0
      ? tool.shuffleKeys
      : tool.params.filter((p) => p.type === "seed").map((p) => p.id);
  const next: ParamValues = { ...current };
  for (const key of keys) {
    const spec = tool.params.find((p) => p.id === key);
    if (!spec) continue;
    if (spec.type === "seed") {
      next[key] = randomSeed();
    } else if (spec.type === "select" && spec.options.length > 0) {
      const idx = Math.floor(Math.random() * spec.options.length);
      next[key] = spec.options[idx].value;
    } else if (spec.type === "toggle") {
      next[key] = Math.random() > 0.5;
    } else if (spec.type === "number") {
      const step = spec.step ?? 1;
      const steps = Math.max(1, Math.floor((spec.max - spec.min) / step));
      const raw = spec.min + Math.floor(Math.random() * (steps + 1)) * step;
      const digits = spec.digits ?? (Number.isInteger(step) ? 0 : 2);
      next[key] = Number(Math.min(spec.max, Math.max(spec.min, raw)).toFixed(digits));
    }
  }
  return next;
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
