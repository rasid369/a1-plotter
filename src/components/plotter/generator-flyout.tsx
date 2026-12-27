"use client";

import { LoaderCircle, Shuffle } from "lucide-react";
import { useRef, useState } from "react";
import { ActionTooltip } from "@/components/ui/tooltip";
import { useT } from "@/lib/i18n";
import {
  GENERATOR_CATEGORIES,
  type GeneratorCategoryId,
} from "@/lib/plotter/generators/categories";
import {
  defaultValues,
  shuffleToolValues,
  type GeneratorTool,
  type ParamValues,
} from "@/lib/plotter/generators/types";
import { randomSeed } from "@/lib/plotter/rng";
import type { GenerateRunOptions } from "./generate-types";
import {
  StudioButton,
  StudioNumberField,
  StudioSelectField,
} from "./inspector-card";
import { ParamForm } from "./param-form";
import { RailFlyout } from "./rail-flyout";

type RunFn = (
  tool: GeneratorTool,
  values: ParamValues,
  opts: GenerateRunOptions,
) => Promise<void>;

function initialValues(tool: GeneratorTool): ParamValues {
  const v = defaultValues(tool.params);
  if ("seed" in v) v.seed = randomSeed();
  return v;
}

/**
 * Stays mounted once loaded, so parameter values and a running generation survive
 * the popover being closed and reopened from the tool rail.
 */
export default function GeneratorHost({
  open,
  getAnchor,
  hasImage,
  onGenerate,
}: {
  open: GeneratorCategoryId | null;
  getAnchor: (id: GeneratorCategoryId) => HTMLElement | null;
  hasImage: boolean;
  onGenerate: RunFn;
}) {
  const t = useT();
  const [toolIds, setToolIds] = useState<Partial<Record<GeneratorCategoryId, string>>>({});
  const [valuesByTool, setValuesByTool] = useState<Record<string, ParamValues>>({});
  const [size, setSize] = useState(100);
  const [progress, setProgress] = useState<number | null>(null);
  const cancelRef = useRef(false);

  const category = GENERATOR_CATEGORIES.find((c) => c.id === open);
  if (!category) return null;

  const tool = category.tools.find((x) => x.id === toolIds[category.id]) ?? category.tools[0];
  const values = valuesByTool[tool.id] ?? initialValues(tool);
  const busy = progress !== null;
  const needsImage = Boolean(tool.needsImage);
  const canShuffle =
    Boolean(tool.shuffleKeys?.length) || tool.params.some((p) => p.type === "seed");

  const setValue = (id: string, v: number | string | boolean) =>
    setValuesByTool((all) => ({
      ...all,
      [tool.id]: { ...(all[tool.id] ?? initialValues(tool)), [id]: v },
    }));

  const applyPreset = (patch: Partial<ParamValues>) =>
    setValuesByTool((all) => {
      const base = all[tool.id] ?? initialValues(tool);
      const next: ParamValues = { ...base };
      for (const [k, v] of Object.entries(patch)) {
        if (v !== undefined) next[k] = v;
      }
      return { ...all, [tool.id]: next };
    });

  const shuffle = () =>
    setValuesByTool((all) => ({
      ...all,
      [tool.id]: shuffleToolValues(tool, all[tool.id] ?? initialValues(tool)),
    }));

  const run = async () => {
    if (busy) return;
    cancelRef.current = false;
    setProgress(0);
    try {
      await onGenerate(tool, values, {
        size,
        progress: setProgress,
        cancelled: () => cancelRef.current,
      });
    } finally {
      setProgress(null);
    }
  };

  return (
    <RailFlyout
      role="dialog"
      aria-label={t(category.label)}
      getAnchor={() => getAnchor(category.id)}
      className="w-[min(21rem,92vw)] space-y-2.5 p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--editor-muted)]">
          {t(category.label)}
        </p>
        {canShuffle && (
          <ActionTooltip content={t("Shuffle parameters")} side="top">
            <StudioButton size="sm" tone="ghost" onClick={shuffle}>
              <Shuffle className="size-3" />
              {t("Shuffle")}
            </StudioButton>
          </ActionTooltip>
        )}
      </div>

      <StudioSelectField
        id={`gen-tool-${category.id}`}
        label={t("Tools")}
        hint={tool.description ? t(tool.description) : undefined}
        value={tool.id}
        options={category.tools.map((x) => ({ value: x.id, label: t(x.label) }))}
        onChange={(id) => setToolIds((s) => ({ ...s, [category.id]: id }))}
      />

      {tool.presets && tool.presets.length > 0 && (
        <div className="space-y-1">
          <span className="block text-[10.5px] font-medium text-[var(--editor-muted)]">
            {t("Quick presets")}
          </span>
          <div className="flex flex-wrap gap-1">
            {tool.presets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.values)}
                className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-1 text-[11px] font-medium text-[var(--editor-text)]/90 transition-colors hover:border-[var(--editor-accent)]/40 hover:bg-[var(--editor-accent)]/[0.1] hover:text-[var(--editor-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]/70"
              >
                {t(preset.label)}
              </button>
            ))}
          </div>
        </div>
      )}

      {tool.autoScale !== false && (
        <StudioNumberField
          id="gen-size"
          label={t("Longest side")}
          scrubTitle={t("Drag horizontally to adjust")}
          value={size}
          suffix="mm"
          min={5}
          max={1000}
          step={5}
          digits={0}
          onCommit={setSize}
        />
      )}

      <ParamForm
        idPrefix={`gen-${tool.id}`}
        params={tool.params}
        values={values}
        onChange={setValue}
      />

      {needsImage && !hasImage && (
        <p className="rounded-lg border border-amber-400/25 bg-amber-400/[0.07] px-2.5 py-1.5 text-[11px] leading-relaxed text-amber-300">
          {t("Select an image object (an uploaded PNG/JPG) on the canvas first.")}
        </p>
      )}

      <div className="flex gap-2 pt-0.5">
        <StudioButton
          tone="primary"
          className="flex-1"
          disabled={busy || (needsImage && !hasImage)}
          onClick={() => void run()}
        >
          {busy ? (
            <>
              <LoaderCircle className="size-3.5 animate-spin" />
              {t("Building...")} {Math.round((progress ?? 0) * 100)}%
            </>
          ) : (
            t("Add to bed")
          )}
        </StudioButton>
        {busy && (
          <StudioButton
            onClick={() => {
              cancelRef.current = true;
            }}
          >
            {t("Cancel")}
          </StudioButton>
        )}
      </div>
    </RailFlyout>
  );
}
