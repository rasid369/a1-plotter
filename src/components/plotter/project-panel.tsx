"use client";

import { Plus, Trash2 } from "lucide-react";
import { useT } from "@/lib/i18n";
import { A1_MAX_SPEED } from "@/lib/plotter/defaults";
import {
  DEFAULT_PAPER,
  PAPER_COLORS,
  PAPER_PRESETS,
  paperColor,
  paperExceedsBed,
  paperSize,
} from "@/lib/plotter/paper";
import {
  DEFAULT_TIP,
  MAX_NOZZLE_DISTANCE,
  MAX_TIP,
  MIN_TIP,
  machineNozzleDistance,
  newPen,
  nozzleDistanceOf,
} from "@/lib/plotter/pens";
import type {
  HopSettings,
  PaperPreset,
  PaperSettings,
  Pen,
  PlotterMachineSettings,
} from "@/lib/plotter/types";
import {
  ActionButton,
  NumberField,
  Section,
  SegButtons,
  SelectField,
  ToggleRow,
} from "./editor-ui";

const presetOptions: Array<{ value: string; label: string }> = [
  ...Object.entries(PAPER_PRESETS).map(([value, p]) => ({
    value,
    label: p.label,
  })),
  { value: "custom", label: "Ukuran sendiri" },
];

export function PaperSection({
  paper,
  machine,
  onChange,
}: {
  paper: PaperSettings | undefined;
  machine: PlotterMachineSettings;
  onChange: (paper: PaperSettings | undefined) => void;
}) {
  const t = useT();
  const p = paper ?? DEFAULT_PAPER;
  const patch = (next: Partial<PaperSettings>) => onChange({ ...p, ...next });
  const size = paperSize(p);
  return (
    <Section
      title={t("Kertas")}
      action={
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-[var(--editor-muted)]">
            {paper ? t("Tampil") : t("Mati")}
          </span>
          <ToggleRow
            id="paper-on"
            label=""
            checked={!!paper}
            onChange={(v) => onChange(v ? p : undefined)}
          />
        </div>
      }
    >
      {!paper ? (
        <p className="text-xs leading-relaxed text-[var(--editor-muted)]">
          {t(
            "Aktifkan untuk menampilkan area kertas di bed dan memakai tombol Pas ke kertas atau Isi halaman pada objek.",
          )}
        </p>
      ) : (
        <>
          <SelectField
            id="paper-preset"
            label={t("Ukuran")}
            value={p.preset}
            options={presetOptions.map((o) => ({ ...o, label: t(o.label) }))}
            onChange={(v) => patch({ preset: v as PaperPreset })}
          />
          {p.preset === "custom" && (
            <div className="grid grid-cols-2 gap-2">
              <NumberField
                id="paper-w"
                label={t("Lebar")}
                value={p.width}
                min={10}
                max={600}
                suffix="mm"
                onCommit={(v) => patch({ width: v })}
              />
              <NumberField
                id="paper-h"
                label={t("Tinggi")}
                value={p.height}
                min={10}
                max={600}
                suffix="mm"
                onCommit={(v) => patch({ height: v })}
              />
            </div>
          )}
          <SegButtons
            label={t("Orientasi")}
            value={p.landscape ? "l" : "p"}
            options={[
              { value: "p", label: t("Potret") },
              { value: "l", label: t("Lanskap") },
            ]}
            onChange={(v) => patch({ landscape: v === "l" })}
          />
          <div className="grid grid-cols-3 gap-2">
            <NumberField
              id="paper-m"
              label={t("Margin")}
              value={p.margin}
              min={0}
              max={60}
              step={1}
              suffix="mm"
              onCommit={(v) => patch({ margin: v })}
            />
            <NumberField
              id="paper-ox"
              label={t("Geser X")}
              value={p.offsetX}
              step={1}
              suffix="mm"
              onCommit={(v) => patch({ offsetX: v })}
            />
            <NumberField
              id="paper-oy"
              label={t("Geser Y")}
              value={p.offsetY}
              step={1}
              suffix="mm"
              onCommit={(v) => patch({ offsetY: v })}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-[var(--editor-muted)]">{t("Warna kertas")}</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label={t("Warna kertas")}
                value={paperColor(p)}
                onChange={(e) => patch({ color: e.target.value })}
                className="size-7 shrink-0 cursor-pointer rounded border border-[var(--editor-line-strong)] bg-transparent p-0"
              />
              <div className="flex flex-1 flex-wrap items-center gap-1.5">
                {PAPER_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    title={c}
                    aria-label={c}
                    onClick={() => patch({ color: c })}
                    className={`size-5 rounded-full border ${
                      paperColor(p).toLowerCase() === c
                        ? "border-[var(--editor-accent)] ring-1 ring-[var(--editor-accent)]"
                        : "border-[var(--editor-line-strong)]"
                    }`}
                    style={{ background: c }}
                  />
                ))}
              </div>
              <span className="font-mono text-[11px] text-[var(--editor-muted)]">
                {paperColor(p)}
              </span>
            </div>
          </div>
          <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
            {t(
              "Kertas {w} x {h} mm, ditengahkan di bed. Garis kuning putus-putus menandai batas margin.",
              { w: size.w, h: size.h },
            )}
          </p>
          {paperExceedsBed(p, machine) && (
            <p className="text-[11px] leading-relaxed text-[var(--editor-danger)]">
              {t(
                "Kertas lebih besar dari bed {w} x {h} mm. Area gambar dipotong mengikuti bed, jadi hanya bagian yang muat yang bisa diplot.",
                { w: machine.bedWidth, h: machine.bedHeight },
              )}
            </p>
          )}
        </>
      )}
    </Section>
  );
}

export function PensSection({
  pens,
  machine,
  onPens,
}: {
  pens: Pen[];
  machine: PlotterMachineSettings;
  onPens: (pens: Pen[]) => void;
}) {
  const t = useT();
  const setPen = (id: string, patch: Partial<Pen>) =>
    onPens(pens.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  return (
    <Section
      title={t("Pena")}
      action={
        <ActionButton
          onClick={() => onPens([...pens, newPen(pens)])}
          disabled={pens.length >= 8}
        >
          <Plus className="size-3.5" /> {t("Tambah")}
        </ActionButton>
      }
    >
      <ul className="flex flex-col gap-2">
        {pens.map((p, i) => (
          <li
            key={p.id}
            className="flex flex-col gap-2 rounded-lg border border-[var(--editor-line)] bg-[var(--editor-panel-2)] p-2"
          >
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label={t("Warna {name}", { name: t(p.name) })}
                value={p.color}
                onChange={(e) => setPen(p.id, { color: e.target.value })}
                className="size-7 shrink-0 cursor-pointer rounded border border-[var(--editor-line-strong)] bg-transparent p-0"
              />
              <input
                aria-label={t("Nama pena {n}", { n: i + 1 })}
                value={t(p.name)}
                onChange={(e) => setPen(p.id, { name: e.target.value })}
                className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-bg)] px-2 text-sm outline-none focus:border-[var(--editor-accent)]"
              />
              {pens.length > 1 && (
                <ActionButton
                  tone="danger"
                  title={t("Hapus pena")}
                  onClick={() => onPens(pens.filter((x) => x.id !== p.id))}
                >
                  <Trash2 className="size-3.5" />
                </ActionButton>
              )}
            </div>
            <div className="grid grid-cols-[1fr_auto] items-end gap-2">
              <NumberField
                id={`pen-nd-${p.id}`}
                label={t("Jarak nozzle ke pena")}
                value={nozzleDistanceOf(p, machine)}
                step={1}
                digits={1}
                min={0}
                max={MAX_NOZZLE_DISTANCE}
                suffix="mm"
                disabled={p.nozzleDistance === undefined}
                onCommit={(v) => setPen(p.id, { nozzleDistance: v })}
              />
              <ActionButton
                onClick={() =>
                  setPen(p.id, {
                    nozzleDistance:
                      p.nozzleDistance === undefined ? machineNozzleDistance(machine) : undefined,
                  })
                }
              >
                {p.nozzleDistance === undefined ? t("Atur sendiri") : t("Ikut mesin")}
              </ActionButton>
            </div>
            <div className="grid grid-cols-[1fr_auto] items-end gap-2">
              <NumberField
                id={`pen-ds-${p.id}`}
                label={t("Kecepatan gambar")}
                value={p.drawSpeed ?? machine.drawSpeed}
                step={10}
                min={10}
                max={A1_MAX_SPEED.xy}
                suffix="mm/s"
                disabled={p.drawSpeed === undefined}
                onCommit={(v) => setPen(p.id, { drawSpeed: v })}
              />
              <ActionButton
                onClick={() =>
                  setPen(p.id, {
                    drawSpeed: p.drawSpeed === undefined ? machine.drawSpeed : undefined,
                  })
                }
              >
                {p.drawSpeed === undefined ? t("Atur sendiri") : t("Ikut mesin")}
              </ActionButton>
            </div>
            <div className="grid grid-cols-[1fr_auto] items-end gap-2">
              <NumberField
                id={`pen-z-${p.id}`}
                label={t("Z turun (tekanan)")}
                value={p.downZ ?? machine.penDownZ}
                step={0.05}
                digits={2}
                min={0}
                max={20}
                suffix="mm"
                disabled={p.downZ === undefined}
                onCommit={(v) => setPen(p.id, { downZ: v })}
              />
              <ActionButton
                onClick={() =>
                  setPen(p.id, {
                    downZ: p.downZ === undefined ? 0.2 : undefined,
                  })
                }
              >
                {p.downZ === undefined ? t("Atur sendiri") : t("Ikut mesin")}
              </ActionButton>
            </div>
            <div className="grid grid-cols-[1fr_auto] items-end gap-2">
              <NumberField
                id={`pen-tip-${p.id}`}
                label={t("Ukuran ujung pena")}
                value={p.tipSize ?? DEFAULT_TIP}
                step={0.05}
                digits={2}
                min={MIN_TIP}
                max={MAX_TIP}
                suffix="mm"
                disabled={p.tipSize === undefined}
                onCommit={(v) => setPen(p.id, { tipSize: v })}
              />
              <ActionButton
                onClick={() =>
                  setPen(p.id, {
                    tipSize: p.tipSize === undefined ? DEFAULT_TIP : undefined,
                  })
                }
              >
                {p.tipSize === undefined ? t("Atur sendiri") : t("Bawaan")}
              </ActionButton>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
        {t(
          "Atur pena tiap objek di tab Objek. Dengan lebih dari satu pena, G-code berhenti di tiap pergantian agar pena diganti dan tombol lanjut ditekan di printer. Z turun lebih kecil berarti tekanan lebih kuat.",
        )}
      </p>
    </Section>
  );
}

export const DEFAULT_HOP: HopSettings = {
  enabled: false,
  threshold: 5,
  nearZ: 1.5,
};

export function HopSection({
  hop,
  machine,
  maxDownZ,
  onChange,
}: {
  hop: HopSettings | undefined;
  machine: PlotterMachineSettings;
  maxDownZ: number;
  onChange: (hop: HopSettings) => void;
}) {
  const t = useT();
  const h = hop ?? DEFAULT_HOP;
  const patch = (next: Partial<HopSettings>) => onChange({ ...h, ...next });
  const farZ = h.farZ ?? machine.penUpZ;
  const tooLow = h.nearZ <= maxDownZ + 0.3;
  return (
    <Section title={t("Z pena naik dinamis")}>
      <ToggleRow
        id="hop-on"
        label={t("Pakai Z berbeda untuk perpindahan dekat dan jauh")}
        checked={h.enabled}
        onChange={(v) => patch({ enabled: v })}
      />
      {h.enabled ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              id="hop-threshold"
              label={t("Dekat jika kurang dari")}
              value={h.threshold}
              suffix="mm"
              min={0.5}
              max={200}
              step={0.5}
              onCommit={(v) => patch({ threshold: v })}
            />
            <NumberField
              id="hop-near"
              label={t("Z naik (dekat)")}
              value={h.nearZ}
              suffix="mm"
              min={0.2}
              max={30}
              onCommit={(v) => patch({ nearZ: v })}
            />
          </div>
          <div className="grid grid-cols-[1fr_auto] items-end gap-2">
            <NumberField
              id="hop-far"
              label={t("Z naik (jauh)")}
              value={farZ}
              suffix="mm"
              min={0.5}
              max={30}
              disabled={h.farZ === undefined}
              onCommit={(v) => patch({ farZ: v })}
            />
            <ActionButton
              onClick={() =>
                patch({ farZ: h.farZ === undefined ? machine.penUpZ : undefined })
              }
              title={t("Ikuti Z pena naik di pengaturan mesin atau atur sendiri")}
            >
              {h.farZ === undefined ? t("Atur sendiri") : t("Ikut mesin")}
            </ActionButton>
          </div>
          {tooLow && (
            <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
              {t(
                "Z dekat terlalu rendah dibanding Z turun ({down} mm), jadi otomatis dinaikkan menjadi {up} mm.",
                { down: maxDownZ, up: (maxDownZ + 0.3).toFixed(1) },
              )}
            </p>
          )}
          <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
            {t(
              "Perpindahan antar path yang lebih pendek dari batas memakai Z dekat (cepat, getaran kecil). Yang lebih jauh memakai Z jauh. Pergantian pena dan dry run tetap memakai Z penuh.",
            )}
          </p>
        </>
      ) : (
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {t(
            "Mati: semua perpindahan memakai Z pena naik dari pengaturan mesin ({z} mm).",
            { z: machine.penUpZ },
          )}
        </p>
      )}
    </Section>
  );
}
