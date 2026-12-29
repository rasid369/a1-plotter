"use client";

import { useEffect, type RefObject } from "react";
import type { PlotObject } from "@/lib/plotter/types";
import type { Tool } from "../editor-types";
import { isTypingTarget } from "./file-utils";
import { useLatest, type EditorSnapshot } from "./use-latest";

type Options = {
  latest: RefObject<EditorSnapshot>;
  tool: Tool;
  changeTool: (tool: Tool) => void;
  undo: () => void;
  redo: () => void;
  select: (ids: string[]) => void;
  updateMany: (
    ids: string[],
    patch: (o: PlotObject) => PlotObject,
    history?: boolean,
  ) => void;
  duplicateIds: (ids: string[]) => void;
  removeIds: (ids: string[]) => void;
  toggleSimulation: () => void;
  pauseSimulation: () => void;
  saveProject: () => void | Promise<void>;
  openImportPicker: () => void;
  fitView: () => void;
  /** Suspends every shortcut, for example while a modal dialog owns the keyboard. */
  disabled?: boolean;
};

/** Global keyboard shortcuts. Ignored while the user is typing in a form field. */
export function useShortcuts(options: Options) {
  // The listener is registered once and always reads the newest handlers.
  const opts = useLatest(options);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const o = opts.current;
      if (o.disabled) return;
      if (isTypingTarget(e.target)) {
        if (e.key === "Escape" && e.target instanceof HTMLElement)
          e.target.blur();
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const { doc: d, selectedIds: ids } = o.latest.current;

      if (mod) {
        if (key === "z") {
          e.preventDefault();
          if (e.shiftKey) o.redo();
          else o.undo();
        } else if (key === "y") {
          e.preventDefault();
          o.redo();
        } else if (key === "d") {
          e.preventDefault();
          if (ids.length) o.duplicateIds(ids);
        } else if (key === "a") {
          e.preventDefault();
          o.select(
            d.objects.filter((obj) => obj.visible && !obj.locked).map((obj) => obj.id),
          );
        } else if (key === "i") {
          e.preventDefault();
          o.openImportPicker();
        } else if (key === "s") {
          e.preventDefault();
          void o.saveProject();
        }
        return;
      }
      if (e.altKey) return;

      switch (e.key) {
        case "Delete":
        case "Backspace":
          if (ids.length) {
            e.preventDefault();
            o.removeIds(ids);
          }
          return;
        case "Escape":
          if (o.tool !== "select") o.changeTool("select");
          else o.select([]);
          o.pauseSimulation();
          return;
        case "ArrowLeft":
        case "ArrowRight":
        case "ArrowUp":
        case "ArrowDown": {
          const targets = d.objects.filter(
            (obj) => ids.includes(obj.id) && !obj.locked,
          );
          if (!targets.length) return;
          e.preventDefault();
          const step = e.shiftKey ? 1 : 0.1;
          const dx =
            e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
          const dy =
            e.key === "ArrowDown" ? -step : e.key === "ArrowUp" ? step : 0;
          o.updateMany(
            targets.map((obj) => obj.id),
            (obj) => ({
              ...obj,
              transform: {
                ...obj.transform,
                x: obj.transform.x + dx,
                y: obj.transform.y + dy,
              },
            }),
          );
          return;
        }
        case "Enter":
          if (e.target instanceof HTMLButtonElement) return;
          o.toggleSimulation();
          return;
        case "0":
          o.fitView();
          return;
      }
      if (e.shiftKey) return;
      if (key === "v") o.changeTool("select");
      else if (key === "h") o.changeTool("pan");
      else if (key === "t") o.changeTool("text");
      else if (key === "p") o.changeTool("freehand");
      else if (key === "l") o.changeTool("polyline");
      else if (key === "m") o.changeTool("measure");
      else if (key === "s") o.changeTool("shape");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [opts]);
}
