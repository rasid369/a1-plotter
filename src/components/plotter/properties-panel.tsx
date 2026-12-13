"use client";

import { AlignCenter, Copy, FlipHorizontal2, FlipVertical2, Maximize2, Trash2 } from "lucide-react";
import { useT } from "@/lib/i18n";
import { MAKERWORLD_URL } from "@/lib/links";
import { clampPasses, MAX_PASSES } from "@/lib/plotter/passes";
import { SHAPE_LABELS } from "@/lib/plotter/shapes";
import { mergeTraceSettings } from "@/lib/plotter/trace";
import { isAreaText, isLineText } from "@/lib/plotter/text-box";
import { rawSize } from "@/lib/plotter/transform";
import type { ObjectTransform, PlotObject, ShapeSource, TextSource, TraceSettings } from "@/lib/plotter/types";
import { ActionButton, NumberField, RangeField, Section, ToggleRow } from "./editor-ui";
import { MakerWorldIcon } from "./brand-icons";
import { TextControls } from "./properties/text-controls";
import { TraceControls } from "./properties/trace-controls";


type Props = {
  selected: PlotObject[];
  lockRatio: boolean;
  onLockRatio: (v: boolean) => void;
  onTransform: (id: string, patch: Partial<ObjectTransform>) => void;
  onUpdateText: (id: string, patch: Partial<TextSource>) => void;
  guides: Array<{ id: string; name: string }>;
  onUpdateShape: (id: string, patch: Partial<ShapeSource>) => void;
  onRetrace: (
    id: string,
    settings: TraceSettings,
    mode?: "step" | "live" | "commit",
  ) => void;
  onTraceBackdrop: (id: string, show: boolean) => void;
  tracingIds: string[];
  onCenter: (ids: string[]) => void;
  onFit: (id: string) => void;
  onDuplicate: (ids: string[]) => void;
  onRemove: (ids: string[]) => void;
  onPasses: (ids: string[], passes: number) => void;
};

/** How many times the selected objects are drawn. Multiplies the pen and project repeats. */
function PassesField({
  selected,
  onPasses,
}: {
  selected: PlotObject[];
  onPasses: (ids: string[], passes: number) => void;
}) {
  const t = useT();
  const values = new Set(selected.map((o) => clampPasses(o.passes)));
  return (
    <div>
      <NumberField
        id="p-passes"
        label={t("Passes (repeat drawing)")}
        value={values.size === 1 ? [...values][0] : 1}
        step={1}
        digits={0}
        min={1}
        max={MAX_PASSES}
        onCommit={(v) => onPasses(selected.map((o) => o.id), clampPasses(v))}
      />
      <p className="mt-1 text-[11px] leading-relaxed text-[var(--editor-muted)]">
        {t("Draws the object this many times, for a bolder line. Multiplied by the pen and project repeats.")}
      </p>
    </div>
  );
}
export function PropertiesPanel({
  selected,
  lockRatio,
  onLockRatio,
  onTransform,
  onUpdateText,
  guides,
  onUpdateShape,
  onRetrace,
  onTraceBackdrop,
  tracingIds,
  onCenter,
  onFit,
  onDuplicate,
  onRemove,
  onPasses,
}: Props) {
  const t = useT();
  if (selected.length === 0) {
    return (
      <Section title={t("Project")}>
        <a
          href={MAKERWORLD_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3 rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-panel-2)] p-2.5 transition-colors hover:border-[#00AE42]"
        >
          <MakerWorldIcon className="size-8 shrink-0" />
          <span className="min-w-0">
            <span className="block text-xs font-semibold">{t("Pen holder on MakerWorld")}</span>
            <span className="block text-[11px] leading-snug text-[var(--editor-muted)]">
              {t(
                "The pen holder used with this app. Other A1 pen holders work too.",
              )}
            </span>
            <span className="mt-0.5 block text-[11px] font-medium text-[#00AE42]">
              {t("By {author} on MakerWorld", { author: "@TeQiller" })}
            </span>
          </span>
        </a>
        <p className="text-xs leading-relaxed text-[var(--editor-muted)]">
          {t(
            "Select an object on the canvas or in the layers list to set its position, size and rotation. Drag on empty space to select multiple objects, use the mouse wheel to zoom, and Space + drag to pan the canvas.",
          )}
        </p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px] text-[var(--editor-muted)]">
          <dt>V / H</dt>
          <dd>{t("Select / pan canvas")}</dd>
          <dt>T / P / S</dt>
          <dd>{t("Text / freehand pen / shape")}</dd>
          <dt>L / M</dt>
          <dd>{t("Polyline / measure distance")}</dd>
          <dt>Ctrl+Z / Ctrl+Shift+Z</dt>
          <dd>{t("Undo / redo")}</dd>
          <dt>Ctrl+D</dt>
          <dd>{t("Duplicate")}</dd>
          <dt>{t("Arrows")}</dt>
          <dd>{t("Nudge 0.1 mm (Shift 1 mm)")}</dd>
          <dt>{t("Alt (while dragging)")}</dt>
          <dd>{t("Disable snapping")}</dd>
        </dl>
      </Section>
    );
  }

  if (selected.length > 1) {
    return (
      <Section title={t("{n} objects selected", { n: selected.length })}>
        <PassesField selected={selected} onPasses={onPasses} />
        <div className="flex flex-wrap gap-2">
          <ActionButton onClick={() => onCenter(selected.map((o) => o.id))}>
            <AlignCenter className="size-3.5" /> {t("Center on bed")}
          </ActionButton>
          <ActionButton onClick={() => onDuplicate(selected.map((o) => o.id))}>
            <Copy className="size-3.5" /> {t("Duplicate")}
          </ActionButton>
          <ActionButton
            tone="danger"
            onClick={() => onRemove(selected.map((o) => o.id))}
          >
            <Trash2 className="size-3.5" /> {t("Delete")}
          </ActionButton>
        </div>
        <p className="text-xs leading-relaxed text-[var(--editor-muted)]">
          {t(
            "Drag any object to move them all. Select a single object to change its size and rotation.",
          )}
        </p>
      </Section>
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

  return (
    <>
      <Section
        title={obj.name}
        action={
          obj.locked ? (
            <span className="text-[11px] text-[var(--editor-muted)]">
              {t("Locked")}
            </span>
          ) : undefined
        }
      >
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            id="p-x"
            label={t("X center")}
            value={tf.x}
            suffix="mm"
            onCommit={(v) => set({ x: v })}
          />
          <NumberField
            id="p-y"
            label={t("Y center")}
            value={tf.y}
            suffix="mm"
            onCommit={(v) => set({ y: v })}
          />
          <NumberField
            id="p-w"
            label={areaText ? t("Box width") : t("Width")}
            value={width}
            suffix="mm"
            min={0.1}
            onCommit={setWidth}
            disabled={raw.width <= 1e-9 || (sizeFromText && !areaText)}
          />
          <NumberField
            id="p-h"
            label={areaText ? t("Box height") : t("Height")}
            value={height}
            suffix="mm"
            min={0.1}
            onCommit={setHeight}
            disabled={raw.height <= 1e-9 || (sizeFromText && !textFixedHeight)}
          />
        </div>
        <PassesField selected={selected} onPasses={onPasses} />
        {sizeFromText ? (
          <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
            {areaText
              ? t(
                  "Area text: drag the handles to resize the box. Letters keep their size and lines re-wrap.",
                )
              : t(
                  "Point text: drag the handles to change the letter size. Switch to Area text to wrap lines to the width automatically.",
                )}
          </p>
        ) : (
          <>
            <ToggleRow
              id="p-lock"
              label={t("Lock aspect ratio")}
              checked={lockRatio}
              onChange={onLockRatio}
            />
            <RangeField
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
          <RangeField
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
            <ActionButton
              title={t("Flip horizontal")}
              onClick={() => set({ flipX: !tf.flipX })}
              className={tf.flipX ? "border-[var(--editor-accent)]" : ""}
            >
              <FlipHorizontal2 className="size-3.5" />
            </ActionButton>
            <ActionButton
              title={t("Flip vertical")}
              onClick={() => set({ flipY: !tf.flipY })}
              className={tf.flipY ? "border-[var(--editor-accent)]" : ""}
            >
              <FlipVertical2 className="size-3.5" />
            </ActionButton>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <ActionButton onClick={() => onCenter([obj.id])}>
            <AlignCenter className="size-3.5" /> {t("Center on bed")}
          </ActionButton>
          <ActionButton onClick={() => onFit(obj.id)}>
            <Maximize2 className="size-3.5" /> {t("Fit to bed")}
          </ActionButton>
          <ActionButton onClick={() => onDuplicate([obj.id])}>
            <Copy className="size-3.5" /> {t("Duplicate")}
          </ActionButton>
          <ActionButton tone="danger" onClick={() => onRemove([obj.id])}>
            <Trash2 className="size-3.5" /> {t("Delete")}
          </ActionButton>
        </div>
        {(obj.source.type === "svg" || obj.source.type === "stl") && (
          <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
            {t(
              "Original file size {w} x {h} mm. Flip vertical is on by default because the SVG/STL Y axis is inverted relative to the bed.",
              { w: raw.width.toFixed(1), h: raw.height.toFixed(1) },
            )}
          </p>
        )}
      </Section>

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
          <Section title={t("Shape: {name}", { name: t(SHAPE_LABELS[obj.source.shape]) })}>
            <NumberField
              id="p-count"
              label={
                obj.source.shape === "polygon"
                  ? t("Number of sides")
                  : obj.source.shape === "star"
                    ? t("Number of points")
                    : t("Number of turns")
              }
              value={obj.source.count}
              step={1}
              digits={0}
              min={obj.source.shape === "spiral" ? 1 : 3}
              max={obj.source.shape === "spiral" ? 20 : 24}
              onCommit={(v) => onUpdateShape(obj.id, { count: Math.round(v) })}
            />
          </Section>
        )}
      {obj.source.type === "trace" && (
        <TraceControls
          key={obj.id}
          imageId={obj.source.imageId}
          settings={mergeTraceSettings(obj.source.settings)}
          showImage={obj.source.showImage !== false}
          busy={tracingIds.includes(obj.id)}
          onChange={(s, mode) => onRetrace(obj.id, s, mode)}
          onBackdrop={(v) => onTraceBackdrop(obj.id, v)}
        />
      )}
    </>
  );
}
