"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import {
  convertGeneratorToPaths,
  createDerivedObject,
  newId,
  textObjectPaths,
} from "@/lib/plotter/document";
import { ensureFont, isFontLoaded, isOutlineFontId } from "@/lib/plotter/fonts";
import { toolById } from "@/lib/plotter/generators/registry";
import type { ParamValues } from "@/lib/plotter/generators/types";
import { fitObjectsToRect, printableRect } from "@/lib/plotter/paper";
import {
  bedCenter,
  fitBedRect,
  getPens,
  penOf,
  unreachableZones,
} from "@/lib/plotter/pens";
import { shapePaths } from "@/lib/plotter/shapes";
import { longestPath } from "@/lib/plotter/text-layout";
import { isLineText, resizeTextObject } from "@/lib/plotter/text-box";
import {
  ensureColorImage,
  ensureImage,
  getStoredImage,
  traceLayersAsync,
  tracePathsAsync,
} from "@/lib/plotter/trace";
import {
  DEFAULT_OBJECT_TRANSFORM,
  boxBounds,
  fitScalePercent,
  orientedBox,
  placeObject,
  rawCenter,
  rebase,
  recenterTransform,
  scaleTransformAroundPivot,
} from "@/lib/plotter/transform";
import type {
  ObjectRole,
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
  const { doc, checkpoint, update, updateMany, duplicate, remove, patchDoc, select } = docApi;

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
  const traceTimerRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const [tracingIds, setTracingIds] = useState<string[]>([]);

  useEffect(() => {
    const timers = traceTimerRef.current;
    return () => {
      for (const timer of Object.values(timers)) clearTimeout(timer);
    };
  }, []);

  const runTraceNow = useCallback(
    async (id: string, imageId: string, settings: TraceSettings) => {
      setTracingIds((ids) => (ids.includes(id) ? ids : [...ids, id]));
      try {
        const palette = getPens(latest.current.doc).map((p) => ({
          id: p.id,
          name: p.name,
          color: p.color,
        }));
        const paths = await tracePathsAsync(id, imageId, settings, palette);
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
    [latest, update, showToast],
  );

  const retrace = useCallback(
    (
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
      if (traceTimerRef.current[id]) {
        clearTimeout(traceTimerRef.current[id]);
        delete traceTimerRef.current[id];
      }
      if (mode === "live") {
        setTracingIds((ids) => (ids.includes(id) ? ids : [...ids, id]));
        traceTimerRef.current[id] = setTimeout(() => {
          delete traceTimerRef.current[id];
          void runTraceNow(id, imageId, settings);
        }, 90);
      } else {
        void runTraceNow(id, imageId, settings);
      }
    },
    [checkpoint, update, latest, runTraceNow],
  );

  const setTraceBackdrop = useCallback(
    (
      id: string,
      patch: { showImage?: boolean; imageOpacity?: number; hideTrace?: boolean },
    ) =>
      update(
        id,
        (o) =>
          o.source.type === "trace"
            ? { ...o, source: { ...o.source, ...patch } }
            : o,
        false,
      ),
    [update],
  );

  /** Splits a traced image into separate aligned plotter layers assigned to distinct pens. */
  const splitTraceLayers = useCallback(
    async (id: string) => {
      const { doc: d } = latest.current;
      const target = d.objects.find((o) => o.id === id);
      if (!target || target.source.type !== "trace") return;
      const imageId = target.source.imageId;
      if (!getStoredImage(imageId)) return;

      setTracingIds((ids) => (ids.includes(id) ? ids : [...ids, id]));
      try {
        const palette = getPens(latest.current.doc).map((p) => ({
          id: p.id,
          name: p.name,
          color: p.color,
        }));
        const layers = await traceLayersAsync(imageId, target.source.settings, palette);
        if (!layers || layers.length < 2) {
          showToast(
            "info",
            t("Only one layer was produced for the current trace settings."),
          );
          return;
        }
        const curDoc = latest.current.doc;
        const curTarget = curDoc.objects.find((o) => o.id === id);
        if (!curTarget || curTarget.source.type !== "trace") return;

        // Assign each layer to its matched pen (color-match) or matching/created color pen (CMYK / semantic layers)
        const existingPens = getPens(curDoc).map((p) => ({ ...p }));
        const isColorSep =
          curTarget.source.settings.mode === "cmyk" ||
          curTarget.source.settings.mode === "color-match";
        const usedPenIds = new Set<string>();
        const layerPens: Pen[] = layers.map((layer, idx) => {
          if (layer.penId) {
            const direct = existingPens.find((p) => p.id === layer.penId);
            if (direct) {
              usedPenIds.add(direct.id);
              return direct;
            }
          }
          if (isColorSep) {
            const want = layer.defaultColor.toLowerCase();
            const matched = existingPens.find(
              (p) => p.color.toLowerCase() === want && !usedPenIds.has(p.id),
            );
            if (matched) {
              usedPenIds.add(matched.id);
              return matched;
            }
            const createdPen: Pen = {
              id: newId(),
              name: t(layer.label),
              color: layer.defaultColor,
            };
            existingPens.push(createdPen);
            usedPenIds.add(createdPen.id);
            return createdPen;
          }
          while (existingPens.length <= idx) {
            const l = layers[existingPens.length];
            existingPens.push({
              id: newId(),
              name: t(l.label),
              color: l.defaultColor,
            });
          }
          return existingPens[idx];
        });

        const baseCenter = rawCenter(curTarget.rawPaths);
        const created = layers.map((layer, idx) => {
          const alignedTransform = recenterTransform(
            curTarget.transform,
            baseCenter,
            rawCenter(layer.paths),
          );
          const placed = placeObject({
            ...curTarget,
            rawPaths: layer.paths,
            transform: alignedTransform,
          });
          const pen = layerPens[idx];
          return createDerivedObject(
            `${curTarget.name} — ${t(layer.label)}`,
            placed,
            pen.id,
          );
        });

        const nextObjects: PlotObject[] = [];
        for (const obj of curDoc.objects) {
          if (obj.id === id) nextObjects.push(...created);
          else nextObjects.push(obj);
        }
        patchDoc({ objects: nextObjects, pens: existingPens }, true);
        select(created.map((o) => o.id));
        showToast(
          "info",
          t("Split into {n} pen layers. Press Ctrl+Z to restore the live trace.", {
            n: created.length,
          }),
        );
      } catch (err) {
        showToast("error", err instanceof Error ? err.message : String(err));
      } finally {
        setTracingIds((ids) => ids.filter((x) => x !== id));
      }
    },
    [latest, patchDoc, select, showToast, t],
  );

  // Source images live in IndexedDB; load them so traces and Emboss can be redone.
  useEffect(() => {
    for (const o of doc.objects) {
      if (o.source.type === "trace") {
        void ensureImage(o.source.imageId);
        void ensureColorImage(o.source.imageId);
      }
      if (o.source.type === "generator" && o.source.imageId) {
        void ensureImage(o.source.imageId);
      }
    }
  }, [doc.objects]);

  const genSeqRef = useRef<Record<string, number>>({});
  const genTimerRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const genCheckpointRef = useRef<Record<string, number>>({});
  const [generatingIds, setGeneratingIds] = useState<string[]>([]);

  /** Live-edits a parametric generator object's params/size with debounced regeneration. */
  const updateGenerator = useCallback(
    (id: string, patch: { params?: ParamValues; size?: number }) => {
      const target = latest.current.doc.objects.find((o) => o.id === id);
      if (!target || target.source.type !== "generator") return;
      const tool = toolById(target.source.toolId);
      if (!tool) return;
      const now = Date.now();
      if (now - (genCheckpointRef.current[id] ?? 0) > 450) {
        checkpoint();
      }
      genCheckpointRef.current[id] = now;
      const nextSource = {
        ...target.source,
        params: patch.params ? { ...patch.params } : target.source.params,
        size: patch.size ?? target.source.size,
      };
      // Update params immediately so controls feel responsive
      update(
        id,
        (o) => (o.source.type === "generator" ? { ...o, source: nextSource } : o),
        false,
      );
      const seq = (genSeqRef.current[id] ?? 0) + 1;
      genSeqRef.current[id] = seq;
      if (genTimerRef.current[id]) clearTimeout(genTimerRef.current[id]);

      genTimerRef.current[id] = setTimeout(() => {
        void (async () => {
          setGeneratingIds((ids) => (ids.includes(id) ? ids : [...ids, id]));
          try {
            const { doc: d, machine: m } = latest.current;
            const area = d.paper
              ? printableRect(d.paper, m)
              : {
                  x: m.margin,
                  y: m.margin,
                  w: Math.max(10, m.bedWidth - 2 * m.margin),
                  h: Math.max(10, m.bedHeight - 2 * m.margin),
                };
            const image = nextSource.imageId
              ? (getStoredImage(nextSource.imageId) ?? null)
              : null;
            const { generate } = await import("@/lib/plotter/generators/run");
            const paths = await generate(tool, nextSource.params, {
              image,
              area,
              size: nextSource.size,
              cancelled: () => genSeqRef.current[id] !== seq,
            });
            if (genSeqRef.current[id] !== seq || !paths.length) return;
            const { rawPaths } = rebase(paths);
            update(
              id,
              (o) =>
                o.source.type === "generator"
                  ? { ...o, source: nextSource, rawPaths }
                  : o,
              false,
            );
          } catch {
            // Keep prior valid paths if transient parameter produces an error or cancellation
          } finally {
            setGeneratingIds((ids) => ids.filter((x) => x !== id));
          }
        })();
      }, 80);
    },
    [checkpoint, latest, update],
  );

  const convertGenerator = useCallback(
    (id: string) => update(id, (o) => convertGeneratorToPaths(o)),
    [update],
  );

  const setRole = useCallback(
    (ids: string[], role: ObjectRole) =>
      updateMany(ids, (o) => ({
        ...o,
        role: role === "cut" ? "cut" : undefined,
      })),
    [updateMany],
  );

  const alignObjects = useCallback(
    (
      ids: string[],
      mode: "left" | "centerH" | "right" | "top" | "centerV" | "bottom" | "distH" | "distV",
    ) => {
      const { doc: d } = latest.current;
      const set = new Set(ids);
      const objs = d.objects.filter((o) => set.has(o.id) && !o.locked);
      if (objs.length < 2) return;
      const boxes = objs.map((o) => ({ obj: o, b: boxBounds(orientedBox(o)) }));
      const minX = Math.min(...boxes.map((x) => x.b.minX));
      const maxX = Math.max(...boxes.map((x) => x.b.maxX));
      const minY = Math.min(...boxes.map((x) => x.b.minY));
      const maxY = Math.max(...boxes.map((x) => x.b.maxY));
      const midX = (minX + maxX) / 2;
      const midY = (minY + maxY) / 2;
      const delta = new Map<string, { dx: number; dy: number }>();

      if (mode === "distH" && boxes.length >= 3) {
        const sorted = boxes.slice().sort((a, b) => a.b.minX - b.b.minX);
        const totalW = sorted.reduce((s, x) => s + (x.b.maxX - x.b.minX), 0);
        const gap = (maxX - minX - totalW) / (sorted.length - 1);
        let cursor = minX;
        for (const item of sorted) {
          delta.set(item.obj.id, { dx: cursor - item.b.minX, dy: 0 });
          cursor += item.b.maxX - item.b.minX + gap;
        }
      } else if (mode === "distV" && boxes.length >= 3) {
        const sorted = boxes.slice().sort((a, b) => a.b.minY - b.b.minY);
        const totalH = sorted.reduce((s, x) => s + (x.b.maxY - x.b.minY), 0);
        const gap = (maxY - minY - totalH) / (sorted.length - 1);
        let cursor = minY;
        for (const item of sorted) {
          delta.set(item.obj.id, { dx: 0, dy: cursor - item.b.minY });
          cursor += item.b.maxY - item.b.minY + gap;
        }
      } else {
        for (const { obj, b } of boxes) {
          let dx = 0;
          let dy = 0;
          if (mode === "left") dx = minX - b.minX;
          else if (mode === "centerH") dx = midX - (b.minX + b.maxX) / 2;
          else if (mode === "right") dx = maxX - b.maxX;
          else if (mode === "bottom") dy = minY - b.minY;
          else if (mode === "centerV") dy = midY - (b.minY + b.maxY) / 2;
          else if (mode === "top") dy = maxY - b.maxY;
          delta.set(obj.id, { dx, dy });
        }
      }

      updateMany(
        objs.map((o) => o.id),
        (o) => {
          const mv = delta.get(o.id);
          if (!mv || (mv.dx === 0 && mv.dy === 0)) return o;
          return {
            ...o,
            transform: {
              ...o.transform,
              x: o.transform.x + mv.dx,
              y: o.transform.y + mv.dy,
            },
          };
        },
      );
    },
    [latest, updateMany],
  );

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
      const center = bedCenter(m, unreachableZones(getPens(d), m));
      const dx = center.x - (minX + maxX) / 2;
      const dy = center.y - (minY + maxY) / 2;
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
      if (!obj || obj.locked) return;
      const placed = placeObject(obj);
      if (!placed.length) return;
      const zones = unreachableZones(getPens(d), m);
      const target = fitBedRect(m, zones);
      const f = fitScalePercent(placed, m, 2, zones) / 100;
      const b = boxBounds(orientedBox(obj));
      const cx = (b.minX + b.maxX) / 2;
      const cy = (b.minY + b.maxY) / 2;
      const tx = target.x + target.w / 2;
      const ty = target.y + target.h / 2;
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
              x: tx,
              y: ty,
            },
          };
        }
        return {
          ...o,
          transform: {
            ...o.transform,
            scaleX: o.transform.scaleX * f,
            scaleY: o.transform.scaleY * f,
            x: tx - f * (cx - o.transform.x),
            y: ty - f * (cy - o.transform.y),
          },
        };
      });
    },
    [update, latest],
  );

  const moveObjectsCenter = useCallback(
    (ids: string[], target: { x?: number; y?: number }) => {
      const { doc: d } = latest.current;
      const set = new Set(ids);
      const objs = d.objects.filter((o) => set.has(o.id) && !o.locked);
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
      const dx = target.x !== undefined ? target.x - (minX + maxX) / 2 : 0;
      const dy = target.y !== undefined ? target.y - (minY + maxY) / 2 : 0;
      if (dx === 0 && dy === 0) return;
      updateMany(
        objs.map((o) => o.id),
        (o) => ({
          ...o,
          transform: {
            ...o.transform,
            x: o.transform.x + dx,
            y: o.transform.y + dy,
          },
        }),
      );
    },
    [latest, updateMany],
  );

  const scaleObjects = useCallback(
    (ids: string[], fx: number, fy: number) => {
      if (!Number.isFinite(fx) || !Number.isFinite(fy) || fx <= 0 || fy <= 0) return;
      const { doc: d } = latest.current;
      const set = new Set(ids);
      const objs = d.objects.filter((o) => set.has(o.id) && !o.locked);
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
      const pivot = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
      updateMany(
        objs.map((o) => o.id),
        (o) => ({
          ...o,
          transform: scaleTransformAroundPivot(o.transform, pivot, fx, fy),
        }),
      );
    },
    [latest, updateMany],
  );

  const fitObjects = useCallback(
    (ids: string[]) => {
      if (ids.length === 1) {
        fitObject(ids[0]);
        return;
      }
      const { doc: d, machine: m } = latest.current;
      const set = new Set(ids);
      const objs = d.objects.filter((o) => set.has(o.id) && !o.locked);
      if (!objs.length) return;
      const placed = objs.flatMap((o) => placeObject(o));
      if (!placed.length) return;
      const zones = unreachableZones(getPens(d), m);
      const target = fitBedRect(m, zones);
      const f = fitScalePercent(placed, m, 2, zones) / 100;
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
      const pivot = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
      const dx = target.x + target.w / 2 - pivot.x;
      const dy = target.y + target.h / 2 - pivot.y;
      updateMany(
        objs.map((o) => o.id),
        (o) => {
          const scaled = scaleTransformAroundPivot(o.transform, pivot, f, f);
          return {
            ...o,
            transform: {
              ...scaled,
              x: scaled.x + dx,
              y: scaled.y + dy,
            },
          };
        },
      );
    },
    [fitObject, latest, updateMany],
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
    moveObjectsCenter,
    scaleObjects,
    updateText,
    updateShape,
    updateGenerator,
    convertGenerator,
    generatingIds,
    retrace,
    setTraceBackdrop,
    splitTraceLayers,
    tracingIds,
    centerObjects,
    alignObjects,
    fitObject,
    fitObjects,
    duplicateIds,
    removeIds,
    patchObject,
    onTransformFromCanvas,
    assignPen,
    setPasses,
    setRole,
    fitToPaper,
  };
}
