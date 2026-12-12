"use client";

import { useMemo } from "react";
import { CheckCircle2, ExternalLink, TriangleAlert } from "lucide-react";
import { IS_WEB } from "@/lib/app-mode";
import { RELEASES_URL } from "@/lib/links";
import { tr, useLang, useT } from "@/lib/i18n";
import { formatDuration } from "@/lib/plotter/simulate";
import type { PlotJobStats } from "@/lib/plotter/types";
import { ActionButton, Section, ToggleRow } from "./editor-ui";

const PREVIEW_CHARS = 150_000;

function gcodePreview(text: string): { text: string; truncated: boolean } {
  if (text.length <= PREVIEW_CHARS) return { text, truncated: false };
  const cut = text.lastIndexOf("\n", PREVIEW_CHARS);
  const head = text.slice(0, cut > 0 ? cut : PREVIEW_CHARS);
  let rest = 0;
  for (let i = head.length; i < text.length; i++) if (text.charCodeAt(i) === 10) rest++;
  return {
    text: `${head}\n; ... ${tr("{n} baris lagi tidak ditampilkan", { n: rest })}`,
    truncated: true,
  };
}

type Props = {
  stats: PlotJobStats;
  estimateSeconds: number;
  warning: string | null;
  notice?: string | null;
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
      <Section title={t("Ringkasan job")}>
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Path" value={String(stats.pathCount)} />
          <Stat label={t("Segmen")} value={String(stats.segmentCount)} />
          <Stat label={t("Garis gambar")} value={`${stats.drawLengthMm.toFixed(0)} mm`} />
          <Stat label={t("Perpindahan")} value={`${stats.travelLengthMm.toFixed(0)} mm`} />
          <Stat label={t("Ukuran hasil")} value={empty ? "-" : `${w.toFixed(1)} x ${h.toFixed(1)}`} />
          <Stat label={t("Estimasi waktu")} value={empty ? "-" : formatDuration(estimateSeconds)} />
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
        <ToggleRow id="o-opt" label={t("Optimalkan urutan path")} checked={optimize} onChange={onOptimize} />
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {optimize && optimizeBusy
            ? t("Mengoptimalkan urutan path...")
            : optimize && travelSaving
              ? t("Perpindahan pena {x} mm menjadi {y} mm.", {
                  x: travelSaving.before.toFixed(0),
                  y: travelSaving.after.toFixed(0),
                })
              : t(
                  "Mengurutkan ulang path (terdekat dulu, boleh dibalik) agar perpindahan pena lebih pendek.",
                )}
        </p>
        <ToggleRow id="o-dry" label={t("Uji gerak (dry run)")} checked={dryRun} onChange={onDryRun} />
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {dryRun
            ? t(
                "Aktif: pena tidak turun dan pergantian pena dilewati. Jalankan untuk memeriksa lintasan sebelum print asli, lalu matikan sebelum mengekspor.",
              )
            : t("Matikan pena (Z tetap terangkat) agar lintasan bisa diperiksa tanpa menggambar.")}
        </p>
      </Section>

      {IS_WEB && (
        <Section title={t("Print langsung (LAN)")}>
          <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
            {t(
              "Browser tidak bisa terhubung langsung ke printer lewat FTPS dan MQTT. Print langsung tersedia di aplikasi Windows (.exe); versi web mengekspor .gcode.3mf untuk Bambu Studio.",
            )}
          </p>
          <a
            href={RELEASES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-panel-2)] px-3 text-xs font-medium hover:border-[var(--editor-accent)]"
          >
            <ExternalLink className="size-3.5" />
            {t("Unduh aplikasi Windows")}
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
            <ActionButton onClick={onGcodeReset}>{t("Kembalikan")}</ActionButton>
          ) : undefined
        }
      >
        <textarea
          aria-label={t("G-code hasil")}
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
                "G-code besar ({mb} MB): pratinjau dipotong dan tidak bisa diedit agar editor tetap responsif. Unduhan dan kirim ke printer tetap memakai G-code lengkap.",
                { mb: (gcodeText.length / 1_000_000).toFixed(1) },
              )
            : gcodeEdited
              ? t("G-code diedit manual. Perubahan pada objek atau mesin akan menimpanya kembali.")
              : t("G-code dibuat otomatis dari semua objek yang terlihat. Boleh diedit sebelum diunduh.")}
        </p>
      </Section>
    </>
  );
}
