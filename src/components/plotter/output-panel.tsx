"use client";

import {
  Activity,
  ChevronRight,
  Download,
  ExternalLink,
  FileCode2,
  FileSpreadsheet,
  Printer,
  Repeat,
  Scissors,
} from "lucide-react";
import { ActionTooltip } from "@/components/ui/tooltip";
import { IS_WEB } from "@/lib/app-mode";
import { useT } from "@/lib/i18n";
import { RELEASES_URL } from "@/lib/links";
import { clampPasses, MAX_PASSES } from "@/lib/plotter/passes";
import { formatDuration } from "@/lib/plotter/simulate";
import type {
  CutExportSettings,
  Pen,
  PlotJobStats,
  PlotterMachineSettings,
  RepeatSettings,
} from "@/lib/plotter/types";
import type { ActivePenSummary } from "./hooks/use-job";
import {
  InspectorCard,
  InspectorGroup,
  InspectorRow,
  StudioAlert,
  StudioButton,
  StudioNumberField,
  StudioNumberInput,
  StudioToggleRow,
} from "./inspector-card";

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
  twoOpt: boolean;
  onTwoOpt: (v: boolean) => void;
  reloop: boolean;
  onReloop: (v: boolean) => void;
  dryRun: boolean;
  onDryRun: (v: boolean) => void;
  activePens: ActivePenSummary[];
  onDownloadSvg: () => void;
  onDownloadPenGcode: (pen: Pen) => void;
  onDownloadPen3mf: (pen: Pen) => void;
  cutCount: number;
  cutPathCount: number;
  cutSettings: CutExportSettings | undefined;
  machine: PlotterMachineSettings;
  onCutSettings: (cut: CutExportSettings | undefined) => void;
  onDownloadCutGcode: () => void;
  onDownloadCut3mf: () => void;
  placeholderCount: number;
  onOpenMailMerge: () => void;
  exporting3mf: boolean;
  message: string | null;
  error: string | null;
};

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-[#080c0f] px-2.5 py-2 ring-1 ring-inset ring-white/[0.06]">
      <div className="truncate text-[10.5px] font-medium text-[var(--editor-muted)]">
        {label}
      </div>
      <div className="mt-0.5 truncate font-mono text-[13px] font-medium tabular-nums text-[var(--editor-text)]">
        {value}
      </div>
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
  twoOpt,
  onTwoOpt,
  reloop,
  onReloop,
  dryRun,
  onDryRun,
  activePens,
  onDownloadSvg,
  onDownloadPenGcode,
  onDownloadPen3mf,
  cutCount,
  cutPathCount,
  cutSettings,
  machine,
  onCutSettings,
  onDownloadCutGcode,
  onDownloadCut3mf,
  placeholderCount,
  onOpenMailMerge,
  exporting3mf,
  message,
  error,
}: Props) {
  const t = useT();
  const w = stats.bounds.maxX - stats.bounds.minX;
  const h = stats.bounds.maxY - stats.bounds.minY;
  const empty = stats.pathCount === 0;
  const scrubHint = t("Drag horizontally to adjust");

  const optMeta =
    optimize && optimizeBusy
      ? t("Optimizing path order...")
      : optimize && travelSaving
        ? t("Pen travel reduced from {x} mm to {y} mm.", {
            x: travelSaving.before.toFixed(0),
            y: travelSaving.after.toFixed(0),
          })
        : undefined;

  const patchCut = (patch: Partial<CutExportSettings>) => {
    const next: CutExportSettings = { ...cutSettings, ...patch };
    onCutSettings(next);
  };

  return (
    <>
      <InspectorCard
        title={t("Job summary")}
        icon={<Activity className="size-3.5" />}
        meta={empty ? undefined : formatDuration(estimateSeconds)}
      >
        <InspectorGroup>
          <div className="grid grid-cols-2 gap-1.5">
            <StatTile label={t("Path")} value={String(stats.pathCount)} />
            <StatTile label={t("Segments")} value={String(stats.segmentCount)} />
            <StatTile
              label={t("Draw length")}
              value={`${stats.drawLengthMm.toFixed(0)} mm`}
            />
            <StatTile
              label={t("Travel")}
              value={`${stats.travelLengthMm.toFixed(0)} mm`}
            />
            <StatTile
              label={t("Output size")}
              value={empty ? "-" : `${w.toFixed(1)} × ${h.toFixed(1)}`}
            />
            <StatTile
              label={t("Estimated time")}
              value={empty ? "-" : formatDuration(estimateSeconds)}
            />
          </div>
          {warning && !empty && (
            <StudioAlert tone="danger">{t(warning)}</StudioAlert>
          )}
          {notice && !empty && <StudioAlert tone="warn">{notice}</StudioAlert>}
        </InspectorGroup>

        <InspectorGroup>
          <StudioToggleRow
            id="o-opt"
            label={t("Optimize path order")}
            hint={t(
              "Reorders paths (nearest first, reversing allowed) to shorten pen travel.",
            )}
            meta={optMeta}
            checked={optimize}
            onChange={onOptimize}
          />
          {optimize && (
            <StudioToggleRow
              id="o-two-opt"
              label={t("2-Opt path refinement")}
              hint={t(
                "Runs a 2-Opt local search pass after nearest-neighbor ordering to shorten pen-up travel even further on dense plots.",
              )}
              checked={twoOpt}
              onChange={onTwoOpt}
            />
          )}
          <StudioToggleRow
            id="o-reloop"
            label={t("Reloop closed seams")}
            hint={t(
              "Randomizes the starting vertex of closed loops so pen-down ink dots do not align into a visible seam line.",
            )}
            checked={reloop}
            onChange={onReloop}
          />
          <StudioToggleRow
            id="o-dry"
            label={t("Motion test (dry run)")}
            hint={
              dryRun
                ? t(
                    "On: the pen does not go down and pen changes are skipped. Run it to check the toolpath before the real print, then turn it off before exporting.",
                  )
                : t(
                    "Disables the pen (Z stays raised) so the toolpath can be checked without drawing.",
                  )
            }
            checked={dryRun}
            onChange={onDryRun}
          />
        </InspectorGroup>
      </InspectorCard>

      <InspectorCard
        title={t("Vector & split export")}
        icon={<FileCode2 className="size-3.5" />}
        meta={activePens.length > 1 ? t("{n} pens", { n: activePens.length }) : undefined}
        info={t(
          "Export a clean millimeter SVG grouped into pen layers for Inkscape or other plotters. When using multiple pens, you can also download each pen as its own print file without mid-print pauses.",
        )}
      >
        <InspectorGroup>
          <StudioButton
            className="w-full"
            disabled={empty && cutPathCount === 0}
            onClick={onDownloadSvg}
          >
            <Download className="size-3.5 text-[var(--editor-accent)]" />
            {t("Download SVG")}
          </StudioButton>
        </InspectorGroup>

        {activePens.length > 1 && (
          <InspectorGroup
            title={t("Separate file per pen")}
            hint={t(
              "Export each pen as an independent G-code or .gcode.3mf job so you can swap pens between prints instead of pausing mid-job.",
            )}
          >
            <ul className="space-y-1.5">
              {activePens.map(({ pen, pathCount }) => (
                <li
                  key={pen.id}
                  className="flex items-center gap-1.5 rounded-lg border border-white/[0.06] bg-[#0a0f13]/75 px-2 py-1.5"
                >
                  <span
                    className="size-2.5 shrink-0 rounded-full border border-white/20"
                    style={{ backgroundColor: pen.color }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11.5px] font-medium text-[var(--editor-text)]">
                      {t(pen.name)}
                    </div>
                    <div className="font-mono text-[10px] tabular-nums text-[var(--editor-muted)]">
                      {t("{n} paths", { n: pathCount })}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <ActionTooltip
                      content={t("Download G-code for {name}", { name: t(pen.name) })}
                      side="top"
                    >
                      <StudioButton
                        size="sm"
                        className="h-6 px-1.5 text-[10.5px]"
                        onClick={() => onDownloadPenGcode(pen)}
                      >
                        .gcode
                      </StudioButton>
                    </ActionTooltip>
                    <ActionTooltip
                      content={t("Download .gcode.3mf for {name}", { name: t(pen.name) })}
                      side="top"
                    >
                      <StudioButton
                        size="sm"
                        tone="primary"
                        className="h-6 px-1.5 text-[10.5px]"
                        disabled={exporting3mf}
                        onClick={() => onDownloadPen3mf(pen)}
                      >
                        .3mf
                      </StudioButton>
                    </ActionTooltip>
                  </div>
                </li>
              ))}
            </ul>
          </InspectorGroup>
        )}
      </InspectorCard>

      {cutCount > 0 && (
        <InspectorCard
          title={t("Cut layer")}
          icon={<Scissors className="size-3.5" />}
          meta={t("{n} cut shape(s)", { n: cutCount })}
          info={t(
            "Objects marked as Cut layer (dashed orange on canvas) can be exported as a second file for a drag knife pass after drawing, or included in the main job.",
          )}
          footer={
            <div className="grid grid-cols-2 gap-1.5">
              <StudioButton
                disabled={cutPathCount === 0}
                onClick={onDownloadCutGcode}
              >
                <Download className="size-3.5" />
                {t("Cut G-code")}
              </StudioButton>
              <StudioButton
                tone="primary"
                disabled={cutPathCount === 0 || exporting3mf}
                onClick={onDownloadCut3mf}
              >
                <Download className="size-3.5" />
                {t("Cut .3mf")}
              </StudioButton>
            </div>
          }
        >
          <InspectorGroup>
            <StudioToggleRow
              id="o-cut-main"
              label={t("Include cut shapes in main job")}
              hint={t(
                "Off: cut shapes stay separate so you draw first, then run the cut file with a drag knife. On: cut shapes plot together with drawing paths.",
              )}
              checked={Boolean(cutSettings?.includeInMain)}
              onChange={(includeInMain) => patchCut({ includeInMain })}
            />
            <div className="grid grid-cols-2 gap-2">
              <StudioNumberField
                id="o-cut-z"
                label={t("Cut Z")}
                scrubTitle={scrubHint}
                value={cutSettings?.downZ ?? machine.penDownZ}
                suffix="mm"
                step={0.1}
                digits={2}
                min={-15}
                max={50}
                onCommit={(downZ) => patchCut({ downZ })}
              />
              <StudioNumberField
                id="o-cut-speed"
                label={t("Cut speed")}
                scrubTitle={scrubHint}
                value={cutSettings?.speed ?? machine.drawSpeed}
                suffix="mm/s"
                step={5}
                digits={0}
                min={5}
                max={500}
                onCommit={(speed) => patchCut({ speed })}
              />
            </div>
            <InspectorRow
              htmlFor="o-cut-passes"
              label={t("Cut passes")}
              controlClassName="w-[96px]"
            >
              <StudioNumberInput
                id="o-cut-passes"
                prefix="×"
                scrubTitle={scrubHint}
                value={clampPasses(cutSettings?.passes)}
                step={1}
                digits={0}
                min={1}
                max={MAX_PASSES}
                onCommit={(v) => patchCut({ passes: clampPasses(v) })}
              />
            </InspectorRow>
          </InspectorGroup>
        </InspectorCard>
      )}

      <InspectorCard
        title={t("Batch mail merge (CSV)")}
        icon={<FileSpreadsheet className="size-3.5" />}
        meta={
          placeholderCount > 0
            ? t("{n} placeholders", { n: placeholderCount })
            : undefined
        }
        info={t(
          "Plot personalized cards, badges, or certificates from a CSV spreadsheet. Use {{Column}} in text layers and export one multi-page job with automatic M400 U1 paper-swap pauses.",
        )}
      >
        <InspectorGroup>
          <StudioButton className="w-full" onClick={onOpenMailMerge}>
            <FileSpreadsheet className="size-3.5 text-[var(--editor-accent)]" />
            {t("Open CSV mail merge")}
          </StudioButton>
        </InspectorGroup>
      </InspectorCard>

      <InspectorCard
        title={t("Repeat whole job")}
        icon={<Repeat className="size-3.5" />}
        meta={clampPasses(repeat?.count) > 1 ? `×${clampPasses(repeat?.count)}` : undefined}
      >
        <InspectorGroup>
          <InspectorRow
            htmlFor="o-repeat"
            label={t("Times to draw the whole job")}
            controlClassName="w-[96px]"
          >
            <StudioNumberInput
              id="o-repeat"
              prefix="×"
              scrubTitle={scrubHint}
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
          </InspectorRow>
          <StudioToggleRow
            id="o-repeat-pause"
            label={t("Pause before each repeat")}
            hint={
              repeat?.pause
                ? t(
                    "The printer pauses before every repeat after the first, so you can put in fresh paper and press resume.",
                  )
                : t(
                    "Draws everything again right after the previous round, for a bolder line. Turn on the pause to print several copies on fresh paper.",
                  )
            }
            checked={repeat?.pause === true}
            onChange={(pause) => {
              const count = clampPasses(repeat?.count);
              onRepeat(count > 1 || pause ? { count, pause } : undefined);
            }}
          />
          {maxPasses > 1 && (
            <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
              {t(
                "Most-drawn objects are plotted {n} times in total (object x pen x job repeats).",
                { n: maxPasses },
              )}
            </p>
          )}
          {maxPasses > 20 && (
            <StudioAlert tone="warn">
              {t(
                "That is a lot of passes. The paper may wear through and the print will take a long time.",
              )}
            </StudioAlert>
          )}
        </InspectorGroup>
      </InspectorCard>

      {IS_WEB && (
        <InspectorCard
          title={t("Direct print (LAN)")}
          icon={<Printer className="size-3.5" />}
          info={t(
            "Browsers cannot connect to the printer directly over FTPS and MQTT. Direct print is available in the Windows app (.exe); the web version exports .gcode.3mf for Bambu Studio.",
          )}
          footer={
            <a
              href={RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="group/dl flex h-8 w-full items-center justify-between gap-2 rounded-lg border border-white/[0.09] bg-white/[0.035] px-2.5 text-xs font-medium text-[var(--editor-text)] transition-colors duration-150 hover:border-[var(--editor-accent)]/40 hover:bg-[var(--editor-accent)]/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]/70"
            >
              <span className="flex items-center gap-2">
                <ExternalLink
                  className="size-3.5 text-[var(--editor-accent)]"
                  aria-hidden="true"
                />
                {t("Download the Windows app")}
              </span>
              <ChevronRight
                className="size-3.5 text-[var(--editor-muted)] transition-transform duration-150 group-hover/dl:translate-x-0.5 group-hover/dl:text-[var(--editor-text)] motion-reduce:transform-none"
                aria-hidden="true"
              />
            </a>
          }
        />
      )}

      {(message || error) && (
        <div className="space-y-2">
          {message && <StudioAlert tone="success">{t(message)}</StudioAlert>}
          {error && <StudioAlert tone="danger">{t(error)}</StudioAlert>}
        </div>
      )}
    </>
  );
}
