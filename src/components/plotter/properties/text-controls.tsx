"use client";

import { TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useT } from "@/lib/i18n";
import { textEmRatio } from "@/lib/plotter/text-engine";
import { boxTextLayout, isAreaText, isLineText, wrappedLines } from "@/lib/plotter/text-box";
import type { TextSource } from "@/lib/plotter/types";
import { ActionButton, FieldLabel, NumberField, Section, SegButtons, SelectField, ToggleRow } from "../editor-ui";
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
  return (
    <Section title={t("Text")}>
      <div>
        <FieldLabel htmlFor="t-text">
          {t("Text content (Enter for a new line)")}
        </FieldLabel>
        <textarea
          id="t-text"
          rows={3}
          value={source.text}
          onChange={(e) => onChange({ text: e.target.value })}
          className="w-full resize-y rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-bg)] px-2 py-1.5 text-sm outline-none focus:border-[var(--editor-accent)]"
        />
      </div>
      <FontControls source={source} onChange={onChange} />
      {isLine && (
        <SegButtons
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
      <SegButtons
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
            <NumberField
              id="t-boxw"
              label={t("Box width")}
              value={source.boxWidth ?? 20}
              suffix="mm"
              min={2}
              max={400}
              onCommit={(v) => onChange({ boxWidth: v })}
            />
            <NumberField
              id="t-boxh"
              label={t("Box height")}
              value={boxTextLayout(source).height}
              suffix="mm"
              min={2}
              max={400}
              disabled={source.boxHeight === undefined}
              onCommit={(v) => onChange({ boxHeight: v })}
            />
          </div>
          <ToggleRow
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
            <SegButtons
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
            <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-[var(--editor-warn,#f59e0b)]">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
              {t(
                "{n} lines do not fit in the box and will not be drawn. Enlarge the box or reduce the font size.",
                { n: overflow },
              )}
            </p>
          )}
        </>
      )}
      <div className="grid grid-cols-3 gap-2">
        <NumberField
          id="t-size"
          label={unit === "pt" ? t("Font size") : t("Letter height")}
          value={toUnit(source.size)}
          suffix={unit}
          min={unit === "pt" ? 2 : 1}
          max={unit === "pt" ? 600 : 200}
          onCommit={(v) => onChange({ size: Math.max(1, fromUnit(v)) })}
        />
        <NumberField
          id="t-ls"
          label={t("Letter spacing")}
          value={source.letterSpacing}
          suffix="mm"
          min={-2}
          max={30}
          onCommit={(v) => onChange({ letterSpacing: v })}
        />
        <NumberField
          id="t-lh"
          label={t("Line spacing")}
          value={source.lineSpacing}
          step={0.05}
          min={0.4}
          max={4}
          onCommit={(v) => onChange({ lineSpacing: v })}
        />
      </div>
      <SegButtons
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
      <SegButtons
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
            <NumberField
              id="t-radius"
              label="Radius"
              value={source.radius ?? 30}
              suffix="mm"
              min={2}
              max={300}
              onCommit={(v) => onChange({ radius: v })}
            />
            <NumberField
              id="t-angle"
              label={t("Center angle")}
              value={source.startAngle ?? 0}
              suffix="°"
              step={5}
              min={-360}
              max={360}
              onCommit={(v) => onChange({ startAngle: v })}
            />
          </div>
          <ToggleRow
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
            <SelectField
              id="t-guide"
              label={t("Guide path")}
              value={source.pathObjectId ?? ""}
              options={[
                { value: "", label: t("Select object...") },
                ...guides.map((g) => ({ value: g.id, label: g.name })),
              ]}
              onChange={(v) => onChange({ pathObjectId: v || undefined })}
            />
          )}
          <NumberField
            id="t-offset"
            label={t("Start at")}
            value={source.pathOffset ?? 0}
            suffix="mm"
            step={1}
            onCommit={(v) => onChange({ pathOffset: v })}
          />
          <ToggleRow
            id="t-reverse"
            label={t("Reverse path direction")}
            checked={!!source.pathReverse}
            onChange={(v) => onChange({ pathReverse: v })}
          />
          <ActionButton
            onClick={() => onChange({})}
            title={t("Recalculate if the guide object has moved")}
          >
            {t("Reapply")}
          </ActionButton>
          <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
            {t(
              "Text is fitted to the guide object's current position. If the guide is moved or changed, press Reapply.",
            )}
          </p>
        </>
      )}
    </Section>
  );
}
