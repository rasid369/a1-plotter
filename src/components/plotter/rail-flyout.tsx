"use client";

import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/** Marks flyout panels so the tool rail's outside-click handler treats them as part of the rail. */
export const RAIL_FLYOUT_ATTR = "data-rail-popover";

const GAP = 8;
const MARGIN = 8;

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

/**
 * A panel anchored to a tool-rail button. It renders in a portal with fixed positioning so the
 * scrollable rail cannot clip it: beside the button on desktop, above it on small screens, and
 * always kept inside the viewport.
 */
export function RailFlyout({
  getAnchor,
  className,
  children,
  ...rest
}: {
  getAnchor: () => HTMLElement | null;
  className?: string;
  children: ReactNode;
  role?: string;
  "aria-label"?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ position: "fixed", left: 0, top: 0, visibility: "hidden" });

  const place = useCallback(() => {
    const anchor = getAnchor();
    const panel = ref.current;
    if (!anchor || !panel) return;
    const a = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pw = panel.offsetWidth;
    const ph = panel.offsetHeight;
    const beside = window.matchMedia("(min-width: 768px)").matches;
    const left = clamp(beside ? a.right + GAP : a.left, MARGIN, Math.max(MARGIN, vw - pw - MARGIN));
    const top = clamp(beside ? a.top : a.top - GAP - ph, MARGIN, Math.max(MARGIN, vh - ph - MARGIN));
    setStyle((prev) =>
      prev.left === left && prev.top === top && prev.visibility === "visible"
        ? prev
        : { position: "fixed", left, top, visibility: "visible" },
    );
  }, [getAnchor]);

  useLayoutEffect(() => {
    place();
    const panel = ref.current;
    const observer = panel ? new ResizeObserver(place) : null;
    if (panel) observer?.observe(panel);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [place]);

  return createPortal(
    <div
      ref={ref}
      {...{ [RAIL_FLYOUT_ATTR]: "" }}
      {...rest}
      style={{ ...style, maxHeight: `calc(100dvh - ${MARGIN * 2}px)` }}
      className={cn(
        "editor-scroll z-30 overflow-y-auto rounded-xl border border-[var(--editor-line-strong)] bg-[var(--editor-panel-2)] shadow-2xl shadow-black/50",
        className,
      )}
    >
      {children}
    </div>,
    document.body,
  );
}
