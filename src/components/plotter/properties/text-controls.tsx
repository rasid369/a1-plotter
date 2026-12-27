"use client";

import { Shuffle, Type } from "lucide-react";
import { useState } from "react";
import { ActionTooltip } from "@/components/ui/tooltip";
import { useT } from "@/lib/i18n";
import { isOutlineFontId } from "@/lib/plotter/fonts";
import { DEFAULT_HANDWRITING, HANDWRITING_PRESETS } from "@/lib/plotter/handwriting";
import { randomSeed } from "@/lib/plotter/rng";
import { boxTextLayout, isAreaText, isLineText, wrappedLines } from "@/lib/plotter/text-box";
import { textEmRatio } from "@/lib/plotter/text-engine";
import type { HandwritingSettings, TextSource } from "@/lib/plotter/types";
import {
  InspectorCard,
  InspectorGroup,
  StudioAlert,
  StudioButton,
  StudioNumberField,
  StudioRangeField,
  StudioSegButtons,
  StudioSelectField,
  StudioTextField,
  StudioToggleRow,
} from "../inspector-card";
import { FontControls } from "./font-controls";

const PT_PER_MM = 1 / 0.352778;

export function TextControls({
  source,
  inkWidth,
  guides,
  onChange,
}: {
  source: TextSource;
  inkWidth: number;
  guides: Array<{ id: string; name: string }>;
  onChange: (patch: Partial<TextSource>) => void;
}) {
  const t = useT();
  const [unit, setUnit] = useState<"mm" | "pt">("mm");
  const isLine = isLineText(source);
  const area = isAreaText(source);
  const emPerCap = textEmRatio(source.font);
  const toUnit = (mm: number) => (unit === "pt" ? mm * emPerCap * PT_PER_MM : mm);
  const fromUnit = (v: number) => (unit === "pt" ? v / (emPerCap * PT_PER_MM) : v);
  const overflow = area ? boxTextLayout(source).hidden : 0;
  const scrubHint = t("Drag horizontally to adjust");
  const isHersheyFont = !isOutlineFontId(source.font);
  const hw: HandwritingSettings = {
    ...DEFAULT_HANDWRITING,
    ...(source.handwriting ?? {}),
  };
  const patchHw = (patch: Partial<HandwritingSettings>) =>
    onChange({ handwriting: { ...hw, ...patch } });

  return (
    <InspectorCard title={t("Text")} icon={<Type className="size-3.5" />}>
      <InspectorGroup>
        <StudioTextField
          id="t-text"
          label={t("Text content (Enter for a new line)")}
          multiline
          rows={3}
          value={source.text}
          onChange={(text) => onChange({ text })}
        />
        <FontControls source={source} onChange={onChange} />
      </InspectorGroup>

      <InspectorGroup>
        {isLine && (
          <StudioSegButtons
            label={t("Text type")}
            value={area ? "area" : "point"}
            options={[
              { value: "point", label: t("Point") },
              { value: "area", label: t("Area (auto wrap)") },
            ]}
            onChange={(v) =>
              onChange(
                v === "area"
                  ? {
                      boxWidth: Math.max(20, Math.round(inkWidth)),
                      boxHeight: undefined,
                    }
                  : {
                      text: area ? wrappedLines(source).join("\n") : source.text,
                      boxWidth: undefined,
                      boxHeight: undefined,
                      ...(source.align === "justify" ? { align: "left" as const } : {}),
                    },
              )
            }
          />
        )}
        <StudioSegButtons
          label={t("Font size unit")}
          value={unit}
          options={[
            { value: "mm", label: t("mm (cap height)") },
            { value: "pt", label: "pt (em)" },
          ]}
          onChange={setUnit}
        />
        {area && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <StudioNumberField
                id="t-boxw"
                label={t("Box width")}
                scrubTitle={scrubHint}
                value={source.boxWidth ?? 20}
                suffix="mm"
                min={2}
                max={400}
                onCommit={(v) => onChange({ boxWidth: v })}
              />
              <StudioNumberField
                id="t-boxh"
                label={t("Box height")}
                scrubTitle={scrubHint}
                value={boxTextLayout(source).height}
                suffix="mm"
                min={2}
                max={400}
                disabled={source.boxHeight === undefined}
                onCommit={(v) => onChange({ boxHeight: v })}
              />
            </div>
            <StudioToggleRow
              id="t-autoh"
              label={t("Auto box height")}
              checked={source.boxHeight === undefined}
              onChange={(v) =>
                onChange({
                  boxHeight: v ? undefined : boxTextLayout(source).height,
                })
              }
            />
            {source.boxHeight !== undefined && (
              <StudioSegButtons
                label={t("Vertical alignment")}
                value={source.vAlign ?? "top"}
                options={[
                  { value: "top", label: t("Top") },
                  { value: "middle", label: t("Center") },
                  { value: "bottom", label: t("Bottom") },
                ]}
                onChange={(v) => onChange({ vAlign: v })}
              />
            )}
            {overflow > 0 && (
              <StudioAlert tone="warn">
                {t(
                  "{n} lines do not fit in the box and will not be drawn. Enlarge the box or reduce the font size.",
                  { n: overflow },
                )}
              </StudioAlert>
            )}
          </>
        )}
        <div className="grid grid-cols-3 gap-1.5">
          <StudioNumberField
            id="t-size"
            label={unit === "pt" ? t("Font size") : t("Letter height")}
            scrubTitle={scrubHint}
            value={toUnit(source.size)}
            suffix={unit}
            min={unit === "pt" ? 2 : 1}
            max={unit === "pt" ? 600 : 200}
            onCommit={(v) => onChange({ size: Math.max(1, fromUnit(v)) })}
          />
          <StudioNumberField
            id="t-ls"
            label={t("Letter spacing")}
            scrubTitle={scrubHint}
            value={source.letterSpacing}
            suffix="mm"
            min={-2}
            max={30}
            onCommit={(v) => onChange({ letterSpacing: v })}
          />
          <StudioNumberField
            id="t-lh"
            label={t("Line spacing")}
            scrubTitle={scrubHint}
            value={source.lineSpacing}
            step={0.05}
            min={0.4}
            max={4}
            onCommit={(v) => onChange({ lineSpacing: v })}
          />
        </div>
      </InspectorGroup>

      <InspectorGroup>
        <StudioSegButtons
          label={t("Align")}
          value={source.align}
          options={[
            { value: "left", label: t("Left") },
            { value: "center", label: t("Center") },
            { value: "right", label: t("Right") },
            ...(area ? [{ value: "justify" as const, label: t("Justify") }] : []),
          ]}
          onChange={(v) => onChange({ align: v })}
        />
        <StudioSegButtons
          label={t("Layout")}
          value={source.layout ?? "line"}
          options={[
            { value: "line", label: t("Straight") },
            { value: "circle", label: t("Circular") },
            { value: "path", label: t("Follow path") },
          ]}
          onChange={(v) =>
            onChange({
              layout: v,
              ...(v === "path" && !source.pathObjectId && guides[0]
                ? { pathObjectId: guides[0].id }
                : {}),
            })
          }
        />
        {source.layout === "circle" && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <StudioNumberField
                id="t-radius"
                label="Radius"
                scrubTitle={scrubHint}
                value={source.radius ?? 30}
                suffix="mm"
                min={2}
                max={300}
                onCommit={(v) => onChange({ radius: v })}
              />
              <StudioNumberField
                id="t-angle"
                label={t("Center angle")}
                scrubTitle={scrubHint}
                value={source.startAngle ?? 0}
                suffix="°"
                step={5}
                min={-360}
                max={360}
                onCommit={(v) => onChange({ startAngle: v })}
              />
            </div>
            <StudioToggleRow
              id="t-inside"
              label={t("On the inside (bottom curve)")}
              checked={!!source.inside}
              onChange={(v) => onChange({ inside: v })}
            />
          </>
        )}
        {source.layout === "path" && (
          <>
            {guides.length === 0 ? (
              <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
                {t(
                  "Add another object (such as a circle, spiral or scribble) as a guide path, then pick it here.",
                )}
              </p>
            ) : (
              <StudioSelectField
                id="t-guide"
                label={t("Guide path")}
                hint={t(
                  "Text is fitted to the guide object's current position. If the guide is moved or changed, press Reapply.",
                )}
                value={source.pathObjectId ?? ""}
                options={[
                  { value: "", label: t("Select object...") },
                  ...guides.map((g) => ({ value: g.id, label: g.name })),
                ]}
                onChange={(v) => onChange({ pathObjectId: v || undefined })}
              />
            )}
            <StudioNumberField
              id="t-offset"
              label={t("Start at")}
              scrubTitle={scrubHint}
              value={source.pathOffset ?? 0}
              suffix="mm"
              step={1}
              onCommit={(v) => onChange({ pathOffset: v })}
            />
            <StudioToggleRow
              id="t-reverse"
              label={t("Reverse path direction")}
              checked={!!source.pathReverse}
              onChange={(v) => onChange({ pathReverse: v })}
            />
            <ActionTooltip
              content={t("Recalculate if the guide object has moved")}
              side="top"
            >
              <StudioButton onClick={() => onChange({})} className="w-full">
                {t("Reapply")}
              </StudioButton>
            </ActionTooltip>
          </>
        )}
      </InspectorGroup>

      {isHersheyFont && (
        <InspectorGroup>
          <StudioToggleRow
            id="t-handwriting"
            label={t("Handwriting humanizer")}
            hint={t(
              "Adds subtle per-character variation in baseline, slant, spacing and stroke wobble so single-stroke fonts look hand-written.",
            )}
            checked={hw.enabled}
            onChange={(enabled) => patchHw({ enabled })}
          />
          {hw.enabled && (
            <>
              <div className="grid grid-cols-3 gap-1">
                {HANDWRITING_PRESETS.map((p) => {
                  const active =
                    hw.amount === p.patch.amount && hw.slant === p.patch.slant;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => patchHw({ ...p.patch, enabled: true })}
                      className={`h-7 rounded-md border px-2 text-[11px] font-medium transition-colors ${
                        active
                          ? "border-[var(--editor-accent)]/55 bg-[var(--editor-accent)]/[0.14] text-[var(--editor-accent)]"
                          : "border-white/[0.08] bg-[#0a0f13] text-[var(--editor-text)] hover:border-[var(--editor-accent)]/50 hover:bg-[var(--editor-accent)]/[0.12]"
                      }`}
                    >
                      {t(p.label)}
                    </button>
                  );
                })}
              </div>
              <StudioRangeField
                id="t-hw-amount"
                label={t("Variation")}
                value={hw.amount}
                format={(v) => `${Math.round(v)}%`}
                min={0}
                max={100}
                step={5}
                onLive={(amount) => patchHw({ amount })}
                onCommit={(amount) => patchHw({ amount })}
              />
              <StudioRangeField
                id="t-hw-slant"
                label={t("Slant")}
                value={hw.slant}
                format={(v) => `${Math.round(v)}°`}
                min={-15}
                max={25}
                step={1}
                onLive={(slant) => patchHw({ slant })}
                onCommit={(slant) => patchHw({ slant })}
              />
              <StudioButton
                onClick={() => patchHw({ seed: randomSeed() })}
                className="w-full"
              >
                <Shuffle className="h-3.5 w-3.5" />
                {t("Randomize handwriting")}
              </StudioButton>
            </>
          )}
        </InspectorGroup>
      )}
    </InspectorCard>
  );
}
