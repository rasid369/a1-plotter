"use client";

import { ChevronDown, Dices } from "lucide-react";
import { useState } from "react";
import { ActionTooltip } from "@/components/ui/tooltip";
import { useT } from "@/lib/i18n";
import type { ParamSpec, ParamValues } from "@/lib/plotter/generators/types";
import { randomSeed } from "@/lib/plotter/rng";
import { cn } from "@/lib/utils";
import {
  StudioButton,
  StudioNumberField,
  StudioSelectField,
  StudioTextField,
  StudioToggleRow,
} from "./inspector-card";

type Props = {
  idPrefix: string;
  params: ParamSpec[];
  values: ParamValues;
  onChange: (id: string, value: number | string | boolean) => void;
};

function groupRows(list: ParamSpec[]): ParamSpec[][] {
  const rows: ParamSpec[][] = [];
  let pending: ParamSpec | null = null;
  for (const p of list) {
    if (p.type === "number") {
      if (pending) {
        rows.push([pending, p]);
        pending = null;
      } else pending = p;
    } else {
      if (pending) {
        rows.push([pending]);
        pending = null;
      }
      rows.push([p]);
    }
  }
  if (pending) rows.push([pending]);
  return rows;
}

/**
 * Renders a form from parameter specs.
 * - Two number fields share a compact row.
 * - Fields with `when` are shown only when relevant.
 * - Fields with `advanced: true` tuck cleanly inside a collapsible "More options" drawer.
 */
export function ParamForm({ idPrefix, params, values, onChange }: Props) {
  const t = useT();
  const [showMore, setShowMore] = useState(false);
  const scrubHint = t("Drag horizontally to adjust");

  const visible = params.filter((p) => !p.when || p.when(values));
  const basic = visible.filter((p) => !p.advanced);
  const advanced = visible.filter((p) => p.advanced);

  const field = (p: ParamSpec) => {
    const id = `${idPrefix}-${p.id}`;
    const hint = p.hint ? t(p.hint) : undefined;
    switch (p.type) {
      case "number":
        return (
          <StudioNumberField
            key={p.id}
            id={id}
            label={t(p.label)}
            hint={hint}
            scrubTitle={scrubHint}
            value={Number(values[p.id] ?? p.default)}
            min={p.min}
            max={p.max}
            step={p.step ?? 1}
            digits={p.digits ?? (Number.isInteger(p.step ?? 1) ? 0 : 2)}
            suffix={p.suffix}
            onCommit={(v) => onChange(p.id, v)}
          />
        );
      case "select":
        return (
          <StudioSelectField
            key={p.id}
            id={id}
            label={t(p.label)}
            hint={hint}
            value={String(values[p.id] ?? p.default)}
            options={p.options.map((o) => ({ value: o.value, label: t(o.label) }))}
            onChange={(v) => onChange(p.id, v)}
          />
        );
      case "toggle":
        return (
          <StudioToggleRow
            key={p.id}
            id={id}
            label={t(p.label)}
            hint={hint}
            checked={Boolean(values[p.id] ?? p.default)}
            onChange={(v) => onChange(p.id, v)}
          />
        );
      case "text":
        return (
          <StudioTextField
            key={p.id}
            id={id}
            label={t(p.label)}
            hint={hint}
            value={String(values[p.id] ?? p.default)}
            multiline={p.multiline}
            onChange={(v) => onChange(p.id, v)}
          />
        );
      case "seed":
        return (
          <div key={p.id} className="flex items-end gap-1.5">
            <div className="min-w-0 flex-1">
              <StudioNumberField
                id={id}
                label={t(p.label)}
                hint={hint}
                scrubTitle={scrubHint}
                value={Number(values[p.id] ?? p.default)}
                min={1}
                max={999999}
                step={1}
                digits={0}
                onCommit={(v) => onChange(p.id, Math.round(v))}
              />
            </div>
            <ActionTooltip content={t("Randomize seed")} side="top">
              <StudioButton
                ariaLabel={t("Randomize seed")}
                onClick={() => onChange(p.id, randomSeed())}
                className="w-8 shrink-0 px-0"
              >
                <Dices className="size-3.5" />
              </StudioButton>
            </ActionTooltip>
          </div>
        );
    }
  };

  const renderRows = (list: ParamSpec[]) =>
    groupRows(list).map((row, i) =>
      row.length === 2 ? (
        <div key={i} className="grid grid-cols-2 gap-2">
          {row.map(field)}
        </div>
      ) : (
        field(row[0])
      ),
    );

  return (
    <div className="space-y-2.5">
      {renderRows(basic)}
      {advanced.length > 0 && (
        <div className="pt-0.5">
          <button
            type="button"
            aria-expanded={showMore}
            onClick={() => setShowMore((v) => !v)}
            className="flex w-full items-center justify-between rounded-lg border border-white/[0.07] bg-white/[0.025] px-2.5 py-1.5 text-[11px] font-medium text-[var(--editor-muted)] transition-colors hover:border-white/[0.14] hover:text-[var(--editor-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]/70"
          >
            <span>
              {showMore ? t("Hide extra options") : t("More options")} ({advanced.length})
            </span>
            <ChevronDown
              className={cn(
                "size-3.5 transition-transform duration-150",
                showMore && "rotate-180",
              )}
              aria-hidden="true"
            />
          </button>
          {showMore && (
            <div className="mt-2.5 space-y-2.5 border-l border-white/[0.08] pl-2.5">
              {renderRows(advanced)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
