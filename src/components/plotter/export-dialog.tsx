"use client";

import { useEffect, useRef } from "react";
import { Check, Download, Loader2, TriangleAlert } from "lucide-react";
import { useT } from "@/lib/i18n";
import { PenLiftWarning } from "./editor-ui";

export type ExportDialogState = {
  kind: "gcode" | "3mf";
  status: "working" | "ready" | "error";
  fileName: string;
  error?: string;
  /** Optional pen-order override (for single-pen or resumed exports). */
  penOrder?: Array<{ id: string; name: string; color: string }>;
  /** Present when exporting a mid-plot resume file. */
  resumeFrom?: {
    path: number;
    total: number;
    startPen?: { name: string; color: string };
  };
};

export function ExportDialog({
  state,
  bedLeveling,
  penOrder: defaultPenOrder,
  onDownloadAgain,
  onClose,
}: {
  state: ExportDialogState;
  bedLeveling: boolean;
  penOrder: Array<{ id: string; name: string; color: string }>;
  onDownloadAgain: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const closeRef = useRef<HTMLButtonElement>(null);
  const working = state.status === "working";
  const penOrder = state.penOrder ?? defaultPenOrder;

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const is3mf = state.kind === "3mf";
  const steps = is3mf
    ? [
        t("Open Bambu Studio, then drag and drop this file into its window, or choose File, Open Project."),
        t("Check the result in the Preview tab, then press Print Plate."),
        t("Pick your Bambu Lab A1 printer and send it, or save it to a microSD card."),
      ]
    : [
        t("Copy the .gcode file to your Bambu Lab printer microSD card using a USB card reader on your computer."),
        t("Insert the microSD card into the slot on the A1 printer."),
        t("On the printer screen open Files, then SD Card, pick this file and start printing."),
      ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !working) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={is3mf ? t("Export .gcode.3mf") : t("Export G-code")}
        className="w-full max-w-md space-y-3 rounded-2xl border border-[var(--editor-line-strong)] bg-[var(--editor-panel)] p-4 shadow-2xl"
      >
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--editor-panel-2)] text-[var(--editor-accent)]">
            {working ? (
              <Loader2 className="size-4 animate-spin" />
            ) : state.status === "error" ? (
              <TriangleAlert className="size-4 text-[var(--editor-danger)]" />
            ) : (
              <Check className="size-4" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">
              {working
                ? t("Creating file...")
                : state.status === "error"
                  ? t("Could not create the file")
                  : t("File ready")}
            </h2>
            <p className="break-all text-xs text-[var(--editor-muted)]">
              {state.status === "error" ? state.error : state.fileName}
            </p>
          </div>
        </div>

        {state.status === "ready" && (
          <>
            {state.resumeFrom && (
              <div className="rounded-lg border border-[var(--editor-accent)]/40 bg-[var(--editor-accent-dim)] px-2.5 py-2 text-xs leading-relaxed text-[var(--editor-text)]">
                <p className="font-medium">
                  {t("Resuming from path {n} of {total}", {
                    n: state.resumeFrom.path,
                    total: state.resumeFrom.total,
                  })}
                </p>
                {state.resumeFrom.startPen && (
                  <p className="mt-1 flex items-center gap-1.5 text-[var(--editor-muted)]">
                    <span>{t("Starting pen:")}</span>
                    <span
                      className="size-2.5 shrink-0 rounded-full border border-white/20"
                      style={{ backgroundColor: state.resumeFrom.startPen.color }}
                    />
                    <span className="font-medium text-[var(--editor-text)]">
                      {t(state.resumeFrom.startPen.name)}
                    </span>
                  </p>
                )}
              </div>
            )}
            <PenLiftWarning />
            <p className="text-xs font-medium">
              {is3mf ? t("Next steps in Bambu Studio") : t("Next steps on the printer")}
            </p>
            <ol className="space-y-2">
              {steps.map((s, i) => (
                <li key={i} className="flex gap-2 text-xs leading-relaxed text-[var(--editor-muted)]">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full border border-[var(--editor-line-strong)] text-[10px] font-semibold text-[var(--editor-text)]">
                    {i + 1}
                  </span>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
            {penOrder.length > 1 && (
              <div className="rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-panel-2)] p-2 text-xs leading-relaxed">
                <p className="font-medium text-[var(--editor-text)]">
                  {t("Pen order (the printer pauses at each change)")}
                </p>
                <ol className="mt-1.5 space-y-1">
                  {penOrder.map((p, i) => (
                    <li key={p.id} className="flex items-center gap-2 text-[var(--editor-muted)]">
                      <span className="flex size-5 shrink-0 items-center justify-center rounded-full border border-[var(--editor-line-strong)] text-[10px] font-semibold text-[var(--editor-text)]">
                        {i + 1}
                      </span>
                      <span
                        className="size-3 shrink-0 rounded-full border border-[var(--editor-line-strong)]"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="min-w-0 break-words text-[var(--editor-text)]">{t(p.name)}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {is3mf && (
              <div className="rounded-lg border border-[var(--editor-accent)]/40 bg-[var(--editor-panel-2)] p-2 text-xs leading-relaxed">
                <p className="flex items-center gap-1.5 font-medium text-[var(--editor-text)]">
                  <TriangleAlert className="size-3.5 shrink-0 text-[var(--editor-accent)]" />
                  {t("Before Print Plate, turn all of these options Off in Bambu Studio:")}
                </p>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-6 text-[var(--editor-muted)]">
                  <li>{t("Timelapse")}</li>
                  <li>{t("Flow Dynamics Calibration")}</li>
                  <li>{t("Auto Bed Leveling")}</li>
                </ul>
                <p className="mt-1.5 text-[var(--editor-muted)]">
                  {t("These options make the printer run FDM routines that a pen plotter does not need.")}
                </p>
              </div>
            )}
            {bedLeveling && (
              <p className="rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-panel-2)] p-2 text-xs leading-relaxed text-[var(--editor-muted)]">
                {t("Bed leveling is on: remove the pen before the printer starts probing, then install it at the next pause.")}
              </p>
            )}
          </>
        )}

        <div className="flex justify-end gap-2 pt-1">
          {state.status !== "working" && state.status === "ready" && (
            <button
              type="button"
              onClick={onDownloadAgain}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-panel-2)] px-3 text-xs font-medium hover:border-[var(--editor-muted)]"
            >
              <Download className="size-3.5" />
              {t("Download again")}
            </button>
          )}
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            disabled={working}
            className="inline-flex h-8 items-center rounded-lg bg-[var(--editor-accent)] px-3 text-xs font-medium text-[var(--editor-bg)] hover:brightness-110 disabled:opacity-50"
          >
            {t("Close")}
          </button>
        </div>
      </div>
    </div>
  );
}
