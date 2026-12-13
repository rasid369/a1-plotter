"use client";

import { useMemo } from "react";
import { CheckCircle2, ExternalLink, TriangleAlert } from "lucide-react";
import { IS_WEB } from "@/lib/app-mode";
import { RELEASES_URL } from "@/lib/links";
import { tr, useLang, useT } from "@/lib/i18n";
import { formatDuration } from "@/lib/plotter/simulate";
import { clampPasses, MAX_PASSES } from "@/lib/plotter/passes";
import type { PlotJobStats, RepeatSettings } from "@/lib/plotter/types";
import { ActionButton, NumberField, Section, ToggleRow } from "./editor-ui";

const PREVIEW_CHARS = 150_000;

function gcodePreview(text: string): { text: string; truncated: boolean } {
  if (text.length <= PREVIEW_CHARS) return { text, truncated: false };
  const cut = text.lastIndexOf("\n", PREVIEW_CHARS);
  const head = text.slice(0, cut > 0 ? cut : PREVIEW_CHARS);
  let rest = 0;
  for (let i = head.length; i < text.length; i++) if (text.charCodeAt(i) === 10) rest++;
  return {
    text: `${head}\n; ... ${tr("{n} more lines not shown", { n: rest })}`,
    truncated: true,
  };
}

type Props = {
  stats: PlotJobStats;
  estimateSeconds: number;
  warning: string | null;
  notice?: string | null;
  repeat: RepeatSettings | undefined;
  onRepeat: (repeat: RepeatSettings | undefined) => void;
  /** Highest number of times any object is drawn, including repeats. */
  maxPasses: number;
  optimize: boolean;
  optimizeBusy: boolean;
  travelSaving: { before: number; after: number } | null;
  onOptimize: (v: boolean) => void;
  dryRun: boolean;
  onDryRun: (v: boolean) => void;
  gcodeText: string;
  gcodeEdited: boolean;
  onGcodeText: (v: string) => void;
  onGcodeReset: () => void;
  message: string | null;
  error: string | null;
};

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[var(--editor-line)] bg-[var(--editor-panel-2)] px-2.5 py-2">
      <div className="text-[11px] text-[var(--editor-muted)]">{label}</div>
      <div className="font-mono text-sm">{value}</div>
    </div>
  );
}

export function OutputPanel({
  stats,
  estimateSeconds,
  warning,
  notice,
  repeat,
  onRepeat,
  maxPasses,
  optimize,
  optimizeBusy,
  travelSaving,
  onOptimize,
  dryRun,
  onDryRun,
  gcodeText,
  gcodeEdited,
  onGcodeText,
  onGcodeReset,
  message,
  error,
}: Props) {
  const t = useT();
  const lang = useLang();
  const w = stats.bounds.maxX - stats.bounds.minX;
  const h = stats.bounds.maxY - stats.bounds.minY;
  const empty = stats.pathCount === 0;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- lang re-renders the translated truncation note
  const preview = useMemo(() => gcodePreview(gcodeText), [gcodeText, lang]);
  return (
    <>
      <Section title={t("Job summary")}>
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Path" value={String(stats.pathCount)} />
          <Stat label={t("Segments")} value={String(stats.segmentCount)} />
          <Stat label={t("Draw length")} value={`${stats.drawLengthMm.toFixed(0)} mm`} />
          <Stat label={t("Travel")} value={`${stats.travelLengthMm.toFixed(0)} mm`} />
          <Stat label={t("Output size")} value={empty ? "-" : `${w.toFixed(1)} x ${h.toFixed(1)}`} />
          <Stat label={t("Estimated time")} value={empty ? "-" : formatDuration(estimateSeconds)} />
        </div>
        {warning && !empty && (
          <p className="flex items-start gap-2 rounded-lg border border-[var(--editor-danger)]/40 bg-[var(--editor-danger)]/10 px-2.5 py-2 text-xs leading-relaxed text-[var(--editor-danger)]">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
            {t(warning)}
          </p>
        )}
        {notice && !empty && (
          <p className="flex items-start gap-2 rounded-lg border border-amber-400/40 bg-amber-400/10 px-2.5 py-2 text-xs leading-relaxed text-amber-300">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
            {notice}
          </p>
        )}
        <ToggleRow id="o-opt" label={t("Optimize path order")} checked={optimize} onChange={onOptimize} />
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {optimize && optimizeBusy
            ? t("Optimizing path order...")
            : optimize && travelSaving
              ? t("Pen travel reduced from {x} mm to {y} mm.", {
                  x: travelSaving.before.toFixed(0),
                  y: travelSaving.after.toFixed(0),
                })
              : t(
                  "Reorders paths (nearest first, reversing allowed) to shorten pen travel.",
                )}
        </p>
        <ToggleRow id="o-dry" label={t("Motion test (dry run)")} checked={dryRun} onChange={onDryRun} />
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {dryRun
            ? t(
                "On: the pen does not go down and pen changes are skipped. Run it to check the toolpath before the real print, then turn it off before exporting.",
              )
            : t("Disables the pen (Z stays raised) so the toolpath can be checked without drawing.")}
        </p>
      </Section>

      <Section title={t("Repeat whole job")}>
        <NumberField
          id="o-repeat"
          label={t("Times to draw the whole job")}
          value={clampPasses(repeat?.count)}
          step={1}
          digits={0}
          min={1}
          max={MAX_PASSES}
          onCommit={(v) => {
            const count = clampPasses(v);
            const pause = repeat?.pause === true;
            onRepeat(count > 1 || pause ? { count, pause } : undefined);
          }}
        />
        <ToggleRow
          id="o-repeat-pause"
          label={t("Pause before each repeat")}
          checked={repeat?.pause === true}
          onChange={(pause) => {
            const count = clampPasses(repeat?.count);
            onRepeat(count > 1 || pause ? { count, pause } : undefined);
          }}
        />
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {repeat?.pause
            ? t(
                "The printer pauses before every repeat after the first, so you can put in fresh paper and press resume.",
              )
            : t(
                "Draws everything again right after the previous round, for a bolder line. Turn on the pause to print several copies on fresh paper.",
              )}
        </p>
        {maxPasses > 1 && (
          <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
            {t("Most-drawn objects are plotted {n} times in total (object x pen x job repeats).", {
              n: maxPasses,
            })}
          </p>
        )}
        {maxPasses > 20 && (
          <p className="flex items-start gap-2 rounded-lg border border-amber-400/40 bg-amber-400/10 px-2.5 py-2 text-xs leading-relaxed text-amber-300">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
            {t("That is a lot of passes. The paper may wear through and the print will take a long time.")}
          </p>
        )}
      </Section>

      {IS_WEB && (
        <Section title={t("Direct print (LAN)")}>
          <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
            {t(
              "Browsers cannot connect to the printer directly over FTPS and MQTT. Direct print is available in the Windows app (.exe); the web version exports .gcode.3mf for Bambu Studio.",
            )}
          </p>
          <a
            href={RELEASES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-panel-2)] px-3 text-xs font-medium hover:border-[var(--editor-accent)]"
          >
            <ExternalLink className="size-3.5" />
            {t("Download the Windows app")}
          </a>
        </Section>
      )}

      {(message || error) && (
        <div>
          {message && (
            <p className="flex items-start gap-2 rounded-lg border border-[var(--editor-accent)]/40 bg-[var(--editor-accent-dim)] px-2.5 py-2 text-xs leading-relaxed text-[var(--editor-accent)]">
              <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" />
              {t(message)}
            </p>
          )}
          {error && (
            <p className="flex items-start gap-2 rounded-lg border border-[var(--editor-danger)]/40 bg-[var(--editor-danger)]/10 px-2.5 py-2 text-xs leading-relaxed text-[var(--editor-danger)]">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
              {t(error)}
            </p>
          )}
        </div>
      )}

      <Section
        title="G-code"
        action={
          gcodeEdited ? (
            <ActionButton onClick={onGcodeReset}>{t("Restore")}</ActionButton>
          ) : undefined
        }
      >
        <textarea
          aria-label={t("Generated G-code")}
          rows={12}
          spellCheck={false}
          readOnly={preview.truncated}
          value={preview.text}
          onChange={(e) => onGcodeText(e.target.value)}
          className="w-full resize-y rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-bg)] px-2 py-1.5 font-mono text-[11px] leading-snug outline-none focus:border-[var(--editor-accent)]"
        />
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {preview.truncated
            ? t(
                "Large G-code ({mb} MB): the preview is truncated and read-only to keep the editor responsive. Downloads and sending to the printer still use the full G-code.",
                { mb: (gcodeText.length / 1_000_000).toFixed(1) },
              )
            : gcodeEdited
              ? t("G-code was edited manually. Changes to objects or the machine will overwrite it.")
              : t("G-code is generated automatically from all visible objects. You can edit it before downloading.")}
        </p>
      </Section>
    </>
  );
}
