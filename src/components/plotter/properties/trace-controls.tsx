"use client";

import { TriangleAlert } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useT } from "@/lib/i18n";
import { TRACE_PRESETS, getImagesVersion, getStoredImage, mergeTraceSettings, subscribeImages } from "@/lib/plotter/trace";
import type { TraceSettings } from "@/lib/plotter/types";
import { RangeField, Section, SegButtons, SelectField, ToggleRow } from "../editor-ui";

export function TraceControls({
  imageId,
  settings,
  showImage,
  busy,
  onChange,
  onBackdrop,
}: {
  imageId: string;
  settings: TraceSettings;
  showImage: boolean;
  busy: boolean;
  onChange: (s: TraceSettings, mode?: "step" | "live" | "commit") => void;
  onBackdrop: (show: boolean) => void;
}) {
  const t = useT();
  useSyncExternalStore(subscribeImages, getImagesVersion, () => 0);
  const hasImage = !!getStoredImage(imageId);
  const patch = (p: Partial<TraceSettings>) =>
    onChange({ ...settings, ...p }, "step");
  const range = (
    key: keyof TraceSettings,
    id: string,
    label: string,
    min: number,
    max: number,
    step: number,
    unit = "",
  ) => (
    <RangeField
      id={id}
      label={label}
      value={settings[key] as number}
      min={min}
      max={max}
      step={step}
      format={(v) => `${v}${unit}`}
      onLive={(v) => onChange({ ...settings, [key]: v }, "live")}
      onCommit={(v) => onChange({ ...settings, [key]: v }, "commit")}
    />
  );
  const mode = settings.mode;
  const usesInk = mode !== "hatch";
  return (
    <Section title={t("Image trace")}>
      {!hasImage && (
        <p className="flex items-start gap-2 rounded-lg border border-[var(--editor-travel)]/40 bg-[var(--editor-travel)]/10 px-2.5 py-2 text-xs leading-relaxed text-[var(--editor-travel)]">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
          {t(
            "The source image was not found in this browser (site data may have been cleared). The traced lines can still be used, but the parameters cannot be changed. Import the image again to re-trace.",
          )}
        </p>
      )}
      {hasImage && (
        <>
          <SelectField
            id="tr-preset"
            label={t("Preset")}
            value=""
            options={[
              { value: "", label: t("Select preset...") },
              ...TRACE_PRESETS.map((p) => ({ value: p.id, label: t(p.label) })),
            ]}
            onChange={(v) => {
              const preset = TRACE_PRESETS.find((p) => p.id === v);
              if (preset)
                onChange(
                  mergeTraceSettings({ ...settings, ...preset.settings }),
                  "step",
                );
            }}
          />
          <SegButtons
            label={t("Mode")}
            value={mode}
            options={[
              { value: "hybrid", label: t("Hybrid") },
              { value: "centerline", label: t("Centerline") },
              { value: "contour", label: t("Contour") },
              { value: "hatch", label: t("Hatch") },
            ]}
            onChange={(m) => patch({ mode: m })}
          />
          <p className="-mt-1 text-[11px] leading-relaxed text-[var(--editor-muted)]">
            {mode === "hybrid" &&
              t(
                "Thin lines are followed with a single stroke; thick black areas are filled with hatching plus an outer contour.",
              )}
            {mode === "centerline" &&
              t("All shapes become a single stroke along their centerline.")}
            {mode === "contour" &&
              t("The edges of black shapes are traced (vectorizing-style result).")}
            {mode === "hatch" &&
              t("Image tones are converted into layered hatching.")}
          </p>
          <div className="flex items-center justify-between">
            <ToggleRow
              id="tr-bd"
              label={t("Show source image")}
              checked={showImage}
              onChange={onBackdrop}
            />
          </div>
          {busy && (
            <p className="text-[11px] text-[var(--editor-accent)]">
              {t("Processing...")}
            </p>
          )}

          {usesInk && (
            <>
              <ToggleRow
                id="tr-auto"
                label={t("Auto threshold (Otsu)")}
                checked={settings.autoThreshold}
                onChange={(v) => patch({ autoThreshold: v })}
              />
              {!settings.autoThreshold &&
                range("threshold", "tr-th", t("Dark threshold"), 10, 245, 1)}
              <ToggleRow
                id="tr-ad"
                label={t("Adaptive threshold (uneven paper)")}
                checked={settings.adaptive}
                onChange={(v) => patch({ adaptive: v })}
              />
            </>
          )}
          {range("blur", "tr-blur", t("Smooth (blur)"), 0, 4, 0.1, " px")}
          {range("contrast", "tr-ct", t("Contrast"), 50, 300, 5, "%")}
          {usesInk && (
            <>
              {range("despeckle", "tr-ds", t("Remove specks"), 0, 80, 1, " px")}
              {range("smooth", "tr-sm", t("Smooth curves"), 0, 4, 1)}
              {range("simplify", "tr-sp", t("Simplification"), 0.1, 4, 0.1, " px")}
              {range(
                "minLength",
                "tr-ml",
                t("Remove short lines"),
                0,
                60,
                1,
                " px",
              )}
            </>
          )}
          {(mode === "hybrid" || mode === "centerline") &&
            range("spur", "tr-spur", t("Prune spurs"), 0, 30, 1, " px")}
          {mode === "hybrid" && (
            <>
              {range("thickMin", "tr-tm", t("Thick area limit"), 3, 30, 1, " px")}
              {range(
                "fillSpacing",
                "tr-fs",
                t("Fill spacing"),
                1.5,
                12,
                0.5,
                " px",
              )}
              {range("hatchAngle", "tr-fa", t("Fill angle"), 0, 175, 5, "°")}
            </>
          )}
          {mode === "hatch" && (
            <>
              {range("hatchSpacing", "tr-hs", t("Line spacing"), 1, 12, 0.5, " px")}
              {range("hatchAngle", "tr-ha", t("Angle"), 0, 175, 5, "°")}
              {range("hatchLevels", "tr-hl", t("Tone levels (cross-hatch)"), 1, 4, 1)}
            </>
          )}
          <ToggleRow
            id="tr-inv"
            label={t("Invert light/dark")}
            checked={settings.invert}
            onChange={(v) => patch({ invert: v })}
          />
        </>
      )}
    </Section>
  );
}
