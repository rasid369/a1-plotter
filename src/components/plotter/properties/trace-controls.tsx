"use client";

import { ChevronDown, Layers3, ScanEye } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { ActionTooltip } from "@/components/ui/tooltip";
import { useT } from "@/lib/i18n";
import {
  TRACE_PRESETS,
  getImagesVersion,
  getStoredColorImage,
  getStoredImage,
  mergeTraceSettings,
  subscribeImages,
} from "@/lib/plotter/trace";
import {
  DEFAULT_TRACE_IMAGE_OPACITY,
  type TraceMode,
  type TraceSettings,
} from "@/lib/plotter/types";
import { cn } from "@/lib/utils";
import {
  InspectorCard,
  InspectorGroup,
  StudioAlert,
  StudioButton,
  StudioRangeField,
  StudioSelectField,
  StudioToggleRow,
} from "../inspector-card";

const MODE_OPTIONS: Array<{ value: TraceMode; label: string }> = [
  { value: "illustration", label: "Illustration" },
  { value: "edges", label: "Clean edges" },
  { value: "hybrid", label: "Hybrid" },
  { value: "centerline", label: "Centerline" },
  { value: "contour", label: "Contour" },
  { value: "hatch", label: "Photo hatch" },
  { value: "spiral", label: "Spiral portrait" },
  { value: "squiggle", label: "Squiggle" },
  { value: "stipple-tsp", label: "Stipple TSP" },
  { value: "topographic", label: "Topographic contours" },
  { value: "flow-field", label: "Flow field" },
  { value: "cmyk", label: "CMYK color" },
  { value: "color-match", label: "Pen color match" },
];

export function TraceControls({
  imageId,
  settings,
  pathCount,
  showImage,
  imageOpacity,
  hideTrace,
  busy,
  onChange,
  onBackdrop,
  onSplitLayers,
}: {
  imageId: string;
  settings: TraceSettings;
  pathCount?: number;
  showImage: boolean;
  imageOpacity?: number;
  hideTrace: boolean;
  busy: boolean;
  onChange: (s: TraceSettings, mode?: "step" | "live" | "commit") => void;
  onBackdrop: (patch: {
    showImage?: boolean;
    imageOpacity?: number;
    hideTrace?: boolean;
  }) => void;
  onSplitLayers?: () => void;
}) {
  const opacityPercent = Math.round(
    (typeof imageOpacity === "number" && Number.isFinite(imageOpacity)
      ? Math.min(1, Math.max(0.05, imageOpacity))
      : DEFAULT_TRACE_IMAGE_OPACITY) * 100,
  );
  const t = useT();
  const [showMore, setShowMore] = useState(false);
  useSyncExternalStore(subscribeImages, getImagesVersion, () => 0);
  const hasImage = !!getStoredImage(imageId);
  const hasColor = !!getStoredColorImage(imageId);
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
    fallback = 0,
  ) => (
    <StudioRangeField
      id={id}
      label={label}
      value={(settings[key] as number | undefined) ?? fallback}
      min={min}
      max={max}
      step={step}
      format={(v) => `${v}${unit}`}
      onLive={(v) => onChange({ ...settings, [key]: v }, "live")}
      onCommit={(v) => onChange({ ...settings, [key]: v }, "commit")}
    />
  );

  const mode = settings.mode;
  const isColorMode = mode === "cmyk" || mode === "color-match";
  const isArtisticMode =
    mode === "spiral" ||
    mode === "squiggle" ||
    mode === "stipple-tsp" ||
    mode === "flow-field";
  const usesInk =
    mode === "illustration" ||
    mode === "hybrid" ||
    mode === "centerline" ||
    mode === "contour";
  const canSplit =
    mode === "illustration" ||
    mode === "hybrid" ||
    isColorMode ||
    (mode === "hatch" && (settings.includeOutlines !== false || settings.hatchLevels >= 2));

  const modeHint =
    mode === "illustration"
      ? t(
          "Extracts crisp ink and edge outlines, fills dark regions with connected zigzag hatching, and optionally shades midtones (hair and shadows).",
        )
      : mode === "edges"
        ? t(
            "Single-stroke Canny edge extraction with no solid fills — ideal for clean line art from anime, drawings, or photos.",
          )
        : mode === "hybrid"
          ? t(
              "Thin lines are followed with a single stroke; thick black areas are filled with hatching plus an outer contour.",
            )
          : mode === "centerline"
            ? t("All shapes become a single stroke along their centerline.")
            : mode === "contour"
              ? t("The edges of black shapes are traced (vectorizing-style result).")
              : mode === "spiral"
                ? t(
                    "Traces the whole image as one continuous spiral from center to edge, modulating wave amplitude by brightness with zero pen lifts.",
                  )
                : mode === "squiggle"
                  ? t(
                      "Draws wavy parallel scanlines (SquiggleCam style) whose wave height and frequency grow in darker regions.",
                    )
                : mode === "stipple-tsp"
                  ? t(
                      "Places Voronoi-relaxed stipple dots weighted by darkness and links them into a single continuous TSP line with near-zero pen lifts.",
                    )
                  : mode === "topographic"
                    ? t(
                        "Traces several brightness levels as nested closed contours, like topographic lines on a map.",
                      )
                    : mode === "flow-field"
                      ? t(
                          "Draws streamlines that follow image edges. Darker regions get longer, denser strokes.",
                        )
                      : mode === "cmyk"
                        ? t(
                          "Separates color photos into Cyan (15°), Magenta (75°), Yellow (0°), and Black (45°) layers. Click Split into pen layers to plot in full color.",
                        )
                      : mode === "color-match"
                        ? t(
                            "Matches image colors perceptually to your active pens in the Machine tab, hatching each pen at its own angle. Click Split into pen layers to assign them.",
                          )
                        : t("Image tones are converted into layered hatching with optional outlines.");

  return (
    <InspectorCard
      title={t("Image trace")}
      icon={<ScanEye className="size-3.5" />}
      meta={
        pathCount !== undefined ? t("{n} paths", { n: pathCount }) : undefined
      }
      info={modeHint}
      action={
        busy ? (
          <span className="rounded-md bg-[var(--editor-accent)]/[0.14] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--editor-accent)]">
            {t("Processing...")}
          </span>
        ) : undefined
      }
      footer={
        hasImage && canSplit && onSplitLayers ? (
          <ActionTooltip
            content={
              isColorMode
                ? t(
                    "Splits the separated color channels into aligned objects assigned to matching pens. Undoable with Ctrl+Z.",
                  )
                : t(
                    "Splits outlines, dark fill, and shading into separate aligned objects assigned to different pens. Undoable with Ctrl+Z.",
                  )
            }
            side="top"
          >
            <StudioButton
              tone={isColorMode ? "primary" : "default"}
              className="w-full"
              disabled={busy}
              onClick={onSplitLayers}
            >
              <Layers3 className="size-3.5" /> {t("Split into pen layers")}
            </StudioButton>
          </ActionTooltip>
        ) : undefined
      }
    >
      {!hasImage ? (
        <InspectorGroup>
          <StudioAlert tone="warn">
            {t(
              "The source image was not found in this browser (site data may have been cleared). The traced lines can still be used, but the parameters cannot be changed. Import the image again to re-trace.",
            )}
          </StudioAlert>
        </InspectorGroup>
      ) : (
        <>
          <InspectorGroup>
            <div className="space-y-1">
              <span className="block text-[11px] font-medium text-[var(--editor-muted)]">
                {t("Quick presets")}
              </span>
              <div className="flex flex-wrap gap-1">
                {TRACE_PRESETS.map((preset) => (
                  <ActionTooltip key={preset.id} content={t(preset.hint)} side="top">
                    <button
                      type="button"
                      onClick={() =>
                        onChange(
                          mergeTraceSettings({ ...settings, ...preset.settings }),
                          "step",
                        )
                      }
                      className={cn(
                        "rounded-md border px-2 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]/70",
                        preset.settings.mode === mode
                          ? "border-[var(--editor-accent)]/55 bg-[var(--editor-accent)]/[0.14] text-[var(--editor-text)]"
                          : "border-white/[0.08] bg-[#0a0f13] text-[var(--editor-text)] hover:border-[var(--editor-accent)]/50 hover:bg-[var(--editor-accent)]/[0.12]",
                      )}
                    >
                      {t(preset.label)}
                    </button>
                  </ActionTooltip>
                ))}
              </div>
            </div>

            <StudioSelectField
              id="tr-mode"
              label={t("Mode")}
              value={mode}
              options={MODE_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))}
              onChange={(m) => patch({ mode: m as TraceMode })}
            />

            <StudioToggleRow
              id="tr-hide"
              label={t("Hide trace")}
              hint={t("Hides the traced lines so the original photo can be compared.")}
              checked={hideTrace}
              onChange={(v) => onBackdrop({ hideTrace: v, showImage: v ? true : showImage })}
            />

            <StudioToggleRow
              id="tr-bd"
              label={t("Show source image")}
              checked={showImage || hideTrace}
              onChange={(v) => onBackdrop({ showImage: v, hideTrace: v ? hideTrace : false })}
            />

            {(showImage || hideTrace) && (
              <StudioRangeField
                id="tr-op"
                label={t("Image opacity")}
                value={opacityPercent}
                min={5}
                max={100}
                step={1}
                format={(v) => `${v}%`}
                onLive={(v) => onBackdrop({ imageOpacity: v / 100 })}
                onCommit={(v) => onBackdrop({ imageOpacity: v / 100 })}
              />
            )}
          </InspectorGroup>

          <InspectorGroup>
            {isColorMode && !hasColor && (
              <StudioAlert tone="warn">
                {t(
                  "This image was imported before color data was saved. Re-import the color photo for full CMYK / pen color separation.",
                )}
              </StudioAlert>
            )}

            {mode === "illustration" && (
              <>
                {range("edgeDetail", "tr-ed", t("Line detail"), 0, 100, 1, "%", 58)}
                <StudioToggleRow
                  id="tr-df"
                  label={t("Dark fill")}
                  hint={t("Fills solid black areas with connected zigzag hatching.")}
                  checked={settings.darkFill !== false}
                  onChange={(v) => patch({ darkFill: v })}
                />
                {settings.darkFill !== false &&
                  range("fillSpacing", "tr-fs", t("Fill spacing"), 1.5, 18, 0.5, " px", 4)}
                <StudioToggleRow
                  id="tr-ms"
                  label={t("Midtone shading")}
                  hint={t("Adds lighter hatching over mid-grey hair and shadow tones.")}
                  checked={settings.midtoneShading !== false}
                  onChange={(v) => patch({ midtoneShading: v })}
                />
                {settings.midtoneShading !== false &&
                  range("midtoneSpacing", "tr-msp", t("Midtone spacing"), 2, 20, 0.5, " px", 7)}
              </>
            )}

            {mode === "edges" && (
              <>
                {range("edgeDetail", "tr-ed", t("Edge detail"), 5, 100, 1, "%", 62)}
                {range("smooth", "tr-sm", t("Smooth curves"), 0, 4, 1, "", 1)}
                {range("minLength", "tr-ml", t("Remove short lines"), 0, 40, 1, " px", 5)}
              </>
            )}

            {(mode === "hybrid" || mode === "centerline" || mode === "contour") && (
              <>
                <StudioToggleRow
                  id="tr-auto"
                  label={t("Auto threshold (Otsu)")}
                  checked={settings.autoThreshold}
                  onChange={(v) => patch({ autoThreshold: v })}
                />
                {!settings.autoThreshold &&
                  range("threshold", "tr-th", t("Dark threshold"), 10, 245, 1, "", 128)}
                {mode === "hybrid" && (
                  <>
                    {range("thickMin", "tr-tm", t("Thick area limit"), 3, 30, 1, " px", 7)}
                    {range("fillSpacing", "tr-fs", t("Fill spacing"), 1.5, 18, 0.5, " px", 4)}
                  </>
                )}
                {(mode === "centerline" || mode === "contour") && (
                  <>
                    {range("smooth", "tr-sm", t("Smooth curves"), 0, 4, 1, "", 1)}
                    {range("minLength", "tr-ml", t("Remove short lines"), 0, 60, 1, " px", 6)}
                  </>
                )}
              </>
            )}

            {mode === "hatch" && (
              <>
                <StudioToggleRow
                  id="tr-ho"
                  label={t("Subject outlines")}
                  hint={t("Overlays crisp Canny outlines on top of the tonal hatching.")}
                  checked={settings.includeOutlines !== false}
                  onChange={(v) => patch({ includeOutlines: v })}
                />
                {range("hatchSpacing", "tr-hs", t("Line spacing"), 2, 18, 0.5, " px", 5.5)}
                {range("hatchLevels", "tr-hl", t("Tone levels (cross-hatch)"), 1, 4, 1, "", 3)}
                {range("highlightClip", "tr-hc", t("Highlight cutoff"), 55, 100, 1, "%", 86)}
              </>
            )}

            {mode === "spiral" && (
              <>
                {range("spiralSpacing", "tr-sp-gap", t("Spiral spacing"), 2.5, 16, 0.5, " px", 6)}
                {range("waveAmplitude", "tr-sp-amp", t("Wave amplitude"), 0.1, 1.2, 0.05, "", 0.75)}
                {range("waveFrequency", "tr-sp-freq", t("Wave frequency"), 0.5, 4, 0.1, "", 1.6)}
                {range("highlightClip", "tr-sp-hc", t("Highlight cutoff"), 55, 100, 1, "%", 92)}
              </>
            )}

            {mode === "squiggle" && (
              <>
                {range("squiggleLines", "tr-sq-lines", t("Scanline count"), 16, 150, 2, "", 60)}
                {range("waveAmplitude", "tr-sq-amp", t("Wave amplitude"), 0.1, 1.2, 0.05, "", 0.75)}
                {range("waveFrequency", "tr-sq-freq", t("Wave frequency"), 0.5, 4, 0.1, "", 1.6)}
                {range("hatchAngle", "tr-sq-ang", t("Angle"), 0, 175, 5, "°", 0)}
                <StudioToggleRow
                  id="tr-sq-conn"
                  label={t("Connect as continuous zigzag")}
                  checked={settings.squiggleConnect !== false}
                  onChange={(v) => patch({ squiggleConnect: v })}
                />
              </>
            )}

            {mode === "stipple-tsp" && (
              <>
                {range("stippleCount", "tr-tsp-n", t("Stipple points"), 200, 3500, 50, "", 1000)}
                {range("relaxSteps", "tr-tsp-rel", t("Voronoi relaxation"), 0, 10, 1, "", 5)}
                {range("highlightClip", "tr-tsp-hc", t("Highlight cutoff"), 55, 100, 1, "%", 92)}
                <StudioToggleRow
                  id="tr-tsp-conn"
                  label={t("Connect into single TSP line")}
                  hint={t("Links all stipples into one continuous path with almost no pen lifts.")}
                  checked={settings.tspConnect !== false}
                  onChange={(v) => patch({ tspConnect: v })}
                />
              </>
            )}

            {mode === "topographic" && (
              <>
                {range("topoLevels", "tr-topo-n", t("Contour levels"), 3, 16, 1, "", 6)}
                {range("smooth", "tr-topo-sm", t("Smooth curves"), 0, 4, 1, "", 2)}
                {range("minLength", "tr-topo-ml", t("Remove short lines"), 0, 40, 1, " px", 8)}
              </>
            )}

            {mode === "flow-field" && (
              <>
                {range("flowSpacing", "tr-flow-sp", t("Line spacing"), 2.5, 16, 0.5, " px", 5)}
                {range("highlightClip", "tr-flow-hc", t("Highlight cutoff"), 55, 100, 1, "%", 92)}
              </>
            )}

            {isColorMode && (
              <>
                {range("colorSpacing", "tr-col-sp", t("Line spacing"), 2, 16, 0.5, " px", 4.5)}
                {range("colorThreshold", "tr-col-th", t("Ink threshold"), 0.05, 0.5, 0.01, "", 0.14)}
                {mode === "cmyk" &&
                  range("colorGcr", "tr-col-gcr", t("Black key (GCR)"), 0, 1, 0.05, "", 0.75)}
                {mode === "color-match" &&
                  range("highlightClip", "tr-col-hc", t("Highlight cutoff"), 55, 100, 1, "%", 90)}
              </>
            )}
          </InspectorGroup>

          <InspectorGroup>
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              aria-expanded={showMore}
              className="flex w-full items-center justify-between rounded-lg border border-white/[0.06] bg-[#0a0f13]/75 px-2.5 py-1.5 text-[11px] font-medium text-[var(--editor-muted)] transition-colors hover:border-white/[0.12] hover:text-[var(--editor-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]/70"
            >
              <span>{showMore ? t("Hide extra options") : t("More options")}</span>
              <ChevronDown
                className={cn(
                  "size-3.5 transition-transform duration-150",
                  showMore && "rotate-180",
                )}
              />
            </button>

            {showMore && (
              <div className="space-y-2.5 pt-1">
                {mode === "illustration" && (
                  <>
                    <StudioToggleRow
                      id="tr-auto-ill"
                      label={t("Auto threshold (Otsu)")}
                      checked={settings.autoThreshold}
                      onChange={(v) => patch({ autoThreshold: v })}
                    />
                    {!settings.autoThreshold &&
                      range("threshold", "tr-th-ill", t("Dark threshold"), 10, 245, 1, "", 115)}
                    {settings.midtoneShading !== false &&
                      range("midtoneThreshold", "tr-mt", t("Midtone cutoff"), 110, 235, 1, "", 205)}
                    {range("thickMin", "tr-tm-ill", t("Thick area limit"), 3, 30, 1, " px", 8)}
                    {range("hatchAngle", "tr-fa-ill", t("Fill angle"), 0, 175, 5, "°", 45)}
                  </>
                )}

                {mode === "hybrid" &&
                  range("hatchAngle", "tr-fa", t("Fill angle"), 0, 175, 5, "°", 45)}

                {mode === "hatch" && (
                  <>
                    {range("hatchAngle", "tr-ha", t("Angle"), 0, 175, 5, "°", 45)}
                    {settings.includeOutlines !== false &&
                      range("edgeDetail", "tr-ed-h", t("Edge detail"), 10, 100, 1, "%", 45)}
                  </>
                )}

                {mode === "squiggle" &&
                  range("highlightClip", "tr-sq-hc", t("Highlight cutoff"), 55, 100, 1, "%", 92)}

                {usesInk && (
                  <StudioToggleRow
                    id="tr-ad"
                    label={t("Adaptive threshold (uneven paper)")}
                    checked={settings.adaptive}
                    onChange={(v) => patch({ adaptive: v })}
                  />
                )}

                {!isColorMode && (
                  <>
                    {range("blur", "tr-blur", t("Smooth (blur)"), 0, 3, 0.1, " px", 0.4)}
                    {range("sharpen", "tr-sh", t("Detail sharpen"), 0, 2, 0.1, "", 0.5)}
                    {range("contrast", "tr-ct", t("Contrast"), 50, 300, 5, "%", 105)}
                  </>
                )}

                {usesInk && range("despeckle", "tr-ds", t("Remove specks"), 0, 80, 1, " px", 5)}
                {!isColorMode && !isArtisticMode && mode !== "hatch" && (
                  <>
                    {mode !== "edges" &&
                      mode !== "centerline" &&
                      mode !== "contour" &&
                      mode !== "topographic" &&
                      range("smooth", "tr-sm-adv", t("Smooth curves"), 0, 4, 1, "", 1)}
                    {range("cornerAngle", "tr-ca", t("Corner preservation"), 60, 165, 5, "°", 125)}
                    {range("simplify", "tr-sp", t("Simplification"), 0.1, 4, 0.05, " px", 0.45)}
                    {mode !== "edges" &&
                      mode !== "centerline" &&
                      mode !== "contour" &&
                      mode !== "topographic" &&
                      range("minLength", "tr-ml-adv", t("Remove short lines"), 0, 60, 1, " px", 4)}
                  </>
                )}
                {(mode === "illustration" ||
                  mode === "edges" ||
                  mode === "hybrid" ||
                  mode === "centerline") &&
                  range("spur", "tr-spur", t("Prune spurs"), 0, 30, 1, " px", 4)}

                <StudioToggleRow
                  id="tr-inv"
                  label={t("Invert light/dark")}
                  checked={settings.invert}
                  onChange={(v) => patch({ invert: v })}
                />
              </div>
            )}
          </InspectorGroup>
        </>
      )}
    </InspectorCard>
  );
}
