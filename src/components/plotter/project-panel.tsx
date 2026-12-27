"use client";

import {
  ArrowUpDown,
  Crop,
  FileText,
  ImagePlus,
  PenTool,
  Plus,
  Trash2,
} from "lucide-react";
import { useRef, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { ActionTooltip } from "@/components/ui/tooltip";
import { useT } from "@/lib/i18n";
import {
  DEFAULT_BED_PHOTO_OPACITY,
  clampBedPhotoOpacity,
  storeBedPhoto,
} from "@/lib/plotter/bed-photo";
import { A1_MAX_SPEED } from "@/lib/plotter/defaults";
import { newId } from "@/lib/plotter/document";
import { IMAGE_FILE_ACCEPT, isSupportedRasterImage } from "@/lib/plotter/image-file";
import {
  DEFAULT_PAPER,
  PAPER_COLORS,
  PAPER_PRESETS,
  paperColor,
  paperExceedsBed,
  paperSize,
} from "@/lib/plotter/paper";
import { clampPasses, MAX_PASSES } from "@/lib/plotter/passes";
import {
  DEFAULT_TIP,
  MAX_NOZZLE_DISTANCE,
  MAX_TIP,
  MIN_TIP,
  PEN_PRESETS,
  applyPenPreset,
  machineNozzleDistance,
  machineNozzleOffsetX,
  matchPenPresetId,
  newPen,
  nozzleDistanceOf,
  nozzleOffsetXOf,
} from "@/lib/plotter/pens";
import type {
  BedPhotoSettings,
  HopSettings,
  PaperPreset,
  PaperSettings,
  Pen,
  PlotterMachineSettings,
} from "@/lib/plotter/types";
import { cn } from "@/lib/utils";
import { BedPhotoDialog } from "./bed-photo-dialog";
import {
  InspectorCard,
  InspectorGroup,
  InspectorRow,
  StudioAlert,
  StudioButton,
  StudioNumberField,
  StudioNumberInput,
  StudioRangeField,
  StudioSegButtons,
  StudioSelectField,
} from "./inspector-card";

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
  hasObjects = false,
  onClipToPaper,
}: {
  paper: PaperSettings | undefined;
  machine: PlotterMachineSettings;
  bedPhoto: BedPhotoSettings | undefined;
  onChange: (paper: PaperSettings | undefined) => void;
  onBedPhoto: (photo: BedPhotoSettings | undefined, history?: boolean) => void;
  hasObjects?: boolean;
  onClipToPaper?: () => void;
}) {
  const t = useT();
  const p = paper ?? DEFAULT_PAPER;
  const patch = (next: Partial<PaperSettings>) => onChange({ ...p, ...next });
  const size = paperSize(p);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const scrubHint = t("Drag horizontally to adjust");

  const pickPhoto = (file: File | undefined) => {
    if (!file) return;
    if (!isSupportedRasterImage(file)) {
      setPhotoError(t("Use a JPG, PNG, WebP or HEIC photo of the bed."));
      return;
    }
    setPhotoError(null);
    setPendingFile(file);
  };

  return (
    <>
      <InspectorCard
        title={t("Paper")}
        icon={<FileText className="size-3.5" />}
        meta={paper ? `${size.w} × ${size.h} mm` : t("Off")}
        info={
          paper
            ? t(
                "Paper {w} x {h} mm, centered on the bed. The dashed yellow line marks the margin boundary.",
                { w: size.w, h: size.h },
              )
            : t(
                "Turn on to show the paper area on the bed and use the Fit to paper or Fill page buttons on objects.",
              )
        }
        action={
          <Switch
            id="paper-on"
            aria-label={t("Paper")}
            checked={!!paper}
            onCheckedChange={(v) => onChange(v ? p : undefined)}
          />
        }
      >
        {paper ? (
          <>
            <InspectorGroup>
              <StudioSelectField
                id="paper-preset"
                label={t("Size")}
                value={p.preset}
                options={presetOptions.map((o) => ({ ...o, label: t(o.label) }))}
                onChange={(v) => patch({ preset: v as PaperPreset })}
              />
              {p.preset === "custom" && (
                <div className="grid grid-cols-2 gap-2">
                  <StudioNumberField
                    id="paper-w"
                    label={t("Width")}
                    prefix="W"
                    scrubTitle={scrubHint}
                    value={p.width}
                    min={10}
                    max={600}
                    step={1}
                    digits={1}
                    suffix="mm"
                    onCommit={(v) => patch({ width: v })}
                  />
                  <StudioNumberField
                    id="paper-h"
                    label={t("Height")}
                    prefix="H"
                    scrubTitle={scrubHint}
                    value={p.height}
                    min={10}
                    max={600}
                    step={1}
                    digits={1}
                    suffix="mm"
                    onCommit={(v) => patch({ height: v })}
                  />
                </div>
              )}
              <StudioSegButtons
                label={t("Orientation")}
                value={p.landscape ? "l" : "p"}
                options={[
                  { value: "p", label: t("Portrait") },
                  { value: "l", label: t("Landscape") },
                ]}
                onChange={(v) => patch({ landscape: v === "l" })}
              />
              <div className="grid grid-cols-3 gap-1.5">
                <StudioNumberField
                  id="paper-m"
                  label={t("Margin")}
                  scrubTitle={scrubHint}
                  value={p.margin}
                  min={0}
                  max={60}
                  step={1}
                  digits={0}
                  suffix="mm"
                  onCommit={(v) => patch({ margin: v })}
                />
                <StudioNumberField
                  id="paper-ox"
                  label={t("Offset X")}
                  scrubTitle={scrubHint}
                  value={p.offsetX}
                  step={1}
                  digits={0}
                  suffix="mm"
                  onCommit={(v) => patch({ offsetX: v })}
                />
                <StudioNumberField
                  id="paper-oy"
                  label={t("Offset Y")}
                  scrubTitle={scrubHint}
                  value={p.offsetY}
                  step={1}
                  digits={0}
                  suffix="mm"
                  onCommit={(v) => patch({ offsetY: v })}
                />
              </div>
              {paperExceedsBed(p, machine) && (
                <StudioAlert tone="danger">
                  {t(
                    "Paper is larger than the {w} x {h} mm bed. The drawing area is clipped to the bed, so only the part that fits can be plotted.",
                    { w: machine.bedWidth, h: machine.bedHeight },
                  )}
                </StudioAlert>
              )}
              {onClipToPaper && (
                <StudioButton
                  className="w-full"
                  disabled={!hasObjects}
                  onClick={onClipToPaper}
                >
                  <Crop className="size-3.5 text-[var(--editor-accent)]" />
                  {t("Clip to paper margin")}
                </StudioButton>
              )}
            </InspectorGroup>

            <InspectorGroup
              title={t("Paper colour")}
              right={
                <span className="font-mono text-[10.5px] tabular-nums text-[var(--editor-muted)]">
                  {paperColor(p)}
                </span>
              }
            >
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label={t("Paper colour")}
                  value={paperColor(p)}
                  onChange={(e) => patch({ color: e.target.value })}
                  className="size-7 shrink-0 cursor-pointer rounded-md border border-white/[0.14] bg-transparent p-0"
                />
                <div className="flex flex-1 flex-wrap items-center gap-1.5">
                  {PAPER_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      title={c}
                      aria-label={c}
                      onClick={() => patch({ color: c })}
                      className={cn(
                        "size-5 rounded-full border transition-transform duration-150 hover:scale-110",
                        paperColor(p).toLowerCase() === c
                          ? "border-[var(--editor-accent)] ring-2 ring-[var(--editor-accent)]/50"
                          : "border-white/[0.18]",
                      )}
                      style={{ background: c }}
                    />
                  ))}
                </div>
              </div>
            </InspectorGroup>
          </>
        ) : null}

        <InspectorGroup
          title={t("Bed photo")}
          hint={t(
            "Upload a photo of the bed, mark the four bed corners, and the preview is flattened to a top-down view.",
          )}
        >
          <input
            ref={fileRef}
            type="file"
            accept={IMAGE_FILE_ACCEPT}
            className="hidden"
            onChange={(e) => {
              pickPhoto(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <div className="flex flex-wrap gap-2">
            <StudioButton onClick={() => fileRef.current?.click()} className="flex-1">
              <ImagePlus className="size-3.5 text-[var(--editor-accent)]" />
              {bedPhoto ? t("Replace photo") : t("Upload photo")}
            </StudioButton>
            {bedPhoto && (
              <StudioButton tone="danger" onClick={() => onBedPhoto(undefined)}>
                <Trash2 className="size-3.5" />
                {t("Remove photo")}
              </StudioButton>
            )}
          </div>
          {bedPhoto && (
            <StudioRangeField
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
          {photoError && <StudioAlert tone="danger">{photoError}</StudioAlert>}
        </InspectorGroup>
      </InspectorCard>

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
    </>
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
  const scrubHint = t("Drag horizontally to adjust");
  const setPen = (id: string, patch: Partial<Pen>) =>
    onPens(pens.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  return (
    <InspectorCard
      title={t("Pen")}
      icon={<PenTool className="size-3.5" />}
      meta={`${pens.length} / 8`}
      info={t(
        "Set the pen for each object in the Object tab. With more than one pen, the G-code stops at every change so you can swap the pen and press resume on the printer. Negative Z is closer to the bed (down). 0 is the default. -10 is the bed surface, where the nozzle touches the bed. A smaller Z down means more pressure.",
      )}
      action={
        <StudioButton
          size="sm"
          onClick={() => onPens([...pens, newPen(pens)])}
          disabled={pens.length >= 8}
        >
          <Plus className="size-3.5" /> {t("Add")}
        </StudioButton>
      }
    >
      <InspectorGroup>
        <ul className="flex flex-col gap-2.5">
          {pens.map((p, i) => (
            <li
              key={p.id}
              className="space-y-2 rounded-lg border border-white/[0.07] bg-[#0a0f13]/70 p-2.5"
            >
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label={t("{name} color", { name: t(p.name) })}
                  value={p.color}
                  onChange={(e) => setPen(p.id, { color: e.target.value })}
                  className="size-7 shrink-0 cursor-pointer rounded-md border border-white/[0.14] bg-transparent p-0"
                />
                <input
                  aria-label={t("Pen {n} name", { n: i + 1 })}
                  value={t(p.name)}
                  onChange={(e) => setPen(p.id, { name: e.target.value })}
                  className="h-8 min-w-0 flex-1 rounded-lg bg-[#080c0f] px-2.5 text-[12.5px] font-medium text-[var(--editor-text)] ring-1 ring-inset ring-white/[0.08] outline-none transition-[background-color,box-shadow] duration-150 hover:ring-white/[0.16] focus:bg-[#06090c] focus:ring-[var(--editor-accent)]/75"
                />
                {pens.length > 1 && (
                  <ActionTooltip content={t("Delete pen")} side="top">
                    <StudioButton
                      tone="danger"
                      ariaLabel={t("Delete pen")}
                      onClick={() => onPens(pens.filter((x) => x.id !== p.id))}
                      className="px-2"
                    >
                      <Trash2 className="size-3.5" />
                    </StudioButton>
                  </ActionTooltip>
                )}
              </div>

              <StudioSelectField
                id={`pen-preset-${p.id}`}
                label={t("Pen preset")}
                hint={t(
                  "Applies community-tested tip width, draw speed, and pass count for popular plotter pens.",
                )}
                value={matchPenPresetId(p)}
                options={[
                  { value: "", label: t("Custom pen settings") },
                  ...PEN_PRESETS.map((pr) => ({
                    value: pr.id,
                    label: `${pr.label} · ${pr.drawSpeed} mm/s${pr.passes > 1 ? ` · ×${pr.passes}` : ""}`,
                  })),
                ]}
                onChange={(presetId) => {
                  if (!presetId) return;
                  const updated = applyPenPreset(p, presetId);
                  setPen(p.id, {
                    name: updated.name,
                    tipSize: updated.tipSize,
                    drawSpeed: updated.drawSpeed,
                    passes: updated.passes,
                  });
                }}
              />

              {(() => {
                const hasManualOffset =
                  p.nozzleDistance !== undefined || p.nozzleOffsetX !== undefined;
                return (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-muted-foreground">
                        {t("Nozzle to pen offset")}
                      </span>
                      <StudioButton
                        size="sm"
                        className="h-6 px-2 text-[11px]"
                        onClick={() =>
                          setPen(p.id, {
                            nozzleOffsetX: hasManualOffset
                              ? undefined
                              : machineNozzleOffsetX(machine),
                            nozzleDistance: hasManualOffset
                              ? undefined
                              : machineNozzleDistance(machine),
                          })
                        }
                      >
                        {hasManualOffset ? t("Use machine") : t("Set manually")}
                      </StudioButton>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <StudioNumberInput
                        id={`pen-nx-${p.id}`}
                        ariaLabel={t("X offset")}
                        prefix="X"
                        scrubTitle={scrubHint}
                        value={nozzleOffsetXOf(p, machine)}
                        step={1}
                        digits={1}
                        min={-MAX_NOZZLE_DISTANCE}
                        max={MAX_NOZZLE_DISTANCE}
                        suffix="mm"
                        disabled={!hasManualOffset}
                        onCommit={(v) => setPen(p.id, { nozzleOffsetX: v })}
                      />
                      <StudioNumberInput
                        id={`pen-nd-${p.id}`}
                        ariaLabel={t("Y offset")}
                        prefix="Y"
                        scrubTitle={scrubHint}
                        value={nozzleDistanceOf(p, machine)}
                        step={1}
                        digits={1}
                        min={-MAX_NOZZLE_DISTANCE}
                        max={MAX_NOZZLE_DISTANCE}
                        suffix="mm"
                        disabled={!hasManualOffset}
                        onCommit={(v) => setPen(p.id, { nozzleDistance: v })}
                      />
                    </div>
                  </div>
                );
              })()}

              <div className="grid grid-cols-[1fr_auto] items-end gap-1.5">
                <StudioNumberField
                  id={`pen-ds-${p.id}`}
                  label={t("Draw speed")}
                  scrubTitle={scrubHint}
                  value={p.drawSpeed ?? machine.drawSpeed}
                  step={10}
                  digits={0}
                  min={10}
                  max={A1_MAX_SPEED.xy}
                  suffix="mm/s"
                  disabled={p.drawSpeed === undefined}
                  onCommit={(v) => setPen(p.id, { drawSpeed: v })}
                />
                <StudioButton
                  size="sm"
                  className="h-8"
                  onClick={() =>
                    setPen(p.id, {
                      drawSpeed: p.drawSpeed === undefined ? machine.drawSpeed : undefined,
                    })
                  }
                >
                  {p.drawSpeed === undefined ? t("Set manually") : t("Use machine")}
                </StudioButton>
              </div>

              <div className="grid grid-cols-[1fr_auto] items-end gap-1.5">
                <StudioNumberField
                  id={`pen-z-${p.id}`}
                  label={t("Z down (pressure)")}
                  hint={t(
                    "Negative Z is closer to the bed (down). 0 is the default. -10 is the bed surface, where the nozzle touches the bed. A smaller or more negative value presses the pen harder.",
                  )}
                  scrubTitle={scrubHint}
                  value={p.downZ ?? machine.penDownZ}
                  step={0.05}
                  digits={2}
                  min={-10}
                  max={20}
                  suffix="mm"
                  disabled={p.downZ === undefined}
                  onCommit={(v) => setPen(p.id, { downZ: v })}
                />
                <StudioButton
                  size="sm"
                  className="h-8"
                  onClick={() =>
                    setPen(p.id, {
                      downZ: p.downZ === undefined ? machine.penDownZ : undefined,
                    })
                  }
                >
                  {p.downZ === undefined ? t("Set manually") : t("Use machine")}
                </StudioButton>
              </div>

              <div className="grid grid-cols-[1fr_auto] items-end gap-1.5">
                <StudioNumberField
                  id={`pen-tip-${p.id}`}
                  label={t("Pen tip size")}
                  scrubTitle={scrubHint}
                  value={p.tipSize ?? DEFAULT_TIP}
                  step={0.05}
                  digits={2}
                  min={MIN_TIP}
                  max={MAX_TIP}
                  suffix="mm"
                  disabled={p.tipSize === undefined}
                  onCommit={(v) => setPen(p.id, { tipSize: v })}
                />
                <StudioButton
                  size="sm"
                  className="h-8"
                  onClick={() =>
                    setPen(p.id, {
                      tipSize: p.tipSize === undefined ? DEFAULT_TIP : undefined,
                    })
                  }
                >
                  {p.tipSize === undefined ? t("Set manually") : t("Default")}
                </StudioButton>
              </div>

              <InspectorRow
                htmlFor={`pen-passes-${p.id}`}
                label={t("Passes (repeat drawing)")}
                hint={t(
                  "Draws everything this pen owns this many times, for a thin or nearly empty pen.",
                )}
                controlClassName="w-[92px]"
              >
                <StudioNumberInput
                  id={`pen-passes-${p.id}`}
                  prefix="×"
                  scrubTitle={scrubHint}
                  value={clampPasses(p.passes)}
                  step={1}
                  digits={0}
                  min={1}
                  max={MAX_PASSES}
                  onCommit={(v) =>
                    setPen(p.id, { passes: clampPasses(v) > 1 ? clampPasses(v) : undefined })
                  }
                />
              </InspectorRow>
            </li>
          ))}
        </ul>
      </InspectorGroup>
    </InspectorCard>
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
  const scrubHint = t("Drag horizontally to adjust");

  return (
    <InspectorCard
      title={t("Dynamic pen up Z")}
      icon={<ArrowUpDown className="size-3.5" />}
      meta={h.enabled ? `${h.nearZ} / ${farZ} mm` : `${machine.penUpZ} mm`}
      info={
        h.enabled
          ? t(
              "Travel between paths shorter than the threshold uses near Z (fast, low vibration). Longer moves use far Z. Pen changes and dry run still use full Z.",
            )
          : t("Off: all travel moves use the pen up Z from machine settings ({z} mm).", {
              z: machine.penUpZ,
            })
      }
      action={
        <Switch
          id="hop-on"
          aria-label={t("Use different Z for near and far travel")}
          checked={h.enabled}
          onCheckedChange={(v) => patch({ enabled: v })}
        />
      }
    >
      {h.enabled ? (
        <InspectorGroup>
          <div className="grid grid-cols-2 gap-2">
            <StudioNumberField
              id="hop-threshold"
              label={t("Near if shorter than")}
              scrubTitle={scrubHint}
              value={h.threshold}
              suffix="mm"
              min={0.5}
              max={200}
              step={0.5}
              onCommit={(v) => patch({ threshold: v })}
            />
            <StudioNumberField
              id="hop-near"
              label={t("Z up (near)")}
              scrubTitle={scrubHint}
              value={h.nearZ}
              suffix="mm"
              min={0.2}
              max={30}
              onCommit={(v) => patch({ nearZ: v })}
            />
          </div>
          <div className="grid grid-cols-[1fr_auto] items-end gap-1.5">
            <StudioNumberField
              id="hop-far"
              label={t("Z up (far)")}
              scrubTitle={scrubHint}
              value={farZ}
              suffix="mm"
              min={0.5}
              max={30}
              disabled={h.farZ === undefined}
              onCommit={(v) => patch({ farZ: v })}
            />
            <ActionTooltip
              content={t("Follow the pen up Z from machine settings, or set it manually")}
            >
              <StudioButton
                size="sm"
                className="h-8"
                onClick={() =>
                  patch({ farZ: h.farZ === undefined ? machine.penUpZ : undefined })
                }
              >
                {h.farZ === undefined ? t("Set manually") : t("Use machine")}
              </StudioButton>
            </ActionTooltip>
          </div>
          {tooLow && (
            <StudioAlert tone="warn">
              {t(
                "Near Z is too low compared to Z down ({down} mm), so it is automatically raised to {up} mm.",
                { down: maxDownZ, up: (maxDownZ + 0.3).toFixed(1) },
              )}
            </StudioAlert>
          )}
        </InspectorGroup>
      ) : null}
    </InspectorCard>
  );
}
