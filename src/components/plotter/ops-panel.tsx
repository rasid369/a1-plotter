"use client";

import { Frame, Maximize } from "lucide-react";
import { useState } from "react";
import { useT } from "@/lib/i18n";
import { sharedCustomTip, solidFillSpacing } from "@/lib/plotter/pens";
import { MIN_FILL_SPACING } from "@/lib/plotter/shape-ops";
import type {
  BooleanOp,
  FillKind,
  FillOptions,
  JoinKind,
  OffsetOptions,
} from "@/lib/plotter/shape-ops";
import type { ComponentProps } from "react";
import type { PaperSettings, Pen, PlotObject } from "@/lib/plotter/types";
import { ModifiersPanel } from "./modifiers-panel";
import {
  ActionButton,
  FieldLabel,
  NumberField,
  Section,
  SelectField,
  ToggleRow,
} from "./editor-ui";

type ModifiersPanelProps = ComponentProps<typeof ModifiersPanel>;

type Props = {
  selected: PlotObject[];
  pens: Pen[];
  paper: PaperSettings | undefined;
  onAssignPen: (ids: string[], penId: string) => void;
  onFitPaper: (mode: "contain" | "stretch") => void;
  onFill: (opts: FillOptions) => void;
  onBoolean: (op: BooleanOp) => void;
  onOffset: (opts: OffsetOptions, replace: boolean) => void;
  onModifier: ModifiersPanelProps["onModifier"];
  onMask: ModifiersPanelProps["onMask"];
};

export function OpsPanel({
  selected,
  pens,
  paper,
  onAssignPen,
  onFitPaper,
  onFill,
  onBoolean,
  onOffset,
  onModifier,
  onMask,
}: Props) {
  const t = useT();
  const [fill, setFill] = useState<FillOptions>({
    kind: "lines",
    spacing: 2,
    angle: 45,
    connect: true,
    autoAngle: false,
  });
  const [offset, setOffset] = useState<OffsetOptions>({
    distance: 2,
    count: 1,
    join: "round",
  });
  const [replaceOffset, setReplaceOffset] = useState(false);
  const [spacingSet, setSpacingSet] = useState(false);
  const [distanceSet, setDistanceSet] = useState(false);
  if (selected.length === 0) return null;
  const tip = sharedCustomTip(selected, pens);
  const fillNow: FillOptions =
    tip !== undefined && !spacingSet
      ? { ...fill, spacing: solidFillSpacing(tip) }
      : fill;
  const offsetNow: OffsetOptions =
    tip !== undefined && !distanceSet ? { ...offset, distance: tip } : offset;
  const ids = selected.map((o) => o.id);
  const penIds = new Set(selected.map((o) => o.penId ?? pens[0].id));
  const penValue = penIds.size === 1 ? [...penIds][0] : "";

  return (
    <>
      {paper && (
        <Section title={t("Paper")}>
          <div className="flex flex-wrap gap-2">
            <ActionButton
              onClick={() => onFitPaper("contain")}
              title={t("Uniform scale, centered within the margin")}
            >
              <Frame className="size-3.5" /> {t("Fit to paper")}
            </ActionButton>
            <ActionButton
              onClick={() => onFitPaper("stretch")}
              title={t("Stretch to fill the area inside the margin")}
            >
              <Maximize className="size-3.5" /> {t("Fill page")}
            </ActionButton>
          </div>
        </Section>
      )}
      {pens.length > 1 && (
        <Section title={t("Pen")}>
          <div>
            <FieldLabel htmlFor="ops-pen">{t("Draw with")}</FieldLabel>
            <div className="flex items-center gap-2">
              <span
                className="size-4 shrink-0 rounded-full border border-[var(--editor-line-strong)]"
                style={{
                  background:
                    pens.find((p) => p.id === penValue)?.color ?? "transparent",
                }}
              />
              <select
                id="ops-pen"
                value={penValue}
                onChange={(e) => onAssignPen(ids, e.target.value)}
                className="h-8 w-full rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-bg)] px-2 text-sm outline-none focus:border-[var(--editor-accent)]"
              >
                {penValue === "" && <option value="">{t("Mixed")}</option>}
                {pens.map((p) => (
                  <option key={p.id} value={p.id}>
                    {t(p.name)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </Section>
      )}
      <Section title={t("Pattern fill")}>
        <SelectField
          id="fill-kind"
          label={t("Pattern")}
          value={fill.kind}
          options={[
            { value: "lines", label: t("Parallel lines") },
            { value: "grid", label: "Grid" },
            { value: "spiral", label: t("Spiral") },
            { value: "hexagon", label: "Hexagon" },
          ]}
          onChange={(v) => setFill({ ...fill, kind: v as FillKind })}
        />
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            id="fill-spacing"
            label={t("Spacing")}
            value={fillNow.spacing}
            suffix="mm"
            step={0.05}
            min={MIN_FILL_SPACING}
            max={50}
            onCommit={(v) => {
              setSpacingSet(true);
              setFill({ ...fill, spacing: v });
            }}
          />
          {fill.kind !== "spiral" && (
            <NumberField
              id="fill-angle"
              label={t("Angle")}
              value={fill.angle}
              suffix="°"
              step={5}
              min={0}
              max={180}
              disabled={
                fill.autoAngle &&
                (fill.kind === "lines" || fill.kind === "grid")
              }
              onCommit={(v) => setFill({ ...fill, angle: v })}
            />
          )}
        </div>
        {(fill.kind === "lines" || fill.kind === "grid") && (
          <ToggleRow
            id="fill-auto"
            label={t("Auto angle (fewest pen lifts)")}
            checked={fill.autoAngle}
            onChange={(v) => setFill({ ...fill, autoAngle: v })}
          />
        )}
        {fill.kind === "lines" && (
          <ToggleRow
            id="fill-connect"
            label={t("Connect as zigzag")}
            checked={fill.connect}
            onChange={(v) => setFill({ ...fill, connect: v })}
          />
        )}
        <ActionButton tone="primary" onClick={() => onFill(fillNow)}>
          {t("Create pattern fill")}
        </ActionButton>
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {t(
            "Only closed shapes can be filled. The result is a new object; the original stays.",
          )}
        </p>
      </Section>

      <Section title="Offset path">
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            id="off-dist"
            label={t("Distance (negative = inward)")}
            value={offsetNow.distance}
            suffix="mm"
            step={0.5}
            min={-100}
            max={100}
            onCommit={(v) => {
              setDistanceSet(true);
              setOffset({ ...offset, distance: v });
            }}
          />
          <NumberField
            id="off-count"
            label={t("Number of lines")}
            value={offset.count}
            digits={0}
            step={1}
            min={1}
            max={60}
            onCommit={(v) => setOffset({ ...offset, count: Math.round(v) })}
          />
        </div>
        <SelectField
          id="off-join"
          label={t("Angle")}
          value={offset.join}
          options={[
            { value: "round", label: t("Round") },
            { value: "miter", label: t("Miter") },
            { value: "square", label: t("Square") },
          ]}
          onChange={(v) => setOffset({ ...offset, join: v as JoinKind })}
        />
        <ToggleRow
          id="off-replace"
          label={t("Replace original")}
          checked={replaceOffset}
          onChange={setReplaceOffset}
        />
        <ActionButton
          tone="primary"
          onClick={() => onOffset(offsetNow, replaceOffset)}
        >
          {t("Create offset")}
        </ActionButton>
      </Section>

      <ModifiersPanel
        selectedCount={selected.length}
        onModifier={onModifier}
        onMask={onMask}
      />

      <Section title="Boolean">
        <div className="flex flex-wrap gap-2">
          <ActionButton
            disabled={selected.length < 2}
            onClick={() => onBoolean("union")}
          >
            {t("Union")}
          </ActionButton>
          <ActionButton
            disabled={selected.length < 2}
            onClick={() => onBoolean("difference")}
            title={t("The bottom object minus the objects above it")}
          >
            {t("Subtract")}
          </ActionButton>
          <ActionButton
            disabled={selected.length < 2}
            onClick={() => onBoolean("intersection")}
          >
            {t("Intersect")}
          </ActionButton>
        </div>
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {selected.length < 2
            ? t("Select two or more objects (hold Shift while clicking).")
            : t(
                "Subtract cuts the bottom object with the objects above it. The originals are replaced by the result; this can be undone.",
              )}
        </p>
      </Section>
    </>
  );
}
