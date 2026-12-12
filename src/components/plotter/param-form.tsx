"use client";

import { Dices } from "lucide-react";
import { useT } from "@/lib/i18n";
import { randomSeed } from "@/lib/plotter/rng";
import type { ParamSpec, ParamValues } from "@/lib/plotter/generators/types";
import { NumberField, SelectField, TextField, ToggleRow } from "./editor-ui";

type Props = {
  idPrefix: string;
  params: ParamSpec[];
  values: ParamValues;
  onChange: (id: string, value: number | string | boolean) => void;
};

/** Renders a form from a list of parameter specs; two number fields share a row. */
export function ParamForm({ idPrefix, params, values, onChange }: Props) {
  const t = useT();
  const rows: ParamSpec[][] = [];
  let pending: ParamSpec | null = null;
  for (const p of params) {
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

  const field = (p: ParamSpec) => {
    const id = `${idPrefix}-${p.id}`;
    switch (p.type) {
      case "number":
        return (
          <NumberField
            key={p.id}
            id={id}
            label={t(p.label)}
            value={Number(values[p.id])}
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
          <SelectField
            key={p.id}
            id={id}
            label={t(p.label)}
            value={String(values[p.id])}
            options={p.options.map((o) => ({ value: o.value, label: t(o.label) }))}
            onChange={(v) => onChange(p.id, v)}
          />
        );
      case "toggle":
        return (
          <ToggleRow
            key={p.id}
            id={id}
            label={t(p.label)}
            checked={Boolean(values[p.id])}
            onChange={(v) => onChange(p.id, v)}
          />
        );
      case "text":
        return (
          <TextField
            key={p.id}
            id={id}
            label={t(p.label)}
            value={String(values[p.id])}
            multiline={p.multiline}
            onChange={(v) => onChange(p.id, v)}
          />
        );
      case "seed":
        return (
          <div key={p.id} className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <NumberField
                id={id}
                label={t(p.label)}
                value={Number(values[p.id])}
                min={1}
                max={999999}
                step={1}
                digits={0}
                onCommit={(v) => onChange(p.id, Math.round(v))}
              />
            </div>
            <button
              type="button"
              title={t("Randomize seed")}
              aria-label={t("Randomize seed")}
              onClick={() => onChange(p.id, randomSeed())}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-panel-2)] text-[var(--editor-muted)] transition-colors hover:text-[var(--editor-text)]"
            >
              <Dices className="size-4" />
            </button>
          </div>
        );
    }
  };

  return (
    <div className="space-y-3">
      {rows.map((row, i) =>
        row.length === 2 ? (
          <div key={i} className="grid grid-cols-2 gap-2">
            {row.map(field)}
          </div>
        ) : (
          field(row[0])
        ),
      )}
    </div>
  );
}
