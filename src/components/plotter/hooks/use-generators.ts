"use client";

import { useCallback, useState, type RefObject } from "react";
import {
  createDerivedObject,
  createGeneratorObject,
  newId,
} from "@/lib/plotter/document";
import { boundsOf } from "@/lib/plotter/geometry";
import {
  GenerationCancelled,
  GenerationTooHeavy,
  type GeneratorTool,
  type ParamValues,
} from "@/lib/plotter/generators/types";
import { printableRect } from "@/lib/plotter/paper";
import { saveElement, type SavedElement } from "@/lib/plotter/saved-elements";
import { getStoredImage } from "@/lib/plotter/trace";
import { placeObject } from "@/lib/plotter/transform";
import type { PlotObject } from "@/lib/plotter/types";
import { useT } from "@/lib/i18n";
import type { GenerateRunOptions } from "../generate-types";
import type { EditorSnapshot } from "./use-latest";
import type { ShowToast } from "./use-toast";

type Options = {
  addObject: (obj: PlotObject) => void;
  latest: RefObject<EditorSnapshot>;
  showToast: ShowToast;
};

/** Generative tools and the saved-elements library. */
export function useGenerators({ addObject, latest, showToast }: Options) {
  const t = useT();
  const [elementsVersion, setElementsVersion] = useState(0);

  /** The drawable area: the paper's printable rect, or the bed minus its margin. */
  const bedArea = useCallback(() => {
    const { doc: d, machine: m } = latest.current;
    return d.paper
      ? printableRect(d.paper, m)
      : {
          x: m.margin,
          y: m.margin,
          w: Math.max(10, m.bedWidth - 2 * m.margin),
          h: Math.max(10, m.bedHeight - 2 * m.margin),
        };
  }, [latest]);

  const saveSelectionAsElement = useCallback(
    async (name: string) => {
      const { doc: d, selectedIds: sel } = latest.current;
      const objs = d.objects.filter((o) => sel.includes(o.id));
      const paths = objs.flatMap((o) => placeObject(o));
      if (!paths.length) {
        showToast("error", t("Select an object first."));
        return;
      }
      const b = boundsOf(paths);
      const cx = (b.minX + b.maxX) / 2;
      const cy = (b.minY + b.maxY) / 2;
      const ok = await saveElement({
        id: newId(),
        name: name || objs[0].name,
        createdAt: Date.now(),
        paths: paths.map((p) => p.map((pt) => ({ x: pt.x - cx, y: pt.y - cy }))),
      });
      if (ok) {
        setElementsVersion((v) => v + 1);
        showToast("info", t("Element saved."));
      } else showToast("error", t("Saving the element failed."));
    },
    [showToast, latest, t],
  );

  const insertElement = useCallback(
    (el: SavedElement) => {
      const a = bedArea();
      const cx = a.x + a.w / 2;
      const cy = a.y + a.h / 2;
      addObject(
        createDerivedObject(
          el.name,
          el.paths.map((p) => p.map((pt) => ({ x: pt.x + cx, y: pt.y + cy }))),
        ),
      );
    },
    [addObject, bedArea],
  );

  const generateObject = useCallback(
    async (
      tool: GeneratorTool,
      values: ParamValues,
      opts: GenerateRunOptions,
    ) => {
      const { doc: d, selectedIds } = latest.current;
      const area = bedArea();
      const imgObj =
        d.objects.find(
          (o) => selectedIds.includes(o.id) && o.source.type === "trace",
        ) ?? d.objects.find((o) => o.source.type === "trace");
      const imageId =
        imgObj && imgObj.source.type === "trace" ? imgObj.source.imageId : undefined;
      const image = imageId ? (getStoredImage(imageId) ?? null) : null;
      try {
        const { generate } = await import("@/lib/plotter/generators/run");
        const paths = await generate(tool, values, {
          image,
          area,
          size: opts.size,
          progress: opts.progress,
          cancelled: opts.cancelled,
        });
        if (!paths.length) {
          showToast("error", t("The tool produced no lines. Change its parameters."));
          return;
        }
        const obj = tool.parametric
          ? createGeneratorObject(t(tool.label), tool.id, values, opts.size, paths, {
              imageId,
              role: tool.defaultRole,
            })
          : createDerivedObject(t(tool.label), paths);
        addObject(obj);
        showToast("info", t("{name} added.", { name: t(tool.label) }));
      } catch (e) {
        if (e instanceof GenerationCancelled) {
          showToast("info", t("Cancelled."));
        } else if (e instanceof GenerationTooHeavy) {
          showToast(
            "error",
            t("The result is too heavy. Reduce the count, iterations or resolution."),
          );
        } else {
          showToast("error", t("Could not create the object: {msg}", { msg: String(e) }));
        }
      }
    },
    [addObject, bedArea, showToast, latest, t],
  );

  return {
    elementsVersion,
    saveSelectionAsElement,
    insertElement,
    generateObject,
  };
}
