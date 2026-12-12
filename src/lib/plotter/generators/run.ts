import { boundsOf } from "../geometry";
import type { Polyline } from "../types";
import { makeRng, randomSeed } from "../rng";
import {
  GenerationCancelled,
  GenerationTooHeavy,
  MAX_GENERATED_POINTS,
  totalPoints,
  type GenContext,
  type GeneratorTool,
  type GreyImage,
  type ParamValues,
} from "./types";

export type GenerateOptions = {
  /** Target drawing area in bed coordinates. */
  area: { x: number; y: number; w: number; h: number };
  /** Longest side of the result in mm (ignored when the tool does not auto scale). */
  size: number;
  image?: GreyImage | null;
  progress?: (fraction: number) => void;
  cancelled?: () => boolean;
};

function clean(paths: Polyline[]): Polyline[] {
  return paths
    .map((p) => p.filter((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y)))
    .filter((p) => p.length >= 2);
}

/** Runs a generator and returns bed-space paths centred in the target area. */
export async function generate(
  tool: GeneratorTool,
  values: ParamValues,
  opts: GenerateOptions,
): Promise<Polyline[]> {
  const seed = typeof values.seed === "number" ? values.seed : randomSeed();
  const ctx: GenContext = {
    rng: makeRng(seed),
    area: { w: opts.area.w, h: opts.area.h },
    progress: opts.progress ?? (() => {}),
    cancelled: opts.cancelled ?? (() => false),
    image: opts.image ?? null,
  };
  const raw = clean(await tool.run(values, ctx));
  if (ctx.cancelled()) throw new GenerationCancelled();
  if (totalPoints(raw) > MAX_GENERATED_POINTS) throw new GenerationTooHeavy();
  if (!raw.length) return [];

  const b = boundsOf(raw);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  const longest = Math.max(b.maxX - b.minX, b.maxY - b.minY);
  const k =
    tool.autoScale === false || longest <= 1e-9
      ? 1
      : Math.max(1, opts.size) / longest;
  const tx = opts.area.x + opts.area.w / 2;
  const ty = opts.area.y + opts.area.h / 2;
  return raw.map((p) =>
    p.map((pt) => ({ x: tx + (pt.x - cx) * k, y: ty + (pt.y - cy) * k })),
  );
}
