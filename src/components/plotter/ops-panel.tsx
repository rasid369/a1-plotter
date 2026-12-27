"use client";

import {
  Combine,
  Expand,
  FileText,
  Frame,
  Grid3X3,
  Layers2,
  Maximize,
  PenTool,
} from "lucide-react";
import { useState, type ComponentProps } from "react";
import { ActionTooltip } from "@/components/ui/tooltip";
import { useT } from "@/lib/i18n";
import type { OcclusionOptions } from "@/lib/plotter/occlusion";
import { sharedCustomTip, solidFillSpacing } from "@/lib/plotter/pens";
import {
  MIN_FILL_SPACING,
  type BooleanOp,
  type FillKind,
  type FillOptions,
  type JoinKind,
  type OffsetOptions,
} from "@/lib/plotter/shape-ops";
import type { PaperSettings, Pen, PlotObject } from "@/lib/plotter/types";
import {
  InspectorCard,
  InspectorGroup,
  StudioButton,
  StudioNumberField,
  StudioSelectField,
  StudioToggleRow,
} from "./inspector-card";
import { ModifiersPanel } from "./modifiers-panel";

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
  onOcclude?: (
    opts: Omit<OcclusionOptions, "targetIds"> & { scope: "selection" | "all" },
  ) => void;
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
  onOcclude,
}: Props) {
  const t = useT();
  const scrubHint = t("Drag horizontally to adjust");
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
  const [occludeMargin, setOccludeMargin] = useState(0);
  const [occludeStrokes, setOccludeStrokes] = useState(false);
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
  const activePenColor =
    pens.find((p) => p.id === penValue)?.color ?? "transparent";

  return (
    <>
      {paper && (
        <InspectorCard title={t("Paper")} icon={<FileText className="size-3.5" />}>
          <InspectorGroup>
            <div className="grid grid-cols-2 gap-1.5">
              <ActionTooltip
                content={t("Uniform scale, centered within the margin")}
                side="top"
              >
                <StudioButton onClick={() => onFitPaper("contain")}>
                  <Frame className="size-3.5" /> {t("Fit to paper")}
                </StudioButton>
              </ActionTooltip>
              <ActionTooltip
                content={t("Stretch to fill the area inside the margin")}
                side="top"
              >
                <StudioButton onClick={() => onFitPaper("stretch")}>
                  <Maximize className="size-3.5" /> {t("Fill page")}
                </StudioButton>
              </ActionTooltip>
            </div>
          </InspectorGroup>
        </InspectorCard>
      )}

      {pens.length > 1 && (
        <InspectorCard title={t("Pen")} icon={<PenTool className="size-3.5" />}>
          <InspectorGroup>
            <StudioSelectField
              id="ops-pen"
              label={t("Draw with")}
              value={penValue}
              leading={
                <span
                  className="size-3.5 rounded-full border border-white/25"
                  style={{ background: activePenColor }}
                />
              }
              options={[
                ...(penValue === "" ? [{ value: "", label: t("Mixed") }] : []),
                ...pens.map((p) => ({ value: p.id, label: t(p.name) })),
              ]}
              onChange={(v) => onAssignPen(ids, v)}
            />
          </InspectorGroup>
        </InspectorCard>
      )}

      <InspectorCard
        title={t("Pattern fill")}
        icon={<Grid3X3 className="size-3.5" />}
        meta={`${fillNow.spacing.toFixed(1)} mm`}
        collapsible
        defaultOpen={false}
        info={t(
          "Only closed shapes can be filled. The result is a new object; the original stays.",
        )}
        footer={
          <StudioButton
            tone="primary"
            className="w-full"
            onClick={() => onFill(fillNow)}
          >
            {t("Create pattern fill")}
          </StudioButton>
        }
      >
        <InspectorGroup>
          <p className="text-[11px] leading-snug text-[var(--editor-muted)]">
            {t("Fills closed shapes with parallel lines, crosshatch, spiral, or hexagon patterns.")}
          </p>
          <div className="flex flex-wrap gap-1">
            {[
              { id: "fine", label: "Fine", patch: { kind: "lines" as FillKind, spacing: 0.8, angle: 45, connect: true } },
              { id: "medium", label: "Medium", patch: { kind: "lines" as FillKind, spacing: 2, angle: 45, connect: true } },
              { id: "cross", label: "Crosshatch", patch: { kind: "grid" as FillKind, spacing: 1.5, angle: 45 } },
              { id: "spiral", label: "Spiral", patch: { kind: "spiral" as FillKind, spacing: 1.8 } },
            ].map((pr) => (
              <button
                key={pr.id}
                type="button"
                onClick={() => {
                  setSpacingSet(true);
                  setFill((cur) => ({ ...cur, ...pr.patch }));
                }}
                className="rounded-md border border-white/[0.08] bg-[#0a0f13] px-2 py-0.5 text-[11px] font-medium text-[var(--editor-text)] transition-colors hover:border-[var(--editor-accent)]/50 hover:bg-[var(--editor-accent)]/[0.12]"
              >
                {t(pr.label)}
              </button>
            ))}
          </div>
          <StudioSelectField
            id="fill-kind"
            label={t("Pattern")}
            value={fill.kind}
            options={[
              { value: "lines", label: t("Parallel lines") },
              { value: "grid", label: t("Grid") },
              { value: "spiral", label: t("Spiral") },
              { value: "hexagon", label: t("Hexagon") },
            ]}
            onChange={(v) => setFill({ ...fill, kind: v as FillKind })}
          />
          <div className="grid grid-cols-2 gap-2">
            <StudioNumberField
              id="fill-spacing"
              label={t("Spacing")}
              scrubTitle={scrubHint}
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
              <StudioNumberField
                id="fill-angle"
                label={t("Angle")}
                scrubTitle={scrubHint}
                value={fill.angle}
                suffix="°"
                step={5}
                digits={0}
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
            <StudioToggleRow
              id="fill-auto"
              label={t("Auto angle (fewest pen lifts)")}
              checked={fill.autoAngle}
              onChange={(v) => setFill({ ...fill, autoAngle: v })}
            />
          )}
          {fill.kind === "lines" && (
            <StudioToggleRow
              id="fill-connect"
              label={t("Connect as zigzag")}
              checked={fill.connect}
              onChange={(v) => setFill({ ...fill, connect: v })}
            />
          )}
        </InspectorGroup>
      </InspectorCard>

      <InspectorCard
        title={t("Offset path")}
        icon={<Expand className="size-3.5" />}
        meta={`${offsetNow.distance > 0 ? "+" : ""}${offsetNow.distance.toFixed(1)} mm × ${offset.count}`}
        collapsible
        defaultOpen={false}
        info={t(
          "Expands paths outward (positive distance) or shrinks them inward (negative distance).",
        )}
        footer={
          <StudioButton
            tone="primary"
            className="w-full"
            onClick={() => onOffset(offsetNow, replaceOffset)}
          >
            {t("Create offset")}
          </StudioButton>
        }
      >
        <InspectorGroup>
          <p className="text-[11px] leading-snug text-[var(--editor-muted)]">
            {t("Creates parallel outlines outside or inside the selected shape.")}
          </p>
          <div className="flex flex-wrap gap-1">
            {[
              { id: "single", label: "Single outline", patch: { distance: 2, count: 1, join: "round" as JoinKind } },
              { id: "echo", label: "3x Echo", patch: { distance: 2, count: 3, join: "round" as JoinKind } },
              { id: "inset", label: "Inward inset", patch: { distance: -2, count: 1, join: "round" as JoinKind } },
            ].map((pr) => (
              <button
                key={pr.id}
                type="button"
                onClick={() => {
                  setDistanceSet(true);
                  setOffset((cur) => ({ ...cur, ...pr.patch }));
                }}
                className="rounded-md border border-white/[0.08] bg-[#0a0f13] px-2 py-0.5 text-[11px] font-medium text-[var(--editor-text)] transition-colors hover:border-[var(--editor-accent)]/50 hover:bg-[var(--editor-accent)]/[0.12]"
              >
                {t(pr.label)}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <StudioNumberField
              id="off-dist"
              label={t("Distance (negative = inward)")}
              scrubTitle={scrubHint}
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
            <StudioNumberField
              id="off-count"
              label={t("Number of lines")}
              scrubTitle={scrubHint}
              value={offset.count}
              digits={0}
              step={1}
              min={1}
              max={60}
              onCommit={(v) => setOffset({ ...offset, count: Math.round(v) })}
            />
          </div>
          <StudioSelectField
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
          <StudioToggleRow
            id="off-replace"
            label={t("Replace original")}
            checked={replaceOffset}
            onChange={setReplaceOffset}
          />
        </InspectorGroup>
      </InspectorCard>

      <ModifiersPanel
        selectedCount={selected.length}
        onModifier={onModifier}
        onMask={onMask}
      />

      {onOcclude && (
        <InspectorCard
          title={t("Auto occlusion")}
          icon={<Layers2 className="size-3.5" />}
          meta={selected.length >= 2 ? t("Ready") : t("2+ layers")}
          collapsible
          defaultOpen={false}
          info={t(
            "Automatically clips lower-layer lines hidden behind upper closed shapes (vpype-occult style). Undo anytime with Ctrl+Z.",
          )}
          footer={
            <StudioButton
              tone="primary"
              className="w-full"
              disabled={selected.length < 2}
              onClick={() =>
                onOcclude({
                  scope: "selection",
                  marginMm: occludeMargin,
                  includeOpenStrokes: occludeStrokes,
                  strokePaddingMm: 0.8,
                })
              }
            >
              {t("Occlude hidden lines")}
            </StudioButton>
          }
        >
          <InspectorGroup>
            <StudioNumberField
              id="ops-occ-margin"
              label={t("Halo gap")}
              scrubTitle={scrubHint}
              value={occludeMargin}
              suffix="mm"
              step={0.1}
              min={0}
              max={10}
              onCommit={setOccludeMargin}
            />
            <StudioToggleRow
              id="ops-occ-strokes"
              label={t("Occlude behind text & open strokes")}
              hint={t(
                "Expands single-stroke text and open lines by 0.8 mm so background lines break cleanly behind them.",
              )}
              checked={occludeStrokes}
              onChange={setOccludeStrokes}
            />
          </InspectorGroup>
        </InspectorCard>
      )}

      <InspectorCard
        title={t("Boolean")}
        icon={<Combine className="size-3.5" />}
        meta={selected.length >= 2 ? t("Ready") : t("2+ shapes")}
        collapsible
        defaultOpen={false}
        info={
          selected.length < 2
            ? t("Select two or more objects (hold Shift while clicking).")
            : t(
                "Subtract cuts the bottom object with the objects above it. Exclude removes overlapping regions (XOR). The originals are replaced; this can be undone.",
              )
        }
      >
        <InspectorGroup>
          <div className="grid grid-cols-2 gap-1.5">
            <StudioButton
              disabled={selected.length < 2}
              onClick={() => onBoolean("union")}
            >
              {t("Union")}
            </StudioButton>
            <ActionTooltip
              content={t("The bottom object minus the objects above it")}
              side="top"
            >
              <StudioButton
                disabled={selected.length < 2}
                onClick={() => onBoolean("difference")}
              >
                {t("Subtract")}
              </StudioButton>
            </ActionTooltip>
            <StudioButton
              disabled={selected.length < 2}
              onClick={() => onBoolean("intersection")}
            >
              {t("Intersect")}
            </StudioButton>
            <ActionTooltip
              content={t("Keep areas that do not overlap (XOR)")}
              side="top"
            >
              <StudioButton
                disabled={selected.length < 2}
                onClick={() => onBoolean("xor")}
              >
                {t("Exclude")}
              </StudioButton>
            </ActionTooltip>
          </div>
        </InspectorGroup>
      </InspectorCard>
    </>
  );
}
