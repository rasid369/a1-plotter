"use client";

import {
  Download,
  FileArchive,
  Minus,
  Pause,
  Play,
  Plus,
  Printer,
  RotateCcw,
  SkipForward,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import { formatDuration, simulationClock } from "@/lib/plotter/simulate";
import { cn } from "@/lib/utils";

type Props = {
  playing: boolean;
  time: number;
  total: number;
  clockSeconds?: number;
  speed: number;
  showTravel: boolean;
  /** 0-based active drawable path index. */
  currentPathIndex: number;
  /** Total drawable paths in the job. */
  pathCount: number;
  exporting3mf: boolean;
  lanPrintEnabled: boolean;
  onPlayPause: () => void;
  onRestart: () => void;
  onScrub: (t: number) => void;
  onScrubToPath: (index: number) => void;
  onSpeed: (s: number) => void;
  onShowTravel: (v: boolean) => void;
  onResume3mf: (startPathIndex: number) => void;
  onResumeGcode: (startPathIndex: number) => void;
  onResumeLan: (startPathIndex: number) => void;
  onClose: () => void;
};

const SPEEDS = [1, 4, 16];
const POPOVER_WIDTH_PX = 256;

export function SimulationBar({
  playing,
  time,
  total,
  clockSeconds = 0,
  speed,
  showTravel,
  currentPathIndex,
  pathCount,
  exporting3mf,
  lanPrintEnabled,
  onPlayPause,
  onRestart,
  onScrub,
  onScrubToPath,
  onSpeed,
  onShowTravel,
  onResume3mf,
  onResumeGcode,
  onResumeLan,
  onClose,
}: Props) {
  const t = useT();
  const [resumeOpen, setResumeOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(true);
  const [pathDraft, setPathDraft] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  const clampedIndex = Math.max(0, Math.min(Math.max(0, pathCount - 1), currentPathIndex));
  const humanPath = pathCount > 0 ? clampedIndex + 1 : 0;
  const clock = simulationClock(time, total, clockSeconds);

  const updateAlign = useCallback(() => {
    const pop = popRef.current;
    if (!pop) return;
    const rect = pop.getBoundingClientRect();
    const barRect = barRef.current?.getBoundingClientRect();
    const leftBound = barRect ? barRect.left + 8 : 12;
    const rightBound = barRect ? barRect.right - 8 : window.innerWidth - 12;
    const fitsRight = rect.right - POPOVER_WIDTH_PX >= leftBound;
    const fitsLeft = rect.left + POPOVER_WIDTH_PX <= rightBound;
    setAlignRight(fitsRight || !fitsLeft);
  }, []);

  const closeResume = useCallback(() => {
    setResumeOpen(false);
    setPathDraft(null);
  }, []);

  const toggleResume = () => {
    setResumeOpen((wasOpen) => {
      if (!wasOpen) {
        updateAlign();
        setPathDraft(null);
      } else {
        setPathDraft(null);
      }
      return !wasOpen;
    });
  };

  useEffect(() => {
    if (!resumeOpen) return;
    updateAlign();
    const onPointerDown = (e: PointerEvent) => {
      if (popRef.current?.contains(e.target as Node)) return;
      closeResume();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeResume();
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", updateAlign);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", updateAlign);
    };
  }, [resumeOpen, updateAlign, closeResume]);

  const setHumanPath = (next: number) => {
    if (!Number.isFinite(next) || pathCount < 1) return;
    const clamped = Math.max(1, Math.min(pathCount, Math.round(next)));
    setPathDraft(null);
    onScrubToPath(clamped - 1);
  };

  const commitDraft = () => {
    if (pathDraft === null) return;
    const trimmed = pathDraft.trim();
    setPathDraft(null);
    if (!trimmed) return;
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed) && pathCount >= 1) {
      const clamped = Math.max(1, Math.min(pathCount, Math.round(parsed)));
      onScrubToPath(clamped - 1);
    }
  };

  const handleDraftChange = (raw: string) => {
    setPathDraft(raw);
    const trimmed = raw.trim();
    if (!trimmed) return;
    const parsed = Number(trimmed);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= pathCount) {
      onScrubToPath(parsed - 1);
    }
  };

  return (
    <div
      ref={barRef}
      className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-t border-[var(--editor-line)] bg-[var(--editor-panel)] px-3 py-2"
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onPlayPause}
          aria-label={playing ? t("Pause simulation") : t("Play simulation")}
          className="flex size-8 items-center justify-center rounded-lg bg-[var(--editor-accent)] text-[#04201c] hover:brightness-110"
        >
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
        </button>
        <button
          type="button"
          onClick={onRestart}
          aria-label={t("Restart")}
          title={t("Restart")}
          className="flex size-8 items-center justify-center rounded-lg text-[var(--editor-muted)] hover:bg-[var(--editor-panel-2)] hover:text-[var(--editor-text)]"
        >
          <RotateCcw className="size-4" />
        </button>
      </div>
      <input
        type="range"
        aria-label={t("Simulation position")}
        className="sim-range order-last h-5 w-full min-w-0 sm:order-none sm:w-auto sm:flex-1"
        min={0}
        max={Math.max(total, 0.001)}
        step={Math.max(total / 1000, 0.001)}
        value={Math.min(time, total)}
        onChange={(e) => {
          setPathDraft(null);
          onScrub(Number(e.target.value));
        }}
      />
      <span className="font-mono text-xs tabular-nums text-[var(--editor-muted)]">
        {formatDuration(clock.elapsed)} / {formatDuration(clock.total)}
      </span>
      {pathCount > 0 && (
        <span className="hidden font-mono text-xs tabular-nums text-[var(--editor-muted)] md:inline">
          {t("Path {a}/{b}", { a: humanPath, b: pathCount })}
        </span>
      )}
      <div className="flex items-center gap-0.5 rounded-lg border border-[var(--editor-line-strong)] p-0.5">
        {SPEEDS.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={speed === s}
            onClick={() => onSpeed(s)}
            className={cn(
              "h-6 rounded-md px-2 text-xs text-[var(--editor-muted)] hover:text-[var(--editor-text)]",
              speed === s && "bg-[var(--editor-accent-dim)] text-[var(--editor-accent)]",
            )}
          >
            {s}x
          </button>
        ))}
      </div>
      <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--editor-muted)]">
        <input
          type="checkbox"
          checked={showTravel}
          onChange={(e) => onShowTravel(e.target.checked)}
          className="accent-[var(--editor-accent)]"
        />
        {t("Travel moves")}
      </label>
      {pathCount > 1 && (
        <div ref={popRef} className="relative">
          <button
            type="button"
            aria-expanded={resumeOpen}
            onClick={toggleResume}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]/70",
              clampedIndex > 0 || resumeOpen
                ? "border-[var(--editor-accent)]/45 bg-[var(--editor-accent-dim)] text-[var(--editor-accent)] hover:brightness-110"
                : "border-[var(--editor-line-strong)] bg-[var(--editor-panel-2)] text-[var(--editor-text)] hover:border-white/25",
            )}
          >
            <SkipForward className="size-3.5" />
            <span>{t("Resume from #{n}", { n: humanPath })}</span>
          </button>

          {resumeOpen && (
            <div
              role="dialog"
              aria-label={t("Resume mid-plot")}
              className={cn(
                "absolute bottom-full z-50 mb-2 w-64 max-w-[calc(100vw-1.5rem)] space-y-2.5 rounded-xl border border-[var(--editor-line-strong)] bg-[var(--editor-panel)] p-3 shadow-2xl",
                alignRight ? "right-0" : "left-0",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--editor-text)]">
                  {t("Resume mid-plot")}
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[var(--editor-muted)]">
                  {humanPath}/{pathCount}
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label={t("Previous path")}
                  disabled={humanPath <= 1}
                  onClick={() => setHumanPath(humanPath - 1)}
                  className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#080c0f] text-[var(--editor-muted)] hover:border-white/20 hover:text-[var(--editor-text)] disabled:opacity-35"
                >
                  <Minus className="size-3.5" />
                </button>
                <input
                  type="number"
                  aria-label={t("Start path number")}
                  min={1}
                  max={pathCount}
                  value={pathDraft ?? String(humanPath)}
                  onChange={(e) => handleDraftChange(e.target.value)}
                  onBlur={commitDraft}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      commitDraft();
                      e.currentTarget.blur();
                    }
                  }}
                  className="h-8 min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-[#080c0f] px-2 text-center font-mono text-xs tabular-nums text-[var(--editor-text)] outline-none focus:border-[var(--editor-accent)]"
                />
                <button
                  type="button"
                  aria-label={t("Next path")}
                  disabled={humanPath >= pathCount}
                  onClick={() => setHumanPath(humanPath + 1)}
                  className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#080c0f] text-[var(--editor-muted)] hover:border-white/20 hover:text-[var(--editor-text)] disabled:opacity-35"
                >
                  <Plus className="size-3.5" />
                </button>
              </div>

              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={exporting3mf}
                  onClick={() => {
                    closeResume();
                    onResume3mf(clampedIndex);
                  }}
                  className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--editor-accent)] px-2.5 text-xs font-medium text-[#04201c] hover:brightness-110 disabled:opacity-50"
                >
                  <FileArchive className="size-3.5" />
                  {t("Download .gcode.3mf")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeResume();
                    onResumeGcode(clampedIndex);
                  }}
                  className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-white/[0.09] bg-white/[0.04] px-2.5 text-xs font-medium text-[var(--editor-text)] hover:border-white/20 hover:bg-white/[0.08]"
                >
                  <Download className="size-3.5" />
                  {t("Download G-code")}
                </button>
                {lanPrintEnabled && (
                  <button
                    type="button"
                    onClick={() => {
                      closeResume();
                      onResumeLan(clampedIndex);
                    }}
                    className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-white/[0.09] bg-white/[0.04] px-2.5 text-xs font-medium text-[var(--editor-text)] hover:border-[var(--editor-accent)]/40 hover:bg-[var(--editor-accent)]/[0.08]"
                  >
                    <Printer className="size-3.5 text-[var(--editor-accent)]" />
                    {t("Direct print (LAN)")}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
      <button
        type="button"
        onClick={onClose}
        aria-label={t("Close simulation")}
        className="ml-auto flex size-8 items-center justify-center rounded-lg text-[var(--editor-muted)] hover:bg-[var(--editor-panel-2)] hover:text-[var(--editor-text)] sm:ml-0"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
