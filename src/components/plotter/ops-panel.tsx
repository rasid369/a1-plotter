"use client";

import { Frame, Maximize } from "lucide-react";
import { useState } from "react";
import { useT } from "@/lib/i18n";
import { sharedCustomTip } from "@/lib/plotter/pens";
import type {
  BooleanOp,
  FillKind,
  FillOptions,
  JoinKind,
  OffsetOptions,
} from "@/lib/plotter/shape-ops";
import type { ComponentProps } from "react";
import type { PaperSettings, Pen, PlotObject } from "@/lib/plotter/types";
import { ModifiersPanel } from "./modifiers-panel";
import {
  ActionButton,
  FieldLabel,
  NumberField,
  Section,
  SelectField,
  ToggleRow,
} from "./editor-ui";

type ModifiersPanelProps = ComponentProps<typeof ModifiersPanel>;

type Props = {
  selected: PlotObject[];
  pens: Pen[];
  paper: PaperSettings | undefined;
  onAssignPen: (ids: string[], penId: string) => void;
  onFitPaper: (mode: "contain" | "stretch") => void;
  onFill: (opts: FillOptions) => void;
  onBoolean: (op: BooleanOp) => void;
  onOffset: (opts: OffsetOptions, replace: boolean) => void;
  onModifier: ModifiersPanelProps["onModifier"];
  onMask: ModifiersPanelProps["onMask"];
};

export function OpsPanel({
  selected,
  pens,
  paper,
  onAssignPen,
  onFitPaper,
  onFill,
  onBoolean,
  onOffset,
  onModifier,
  onMask,
}: Props) {
  const t = useT();
  const [fill, setFill] = useState<FillOptions>({
    kind: "lines",
    spacing: 2,
    angle: 45,
    connect: true,
    autoAngle: false,
  });
  const [offset, setOffset] = useState<OffsetOptions>({
    distance: 2,
    count: 1,
    join: "round",
  });
  const [replaceOffset, setReplaceOffset] = useState(false);
  const [spacingSet, setSpacingSet] = useState(false);
  const [distanceSet, setDistanceSet] = useState(false);
  if (selected.length === 0) return null;
  const tip = sharedCustomTip(selected, pens);
  const fillNow: FillOptions =
    tip !== undefined && !spacingSet ? { ...fill, spacing: tip } : fill;
  const offsetNow: OffsetOptions =
    tip !== undefined && !distanceSet ? { ...offset, distance: tip } : offset;
  const ids = selected.map((o) => o.id);
  const penIds = new Set(selected.map((o) => o.penId ?? pens[0].id));
  const penValue = penIds.size === 1 ? [...penIds][0] : "";

  return (
    <>
      {paper && (
        <Section title={t("Kertas")}>
          <div className="flex flex-wrap gap-2">
            <ActionButton
              onClick={() => onFitPaper("contain")}
              title={t("Skala seragam, ditengahkan di dalam margin")}
            >
              <Frame className="size-3.5" /> {t("Pas ke kertas")}
            </ActionButton>
            <ActionButton
              onClick={() => onFitPaper("stretch")}
              title={t("Regangkan hingga memenuhi area di dalam margin")}
            >
              <Maximize className="size-3.5" /> {t("Isi halaman")}
            </ActionButton>
          </div>
        </Section>
      )}
      {pens.length > 1 && (
        <Section title={t("Pena")}>
          <div>
            <FieldLabel htmlFor="ops-pen">{t("Gambar dengan")}</FieldLabel>
            <div className="flex items-center gap-2">
              <span
                className="size-4 shrink-0 rounded-full border border-[var(--editor-line-strong)]"
                style={{
                  background:
                    pens.find((p) => p.id === penValue)?.color ?? "transparent",
                }}
              />
              <select
                id="ops-pen"
                value={penValue}
                onChange={(e) => onAssignPen(ids, e.target.value)}
                className="h-8 w-full rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-bg)] px-2 text-sm outline-none focus:border-[var(--editor-accent)]"
              >
                {penValue === "" && <option value="">{t("Campuran")}</option>}
                {pens.map((p) => (
                  <option key={p.id} value={p.id}>
                    {t(p.name)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </Section>
      )}
      <Section title={t("Isi pola")}>
        <SelectField
          id="fill-kind"
          label={t("Pola")}
          value={fill.kind}
          options={[
            { value: "lines", label: t("Garis sejajar") },
            { value: "grid", label: "Grid" },
            { value: "spiral", label: t("Spiral") },
            { value: "hexagon", label: "Hexagon" },
          ]}
          onChange={(v) => setFill({ ...fill, kind: v as FillKind })}
        />
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            id="fill-spacing"
            label={t("Spasi")}
            value={fillNow.spacing}
            suffix="mm"
            step={0.5}
            min={0.1}
            max={50}
            onCommit={(v) => {
              setSpacingSet(true);
              setFill({ ...fill, spacing: v });
            }}
          />
          {fill.kind !== "spiral" && (
            <NumberField
              id="fill-angle"
              label={t("Sudut")}
              value={fill.angle}
              suffix="°"
              step={5}
              min={0}
              max={180}
              disabled={
                fill.autoAngle &&
                (fill.kind === "lines" || fill.kind === "grid")
              }
              onCommit={(v) => setFill({ ...fill, angle: v })}
            />
          )}
        </div>
        {(fill.kind === "lines" || fill.kind === "grid") && (
          <ToggleRow
            id="fill-auto"
            label={t("Sudut otomatis (angkat pena minimal)")}
            checked={fill.autoAngle}
            onChange={(v) => setFill({ ...fill, autoAngle: v })}
          />
        )}
        {fill.kind === "lines" && (
          <ToggleRow
            id="fill-connect"
            label={t("Sambung jadi zigzag")}
            checked={fill.connect}
            onChange={(v) => setFill({ ...fill, connect: v })}
          />
        )}
        <ActionButton tone="primary" onClick={() => onFill(fillNow)}>
          {t("Buat isi pola")}
        </ActionButton>
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {t(
            "Hanya bentuk tertutup yang bisa diisi. Hasilnya objek baru; objek asal tetap ada.",
          )}
        </p>
      </Section>

      <Section title="Offset path">
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            id="off-dist"
            label={t("Jarak (negatif = ke dalam)")}
            value={offsetNow.distance}
            suffix="mm"
            step={0.5}
            min={-100}
            max={100}
            onCommit={(v) => {
              setDistanceSet(true);
              setOffset({ ...offset, distance: v });
            }}
          />
          <NumberField
            id="off-count"
            label={t("Jumlah garis")}
            value={offset.count}
            digits={0}
            step={1}
            min={1}
            max={60}
            onCommit={(v) => setOffset({ ...offset, count: Math.round(v) })}
          />
        </div>
        <SelectField
          id="off-join"
          label={t("Sudut")}
          value={offset.join}
          options={[
            { value: "round", label: t("Membulat") },
            { value: "miter", label: t("Lancip") },
            { value: "square", label: t("Dipotong rata") },
          ]}
          onChange={(v) => setOffset({ ...offset, join: v as JoinKind })}
        />
        <ToggleRow
          id="off-replace"
          label={t("Ganti objek asal")}
          checked={replaceOffset}
          onChange={setReplaceOffset}
        />
        <ActionButton
          tone="primary"
          onClick={() => onOffset(offsetNow, replaceOffset)}
        >
          {t("Buat offset")}
        </ActionButton>
      </Section>

      <ModifiersPanel
        selectedCount={selected.length}
        onModifier={onModifier}
        onMask={onMask}
      />

      <Section title="Boolean">
        <div className="flex flex-wrap gap-2">
          <ActionButton
            disabled={selected.length < 2}
            onClick={() => onBoolean("union")}
          >
            {t("Gabung")}
          </ActionButton>
          <ActionButton
            disabled={selected.length < 2}
            onClick={() => onBoolean("difference")}
            title={t("Objek terbawah dikurangi objek di atasnya")}
          >
            {t("Kurangi")}
          </ActionButton>
          <ActionButton
            disabled={selected.length < 2}
            onClick={() => onBoolean("intersection")}
          >
            {t("Irisan")}
          </ActionButton>
        </div>
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {selected.length < 2
            ? t("Pilih dua objek atau lebih (tahan Shift saat klik).")
            : t(
                "Kurangi memotong objek terbawah dengan objek di atasnya. Objek asal diganti hasilnya; bisa diurungkan.",
              )}
        </p>
      </Section>
    </>
  );
}
