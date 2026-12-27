"use client";

import { useCallback, type RefObject } from "react";
import { createDerivedObject, newId } from "@/lib/plotter/document";
import type { AdvModifierTool } from "@/lib/plotter/advanced-modifiers";
import type { ParamValues } from "@/lib/plotter/generators/types";
import {
  MODIFIER_LABELS,
  type MaskOptions,
  type ModifierKind,
  type ModifierParams,
  maskPaths,
  runModifier,
} from "@/lib/plotter/modifiers";
import { occludeLayeredObjects, type OcclusionOptions } from "@/lib/plotter/occlusion";
import { clipObjectsToMargin, reloopObjects } from "@/lib/plotter/vpype-utils";
import { getPens } from "@/lib/plotter/pens";
import {
  type BooleanOp,
  type FillOptions,
  type OffsetOptions,
  booleanOp,
  closedRings,
  fillRings,
  offsetPaths,
} from "@/lib/plotter/shape-ops";
import { placeObject } from "@/lib/plotter/transform";
import type { PlotObject, Polyline } from "@/lib/plotter/types";
import { useDocument } from "@/lib/plotter/use-document";
import { useT } from "@/lib/i18n";
import type { EditorSnapshot } from "./use-latest";
import type { ShowToast } from "./use-toast";

type Options = {
  docApi: ReturnType<typeof useDocument>;
  latest: RefObject<EditorSnapshot>;
  showToast: ShowToast;
};

/** Operations that derive new objects from the selection: fill, boolean, offset, modifiers, mask. */
export function useShapeOps({ docApi, latest, showToast }: Options) {
  const t = useT();
  const { patchDoc, replaceObjects } = docApi;

  const applyFill = useCallback(
    (opts: FillOptions) => {
      const { doc: d, selectedIds: sel } = latest.current;
      const set = new Set(sel);
      const created: PlotObject[] = [];
      let skipped = 0;
      let heavy = 0;
      for (const o of d.objects) {
        if (!set.has(o.id)) continue;
        const rings = closedRings(placeObject(o));
        if (!rings.length) {
          skipped++;
          continue;
        }
        const strokes = fillRings(rings, opts);
        if (strokes === null) {
          heavy++;
          continue;
        }
        if (strokes.length)
          created.push({
            ...createDerivedObject(
              t("Fill: {name}", { name: o.name }),
              strokes,
              o.penId,
            ),
            fillSpacing: opts.spacing,
          });
      }
      if (created.length) {
        replaceObjects([], created);
        showToast(
          "info",
          skipped
            ? t(
                "{count} hatch fills created, {skipped} objects skipped because they are not closed.",
                { count: created.length, skipped },
              )
            : t("{count} hatch fill objects created.", { count: created.length }),
        );
      } else if (heavy) {
        showToast(
          "error",
          t("Area is too large for this spacing. Increase the line spacing."),
        );
      } else {
        showToast(
          "error",
          t(
            "No closed shapes in the selected objects. Hatch fill needs closed paths.",
          ),
        );
      }
    },
    [replaceObjects, showToast, latest, t],
  );

  const applyBoolean = useCallback(
    (op: BooleanOp) => {
      const { doc: d, selectedIds: sel } = latest.current;
      const set = new Set(sel);
      const objs = d.objects.filter((o) => set.has(o.id));
      const sets = objs.map((o) => closedRings(placeObject(o)));
      if (objs.length < 2 || sets.some((r) => r.length === 0)) {
        showToast(
          "error",
          t("Select at least two objects, all of them closed shapes."),
        );
        return;
      }
      const result = booleanOp(sets, op);
      if (!result.length) {
        showToast(
          "error",
          t("The operation result is empty (the shapes do not overlap)."),
        );
        return;
      }
      const label =
        op === "union"
          ? t("Union")
          : op === "difference"
            ? t("Subtract")
            : op === "xor"
              ? t("Exclude")
              : t("Intersect");
      replaceObjects(
        objs.map((o) => o.id),
        [
          createDerivedObject(
            `${label}: ${objs[0].name}`,
            result,
            objs[0].penId,
          ),
        ],
      );
    },
    [replaceObjects, showToast, latest, t],
  );

  const applyOffset = useCallback(
    (opts: OffsetOptions, replace: boolean) => {
      const { doc: d, selectedIds: sel } = latest.current;
      const set = new Set(sel);
      const objs = d.objects.filter((o) => set.has(o.id));
      const created: PlotObject[] = [];
      for (const o of objs) {
        const paths = offsetPaths(
          placeObject(o).filter((p) => p.length >= 2),
          opts,
        );
        if (paths.length)
          created.push(
            createDerivedObject(`Offset: ${o.name}`, paths, o.penId),
          );
      }
      if (!created.length) {
        showToast(
          "error",
          t(
            "Offset produced no lines. Reduce the negative distance or select other objects.",
          ),
        );
        return;
      }
      replaceObjects(replace ? objs.map((o) => o.id) : [], created);
    },
    [replaceObjects, showToast, latest, t],
  );

  const applyModifier = useCallback(
    <K extends ModifierKind>(
      kind: K,
      params: ModifierParams[K],
      replace: boolean,
    ) => {
      const { doc: d, selectedIds: sel } = latest.current;
      const set = new Set(sel);
      const objs = d.objects.filter((o) => set.has(o.id));
      const created: PlotObject[] = [];
      const used: string[] = [];
      let heavy = false;
      for (const o of objs) {
        const res = runModifier(kind, placeObject(o), params);
        if (res === null) {
          heavy = true;
          continue;
        }
        if (res.length) {
          used.push(o.id);
          created.push(
            createDerivedObject(
              `${t(MODIFIER_LABELS[kind])}: ${o.name}`,
              res,
              o.penId,
            ),
          );
        }
      }
      if (!created.length) {
        showToast(
          "error",
          heavy
            ? t("Result is too heavy. Reduce the number of copies or increase the spacing.")
            : t("The modifier produced no lines for the selected objects."),
        );
        return;
      }
      replaceObjects(replace ? used : [], created);
    },
    [replaceObjects, showToast, latest, t],
  );

  const applyMask = useCallback(
    (opts: MaskOptions, replace: boolean) => {
      const { doc: d, selectedIds: sel } = latest.current;
      const set = new Set(sel);
      const objs = d.objects.filter((o) => set.has(o.id));
      if (objs.length < 2) {
        showToast(
          "error",
          t("Select at least two objects: the topmost one becomes the mask."),
        );
        return;
      }
      const mask = objs[objs.length - 1];
      const rings = closedRings(placeObject(mask));
      if (!rings.length) {
        showToast(
          "error",
          t("The topmost object must be a closed shape."),
        );
        return;
      }
      const targets = objs.slice(0, -1);
      const created: PlotObject[] = [];
      for (const o of targets) {
        const res = maskPaths(placeObject(o), rings, opts);
        if (res.length)
          created.push(
            createDerivedObject(`${t("Mask")}: ${o.name}`, res, o.penId),
          );
      }
      if (!created.length) {
        showToast("error", t("The mask left no lines."));
        return;
      }
      replaceObjects(replace ? objs.map((o) => o.id) : [], created);
    },
    [replaceObjects, showToast, latest, t],
  );

  const applyOcclusion = useCallback(
    (opts: Omit<OcclusionOptions, "targetIds"> & { scope: "selection" | "all" }) => {
      const { doc: d, selectedIds: sel } = latest.current;
      const targetIds =
        opts.scope === "selection" ? new Set(sel) : undefined;
      const candidates = d.objects.filter(
        (o) => o.visible && (!targetIds || targetIds.has(o.id)),
      );
      if (candidates.length < 2) {
        showToast(
          "error",
          opts.scope === "selection"
            ? t("Select at least two overlapping objects to occlude hidden lines.")
            : t("Add at least two visible objects to occlude hidden lines."),
        );
        return;
      }
      const res = occludeLayeredObjects(d.objects, {
        marginMm: opts.marginMm,
        includeOpenStrokes: opts.includeOpenStrokes,
        strokePaddingMm: opts.strokePaddingMm,
        targetIds,
      });
      if (res.occluderCount === 0) {
        showToast(
          "error",
          t(
            "No occluding shapes found. Enable text/stroke halo or place a closed shape above.",
          ),
        );
        return;
      }
      const affected = res.clippedCount + res.removedCount;
      if (affected === 0) {
        showToast("info", t("No hidden lines were overlapped by upper layers."));
        return;
      }
      patchDoc({ objects: res.objects }, true);
      showToast(
        "info",
        t("Occluded hidden lines across {n} layers. Press Ctrl+Z to undo.", {
          n: affected,
        }),
      );
    },
    [latest, patchDoc, showToast, t],
  );

  const applyAdvanced = useCallback(
    (tool: AdvModifierTool, values: ParamValues, replace: boolean) => {
      const { doc: d, selectedIds: sel } = latest.current;
      const set = new Set(sel);
      const objs = d.objects.filter((o) => set.has(o.id));
      const jobs: Array<{ inputs: Polyline[][]; src: PlotObject[] }> =
        tool.input === "pair"
          ? objs.length >= 2
            ? [{ inputs: [placeObject(objs[0]), placeObject(objs[1])], src: objs.slice(0, 2) }]
            : []
          : objs.map((o) => ({ inputs: [placeObject(o)], src: [o] }));
      if (!jobs.length) {
        showToast("error", t("Select an object first."));
        return;
      }
      const created: Array<{ obj: PlotObject; before: string }> = [];
      let heavy = false;
      for (const job of jobs) {
        const res = tool.run(job.inputs, values);
        if (res === null) {
          heavy = true;
          continue;
        }
        if (!res.length) continue;
        const spacingParam =
          tool.id === "hatch"
            ? "spacing"
            : tool.id === "underlay" && values.fill
              ? "distance"
              : null;
        const spacingValue = spacingParam ? Number(values[spacingParam]) : NaN;
        const made = createDerivedObject(
          `${t(tool.label)}: ${job.src.map((o) => o.name).join(" / ")}`,
          res,
          job.src[0].penId,
        );
        created.push({
          obj: Number.isFinite(spacingValue)
            ? { ...made, fillSpacing: spacingValue }
            : made,
          before: job.src[0].id,
        });
      }
      if (!created.length) {
        showToast(
          "error",
          heavy
            ? t("The result is too heavy. Reduce the count, iterations or resolution.")
            : t("The modifier produced no lines for the selected objects."),
        );
        return;
      }
      if (tool.layer === "under") {
        const next: PlotObject[] = [];
        for (const o of d.objects) {
          for (const c of created) if (c.before === o.id) next.push(c.obj);
          next.push(o);
        }
        patchDoc({ objects: next });
        return;
      }
      const used = replace ? jobs.flatMap((j) => j.src.map((o) => o.id)) : [];
      replaceObjects(used, created.map((c) => c.obj));
    },
    [patchDoc, replaceObjects, showToast, latest, t],
  );

  const applyPalette = useCallback(
    (colors: string[]) => {
      const current = getPens(latest.current.doc);
      const next = colors.map((color, i) =>
        current[i]
          ? { ...current[i], color }
          : { id: `pen-${newId()}`, name: `${t("Pen")} ${i + 1}`, color },
      );
      patchDoc({ pens: [...next, ...current.slice(colors.length)] });
    },
    [patchDoc, latest, t],
  );

  const distributePens = useCallback(() => {
    const { doc: d, selectedIds: sel } = latest.current;
    const pensNow = getPens(d);
    const targets = new Set(sel.length ? sel : d.objects.map((o) => o.id));
    let n = 0;
    patchDoc({
      objects: d.objects.map((o) =>
        targets.has(o.id) ? { ...o, penId: pensNow[n++ % pensNow.length].id } : o,
      ),
    });
  }, [patchDoc, latest]);

  const applyClipToPaper = useCallback(
    (scope: "all" | "selection" = "all") => {
      const { doc: d, selectedIds: sel, machine } = latest.current;
      const targetIds = scope === "selection" && sel.length > 0 ? new Set(sel) : undefined;
      const res = clipObjectsToMargin(d.objects, d.paper, machine, targetIds);
      const changed = res.clippedCount + res.removedCount;
      if (changed === 0) {
        showToast(
          "info",
          d.paper
            ? t("All paths are already inside the paper margin.")
            : t("All paths are already inside the bed margin."),
        );
        return;
      }
      patchDoc({ objects: res.objects });
      showToast(
        "info",
        t("Clipped {n} object(s) to margin. Press Ctrl+Z to undo.", { n: changed }),
      );
    },
    [latest, patchDoc, showToast, t],
  );

  const applyReloop = useCallback(
    (scope: "all" | "selection" = "all") => {
      const { doc: d, selectedIds: sel } = latest.current;
      const targetIds = scope === "selection" && sel.length > 0 ? new Set(sel) : undefined;
      const res = reloopObjects(d.objects, {
        targetIds,
        seed: (Date.now() & 0x7fffffff) || 1337,
      });
      if (res.reloopedCount === 0) {
        showToast("info", t("No closed paths found to reloop."));
        return;
      }
      patchDoc({ objects: res.objects });
      showToast(
        "info",
        t("Shifted seam start points on {n} object(s). Press Ctrl+Z to undo.", {
          n: res.reloopedCount,
        }),
      );
    },
    [latest, patchDoc, showToast, t],
  );

  return {
    applyFill,
    applyBoolean,
    applyOffset,
    applyModifier,
    applyMask,
    applyOcclusion,
    applyClipToPaper,
    applyReloop,
    applyAdvanced,
    applyPalette,
    distributePens,
  };
}
