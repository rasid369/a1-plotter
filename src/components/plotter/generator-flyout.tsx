"use client";

import { LoaderCircle } from "lucide-react";
import { useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import {
  GENERATOR_CATEGORIES,
  type GeneratorCategoryId,
} from "@/lib/plotter/generators/categories";
import {
  defaultValues,
  type GeneratorTool,
  type ParamValues,
} from "@/lib/plotter/generators/types";
import { randomSeed } from "@/lib/plotter/rng";
import { ActionButton, NumberField, SelectField } from "./editor-ui";
import type { GenerateRunOptions } from "./generate-types";
import { ParamForm } from "./param-form";
import { RailFlyout } from "./rail-flyout";

type RunFn = (tool: GeneratorTool, values: ParamValues, opts: GenerateRunOptions) => Promise<void>;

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

  const setValue = (id: string, v: number | string | boolean) =>
    setValuesByTool((all) => ({
      ...all,
      [tool.id]: { ...(all[tool.id] ?? initialValues(tool)), [id]: v },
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
      className="w-[min(20rem,92vw)] space-y-3 p-2.5"
    >
      <p className="text-[11px] uppercase tracking-wider text-[var(--editor-muted)]">
        {t(category.label)}
      </p>
      <SelectField
        id={`gen-tool-${category.id}`}
        label={t("Tools")}
        value={tool.id}
        options={category.tools.map((x) => ({ value: x.id, label: t(x.label) }))}
        onChange={(id) => setToolIds((s) => ({ ...s, [category.id]: id }))}
      />
      {tool.autoScale !== false && (
        <NumberField
          id="gen-size"
          label={t("Longest side")}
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
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {t("Select an image object (an uploaded PNG/JPG) on the canvas first.")}
        </p>
      )}
      <div className="flex gap-2">
        <ActionButton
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
        </ActionButton>
        {busy && (
          <ActionButton
            onClick={() => {
              cancelRef.current = true;
            }}
          >
            {t("Cancel")}
          </ActionButton>
        )}
      </div>
    </RailFlyout>
  );
}
