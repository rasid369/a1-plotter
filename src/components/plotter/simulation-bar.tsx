"use client";

import { Pause, Play, RotateCcw, X } from "lucide-react";
import { useT } from "@/lib/i18n";
import { formatDuration } from "@/lib/plotter/simulate";
import { cn } from "@/lib/utils";

type Props = {
  playing: boolean;
  time: number;
  total: number;
  speed: number;
  showTravel: boolean;
  onPlayPause: () => void;
  onRestart: () => void;
  onScrub: (t: number) => void;
  onSpeed: (s: number) => void;
  onShowTravel: (v: boolean) => void;
  onClose: () => void;
};

const SPEEDS = [1, 4, 16];

export function SimulationBar({
  playing,
  time,
  total,
  speed,
  showTravel,
  onPlayPause,
  onRestart,
  onScrub,
  onSpeed,
  onShowTravel,
  onClose,
}: Props) {
  const t = useT();
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-t border-[var(--editor-line)] bg-[var(--editor-panel)] px-3 py-2">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onPlayPause}
          aria-label={playing ? t("Jeda simulasi") : t("Putar simulasi")}
          className="flex size-8 items-center justify-center rounded-lg bg-[var(--editor-accent)] text-[#04201c] hover:brightness-110"
        >
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
        </button>
        <button
          type="button"
          onClick={onRestart}
          aria-label={t("Ulang dari awal")}
          title={t("Ulang dari awal")}
          className="flex size-8 items-center justify-center rounded-lg text-[var(--editor-muted)] hover:bg-[var(--editor-panel-2)] hover:text-[var(--editor-text)]"
        >
          <RotateCcw className="size-4" />
        </button>
      </div>
      <input
        type="range"
        aria-label={t("Posisi simulasi")}
        className="sim-range order-last h-5 w-full min-w-0 sm:order-none sm:w-auto sm:flex-1"
        min={0}
        max={Math.max(total, 0.001)}
        step={Math.max(total / 1000, 0.001)}
        value={Math.min(time, total)}
        onChange={(e) => onScrub(Number(e.target.value))}
      />
      <span className="font-mono text-xs tabular-nums text-[var(--editor-muted)]">
        {formatDuration(time)} / {formatDuration(total)}
      </span>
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
        {t("Jalur pindah")}
      </label>
      <button
        type="button"
        onClick={onClose}
        aria-label={t("Tutup simulasi")}
        className="ml-auto flex size-8 items-center justify-center rounded-lg text-[var(--editor-muted)] hover:bg-[var(--editor-panel-2)] hover:text-[var(--editor-text)] sm:ml-0"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
