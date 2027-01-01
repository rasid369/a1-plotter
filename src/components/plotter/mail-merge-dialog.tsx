"use client";

import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Printer,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import { parseHexRgb } from "@/lib/plotter/color-separation";
import {
  findTemplatePlaceholders,
  generateSampleCsv,
  parseCsv,
  renderMergedDocument,
  rowSummaryLabel,
  type CsvRow,
} from "@/lib/plotter/mail-merge";
import { paperColor, paperRect } from "@/lib/plotter/paper";
import { penOf } from "@/lib/plotter/pens";
import { placeObject } from "@/lib/plotter/transform";
import type { Pen, PlotDocument, PlotterMachineSettings } from "@/lib/plotter/types";
import { StudioAlert, StudioButton, StudioToggleRow } from "./inspector-card";

type Props = {
  open: boolean;
  onClose: () => void;
  doc: PlotDocument;
  machine: PlotterMachineSettings;
  pens: Pen[];
  exporting3mf: boolean;
  buildMailMergeGcode: (rows: CsvRow[], pauseBetweenPages: boolean) => string;
  onDownloadGcode: (gcode: string, rowCount: number) => void;
  onDownload3mf: (gcode: string, rowCount: number) => Promise<void> | void;
  onLanPrint?: (gcode: string, rowCount: number) => void;
};

export function MailMergeDialog({
  open,
  onClose,
  doc,
  machine,
  pens,
  exporting3mf,
  buildMailMergeGcode,
  onDownloadGcode,
  onDownload3mf,
  onLanPrint,
}: Props) {
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const [csvText, setCsvText] = useState("");
  const [pageIdx, setPageIdx] = useState(0);
  const [pauseBetweenPages, setPauseBetweenPages] = useState(true);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const placeholders = useMemo(() => findTemplatePlaceholders(doc), [doc]);
  const table = useMemo(() => parseCsv(csvText), [csvText]);
  const rowCount = table.rows.length;
  const safePageIdx = rowCount > 0 ? Math.min(pageIdx, rowCount - 1) : 0;

  const headerSet = useMemo(
    () => new Set(table.headers.map((h) => h.trim().toLowerCase())),
    [table.headers],
  );
  const missingPlaceholders = useMemo(
    () => placeholders.filter((p) => !headerSet.has(p.toLowerCase())),
    [placeholders, headerSet],
  );

  const previewDoc = useMemo(() => {
    if (!open || rowCount === 0) return doc;
    return renderMergedDocument(doc, table.rows[safePageIdx], safePageIdx);
  }, [open, doc, rowCount, table.rows, safePageIdx]);

  const sheetRect = useMemo(
    () => (doc.paper ? paperRect(doc.paper, machine) : null),
    [doc.paper, machine],
  );
  const sheetFill = doc.paper ? paperColor(doc.paper) : "#f8fafc";

  const previewStrokes = useMemo(() => {
    const lumOf = (hex: string) => {
      const [r, g, b] = parseHexRgb(hex);
      return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    };
    const bgLum = lumOf(sheetFill);
    const out: Array<{ d: string; color: string }> = [];
    for (const obj of previewDoc.objects) {
      if (!obj.visible || obj.role === "cut") continue;
      const pen = penOf(obj, pens);
      const placed = placeObject(obj);
      const parts: string[] = [];
      for (const poly of placed) {
        if (poly.length < 2) continue;
        parts.push(
          poly
            .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(2)},${(machine.bedHeight - p.y).toFixed(2)}`)
            .join(" "),
        );
      }
      if (parts.length > 0) {
        const penLum = lumOf(pen.color);
        const color =
          Math.abs(penLum - bgLum) < 0.35
            ? bgLum > 0.5
              ? "#111827"
              : "#f8fafc"
            : pen.color;
        out.push({ d: parts.join(" "), color });
      }
    }
    return out;
  }, [previewDoc.objects, pens, machine.bedHeight, sheetFill]);

  if (!open) return null;

  const viewBox = sheetRect
    ? `${sheetRect.x - 4} ${machine.bedHeight - (sheetRect.y + sheetRect.h) - 4} ${sheetRect.w + 8} ${sheetRect.h + 8}`
    : `0 0 ${machine.bedWidth} ${machine.bedHeight}`;

  const handleFile = async (file: File) => {
    const text = await file.text();
    setCsvText(text);
    setPageIdx(0);
  };

  const runExport = (mode: "gcode" | "3mf" | "lan") => {
    if (rowCount === 0) return;
    const gcode = buildMailMergeGcode(table.rows, pauseBetweenPages);
    if (!gcode) return;
    if (mode === "gcode") {
      onDownloadGcode(gcode, rowCount);
      onClose();
    } else if (mode === "3mf") {
      void onDownload3mf(gcode, rowCount);
      onClose();
    } else if (mode === "lan" && onLanPrint) {
      onLanPrint(gcode, rowCount);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("Batch mail merge (CSV)")}
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--editor-line-strong)] bg-[var(--editor-panel)] shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--editor-line)] px-4 py-3">
          <div className="flex min-w-0 items-start gap-2.5">
            <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--editor-panel-2)] text-[var(--editor-accent)]">
              <FileSpreadsheet className="size-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[var(--editor-text)]">
                {t("Batch mail merge (CSV)")}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--editor-muted)]">
                {t(
                  "Replace {{column}} placeholders in text objects across every CSV row and export one multi-page job.",
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Close")}
            className="rounded-lg p-1.5 text-[var(--editor-muted)] transition-colors hover:bg-white/[0.06] hover:text-[var(--editor-text)]"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="grid flex-1 gap-4 overflow-y-auto p-4 md:grid-cols-2">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-[var(--editor-muted)]">
                {t("Detected placeholders:")}
              </span>
              {placeholders.length === 0 ? (
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10.5px] text-[var(--editor-muted)]">
                  {t("None — add {{Name}} in a text object")}
                </span>
              ) : (
                placeholders.map((p) => {
                  const matched = rowCount > 0 && headerSet.has(p.toLowerCase());
                  const missing = rowCount > 0 && !matched;
                  return (
                    <span
                      key={p}
                      className={`rounded-full border px-2 py-0.5 font-mono text-[10.5px] ${
                        matched
                          ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                          : missing
                            ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                            : "border-white/10 bg-white/[0.04] text-[var(--editor-text)]"
                      }`}
                    >
                      {`{{${p}}}`}
                    </span>
                  );
                })
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              <input
                ref={fileRef}
                type="file"
                hidden
                accept=".csv,text/csv,text/plain"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFile(f);
                  e.target.value = "";
                }}
              />
              <StudioButton size="sm" onClick={() => fileRef.current?.click()}>
                <Upload className="size-3.5" />
                {t("Upload CSV")}
              </StudioButton>
              <StudioButton
                size="sm"
                onClick={() => {
                  setCsvText(generateSampleCsv(placeholders));
                  setPageIdx(0);
                }}
              >
                <Sparkles className="size-3.5 text-[var(--editor-accent)]" />
                {t("Load sample CSV")}
              </StudioButton>
            </div>

            <div className="flex flex-1 flex-col gap-1">
              <label
                htmlFor="mm-csv"
                className="text-[11px] font-medium text-[var(--editor-muted)]"
              >
                {t("CSV data (first row = column headers)")}
              </label>
              <textarea
                id="mm-csv"
                value={csvText}
                onChange={(e) => {
                  setCsvText(e.target.value);
                  setPageIdx(0);
                }}
                rows={7}
                spellCheck={false}
                placeholder={
                  "Name,First,Last,Table,Seat,Note,Company,City\nAlice Pratama,Alice,Pratama,Table 1,A1,Thank you for coming,Nusantara Studio,Jakarta"
                }
                className="min-h-[150px] w-full flex-1 resize-y rounded-lg border border-white/[0.09] bg-[#080c0f] p-2.5 font-mono text-[11.5px] leading-relaxed text-[var(--editor-text)] placeholder:text-[var(--editor-muted)]/50 focus:border-[var(--editor-accent)]/60 focus:outline-none"
              />
            </div>

            {rowCount > 0 && missingPlaceholders.length > 0 && (
              <StudioAlert tone="warn">
                {t("Missing CSV column(s): {cols}", {
                  cols: missingPlaceholders.join(", "),
                })}
              </StudioAlert>
            )}

            <StudioToggleRow
              id="mm-pause"
              label={t("Pause between pages for paper swap")}
              hint={t(
                "Inserts an M400 U1 pause and LCD page label between rows so you can swap sheets and press resume.",
              )}
              checked={pauseBetweenPages}
              onChange={setPauseBetweenPages}
            />
          </div>

          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[var(--editor-muted)]">
                {rowCount > 0
                  ? t("Preview page {i} of {n}: {label}", {
                      i: safePageIdx + 1,
                      n: rowCount,
                      label: rowSummaryLabel(table.rows[safePageIdx], safePageIdx),
                    })
                  : t("Live page preview")}
              </span>
              {rowCount > 1 && (
                <div className="flex items-center gap-1">
                  <StudioButton
                    size="sm"
                    className="h-6 px-1.5"
                    disabled={safePageIdx <= 0}
                    onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
                    aria-label={t("Previous page")}
                  >
                    <ChevronLeft className="size-3.5" />
                  </StudioButton>
                  <StudioButton
                    size="sm"
                    className="h-6 px-1.5"
                    disabled={safePageIdx >= rowCount - 1}
                    onClick={() => setPageIdx((p) => Math.min(rowCount - 1, p + 1))}
                    aria-label={t("Next page")}
                  >
                    <ChevronRight className="size-3.5" />
                  </StudioButton>
                </div>
              )}
            </div>

            <div className="flex min-h-[240px] flex-1 items-center justify-center rounded-xl border border-white/[0.08] bg-[#080c0f] p-3">
              <svg
                viewBox={viewBox}
                className="h-full max-h-[300px] w-full"
                preserveAspectRatio="xMidYMid meet"
              >
                {sheetRect ? (
                  <rect
                    x={sheetRect.x}
                    y={machine.bedHeight - (sheetRect.y + sheetRect.h)}
                    width={sheetRect.w}
                    height={sheetRect.h}
                    fill={sheetFill}
                    stroke="#334155"
                    strokeWidth={0.6}
                    rx={1}
                  />
                ) : (
                  <rect
                    x={0}
                    y={0}
                    width={machine.bedWidth}
                    height={machine.bedHeight}
                    fill={sheetFill}
                    stroke="#334155"
                    strokeWidth={0.8}
                  />
                )}
                {previewStrokes.map((st, idx) => (
                  <path
                    key={idx}
                    d={st.d}
                    fill="none"
                    stroke={st.color}
                    strokeWidth={0.75}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}
              </svg>
            </div>

            <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
              {t(
                "Tip: enable Handwriting humanizer on your text layer so every merged page gets its own unique natural stroke variation.",
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--editor-line)] bg-[#0b1015]/80 px-4 py-3">
          <div className="font-mono text-[11.5px] tabular-nums text-[var(--editor-muted)]">
            {rowCount > 0
              ? t("{n} pages ready", { n: rowCount })
              : t("Paste or upload a CSV to begin")}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {onLanPrint && (
              <StudioButton
                disabled={rowCount === 0}
                onClick={() => runExport("lan")}
              >
                <Printer className="size-3.5" />
                {t("Direct print (LAN)")}
              </StudioButton>
            )}
            <StudioButton
              disabled={rowCount === 0}
              onClick={() => runExport("gcode")}
            >
              <Download className="size-3.5" />
              {t("Download G-code")}
            </StudioButton>
            <StudioButton
              tone="primary"
              disabled={rowCount === 0 || exporting3mf}
              onClick={() => runExport("3mf")}
            >
              <Download className="size-3.5" />
              {t("Download .gcode.3mf")}
            </StudioButton>
          </div>
        </div>
      </div>
    </div>
  );
}
