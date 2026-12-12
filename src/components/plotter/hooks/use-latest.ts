"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { PlotDocument, PlotterMachineSettings } from "@/lib/plotter/types";

/** The editor state that long-lived callbacks need to read without re-subscribing. */
export type EditorSnapshot = {
  doc: PlotDocument;
  selectedIds: string[];
  machine: PlotterMachineSettings;
};

/** Keeps a ref pointing at the value from the most recent render. */
export function useLatest<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}
