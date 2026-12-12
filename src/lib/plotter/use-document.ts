"use client";

import { useMemo, useReducer } from "react";
import { docReducer, duplicateObject, INITIAL_DOC_STATE } from "./document";
import type { PlotDocument, PlotObject } from "./types";

export type ObjectPatch = Partial<PlotObject> | ((o: PlotObject) => PlotObject);

function applyPatch(o: PlotObject, patch: ObjectPatch): PlotObject {
  return typeof patch === "function" ? patch(o) : { ...o, ...patch };
}

export function useDocument() {
  const [state, dispatch] = useReducer(docReducer, INITIAL_DOC_STATE);

  const actions = useMemo(() => {
    const mutate = (fn: (d: PlotDocument) => PlotDocument, history = true) =>
      dispatch({ type: "mutate", fn, history });

    return {
      mutate,
      checkpoint: () => dispatch({ type: "checkpoint" }),
      select: (ids: string[]) => dispatch({ type: "select", ids }),
      undo: () => dispatch({ type: "undo" }),
      redo: () => dispatch({ type: "redo" }),
      load: (doc: PlotDocument) => dispatch({ type: "load", doc }),
      patchDoc: (patch: Partial<PlotDocument>, history = true) =>
        mutate((d) => ({ ...d, ...patch }), history),
      rename: (name: string) => mutate((d) => ({ ...d, name }), false),
      addObject: (obj: PlotObject) => {
        mutate((d) => ({ ...d, objects: [...d.objects, obj] }));
        dispatch({ type: "select", ids: [obj.id] });
      },
      update: (id: string, patch: ObjectPatch, history = true) =>
        mutate(
          (d) => ({
            ...d,
            objects: d.objects.map((o) => (o.id === id ? applyPatch(o, patch) : o)),
          }),
          history,
        ),
      updateMany: (ids: string[], patch: ObjectPatch, history = true) => {
        const set = new Set(ids);
        mutate(
          (d) => ({
            ...d,
            objects: d.objects.map((o) => (set.has(o.id) ? applyPatch(o, patch) : o)),
          }),
          history,
        );
      },
      remove: (ids: string[]) => {
        const set = new Set(ids);
        mutate((d) => ({ ...d, objects: d.objects.filter((o) => !set.has(o.id)) }));
      },
      replaceObjects: (removeIds: string[], added: PlotObject[]) => {
        const set = new Set(removeIds);
        mutate((d) => ({ ...d, objects: [...d.objects.filter((o) => !set.has(o.id)), ...added] }));
        dispatch({ type: "select", ids: added.map((o) => o.id) });
      },
      duplicate: (objects: PlotObject[]) => {
        const copies = objects.map((o) => duplicateObject(o));
        mutate((d) => ({ ...d, objects: [...d.objects, ...copies] }));
        dispatch({ type: "select", ids: copies.map((c) => c.id) });
      },
      reorder: (id: string, direction: "up" | "down") =>
        mutate((d) => {
          const i = d.objects.findIndex((o) => o.id === id);
          const j = direction === "up" ? i + 1 : i - 1;
          if (i < 0 || j < 0 || j >= d.objects.length) return d;
          const objects = d.objects.slice();
          [objects[i], objects[j]] = [objects[j], objects[i]];
          return { ...d, objects };
        }),
    };
  }, []);

  return {
    doc: state.doc,
    selectedIds: state.selectedIds,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    ...actions,
  };
}
