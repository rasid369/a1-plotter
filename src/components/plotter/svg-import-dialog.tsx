"use client";

import { useEffect, useRef } from "react";
import { Layers3, Square, X } from "lucide-react";
import {
  MAX_SVG_IMPORT_PENS,
  type PendingSvgImport,
  type SvgImportMode,
} from "@/lib/plotter/svg-import";
import { useT } from "@/lib/i18n";

export function SvgImportDialog({
  item,
  queueCount,
  onSelect,
  onCancel,
}: {
  item: PendingSvgImport;
  queueCount: number;
  onSelect: (mode: SvgImportMode) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const singleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    singleRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [item.id, onCancel]);

  const totalPaths = item.layers.reduce((sum, layer) => sum + layer.paths.length, 0);
  const layerCount = item.layers.length;
  const isDxf = item.fileName.toLowerCase().endsWith(".dxf");

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isDxf ? t("Import DXF options") : t("Import SVG options")}
        className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--editor-line-strong)] bg-[var(--editor-panel)] p-4 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--editor-panel-2)] text-[var(--editor-accent)]">
              <Layers3 className="size-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold">
                  {isDxf
                    ? t("How should this DXF be imported?")
                    : t("How should this SVG be imported?")}
                </h2>
                {queueCount > 1 && (
                  <span className="rounded-full border border-[var(--editor-line-strong)] bg-[var(--editor-panel-2)] px-2 py-0.5 text-[10px] font-medium text-[var(--editor-muted)]">
                    {t("{n} files in queue", { n: queueCount })}
                  </span>
                )}
              </div>
              <p className="mt-0.5 break-all text-xs text-[var(--editor-muted)]">
                {item.fileName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t("Cancel")}
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-[var(--editor-muted)] transition-colors hover:bg-[var(--editor-panel-2)] hover:text-[var(--editor-text)]"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="rounded-xl border border-[var(--editor-line)] bg-[var(--editor-panel-2)]/55 p-3">
          <p className="text-[11px] font-medium text-[var(--editor-muted)]">
            {t("{layers} layers detected · {paths} paths", {
              layers: layerCount,
              paths: totalPaths,
            })}
          </p>
          <div className="mt-2 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto pr-0.5">
            {item.layers.map((layer, idx) => (
              <span
                key={`${layer.name}-${layer.color ?? "none"}-${idx}`}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--editor-line)] bg-[var(--editor-bg)] px-2 py-1 text-[11px] text-[var(--editor-text)]"
              >
                <span
                  className="size-2.5 shrink-0 rounded-full border border-white/20"
                  style={{ backgroundColor: layer.color ?? "var(--editor-muted)" }}
                />
                <span className="max-w-[140px] truncate">{layer.name}</span>
                <span className="font-mono text-[10px] text-[var(--editor-muted)]">
                  {layer.paths.length}
                </span>
              </span>
            ))}
          </div>
        </div>

        <div className="grid gap-2">
          <button
            ref={singleRef}
            type="button"
            onClick={() => onSelect("single")}
            className="group flex w-full items-start gap-3 rounded-xl border border-[var(--editor-line-strong)] bg-[var(--editor-panel-2)]/70 p-3 text-left transition-colors hover:border-[var(--editor-accent)] hover:bg-[var(--editor-accent-dim)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]"
          >
            <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-bg)] text-[var(--editor-text)] group-hover:border-[var(--editor-accent)]/50 group-hover:text-[var(--editor-accent)]">
              <Square className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--editor-text)]">
                {t("Import as 1 layer")}
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--editor-muted)]">
                {t("Merge all paths into one object on a single pen.")}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onSelect("separate")}
            className="group flex w-full items-start gap-3 rounded-xl border border-[var(--editor-line-strong)] bg-[var(--editor-panel-2)]/70 p-3 text-left transition-colors hover:border-[var(--editor-accent)] hover:bg-[var(--editor-accent-dim)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]"
          >
            <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-bg)] text-[var(--editor-text)] group-hover:border-[var(--editor-accent)]/50 group-hover:text-[var(--editor-accent)]">
              <Layers3 className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--editor-text)]">
                {t("Separate into {n} layers", { n: layerCount })}
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--editor-muted)]">
                {t("Create {n} aligned objects and assign separate pens automatically.", {
                  n: layerCount,
                })}
              </p>
              {layerCount > MAX_SVG_IMPORT_PENS && (
                <p className="mt-1 text-[10px] leading-relaxed text-[var(--editor-muted)]">
                  {t("Up to {max} pens will be created; extra layers reuse existing pens.", {
                    max: MAX_SVG_IMPORT_PENS,
                  })}
                </p>
              )}
            </div>
          </button>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-8 items-center rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-panel-2)] px-3 text-xs font-medium text-[var(--editor-text)] transition-colors hover:border-[var(--editor-muted)]"
          >
            {t("Cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}
