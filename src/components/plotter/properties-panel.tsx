"use client";

import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceBetween,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceBetween,
  Compass,
  Copy,
  FlipHorizontal2,
  FlipVertical2,
  Heart,
  Layers2,
  Maximize2,
  Move,
  Shapes,
  Shuffle,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import { ActionTooltip } from "@/components/ui/tooltip";
import { useT } from "@/lib/i18n";
import { GITHUB_URL, MAKERWORLD_APP_URL, MAKERWORLD_URL } from "@/lib/links";
import { toolById } from "@/lib/plotter/generators/registry";
import { shuffleToolValues, type ParamValues } from "@/lib/plotter/generators/types";
import { clampPasses, MAX_PASSES } from "@/lib/plotter/passes";
import { SHAPE_LABELS } from "@/lib/plotter/shapes";
import { isAreaText, isLineText } from "@/lib/plotter/text-box";
import { mergeTraceSettings } from "@/lib/plotter/trace";
import { boxBounds, orientedBox, rawSize } from "@/lib/plotter/transform";
import type {
  ObjectRole,
  ObjectTransform,
  PlotObject,
  ShapeSource,
  TextSource,
  TraceSettings,
} from "@/lib/plotter/types";
import { GithubIcon, KofiIcon, MakerWorldIcon } from "./brand-icons";
import {
  InspectorCard,
  InspectorGroup,
  InspectorRow,
  StudioButton,
  StudioNumberField,
  StudioNumberInput,
  StudioRangeField,
  StudioToggleRow,
} from "./inspector-card";
import { ParamForm } from "./param-form";
import { TextControls } from "./properties/text-controls";
import { TraceControls } from "./properties/trace-controls";

export type AlignMode =
  | "left"
  | "centerH"
  | "right"
  | "top"
  | "centerV"
  | "bottom"
  | "distH"
  | "distV";

type Props = {
  selected: PlotObject[];
  lockRatio: boolean;
  onLockRatio: (v: boolean) => void;
  onTransform: (id: string, patch: Partial<ObjectTransform>) => void;
  onMoveGroupCenter?: (ids: string[], target: { x?: number; y?: number }) => void;
  onScaleGroup?: (ids: string[], fx: number, fy: number) => void;
  onUpdateText: (id: string, patch: Partial<TextSource>) => void;
  guides: Array<{ id: string; name: string }>;
  onUpdateShape: (id: string, patch: Partial<ShapeSource>) => void;
  onUpdateGenerator?: (id: string, patch: { params?: ParamValues; size?: number }) => void;
  onConvertGenerator?: (id: string) => void;
  generatingIds?: string[];
  onRetrace: (
    id: string,
    settings: TraceSettings,
    mode?: "step" | "live" | "commit",
  ) => void;
  onTraceBackdrop: (
    id: string,
    patch: { showImage?: boolean; imageOpacity?: number; hideTrace?: boolean },
  ) => void;
  onSplitTraceLayers?: (id: string) => void;
  tracingIds: string[];
  onCenter: (ids: string[]) => void;
  onAlign?: (ids: string[], mode: AlignMode) => void;
  onFit: (ids: string[]) => void;
  onDuplicate: (ids: string[]) => void;
  onRemove: (ids: string[]) => void;
  onPasses: (ids: string[], passes: number) => void;
  onRole?: (ids: string[], role: ObjectRole) => void;
};

/** How many times the selected objects are drawn. Multiplies the pen and project repeats. */
function PassesRow({
  selected,
  onPasses,
}: {
  selected: PlotObject[];
  onPasses: (ids: string[], passes: number) => void;
}) {
  const t = useT();
  const values = new Set(selected.map((o) => clampPasses(o.passes)));
  return (
    <InspectorRow
      htmlFor="p-passes"
      label={t("Passes (repeat drawing)")}
      hint={t(
        "Draws the object this many times, for a bolder line. Multiplied by the pen and project repeats.",
      )}
      controlClassName="w-[96px]"
    >
      <StudioNumberInput
        id="p-passes"
        prefix="×"
        scrubTitle={t("Drag horizontally to adjust")}
        value={values.size === 1 ? [...values][0] : 1}
        step={1}
        digits={0}
        min={1}
        max={MAX_PASSES}
        onCommit={(v) => onPasses(selected.map((o) => o.id), clampPasses(v))}
      />
    </InspectorRow>
  );
}

function ShortcutRow({ keys, desc }: { keys: string; desc: string }) {
  return (
    <div className="flex items-center justify-between gap-2 text-[11px]">
      <span className="truncate text-[var(--editor-muted)]">{desc}</span>
      <kbd className="shrink-0 rounded bg-[#080c0f] px-1.5 py-0.5 font-mono text-[10px] text-[var(--editor-text)]/85 ring-1 ring-inset ring-white/[0.08]">
        {keys}
      </kbd>
    </div>
  );
}

export function PropertiesPanel({
  selected,
  lockRatio,
  onLockRatio,
  onTransform,
  onMoveGroupCenter,
  onScaleGroup,
  onUpdateText,
  guides,
  onUpdateShape,
  onUpdateGenerator,
  onConvertGenerator,
  generatingIds = [],
  onRetrace,
  onTraceBackdrop,
  onSplitTraceLayers,
  tracingIds,
  onCenter,
  onAlign,
  onFit,
  onDuplicate,
  onRemove,
  onPasses,
  onRole,
}: Props) {
  const t = useT();
  const scrubHint = t("Drag horizontally to adjust");

  if (selected.length === 0) {
    return (
      <InspectorCard
        title={t("Project")}
        icon={<Compass className="size-3.5" />}
        info={t(
          "Select an object on the canvas or in the layers list to set its position, size and rotation. Drag on empty space to select multiple objects, use the mouse wheel to zoom, and Space + drag to pan the canvas.",
        )}
      >
        <InspectorGroup className="space-y-1.5">
          <a
            href={MAKERWORLD_APP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2.5 rounded-lg border border-white/[0.08] bg-[#0a0f13]/75 px-2.5 py-2 transition-colors duration-150 hover:border-[#00AE42]/70 hover:bg-[#00AE42]/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00AE42]/70"
          >
            <MakerWorldIcon className="size-6 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-semibold text-[var(--editor-text)]">
                {t("Give a Boost and like on MakerWorld")}
              </span>
              <span className="block text-[11px] leading-snug text-[var(--editor-muted)]">
                {t("Support A1 Plotter Studio")}
              </span>
            </span>
            <Heart
              className="size-3.5 shrink-0 text-[#00AE42]"
              aria-hidden="true"
            />
          </a>
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2.5 rounded-lg border border-white/[0.08] bg-[#0a0f13]/75 px-2.5 py-2 transition-colors duration-150 hover:border-amber-400/50 hover:bg-amber-400/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
          >
            <span className="grid size-6 shrink-0 place-items-center rounded-md bg-white/[0.08] text-[var(--editor-text)]">
              <GithubIcon className="size-3.5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-semibold text-[var(--editor-text)]">
                {t("Give a star on GitHub")}
              </span>
              <span className="block text-[11px] leading-snug text-[var(--editor-muted)]">
                {t("Star the open-source repository")}
              </span>
            </span>
            <Star
              className="size-3.5 shrink-0 text-amber-400"
              aria-hidden="true"
            />
          </a>
          <a
            href="https://ko-fi.com/r45id"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2.5 rounded-lg border border-white/[0.08] bg-[#0a0f13]/75 px-2.5 py-2 transition-colors duration-150 hover:border-[#FF5E5B]/50 hover:bg-[#FF5E5B]/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5E5B]/60"
          >
            <span className="grid size-6 shrink-0 place-items-center rounded-md bg-white/[0.08] text-[var(--editor-text)]">
              <KofiIcon className="size-3.5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-semibold text-[var(--editor-text)]">
                {t("Support on Ko-fi")}
              </span>
              <span className="block text-[11px] leading-snug text-[var(--editor-muted)]">
                {t("Support A1 Plotter Studio")}
              </span>
            </span>
            <Heart
              className="size-3.5 shrink-0 text-[#FF5E5B]"
              aria-hidden="true"
            />
          </a>
        </InspectorGroup>

        <InspectorGroup>
          <a
            href={MAKERWORLD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 rounded-lg border border-white/[0.08] bg-[#0a0f13]/75 p-2.5 transition-colors duration-150 hover:border-[#00AE42]/70 hover:bg-[#00AE42]/[0.06]"
          >
            <MakerWorldIcon className="size-8 shrink-0" />
            <span className="min-w-0">
              <span className="block text-xs font-semibold text-[var(--editor-text)]">
                {t("Pen holder on MakerWorld")}
              </span>
              <span className="block text-[11px] leading-snug text-[var(--editor-muted)]">
                {t("The pen holder used with this app. Other A1 pen holders work too.")}
              </span>
              <span className="mt-0.5 block text-[11px] font-medium text-[#00AE42]">
                {t("By {author} on MakerWorld", { author: "@TeQiller" })}
              </span>
            </span>
          </a>
        </InspectorGroup>

        <InspectorGroup className="space-y-1.5">
          <ShortcutRow keys="V / H" desc={t("Select / pan canvas")} />
          <ShortcutRow keys="T / P / S" desc={t("Text / freehand pen / shape")} />
          <ShortcutRow keys="L / M" desc={t("Polyline / measure distance")} />
          <ShortcutRow keys="Ctrl+Z / ⇧Z" desc={t("Undo / redo")} />
          <ShortcutRow keys="Ctrl+D" desc={t("Duplicate")} />
          <ShortcutRow keys={t("Arrows")} desc={t("Nudge 0.1 mm (Shift 1 mm)")} />
          <ShortcutRow keys={t("Alt (while dragging)")} desc={t("Disable snapping")} />
        </InspectorGroup>
      </InspectorCard>
    );
  }

  if (selected.length > 1) {
    const ids = selected.map((o) => o.id);
    const unlocked = selected.filter((o) => !o.locked);
    const groupItems = unlocked.length ? unlocked : selected;
    const allLocked = unlocked.length === 0;
    const allCut = selected.every((o) => o.role === "cut");

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const o of groupItems) {
      const b = boxBounds(orientedBox(o));
      minX = Math.min(minX, b.minX);
      minY = Math.min(minY, b.minY);
      maxX = Math.max(maxX, b.maxX);
      maxY = Math.max(maxY, b.maxY);
    }
    const groupW = Number.isFinite(maxX - minX) ? maxX - minX : 0;
    const groupH = Number.isFinite(maxY - minY) ? maxY - minY : 0;
    const groupCx = Number.isFinite(minX + maxX) ? (minX + maxX) / 2 : 0;
    const groupCy = Number.isFinite(minY + maxY) ? (minY + maxY) / 2 : 0;
    const avgScale =
      groupItems.reduce((sum, o) => sum + (o.transform.scaleX + o.transform.scaleY) / 2, 0) /
      groupItems.length;

    const setGroupWidth = (w: number) => {
      if (!onScaleGroup || allLocked || groupW <= 1e-9 || w <= 0) return;
      const fx = w / groupW;
      onScaleGroup(ids, fx, lockRatio ? fx : 1);
    };
    const setGroupHeight = (h: number) => {
      if (!onScaleGroup || allLocked || groupH <= 1e-9 || h <= 0) return;
      const fy = h / groupH;
      onScaleGroup(ids, lockRatio ? fy : 1, fy);
    };

    return (
      <InspectorCard
        title={t("{n} objects selected", { n: selected.length })}
        icon={<Layers2 className="size-3.5" />}
        meta={`${groupW.toFixed(1)} × ${groupH.toFixed(1)} mm`}
        info={t(
          "Drag the handles on the canvas or enter dimensions below to move and scale all selected objects together.",
        )}
        action={
          allLocked ? (
            <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--editor-muted)]">
              {t("Locked")}
            </span>
          ) : undefined
        }
      >
        <InspectorGroup>
          <div className="grid grid-cols-2 gap-2">
            <StudioNumberField
              id="p-multi-x"
              label={t("X center")}
              prefix="X"
              scrubTitle={scrubHint}
              value={groupCx}
              suffix="mm"
              disabled={allLocked || !onMoveGroupCenter}
              onCommit={(v) => onMoveGroupCenter?.(ids, { x: v })}
            />
            <StudioNumberField
              id="p-multi-y"
              label={t("Y center")}
              prefix="Y"
              scrubTitle={scrubHint}
              value={groupCy}
              suffix="mm"
              disabled={allLocked || !onMoveGroupCenter}
              onCommit={(v) => onMoveGroupCenter?.(ids, { y: v })}
            />
            <StudioNumberField
              id="p-multi-w"
              label={t("Width")}
              prefix="W"
              scrubTitle={scrubHint}
              value={groupW}
              suffix="mm"
              min={0.1}
              disabled={allLocked || !onScaleGroup || groupW <= 1e-9}
              onCommit={setGroupWidth}
            />
            <StudioNumberField
              id="p-multi-h"
              label={t("Height")}
              prefix="H"
              scrubTitle={scrubHint}
              value={groupH}
              suffix="mm"
              min={0.1}
              disabled={allLocked || !onScaleGroup || groupH <= 1e-9}
              onCommit={setGroupHeight}
            />
          </div>
        </InspectorGroup>

        <InspectorGroup>
          <StudioToggleRow
            id="p-multi-lock"
            label={t("Lock aspect ratio")}
            checked={lockRatio}
            onChange={onLockRatio}
          />
          <StudioRangeField
            id="p-multi-scale"
            label={t("Scale")}
            value={Math.min(400, Math.max(5, avgScale))}
            min={5}
            max={400}
            step={0.5}
            format={(v) => `${v.toFixed(1)}%`}
            onCommit={(v) => {
              if (!onScaleGroup || allLocked || avgScale <= 1e-9) return;
              const f = v / avgScale;
              onScaleGroup(ids, f, f);
            }}
          />
        </InspectorGroup>

        {onAlign && (
          <InspectorGroup>
            <div className="space-y-1.5">
              <span className="block text-[11px] font-medium text-[var(--editor-muted)]">
                {t("Align & distribute")}
              </span>
              <div className="grid grid-cols-6 gap-1">
                <ActionTooltip content={t("Align left")} side="top">
                  <StudioButton ariaLabel={t("Align left")} className="px-0" onClick={() => onAlign(ids, "left")}>
                    <AlignStartVertical className="size-3.5" />
                  </StudioButton>
                </ActionTooltip>
                <ActionTooltip content={t("Align center horizontally")} side="top">
                  <StudioButton ariaLabel={t("Align center horizontally")} className="px-0" onClick={() => onAlign(ids, "centerH")}>
                    <AlignCenterVertical className="size-3.5" />
                  </StudioButton>
                </ActionTooltip>
                <ActionTooltip content={t("Align right")} side="top">
                  <StudioButton ariaLabel={t("Align right")} className="px-0" onClick={() => onAlign(ids, "right")}>
                    <AlignEndVertical className="size-3.5" />
                  </StudioButton>
                </ActionTooltip>
                <ActionTooltip content={t("Align top")} side="top">
                  <StudioButton ariaLabel={t("Align top")} className="px-0" onClick={() => onAlign(ids, "top")}>
                    <AlignStartHorizontal className="size-3.5" />
                  </StudioButton>
                </ActionTooltip>
                <ActionTooltip content={t("Align center vertically")} side="top">
                  <StudioButton ariaLabel={t("Align center vertically")} className="px-0" onClick={() => onAlign(ids, "centerV")}>
                    <AlignCenterHorizontal className="size-3.5" />
                  </StudioButton>
                </ActionTooltip>
                <ActionTooltip content={t("Align bottom")} side="top">
                  <StudioButton ariaLabel={t("Align bottom")} className="px-0" onClick={() => onAlign(ids, "bottom")}>
                    <AlignEndHorizontal className="size-3.5" />
                  </StudioButton>
                </ActionTooltip>
              </div>
              {selected.length >= 3 && (
                <div className="grid grid-cols-2 gap-1.5">
                  <StudioButton onClick={() => onAlign(ids, "distH")}>
                    <AlignHorizontalSpaceBetween className="size-3.5" /> {t("Distribute H")}
                  </StudioButton>
                  <StudioButton onClick={() => onAlign(ids, "distV")}>
                    <AlignVerticalSpaceBetween className="size-3.5" /> {t("Distribute V")}
                  </StudioButton>
                </div>
              )}
            </div>
          </InspectorGroup>
        )}
        <InspectorGroup>
          <PassesRow selected={selected} onPasses={onPasses} />
          {onRole && (
            <StudioToggleRow
              id="p-multi-cut"
              label={t("Cut layer")}
              hint={t("Export these objects as a separate cut job in the Output tab.")}
              checked={allCut}
              onChange={(v) => onRole(ids, v ? "cut" : "draw")}
            />
          )}
        </InspectorGroup>
        <InspectorGroup>
          <div className="grid grid-cols-2 gap-1.5">
            <StudioButton onClick={() => onCenter(ids)} disabled={allLocked}>
              <AlignCenter className="size-3.5" /> {t("Center on bed")}
            </StudioButton>
            <StudioButton onClick={() => onFit(ids)} disabled={allLocked}>
              <Maximize2 className="size-3.5" /> {t("Fit to bed")}
            </StudioButton>
            <StudioButton onClick={() => onDuplicate(ids)}>
              <Copy className="size-3.5" /> {t("Duplicate")}
            </StudioButton>
            <StudioButton tone="danger" onClick={() => onRemove(ids)}>
              <Trash2 className="size-3.5" /> {t("Delete")}
            </StudioButton>
          </div>
        </InspectorGroup>
      </InspectorCard>
    );
  }

  const obj = selected[0];
  const tf = obj.transform;
  const raw = rawSize(obj.rawPaths);
  const width = (raw.width * tf.scaleX) / 100;
  const height = (raw.height * tf.scaleY) / 100;
  const set = (patch: Partial<ObjectTransform>) => onTransform(obj.id, patch);

  const textSrc = obj.source.type === "text" ? obj.source : null;
  const lineText = !!textSrc && isLineText(textSrc);
  const areaText = !!textSrc && isAreaText(textSrc);
  const textScaled =
    lineText && (Math.abs(tf.scaleX - 100) > 0.5 || Math.abs(tf.scaleY - 100) > 0.5);
  const sizeFromText = lineText && !textScaled;
  const textFixedHeight = areaText && textSrc?.boxHeight !== undefined;

  const setWidth = (w: number) => {
    if (sizeFromText && textSrc) {
      if (areaText) onUpdateText(obj.id, { boxWidth: Math.max(2, w) });
      return;
    }
    if (raw.width <= 1e-9 || w <= 0) return;
    const sx = (w / raw.width) * 100;
    if (lockRatio) set({ scaleX: sx, scaleY: tf.scaleY * (sx / tf.scaleX) });
    else set({ scaleX: sx });
  };
  const setHeight = (h: number) => {
    if (sizeFromText && textSrc) {
      if (textFixedHeight) onUpdateText(obj.id, { boxHeight: Math.max(2, h) });
      return;
    }
    if (raw.height <= 1e-9 || h <= 0) return;
    const sy = (h / raw.height) * 100;
    if (lockRatio) set({ scaleY: sy, scaleX: tf.scaleX * (sy / tf.scaleY) });
    else set({ scaleY: sy });
  };

  const fileNote =
    obj.source.type === "svg" || obj.source.type === "stl"
      ? t(
          "Original file size {w} x {h} mm. Flip vertical is on by default because the SVG/STL Y axis is inverted relative to the bed.",
          { w: raw.width.toFixed(1), h: raw.height.toFixed(1) },
        )
      : sizeFromText
        ? areaText
          ? t(
              "Area text: drag the handles to resize the box. Letters keep their size and lines re-wrap.",
            )
          : t(
              "Point text: drag the handles to change the letter size. Switch to Area text to wrap lines to the width automatically.",
            )
        : undefined;

  return (
    <>
      <InspectorCard
        title={obj.name}
        icon={<Move className="size-3.5" />}
        meta={`${width.toFixed(1)} × ${height.toFixed(1)} mm`}
        info={fileNote}
        action={
          obj.locked ? (
            <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--editor-muted)]">
              {t("Locked")}
            </span>
          ) : undefined
        }
      >
        <InspectorGroup>
          <div className="grid grid-cols-2 gap-2">
            <StudioNumberField
              id="p-x"
              label={t("X center")}
              prefix="X"
              scrubTitle={scrubHint}
              value={tf.x}
              suffix="mm"
              onCommit={(v) => set({ x: v })}
            />
            <StudioNumberField
              id="p-y"
              label={t("Y center")}
              prefix="Y"
              scrubTitle={scrubHint}
              value={tf.y}
              suffix="mm"
              onCommit={(v) => set({ y: v })}
            />
            <StudioNumberField
              id="p-w"
              label={areaText ? t("Box width") : t("Width")}
              prefix="W"
              scrubTitle={scrubHint}
              value={width}
              suffix="mm"
              min={0.1}
              onCommit={setWidth}
              disabled={raw.width <= 1e-9 || (sizeFromText && !areaText)}
            />
            <StudioNumberField
              id="p-h"
              label={areaText ? t("Box height") : t("Height")}
              prefix="H"
              scrubTitle={scrubHint}
              value={height}
              suffix="mm"
              min={0.1}
              onCommit={setHeight}
              disabled={raw.height <= 1e-9 || (sizeFromText && !textFixedHeight)}
            />
          </div>
        </InspectorGroup>

        <InspectorGroup>
          <PassesRow selected={selected} onPasses={onPasses} />
          {onRole && (
            <StudioToggleRow
              id="p-cut-role"
              label={t("Cut layer")}
              hint={t("Marks this object as a dashed cut line with its own export in the Output tab.")}
              checked={obj.role === "cut"}
              onChange={(v) => onRole([obj.id], v ? "cut" : "draw")}
            />
          )}
          {!sizeFromText && (
            <>
              <StudioToggleRow
                id="p-lock"
                label={t("Lock aspect ratio")}
                checked={lockRatio}
                onChange={onLockRatio}
              />
              <StudioRangeField
                id="p-scale"
                label={t("Scale")}
                value={Math.min(400, Math.max(5, (tf.scaleX + tf.scaleY) / 2))}
                min={5}
                max={400}
                step={0.5}
                format={(v) => `${v.toFixed(1)}%`}
                onCommit={(v) => {
                  const f = v / ((tf.scaleX + tf.scaleY) / 2);
                  set({ scaleX: tf.scaleX * f, scaleY: tf.scaleY * f });
                }}
              />
            </>
          )}
          <div className="grid grid-cols-[1fr_auto] items-end gap-2">
            <StudioRangeField
              id="p-rot"
              label={t("Rotation")}
              value={tf.rotationDeg}
              min={-180}
              max={180}
              step={1}
              format={(v) => `${v.toFixed(0)}°`}
              onCommit={(v) => set({ rotationDeg: v })}
            />
            <div className="flex gap-1">
              <ActionTooltip content={t("Flip horizontal")} side="top">
                <StudioButton
                  ariaLabel={t("Flip horizontal")}
                  active={tf.flipX}
                  onClick={() => set({ flipX: !tf.flipX })}
                  className="px-2"
                >
                  <FlipHorizontal2 className="size-3.5" />
                </StudioButton>
              </ActionTooltip>
              <ActionTooltip content={t("Flip vertical")} side="top">
                <StudioButton
                  ariaLabel={t("Flip vertical")}
                  active={tf.flipY}
                  onClick={() => set({ flipY: !tf.flipY })}
                  className="px-2"
                >
                  <FlipVertical2 className="size-3.5" />
                </StudioButton>
              </ActionTooltip>
            </div>
          </div>
        </InspectorGroup>

        <InspectorGroup>
          <div className="grid grid-cols-2 gap-1.5">
            <StudioButton onClick={() => onCenter([obj.id])}>
              <AlignCenter className="size-3.5" /> {t("Center on bed")}
            </StudioButton>
            <StudioButton onClick={() => onFit([obj.id])}>
              <Maximize2 className="size-3.5" /> {t("Fit to bed")}
            </StudioButton>
            <StudioButton onClick={() => onDuplicate([obj.id])}>
              <Copy className="size-3.5" /> {t("Duplicate")}
            </StudioButton>
            <StudioButton tone="danger" onClick={() => onRemove([obj.id])}>
              <Trash2 className="size-3.5" /> {t("Delete")}
            </StudioButton>
          </div>
        </InspectorGroup>
      </InspectorCard>

      {obj.source.type === "text" && (
        <TextControls
          source={obj.source}
          inkWidth={width}
          guides={guides.filter((g) => g.id !== obj.id)}
          onChange={(patch) => onUpdateText(obj.id, patch)}
        />
      )}

      {obj.source.type === "shape" &&
        obj.source.shape !== "rect" &&
        obj.source.shape !== "ellipse" &&
        obj.source.shape !== "line" && (
          <InspectorCard
            title={t("Shape: {name}", { name: t(SHAPE_LABELS[obj.source.shape]) })}
            icon={<Shapes className="size-3.5" />}
          >
            <InspectorGroup>
              <InspectorRow
                htmlFor="p-count"
                label={
                  obj.source.shape === "polygon"
                    ? t("Number of sides")
                    : obj.source.shape === "star"
                      ? t("Number of points")
                      : t("Number of turns")
                }
                controlClassName="w-[104px]"
              >
                <StudioNumberInput
                  id="p-count"
                  prefix="#"
                  scrubTitle={scrubHint}
                  value={obj.source.count}
                  step={1}
                  digits={0}
                  min={obj.source.shape === "spiral" ? 1 : 3}
                  max={obj.source.shape === "spiral" ? 20 : 24}
                  onCommit={(v) => onUpdateShape(obj.id, { count: Math.round(v) })}
                />
              </InspectorRow>
            </InspectorGroup>
          </InspectorCard>
        )}

      {obj.source.type === "trace" && (
        <TraceControls
          key={obj.id}
          imageId={obj.source.imageId}
          settings={mergeTraceSettings(obj.source.settings)}
          pathCount={obj.rawPaths.length}
          showImage={obj.source.showImage !== false}
          imageOpacity={obj.source.imageOpacity}
          hideTrace={obj.source.hideTrace === true}
          busy={tracingIds.includes(obj.id)}
          onChange={(s, mode) => onRetrace(obj.id, s, mode)}
          onBackdrop={(patch) => onTraceBackdrop(obj.id, patch)}
          onSplitLayers={
            onSplitTraceLayers ? () => onSplitTraceLayers(obj.id) : undefined
          }
        />
      )}

      {obj.source.type === "generator" &&
        onUpdateGenerator &&
        (() => {
          const genSource = obj.source;
          const genTool = toolById(genSource.toolId);
          if (!genTool) return null;
          const busy = generatingIds.includes(obj.id);
          return (
            <InspectorCard
              key={obj.id}
              title={t("Live controls: {name}", { name: t(genTool.label) })}
              icon={<Sparkles className="size-3.5" />}
              meta={busy ? t("Updating...") : undefined}
              info={genTool.description ? t(genTool.description) : undefined}
              action={
                genTool.shuffleKeys?.length ||
                genTool.params.some((p) => p.type === "seed") ? (
                  <ActionTooltip content={t("Shuffle parameters")} side="top">
                    <button
                      type="button"
                      aria-label={t("Shuffle parameters")}
                      onClick={() =>
                        onUpdateGenerator(obj.id, {
                          params: shuffleToolValues(genTool, genSource.params),
                        })
                      }
                      className="flex size-6 items-center justify-center rounded-md text-[var(--editor-muted)] transition-colors hover:bg-white/[0.08] hover:text-[var(--editor-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]/70"
                    >
                      <Shuffle className="size-3.5" />
                    </button>
                  </ActionTooltip>
                ) : undefined
              }
              footer={
                onConvertGenerator ? (
                  <StudioButton
                    className="w-full"
                    onClick={() => onConvertGenerator(obj.id)}
                  >
                    {t("Convert to editable paths")}
                  </StudioButton>
                ) : undefined
              }
            >
              <InspectorGroup>
                {genTool.presets && genTool.presets.length > 0 && (
                  <div className="space-y-1">
                    <span className="block text-[11px] font-medium text-[var(--editor-muted)]">
                      {t("Quick presets")}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {genTool.presets.map((pr) => (
                        <button
                          key={pr.id}
                          type="button"
                          onClick={() =>
                            onUpdateGenerator(obj.id, {
                              params: { ...genSource.params, ...pr.values },
                            })
                          }
                          className="rounded-md border border-white/[0.08] bg-[#0a0f13] px-2 py-1 text-[11px] font-medium text-[var(--editor-text)] transition-colors hover:border-[var(--editor-accent)]/50 hover:bg-[var(--editor-accent)]/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]/70"
                        >
                          {t(pr.label)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {genTool.autoScale !== false && (
                  <StudioNumberField
                    id={`live-gen-size-${obj.id}`}
                    label={t("Size")}
                    value={genSource.size}
                    suffix="mm"
                    min={10}
                    max={250}
                    step={5}
                    digits={0}
                    scrubTitle={scrubHint}
                    onCommit={(v) => onUpdateGenerator(obj.id, { size: v })}
                  />
                )}

                <ParamForm
                  idPrefix={`live-gen-${obj.id}`}
                  params={genTool.params}
                  values={genSource.params}
                  onChange={(paramId, v) =>
                    onUpdateGenerator(obj.id, {
                      params: { ...genSource.params, [paramId]: v },
                    })
                  }
                />
              </InspectorGroup>
            </InspectorCard>
          );
        })()}
    </>
  );
}
