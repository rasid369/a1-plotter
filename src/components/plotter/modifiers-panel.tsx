"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n";
import {
  DEFAULT_MODIFIER_PARAMS,
  MAX_COPIES,
  type MaskOptions,
  type MirrorAxis,
  type ModifierKind,
  type ModifierParams,
} from "@/lib/plotter/modifiers";
import {
  ActionButton,
  NumberField,
  Section,
  SegButtons,
  SelectField,
  ToggleRow,
} from "./editor-ui";

type Props = {
  selectedCount: number;
  onModifier: <K extends ModifierKind>(
    kind: K,
    params: ModifierParams[K],
    replace: boolean,
  ) => void;
  onMask: (opts: MaskOptions, replace: boolean) => void;
};

const KINDS: Array<{ value: ModifierKind; label: string }> = [
  { value: "linear", label: "Array linear" },
  { value: "radial", label: "Array radial" },
  { value: "spiral", label: "Array spiral" },
  { value: "mirror", label: "Array cermin" },
  { value: "dashes", label: "Garis putus" },
  { value: "bow", label: "Bow" },
  { value: "bulge", label: "Bulge" },
  { value: "swirl", label: "Swirl" },
  { value: "ripple", label: "Ripple" },
];

export function ModifiersPanel({ selectedCount, onModifier, onMask }: Props) {
  const t = useT();
  const [kind, setKind] = useState<ModifierKind>("linear");
  const [params, setParams] = useState<ModifierParams>(DEFAULT_MODIFIER_PARAMS);
  const [replace, setReplace] = useState(true);
  const [mask, setMask] = useState<MaskOptions>({ keep: "inside" });
  const [maskReplace, setMaskReplace] = useState(false);

  const set = <K extends ModifierKind>(
    k: K,
    patch: Partial<ModifierParams[K]>,
  ) => setParams((p) => ({ ...p, [k]: { ...p[k], ...patch } }));

  const num = <K extends ModifierKind>(
    k: K,
    field: keyof ModifierParams[K] & string,
    label: string,
    opts: {
      suffix?: string;
      step?: number;
      min?: number;
      max?: number;
      digits?: number;
    } = {},
  ) => (
    <NumberField
      id={`mod-${k}-${field}`}
      label={label}
      value={params[k][field] as number}
      suffix={opts.suffix}
      step={opts.step ?? 1}
      min={opts.min}
      max={opts.max}
      digits={opts.digits ?? 1}
      onCommit={(v) => set(k, { [field]: v } as Partial<ModifierParams[K]>)}
    />
  );

  const int = <K extends ModifierKind>(
    k: K,
    field: keyof ModifierParams[K] & string,
    label: string,
    min: number,
    max: number,
  ) =>
    num(k, field, label, {
      step: 1,
      min,
      max,
      digits: 0,
    });

  const p = params;

  return (
    <>
      <Section title={t("Array dan modifier")}>
        <SelectField
          id="mod-kind"
          label={t("Alat")}
          value={kind}
          options={KINDS.map((k) => ({ value: k.value, label: t(k.label) }))}
          onChange={(v) => setKind(v as ModifierKind)}
        />

        {kind === "linear" && (
          <>
            <div className="grid grid-cols-2 gap-2">
              {int("linear", "countX", t("Jumlah X"), 1, MAX_COPIES)}
              {int("linear", "countY", t("Jumlah Y"), 1, MAX_COPIES)}
            </div>
            <SegButtons
              label={t("Jarak")}
              value={p.linear.spacingMode}
              options={[
                { value: "gap", label: t("Celah") },
                { value: "pitch", label: t("Antar pusat") },
              ]}
              onChange={(v) => set("linear", { spacingMode: v })}
            />
            <div className="grid grid-cols-2 gap-2">
              {num("linear", "spacingX", t("Jarak X"), { suffix: "mm", step: 0.5 })}
              {num("linear", "spacingY", t("Jarak Y"), { suffix: "mm", step: 0.5 })}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {num("linear", "angle", t("Sudut grid"), { suffix: "°", step: 5 })}
              {num("linear", "rotatePerCopy", t("Putar/salinan"), { suffix: "°", step: 5 })}
              {num("linear", "scalePerCopy", t("Skala/salinan"), { suffix: "%", step: 5, min: 1, max: 1000 })}
            </div>
            <ToggleRow
              id="mod-linear-brick"
              label={t("Baris selang-seling (bata)")}
              checked={p.linear.brick}
              onChange={(v) => set("linear", { brick: v })}
            />
          </>
        )}

        {kind === "radial" && (
          <>
            <div className="grid grid-cols-2 gap-2">
              {int("radial", "count", t("Jumlah"), 1, MAX_COPIES)}
              {num("radial", "sweep", t("Sapuan"), { suffix: "°", step: 15, min: -720, max: 720 })}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {num("radial", "startAngle", t("Sudut awal"), { suffix: "°", step: 5 })}
              {num("radial", "pivotX", t("Pusat X"), { suffix: "mm", step: 1 })}
              {num("radial", "pivotY", t("Pusat Y"), { suffix: "mm", step: 1 })}
            </div>
            {num("radial", "scalePerCopy", t("Skala/salinan"), { suffix: "%", step: 5, min: 1, max: 1000 })}
            <ToggleRow
              id="mod-radial-rot"
              label={t("Putar salinan mengikuti lingkaran")}
              checked={p.radial.rotateCopies}
              onChange={(v) => set("radial", { rotateCopies: v })}
            />
          </>
        )}

        {kind === "spiral" && (
          <>
            <div className="grid grid-cols-2 gap-2">
              {int("spiral", "count", t("Jumlah"), 2, MAX_COPIES)}
              {num("spiral", "turns", t("Putaran"), { step: 0.25, min: -50, max: 50, digits: 2 })}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {num("spiral", "startRadius", t("Radius awal"), { suffix: "mm", step: 1 })}
              {num("spiral", "endRadius", t("Radius akhir"), { suffix: "mm", step: 1 })}
              {num("spiral", "startAngle", t("Sudut awal"), { suffix: "°", step: 5 })}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {num("spiral", "scaleStart", t("Skala awal"), { suffix: "%", step: 5, min: 1, max: 1000 })}
              {num("spiral", "scaleEnd", t("Skala akhir"), { suffix: "%", step: 5, min: 1, max: 1000 })}
              {num("spiral", "rotatePerCopy", t("Putar/salinan"), { suffix: "°", step: 5 })}
            </div>
            <ToggleRow
              id="mod-spiral-rot"
              label={t("Putar salinan mengikuti spiral")}
              checked={p.spiral.rotateCopies}
              onChange={(v) => set("spiral", { rotateCopies: v })}
            />
          </>
        )}

        {kind === "mirror" && (
          <>
            <SegButtons
              label={t("Mode")}
              value={p.mirror.mode}
              options={[
                { value: "axis", label: t("Sumbu") },
                { value: "kaleidoscope", label: t("Kaleidoskop") },
              ]}
              onChange={(v) => set("mirror", { mode: v })}
            />
            {p.mirror.mode === "axis" ? (
              <>
                <SelectField
                  id="mod-mirror-axis"
                  label={t("Sumbu cermin")}
                  value={p.mirror.axis}
                  options={[
                    { value: "vertical", label: t("Vertikal") },
                    { value: "horizontal", label: t("Horizontal") },
                    { value: "both", label: t("Keduanya") },
                    { value: "custom", label: t("Sudut bebas") },
                  ]}
                  onChange={(v) => set("mirror", { axis: v as MirrorAxis })}
                />
                <div className="grid grid-cols-2 gap-2">
                  {p.mirror.axis === "custom" &&
                    num("mirror", "angle", t("Sudut sumbu"), { suffix: "°", step: 5 })}
                  {num("mirror", "offset", t("Jarak sumbu dari pusat"), { suffix: "mm", step: 0.5 })}
                </div>
              </>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {int("mirror", "slices", t("Jumlah irisan"), 2, 64)}
                  {num("mirror", "angle", t("Sudut sumbu"), { suffix: "°", step: 5 })}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {num("mirror", "pivotX", t("Pusat X"), { suffix: "mm", step: 1 })}
                  {num("mirror", "pivotY", t("Pusat Y"), { suffix: "mm", step: 1 })}
                </div>
              </>
            )}
          </>
        )}

        {kind === "dashes" && (
          <>
            <div className="grid grid-cols-2 gap-2">
              {num("dashes", "dash", t("Panjang garis"), { suffix: "mm", step: 0.5, min: 0.05, max: 500, digits: 2 })}
              {num("dashes", "gap", t("Celah"), { suffix: "mm", step: 0.5, min: 0, max: 500, digits: 2 })}
            </div>
            <SelectField
              id="mod-dash-start"
              label={t("Mulai dari")}
              value={p.dashes.start}
              options={[
                { value: "start", label: t("Awal path") },
                { value: "center", label: t("Tengah path") },
                { value: "symmetric", label: t("Simetris (ujung selalu garis)") },
              ]}
              onChange={(v) => set("dashes", { start: v as "start" | "center" | "symmetric" })}
            />
            {num("dashes", "offset", t("Geser pola"), { suffix: "mm", step: 0.5 })}
          </>
        )}

        {kind === "bow" && (
          <>
            <SegButtons
              label={t("Sumbu lengkung")}
              value={p.bow.axis}
              options={[
                { value: "x", label: t("Mendatar") },
                { value: "y", label: t("Tegak") },
              ]}
              onChange={(v) => set("bow", { axis: v })}
            />
            <div className="grid grid-cols-2 gap-2">
              {num("bow", "amount", t("Jumlah lengkung"), { suffix: "mm", step: 1, min: -500, max: 500 })}
              <SelectField
                id="mod-bow-curve"
                label={t("Kurva")}
                value={p.bow.curve}
                options={[
                  { value: "parabola", label: t("Parabola") },
                  { value: "sine", label: t("Sinus") },
                ]}
                onChange={(v) => set("bow", { curve: v as "parabola" | "sine" })}
              />
            </div>
          </>
        )}

        {kind === "bulge" && (
          <>
            <div className="grid grid-cols-2 gap-2">
              {num("bulge", "strength", t("Kekuatan"), { suffix: "%", step: 10, min: -90, max: 500, digits: 0 })}
              {num("bulge", "radius", t("Radius (0 = otomatis)"), { suffix: "mm", step: 1, min: 0, max: 1000 })}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {num("bulge", "centerX", t("Pusat X"), { suffix: "mm", step: 1 })}
              {num("bulge", "centerY", t("Pusat Y"), { suffix: "mm", step: 1 })}
            </div>
          </>
        )}

        {kind === "swirl" && (
          <>
            <div className="grid grid-cols-2 gap-2">
              {num("swirl", "angle", t("Sudut"), { suffix: "°", step: 15, min: -3600, max: 3600, digits: 0 })}
              {num("swirl", "radius", t("Radius (0 = otomatis)"), { suffix: "mm", step: 1, min: 0, max: 1000 })}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {num("swirl", "centerX", t("Pusat X"), { suffix: "mm", step: 1 })}
              {num("swirl", "centerY", t("Pusat Y"), { suffix: "mm", step: 1 })}
            </div>
            <SelectField
              id="mod-swirl-falloff"
              label={t("Peluruhan")}
              value={p.swirl.falloff}
              options={[
                { value: "smooth", label: t("Halus") },
                { value: "linear", label: t("Linear") },
                { value: "none", label: t("Tanpa (seragam)") },
              ]}
              onChange={(v) => set("swirl", { falloff: v as "linear" | "smooth" | "none" })}
            />
          </>
        )}

        {kind === "ripple" && (
          <>
            <SegButtons
              label={t("Jenis")}
              value={p.ripple.kind}
              options={[
                { value: "linear", label: t("Linear") },
                { value: "radial", label: t("Radial") },
              ]}
              onChange={(v) => set("ripple", { kind: v })}
            />
            <div className="grid grid-cols-2 gap-2">
              {num("ripple", "amplitude", t("Amplitudo"), { suffix: "mm", step: 0.5, min: -200, max: 200, digits: 2 })}
              {num("ripple", "wavelength", t("Panjang gelombang"), { suffix: "mm", step: 1, min: 0.5, max: 500 })}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {p.ripple.kind === "linear" &&
                num("ripple", "direction", t("Arah gelombang"), { suffix: "°", step: 5 })}
              {num("ripple", "phase", t("Fase"), { suffix: "°", step: 15 })}
            </div>
            {p.ripple.kind === "radial" && (
              <div className="grid grid-cols-2 gap-2">
                {num("ripple", "centerX", t("Pusat X"), { suffix: "mm", step: 1 })}
                {num("ripple", "centerY", t("Pusat Y"), { suffix: "mm", step: 1 })}
              </div>
            )}
          </>
        )}

        <ToggleRow
          id="mod-replace"
          label={t("Ganti objek asal")}
          checked={replace}
          onChange={setReplace}
        />
        <ActionButton
          tone="primary"
          onClick={() => onModifier(kind, params[kind], replace)}
        >
          {t("Terapkan")}
        </ActionButton>
      </Section>

      <Section title={t("Topeng (Mask)")}>
        <SegButtons
          label={t("Pertahankan")}
          value={mask.keep}
          options={[
            { value: "inside", label: t("Bagian dalam") },
            { value: "outside", label: t("Bagian luar") },
          ]}
          onChange={(v) => setMask({ keep: v })}
        />
        <ToggleRow
          id="mask-replace"
          label={t("Ganti objek asal")}
          checked={maskReplace}
          onChange={setMaskReplace}
        />
        <ActionButton
          tone="primary"
          disabled={selectedCount < 2}
          onClick={() => onMask(mask, maskReplace)}
        >
          {t("Terapkan topeng")}
        </ActionButton>
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {selectedCount < 2
            ? t("Pilih dua objek atau lebih (tahan Shift saat klik).")
            : t(
                "Objek paling atas (bentuk tertutup) menjadi topeng yang memotong objek di bawahnya.",
              )}
        </p>
      </Section>
    </>
  );
}
