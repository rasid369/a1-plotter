"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { textObjectPaths } from "@/lib/plotter/document";
import { ensureFont, isFontLoaded, isOutlineFontId } from "@/lib/plotter/fonts";
import { fitObjectsToRect, printableRect } from "@/lib/plotter/paper";
import { getPens, penOf } from "@/lib/plotter/pens";
import { shapePaths } from "@/lib/plotter/shapes";
import { longestPath } from "@/lib/plotter/text-layout";
import { isLineText, resizeTextObject } from "@/lib/plotter/text-box";
import { ensureImage, getStoredImage, tracePathsAsync } from "@/lib/plotter/trace";
import {
  DEFAULT_OBJECT_TRANSFORM,
  boxBounds,
  fitScalePercent,
  orientedBox,
  placeObject,
  rawCenter,
  recenterTransform,
} from "@/lib/plotter/transform";
import type {
  ObjectTransform,
  Pen,
  PlotObject,
  ShapeSource,
  TextSource,
  TraceSettings,
} from "@/lib/plotter/types";
import { useDocument } from "@/lib/plotter/use-document";
import { useT } from "@/lib/i18n";
import type { EditorSnapshot } from "./use-latest";
import type { ShowToast } from "./use-toast";

type Options = {
  docApi: ReturnType<typeof useDocument>;
  latest: RefObject<EditorSnapshot>;
  pens: Pen[];
  showToast: ShowToast;
};

/** Edits to existing objects: transform, text, shape, image trace, layout and pen assignment. */
export function useObjectEdits({ docApi, latest, pens, showToast }: Options) {
  const t = useT();
  const { doc, checkpoint, update, updateMany, duplicate, remove } = docApi;

  const updateTransform = useCallback(
    (id: string, patch: Partial<ObjectTransform>) =>
      update(id, (o) => ({ ...o, transform: { ...o.transform, ...patch } })),
    [update],
  );

  const updateText = useCallback(
    (id: string, patch: Partial<TextSource>) =>
      update(id, (o) => {
        if (o.source.type !== "text") return o;
        const merged = { ...o.source, ...patch };
        const source: TextSource = {
          ...merged,
          penWidth: isOutlineFontId(merged.font)
            ? penOf(o, getPens(latest.current.doc)).tipSize
            : undefined,
        };
        const autoName = (text: string) =>
          t("Text: {text}", { text: text.split("\n")[0].slice(0, 18) || t("empty") });
        // Rename only objects that still carry the automatic name, whichever language made it
        // ("Teks: " is the Indonesian prefix used by projects saved in that language).
        const hasAutoName =
          o.name === autoName(o.source.text) ||
          o.name.startsWith("Text: ") ||
          o.name.startsWith("Teks: ");
        const name = hasAutoName ? autoName(source.text) : o.name;
        if (source.layout === "path") {
          const guideObj = latest.current.doc.objects.find(
            (g) => g.id === source.pathObjectId && g.id !== o.id,
          );
          const guide = guideObj ? longestPath(placeObject(guideObj)) : null;
          const rawPaths = textObjectPaths(source, guide);
          const c = rawCenter(rawPaths);
          return {
            ...o,
            source,
            rawPaths,
            name,
            transform: { ...DEFAULT_OBJECT_TRANSFORM, x: c.x, y: c.y },
          };
        }
        const rawPaths = textObjectPaths(source);
        const sameLayout = (source.layout ?? "line") === (o.source.layout ?? "line");
        return {
          ...o,
          source,
          rawPaths,
          name,
          transform: sameLayout
            ? recenterTransform(
                o.transform,
                rawCenter(o.rawPaths),
                rawCenter(rawPaths),
              )
            : o.transform,
        };
      }),
    [update, latest, t],
  );

  // Outline fonts load lazily; re-run the layout effects below once one arrives.
  const [fontTick, setFontTick] = useState(0);
  useEffect(() => {
    const ids = new Set<string>();
    for (const o of doc.objects) {
      if (o.source.type === "text" && isOutlineFontId(o.source.font)) {
        ids.add(o.source.font);
      }
    }
    ids.forEach((id) => {
      if (!isFontLoaded(id)) {
        ensureFont(id).then((ok) => ok && setFontTick((n) => n + 1));
      }
    });
  }, [doc.objects]);

  // Keep pen-tip compensation on outline text in sync with the assigned pen.
  useEffect(() => {
    const stale = doc.objects
      .filter(
        (o) =>
          o.source.type === "text" &&
          isOutlineFontId(o.source.font) &&
          isFontLoaded(o.source.font) &&
          o.source.layout !== "path" &&
          o.source.penWidth !== penOf(o, pens).tipSize,
      )
      .map((o) => o.id);
    if (!stale.length) return;
    updateMany(
      stale,
      (o) => {
        if (o.source.type !== "text") return o;
        const source: TextSource = {
          ...o.source,
          penWidth: penOf(o, pens).tipSize,
        };
        const rawPaths = textObjectPaths(source);
        return {
          ...o,
          source,
          rawPaths,
          transform: recenterTransform(
            o.transform,
            rawCenter(o.rawPaths),
            rawCenter(rawPaths),
          ),
        };
      },
      false,
    );
  }, [doc.objects, pens, updateMany, fontTick]);

  const updateShape = useCallback(
    (id: string, patch: Partial<ShapeSource>) =>
      update(id, (o) => {
        if (o.source.type !== "shape") return o;
        const source = { ...o.source, ...patch };
        return {
          ...o,
          source,
          rawPaths: shapePaths(source.shape, source.count),
        };
      }),
    [update],
  );

  const liveTraceRef = useRef(false);
  const [tracingIds, setTracingIds] = useState<string[]>([]);

  const retrace = useCallback(
    async (
      id: string,
      settings: TraceSettings,
      mode: "step" | "live" | "commit" = "step",
    ) => {
      const target = latest.current.doc.objects.find((o) => o.id === id);
      if (!target || target.source.type !== "trace") return;
      const imageId = target.source.imageId;
      const img = getStoredImage(imageId);
      if (!img) return;
      if (mode === "step" || (mode === "live" && !liveTraceRef.current))
        checkpoint();
      liveTraceRef.current = mode === "live";
      update(
        id,
        (o) =>
          o.source.type === "trace"
            ? { ...o, source: { ...o.source, settings } }
            : o,
        false,
      );
      setTracingIds((ids) => (ids.includes(id) ? ids : [...ids, id]));
      try {
        const paths = await tracePathsAsync(id, imageId, settings);
        if (!paths) return;
        update(
          id,
          (o) =>
            o.source.type === "trace"
              ? {
                  ...o,
                  rawPaths: paths,
                  transform: paths.length
                    ? recenterTransform(
                        o.transform,
                        rawCenter(o.rawPaths),
                        rawCenter(paths),
                      )
                    : o.transform,
                }
              : o,
          false,
        );
        setTracingIds((ids) => ids.filter((x) => x !== id));
      } catch (err) {
        setTracingIds((ids) => ids.filter((x) => x !== id));
        showToast("error", err instanceof Error ? err.message : String(err));
      }
    },
    [checkpoint, update, showToast, latest],
  );

  const setTraceBackdrop = useCallback(
    (id: string, showImage: boolean) =>
      update(
        id,
        (o) =>
          o.source.type === "trace"
            ? { ...o, source: { ...o.source, showImage } }
            : o,
        false,
      ),
    [update],
  );

  // Source images live in IndexedDB; load them so traces can be redone.
  useEffect(() => {
    for (const o of doc.objects) {
      if (o.source.type === "trace") void ensureImage(o.source.imageId);
    }
  }, [doc.objects]);

  const centerObjects = useCallback(
    (ids: string[]) => {
      const { doc: d, machine: m } = latest.current;
      const set = new Set(ids);
      const objs = d.objects.filter((o) => set.has(o.id));
      if (!objs.length) return;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const o of objs) {
        const b = boxBounds(orientedBox(o));
        minX = Math.min(minX, b.minX);
        minY = Math.min(minY, b.minY);
        maxX = Math.max(maxX, b.maxX);
        maxY = Math.max(maxY, b.maxY);
      }
      const dx = m.bedWidth / 2 - (minX + maxX) / 2;
      const dy = m.bedHeight / 2 - (minY + maxY) / 2;
      updateMany(ids, (o) => ({
        ...o,
        transform: {
          ...o.transform,
          x: o.transform.x + dx,
          y: o.transform.y + dy,
        },
      }));
    },
    [updateMany, latest],
  );

  const fitObject = useCallback(
    (id: string) => {
      const { doc: d, machine: m } = latest.current;
      const obj = d.objects.find((o) => o.id === id);
      if (!obj) return;
      const placed = placeObject(obj);
      if (!placed.length) return;
      const f = fitScalePercent(placed, m) / 100;
      const b = boxBounds(orientedBox(obj));
      const cx = (b.minX + b.maxX) / 2;
      const cy = (b.minY + b.maxY) / 2;
      update(id, (o) => {
        if (o.source.type === "text" && isLineText(o.source)) {
          const box = orientedBox(o);
          const w0 = box.hw * 2;
          const h0 = box.hh * 2;
          const resized = resizeTextObject(
            o,
            { newW: w0 * f, newH: h0 * f, w0, h0, dx: 1, dy: -1 },
            (src) => textObjectPaths(src),
          );
          return {
            ...resized,
            transform: {
              ...resized.transform,
              x: m.bedWidth / 2,
              y: m.bedHeight / 2,
            },
          };
        }
        return {
          ...o,
          transform: {
            ...o.transform,
            scaleX: o.transform.scaleX * f,
            scaleY: o.transform.scaleY * f,
            x: m.bedWidth / 2 - f * (cx - o.transform.x),
            y: m.bedHeight / 2 - f * (cy - o.transform.y),
          },
        };
      });
    },
    [update, latest],
  );

  const duplicateIds = useCallback(
    (ids: string[]) => {
      const set = new Set(ids);
      duplicate(latest.current.doc.objects.filter((o) => set.has(o.id)));
    },
    [duplicate, latest],
  );

  /** Removes the given objects, skipping any that are locked. */
  const removeIds = useCallback(
    (ids: string[]) => {
      const set = new Set(ids);
      const deletable = latest.current.doc.objects.filter(
        (o) => set.has(o.id) && !o.locked,
      );
      if (deletable.length) remove(deletable.map((o) => o.id));
    },
    [remove, latest],
  );

  const patchObject = useCallback(
    (id: string, patch: Partial<PlotObject>) => update(id, patch),
    [update],
  );

  /** Used by the canvas while dragging: no history entry per frame. */
  const onTransformFromCanvas = useCallback(
    (ids: string[], fn: (o: PlotObject) => PlotObject) =>
      updateMany(ids, fn, false),
    [updateMany],
  );

  const assignPen = useCallback(
    (ids: string[], penId: string) => updateMany(ids, (o) => ({ ...o, penId })),
    [updateMany],
  );

  const setPasses = useCallback(
    (ids: string[], passes: number) =>
      updateMany(ids, (o) => ({ ...o, passes: passes > 1 ? passes : undefined })),
    [updateMany],
  );

  const fitToPaper = useCallback(
    (mode: "contain" | "stretch") => {
      const { doc: d, selectedIds: sel, machine: m } = latest.current;
      if (!d.paper) return;
      const set = new Set(sel);
      const objs = d.objects.filter((o) => set.has(o.id));
      const next = fitObjectsToRect(objs, printableRect(d.paper, m), mode);
      if (!next.size) return;
      updateMany([...next.keys()], (o) => ({
        ...o,
        transform: next.get(o.id) ?? o.transform,
      }));
    },
    [updateMany, latest],
  );

  return {
    updateTransform,
    updateText,
    updateShape,
    retrace,
    setTraceBackdrop,
    tracingIds,
    centerObjects,
    fitObject,
    duplicateIds,
    removeIds,
    patchObject,
    onTransformFromCanvas,
    assignPen,
    setPasses,
    fitToPaper,
  };
}
