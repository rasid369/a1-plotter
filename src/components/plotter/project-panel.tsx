"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import {
  DEFAULT_BED_PHOTO_OPACITY,
  clampBedPhotoOpacity,
  storeBedPhoto,
} from "@/lib/plotter/bed-photo";
import { newId } from "@/lib/plotter/document";
import { A1_MAX_SPEED } from "@/lib/plotter/defaults";
import { clampPasses, MAX_PASSES } from "@/lib/plotter/passes";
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
  BedPhotoSettings,
  HopSettings,
  PaperPreset,
  PaperSettings,
  Pen,
  PlotterMachineSettings,
} from "@/lib/plotter/types";
import { BedPhotoDialog } from "./bed-photo-dialog";
import {
  ActionButton,
  NumberField,
  RangeField,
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
  { value: "custom", label: "Custom size" },
];

export function PaperSection({
  paper,
  machine,
  bedPhoto,
  onChange,
  onBedPhoto,
}: {
  paper: PaperSettings | undefined;
  machine: PlotterMachineSettings;
  bedPhoto: BedPhotoSettings | undefined;
  onChange: (paper: PaperSettings | undefined) => void;
  onBedPhoto: (photo: BedPhotoSettings | undefined, history?: boolean) => void;
}) {
  const t = useT();
  const p = paper ?? DEFAULT_PAPER;
  const patch = (next: Partial<PaperSettings>) => onChange({ ...p, ...next });
  const size = paperSize(p);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const pickPhoto = (file: File | undefined) => {
    if (!file) return;
    const name = file.name.toLowerCase();
    const okType =
      file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp)$/.test(name);
    if (!okType) {
      setPhotoError(t("Use a JPG, PNG or WebP photo of the bed."));
      return;
    }
    setPhotoError(null);
    setPendingFile(file);
  };
  return (
    <Section
      title={t("Paper")}
      action={
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-[var(--editor-muted)]">
            {paper ? t("Shown") : t("Off")}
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
            "Turn on to show the paper area on the bed and use the Fit to paper or Fill page buttons on objects.",
          )}
        </p>
      ) : (
        <>
          <SelectField
            id="paper-preset"
            label={t("Size")}
            value={p.preset}
            options={presetOptions.map((o) => ({ ...o, label: t(o.label) }))}
            onChange={(v) => patch({ preset: v as PaperPreset })}
          />
          {p.preset === "custom" && (
            <div className="grid grid-cols-2 gap-2">
              <NumberField
                id="paper-w"
                label={t("Width")}
                value={p.width}
                min={10}
                max={600}
                suffix="mm"
                onCommit={(v) => patch({ width: v })}
              />
              <NumberField
                id="paper-h"
                label={t("Height")}
                value={p.height}
                min={10}
                max={600}
                suffix="mm"
                onCommit={(v) => patch({ height: v })}
              />
            </div>
          )}
          <SegButtons
            label={t("Orientation")}
            value={p.landscape ? "l" : "p"}
            options={[
              { value: "p", label: t("Portrait") },
              { value: "l", label: t("Landscape") },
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
              label={t("Offset X")}
              value={p.offsetX}
              step={1}
              suffix="mm"
              onCommit={(v) => patch({ offsetX: v })}
            />
            <NumberField
              id="paper-oy"
              label={t("Offset Y")}
              value={p.offsetY}
              step={1}
              suffix="mm"
              onCommit={(v) => patch({ offsetY: v })}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-[var(--editor-muted)]">{t("Paper colour")}</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label={t("Paper colour")}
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
              "Paper {w} x {h} mm, centered on the bed. The dashed yellow line marks the margin boundary.",
              { w: size.w, h: size.h },
            )}
          </p>
          {paperExceedsBed(p, machine) && (
            <p className="text-[11px] leading-relaxed text-[var(--editor-danger)]">
              {t(
                "Paper is larger than the {w} x {h} mm bed. The drawing area is clipped to the bed, so only the part that fits can be plotted.",
                { w: machine.bedWidth, h: machine.bedHeight },
              )}
            </p>
          )}
        </>
      )}
      <div className="flex flex-col gap-2">
        <span className="text-xs text-[var(--editor-muted)]">{t("Bed photo")}</span>
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {t(
            "Upload a photo of the bed, mark the four bed corners, and the preview is flattened to a top-down view.",
          )}
        </p>
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,image/bmp"
          className="hidden"
          onChange={(e) => {
            pickPhoto(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <div className="flex flex-wrap gap-2">
          <ActionButton onClick={() => fileRef.current?.click()}>
            {bedPhoto ? t("Replace photo") : t("Upload photo")}
          </ActionButton>
          {bedPhoto && (
            <ActionButton tone="danger" onClick={() => onBedPhoto(undefined)}>
              {t("Remove photo")}
            </ActionButton>
          )}
        </div>
        {bedPhoto && (
          <RangeField
            id="bed-photo-opacity"
            label={t("Photo opacity")}
            value={clampBedPhotoOpacity(bedPhoto.opacity)}
            min={0}
            max={1}
            step={0.05}
            format={(v) => `${Math.round(v * 100)}%`}
            onLive={(v) => onBedPhoto({ ...bedPhoto, opacity: v }, false)}
            onCommit={(v) => onBedPhoto({ ...bedPhoto, opacity: v })}
          />
        )}
        {photoError && (
          <p className="text-[11px] leading-relaxed text-[var(--editor-danger)]">{photoError}</p>
        )}
      </div>
      {pendingFile && (
        <BedPhotoDialog
          file={pendingFile}
          machine={machine}
          onClose={() => setPendingFile(null)}
          onApply={(image) => {
            const imageId = newId();
            storeBedPhoto(imageId, image);
            onBedPhoto({
              imageId,
              opacity: bedPhoto?.opacity ?? DEFAULT_BED_PHOTO_OPACITY,
            });
            setPendingFile(null);
          }}
        />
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
      title={t("Pen")}
      action={
        <ActionButton
          onClick={() => onPens([...pens, newPen(pens)])}
          disabled={pens.length >= 8}
        >
          <Plus className="size-3.5" /> {t("Add")}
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
                aria-label={t("{name} color", { name: t(p.name) })}
                value={p.color}
                onChange={(e) => setPen(p.id, { color: e.target.value })}
                className="size-7 shrink-0 cursor-pointer rounded border border-[var(--editor-line-strong)] bg-transparent p-0"
              />
              <input
                aria-label={t("Pen {n} name", { n: i + 1 })}
                value={t(p.name)}
                onChange={(e) => setPen(p.id, { name: e.target.value })}
                className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-bg)] px-2 text-sm outline-none focus:border-[var(--editor-accent)]"
              />
              {pens.length > 1 && (
                <ActionButton
                  tone="danger"
                  title={t("Delete pen")}
                  onClick={() => onPens(pens.filter((x) => x.id !== p.id))}
                >
                  <Trash2 className="size-3.5" />
                </ActionButton>
              )}
            </div>
            <div className="grid grid-cols-[1fr_auto] items-end gap-2">
              <NumberField
                id={`pen-nd-${p.id}`}
                label={t("Nozzle to pen distance")}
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
                {p.nozzleDistance === undefined ? t("Set manually") : t("Use machine")}
              </ActionButton>
            </div>
            <div className="grid grid-cols-[1fr_auto] items-end gap-2">
              <NumberField
                id={`pen-ds-${p.id}`}
                label={t("Draw speed")}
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
                {p.drawSpeed === undefined ? t("Set manually") : t("Use machine")}
              </ActionButton>
            </div>
            <div className="grid grid-cols-[1fr_auto] items-end gap-2">
              <NumberField
                id={`pen-z-${p.id}`}
                label={t("Z down (pressure)")}
                hint={t(
                  "Negative Z is closer to the bed (down). 0 is the default. -10 is the bed surface, where the nozzle touches the bed. A smaller or more negative value presses the pen harder.",
                )}
                value={p.downZ ?? machine.penDownZ}
                step={0.05}
                digits={2}
                min={-10}
                max={20}
                suffix="mm"
                disabled={p.downZ === undefined}
                onCommit={(v) => setPen(p.id, { downZ: v })}
              />
              <ActionButton
                onClick={() =>
                  setPen(p.id, {
                    downZ: p.downZ === undefined ? machine.penDownZ : undefined,
                  })
                }
              >
                {p.downZ === undefined ? t("Set manually") : t("Use machine")}
              </ActionButton>
            </div>
            <div className="grid grid-cols-[1fr_auto] items-end gap-2">
              <NumberField
                id={`pen-tip-${p.id}`}
                label={t("Pen tip size")}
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
                {p.tipSize === undefined ? t("Set manually") : t("Default")}
              </ActionButton>
            </div>
            <div title={t("Draws everything this pen owns this many times, for a thin or nearly empty pen.")}>
              <NumberField
                id={`pen-passes-${p.id}`}
                label={t("Passes (repeat drawing)")}
                value={clampPasses(p.passes)}
                step={1}
                digits={0}
                min={1}
                max={MAX_PASSES}
                onCommit={(v) =>
                  setPen(p.id, { passes: clampPasses(v) > 1 ? clampPasses(v) : undefined })
                }
              />
            </div>
          </li>
        ))}
      </ul>
      <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
        {t(
          "Set the pen for each object in the Object tab. With more than one pen, the G-code stops at every change so you can swap the pen and press resume on the printer. Negative Z is closer to the bed (down). 0 is the default. -10 is the bed surface, where the nozzle touches the bed. A smaller Z down means more pressure.",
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
    <Section title={t("Dynamic pen up Z")}>
      <ToggleRow
        id="hop-on"
        label={t("Use different Z for near and far travel")}
        checked={h.enabled}
        onChange={(v) => patch({ enabled: v })}
      />
      {h.enabled ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              id="hop-threshold"
              label={t("Near if shorter than")}
              value={h.threshold}
              suffix="mm"
              min={0.5}
              max={200}
              step={0.5}
              onCommit={(v) => patch({ threshold: v })}
            />
            <NumberField
              id="hop-near"
              label={t("Z up (near)")}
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
              label={t("Z up (far)")}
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
              title={t("Follow the pen up Z from machine settings, or set it manually")}
            >
              {h.farZ === undefined ? t("Set manually") : t("Use machine")}
            </ActionButton>
          </div>
          {tooLow && (
            <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
              {t(
                "Near Z is too low compared to Z down ({down} mm), so it is automatically raised to {up} mm.",
                { down: maxDownZ, up: (maxDownZ + 0.3).toFixed(1) },
              )}
            </p>
          )}
          <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
            {t(
              "Travel between paths shorter than the threshold uses near Z (fast, low vibration). Longer moves use far Z. Pen changes and dry run still use full Z.",
            )}
          </p>
        </>
      ) : (
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {t(
            "Off: all travel moves use the pen up Z from machine settings ({z} mm).",
            { z: machine.penUpZ },
          )}
        </p>
      )}
    </Section>
  );
}
