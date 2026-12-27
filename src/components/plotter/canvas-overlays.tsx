"use client";

import { LayoutTemplate, LoaderCircle, Sparkles, TriangleAlert, Type, Upload, X } from "lucide-react";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { ToastState } from "./hooks/use-toast";

type EmptyBedActions = {
  onImport: () => void;
  onExample: () => void;
  onWriteText: () => void;
  onBrowseTemplates: () => void;
};

const hintButton =
  "pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium";

export function EmptyBedHint({ onImport, onExample, onWriteText, onBrowseTemplates }: EmptyBedActions) {
  const t = useT();
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
      <div className="max-w-sm text-center">
        <p className="text-sm font-medium">{t("The A1 bed is empty")}</p>
        <p className="mt-1.5 text-xs leading-relaxed text-[var(--editor-muted)]">
          {t(
            "Drag an SVG, DXF, STL, or PNG/JPG/HEIC file here, or pick the Text (T), Pen (P) or Shape (S) tool on the left to start drawing.",
          )}
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={onExample}
            className={cn(
              hintButton,
              "border-[var(--editor-accent)] bg-[var(--editor-accent-dim)] text-[var(--editor-accent)] hover:brightness-125",
            )}
          >
            <Sparkles className="size-3.5" /> {t("Try an example")}
          </button>
          <button
            type="button"
            onClick={onWriteText}
            className={cn(
              hintButton,
              "border-[var(--editor-line-strong)] bg-[var(--editor-panel)] hover:border-[var(--editor-accent)]",
            )}
          >
            <Type className="size-3.5" /> {t("Write text")}
          </button>
          <button
            type="button"
            onClick={onImport}
            className={cn(
              hintButton,
              "border-[var(--editor-line-strong)] bg-[var(--editor-panel)] hover:border-[var(--editor-accent)]",
            )}
          >
            <Upload className="size-3.5" /> {t("Import file")}
          </button>
          <button
            type="button"
            onClick={onBrowseTemplates}
            className={cn(
              hintButton,
              "border-[var(--editor-line-strong)] bg-[var(--editor-panel)] hover:border-[var(--editor-accent)]",
            )}
          >
            <LayoutTemplate className="size-3.5" /> {t("Browse templates")}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ToastBanner({
  toast,
  onDismiss,
}: {
  toast: ToastState;
  onDismiss: () => void;
}) {
  const t = useT();
  return (
    <div
      role="status"
      className={cn(
        "absolute left-1/2 top-3 z-30 flex max-w-[90%] -translate-x-1/2 items-start gap-2 rounded-lg border px-3 py-2 text-xs shadow-lg",
        toast.kind === "error"
          ? "border-[var(--editor-danger)]/50 bg-[#2a1517] text-[var(--editor-danger)]"
          : "border-[var(--editor-line-strong)] bg-[var(--editor-panel)] text-[var(--editor-text)]",
      )}
    >
      {toast.kind === "error" && (
        <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
      )}
      <span className="leading-relaxed">{toast.text}</span>
      <button
        type="button"
        aria-label={t("Close")}
        onClick={onDismiss}
        className="shrink-0 opacity-70 hover:opacity-100"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}

export function DropOverlay() {
  const t = useT();
  return (
    <div className="pointer-events-none absolute inset-2 z-40 flex items-center justify-center rounded-xl border-2 border-dashed border-[var(--editor-accent)] bg-[var(--editor-accent-dim)] text-sm font-medium text-[var(--editor-accent)]">
      {t("Drop files to import")}
    </div>
  );
}

export function ImportLoadingOverlay() {
  const t = useT();
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-black/35"
    >
      <div className="flex items-center gap-2 rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-panel)] px-3 py-2 text-xs text-[var(--editor-text)] shadow-lg">
        <LoaderCircle className="size-4 animate-spin text-[var(--editor-accent)]" />
        {t("Loading...")}
      </div>
    </div>
  );
}
