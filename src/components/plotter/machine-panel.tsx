"use client";

import { Crosshair, RotateCcw } from "lucide-react";
import { useT } from "@/lib/i18n";
import { A1_MAX_SPEED } from "@/lib/plotter/defaults";
import { DEFAULT_MACHINE } from "@/lib/plotter/machine-defaults";
import type { PlotterMachineSettings } from "@/lib/plotter/types";
import { MAX_NOZZLE_DISTANCE, machineNozzleDistance } from "@/lib/plotter/pens";
import { hasHomingBlock } from "@/lib/plotter/homing";
import { ActionButton, FieldLabel, NumberField, Section, ToggleRow } from "./editor-ui";

type Props = {
  machine: PlotterMachineSettings;
  onChange: (patch: Partial<PlotterMachineSettings>) => void;
  onReset: () => void;
  onZCalibrate: () => void;
};

const areaClass =
  "w-full resize-y rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-bg)] px-2 py-1.5 font-mono text-[11px] leading-snug outline-none focus:border-[var(--editor-accent)]";

export function MachinePanel({ machine, onChange, onReset, onZCalibrate }: Props) {
  const t = useT();
  const isDefault = (Object.keys(DEFAULT_MACHINE) as Array<keyof PlotterMachineSettings>).every(
    (k) => machine[k] === DEFAULT_MACHINE[k],
  );
  return (
    <>
      <Section
        title="Bambu Lab A1"
        action={
          <ActionButton onClick={onReset} disabled={isDefault} title={t("Kembalikan ke nilai awal")}>
            <RotateCcw className="size-3.5" /> Reset
          </ActionButton>
        }
      >
        <p className="text-xs leading-relaxed text-[var(--editor-muted)]">
          {t(
            "Bed {w} x {h} mm. Nilai di bawah berasal dari profil Bambu Studio plotter Anda.",
            { w: machine.bedWidth, h: machine.bedHeight },
          )}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <NumberField id="m-margin" label={t("Margin")} value={machine.margin} suffix="mm" min={0} max={60} onCommit={(v) => onChange({ margin: v })} />
          <NumberField id="m-dz" label={t("Z pena turun")} value={machine.penDownZ} suffix="mm" step={0.05} onCommit={(v) => onChange({ penDownZ: v })} />
          <NumberField id="m-uz" label={t("Z pena naik")} value={machine.penUpZ} suffix="mm" step={0.5} onCommit={(v) => onChange({ penUpZ: v })} />
          <NumberField id="m-zs" label={t("Kecepatan Z")} value={machine.zHopSpeed} suffix="mm/s" step={5} min={1} max={A1_MAX_SPEED.z} onCommit={(v) => onChange({ zHopSpeed: v })} />
          <NumberField id="m-ds" label={t("Kecepatan gambar")} value={machine.drawSpeed} suffix="mm/s" step={10} min={10} max={A1_MAX_SPEED.xy} onCommit={(v) => onChange({ drawSpeed: v })} />
          <NumberField id="m-ts" label={t("Kecepatan pindah")} value={machine.travelSpeed} suffix="mm/s" step={25} min={10} max={A1_MAX_SPEED.xy} onCommit={(v) => onChange({ travelSpeed: v })} />
        </div>
        <ActionButton onClick={onZCalibrate} title={t("Buat .gcode.3mf untuk mengecek tinggi pena")}>
          <Crosshair className="size-3.5" /> {t("Kalibrasi Z")}
        </ActionButton>
      </Section>
      <Section title={t("Offset nozzle ke pena")}>
        <ToggleRow
          id="m-offset"
          label={t("Aktifkan offset nozzle ke pena")}
          checked={machine.nozzleOffset !== false}
          onChange={(v) => onChange({ nozzleOffset: v })}
        />
        <NumberField
          id="m-nd"
          label={t("Jarak nozzle ke pena")}
          value={machineNozzleDistance(machine)}
          suffix="mm"
          step={1}
          digits={1}
          min={0}
          max={MAX_NOZZLE_DISTANCE}
          onCommit={(v) => onChange({ nozzleDistance: v })}
        />
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {machine.nozzleOffset !== false
            ? t(
                "Pena berada di depan nozzle (jarak ini berlaku untuk semua pena, dan bisa diatur sendiri per pena di tab Proyek). Kanvas menampilkan posisi pena; G-code dan preview Bambu Studio menampilkan posisi nozzle, jadi bergeser. Area merah di bagian atas kanvas tidak terjangkau pena.",
              )
            : t("Mati: G-code memakai koordinat kanvas apa adanya (pena dianggap tepat di bawah nozzle).")}
        </p>
      </Section>
      <Section title={t("Bed leveling")}>
        <ToggleRow
          id="m-level"
          label={t("Aktifkan bed leveling")}
          checked={!!machine.bedLeveling}
          onChange={(v) => onChange({ bedLeveling: v })}
        />
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {machine.bedLeveling
            ? t(
                "Mesin homing lalu mengukur kerataan area gambar (kertas, atau batas gambar bila tanpa kertas). Pena WAJIB dilepas selama proses ini; pasang pena saat jeda berikutnya.",
              )
            : t("Mati: homing X, Y, dan Z saja (satu sentuhan di tengah bed).")}
        </p>
        {!hasHomingBlock(machine.startGcode) && (
          <p className="text-[11px] leading-relaxed text-amber-400">
            {t(
              "Blok homing (G28 sampai G1 Z) tidak ditemukan di Start G-code, jadi toggle ini tidak berpengaruh.",
            )}
          </p>
        )}
      </Section>
      <Section title={t("G-code awal / akhir")}>
        <div>
          <FieldLabel htmlFor="m-start">Start G-code</FieldLabel>
          <textarea
            id="m-start"
            rows={8}
            spellCheck={false}
            className={areaClass}
            value={machine.startGcode}
            onChange={(e) => onChange({ startGcode: e.target.value })}
          />
        </div>
        <div>
          <FieldLabel htmlFor="m-end">End G-code</FieldLabel>
          <textarea
            id="m-end"
            rows={6}
            spellCheck={false}
            className={areaClass}
            value={machine.endGcode}
            onChange={(e) => onChange({ endGcode: e.target.value })}
          />
        </div>
      </Section>
    </>
  );
}
