"use client";

import { useEffect, useState } from "react";

/** Tracks whether the user is dragging files over the window, for the drop overlay. */
export function useFileDragging() {
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    const onEnter = (e: DragEvent) => {
      if (hasFiles(e)) setDragging(true);
    };
    const onLeave = (e: DragEvent) => {
      if (e.relatedTarget === null) setDragging(false);
    };
    const off = () => setDragging(false);
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", off);
    window.addEventListener("dragend", off);
    window.addEventListener("blur", off);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", off);
      window.removeEventListener("dragend", off);
      window.removeEventListener("blur", off);
    };
  }, []);

  return { dragging, setDragging };
}
