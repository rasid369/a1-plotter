"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Hand, Maximize, Minus, Plus } from "lucide-react";
import { useT } from "@/lib/i18n";
import { ALIGN_BED_SIZE } from "@/lib/plotter/bed-alignment";
import {
  expandBedQuad,
  MAX_CALIBRATION_ROTATION,
  MAX_CALIBRATION_SHIFT,
  parseBedCalibration,
  type BedCalibration,
} from "@/lib/plotter/bed-calibration";
import { warpQuadToRect, type Quad, type RgbaImage } from "@/lib/plotter/homography";
import type { Point, Polyline } from "@/lib/plotter/types";

const MARGIN = Math.ceil(
  MAX_CALIBRATION_SHIFT + (ALIGN_BED_SIZE / 2) * Math.sin((MAX_CALIBRATION_ROTATION * Math.PI) / 180),
);
const SPAN = ALIGN_BED_SIZE + 2 * MARGIN;
const MAX_ZOOM = 8;

type View = { zoom: number; x: number; y: number };
const FIT: View = { zoom: 1, x: 0, y: 0 };

/** `x`/`y` are the offset of the content's top-left corner as a fraction of the viewport. */
function clampView(v: View): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, v.zoom));
  const c = (n: number) => Math.min(0, Math.max(1 - zoom, n));
  return { zoom, x: c(v.x), y: c(v.y) };
}

function zoomAt(v: View, factor: number, ax = 0.5, ay = 0.5): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, v.zoom * factor));
  const k = zoom / v.zoom;
  return clampView({ zoom, x: ax - (ax - v.x) * k, y: ay - (ay - v.y) * k });
}

const toolClass =
  "flex size-8 items-center justify-center text-[var(--editor-muted)] hover:bg-[var(--editor-panel-2)] hover:text-[var(--editor-text)] disabled:opacity-35";

export function BedCalibrationView({
  src,
  quad,
  paths,
  value,
  onChange,
}: {
  src: RgbaImage;
  quad: Quad;
  paths: Polyline[];
  value: BedCalibration;
  onChange: (c: BedCalibration) => void;
}) {
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<View>(FIT);
  const [panMode, setPanMode] = useState(false);
  const panning = panMode && view.zoom > 1;
  const drag = useRef<{ start: Point; value: BedCalibration; view: View; pan: boolean } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const size = 1200;
    const out = warpQuadToRect(src, expandBedQuad(quad, MARGIN), size, size);
    if (!out) return;
    canvas.width = canvas.height = size;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(out.data), size, size), 0, 0);
  }, [src, quad]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = box.getBoundingClientRect();
      const ax = (e.clientX - r.left) / r.width;
      const ay = (e.clientY - r.top) / r.height;
      setView((v) => zoomAt(v, e.deltaY < 0 ? 1.2 : 1 / 1.2, ax, ay));
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => box.removeEventListener("wheel", onWheel);
  }, []);

  const d = useMemo(() => {
    let s = "";
    for (const path of paths) {
      if (path.length < 2) continue;
      path.forEach((p, i) => {
        s += `${i ? "L" : "M"}${p.x.toFixed(2)} ${(ALIGN_BED_SIZE - p.y).toFixed(2)}`;
      });
    }
    return s;
  }, [paths]);

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { start: { x: e.clientX, y: e.clientY }, value, view, pan: panning || e.shiftKey || e.button !== 0 };
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    const size = boxRef.current?.clientWidth;
    if (!g || !size) return;
    const fx = (e.clientX - g.start.x) / size;
    const fy = (e.clientY - g.start.y) / size;
    if (g.pan) {
      setView(clampView({ ...g.view, x: g.view.x + fx, y: g.view.y + fy }));
      return;
    }
    const mm = ALIGN_BED_SIZE / g.view.zoom;
    const snap = (n: number) => Math.round(n * 10) / 10;
    onChange(parseBedCalibration({ ...g.value, x: snap(g.value.x + fx * mm), y: snap(g.value.y - fy * mm) }));
  };
  const onUp = () => {
    drag.current = null;
  };

  const inset = `${(-MARGIN / ALIGN_BED_SIZE) * 100}%`;
  const extent = `${(SPAN / ALIGN_BED_SIZE) * 100}%`;

  return (
    <div className="relative flex h-[42vh] min-h-48 items-center justify-center overflow-hidden rounded-xl border border-[var(--editor-line)] bg-black [container-type:size] md:h-[58vh]">
      <div
        ref={boxRef}
        role="img"
        aria-label={t("Drawing over the bed photo")}
        className={`relative size-[min(100cqw,100cqh)] touch-none overflow-hidden ${panning ? "cursor-grab" : "cursor-move"}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div
          className="absolute inset-0 origin-top-left"
          style={{ transform: `translate(${view.x * 100}%, ${view.y * 100}%) scale(${view.zoom})` }}
        >
          <canvas
            ref={canvasRef}
            className="absolute max-w-none"
            style={{
              left: inset,
              top: inset,
              width: extent,
              height: extent,
              transform: `translate(${(value.x / SPAN) * 100}%, ${(-value.y / SPAN) * 100}%) rotate(${-value.rotation}deg)`,
            }}
          />
          <svg
            viewBox={`0 0 ${ALIGN_BED_SIZE} ${ALIGN_BED_SIZE}`}
            className="pointer-events-none absolute inset-0 size-full overflow-hidden"
            aria-hidden
          >
            <path d={d} fill="none" stroke="#ff2d95" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
      </div>
      <div className="absolute bottom-3 left-3 z-10 flex flex-col overflow-hidden rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-panel)]/90 shadow-lg">
        <button type="button" title={t("Zoom in")} aria-label={t("Zoom in")} disabled={view.zoom >= MAX_ZOOM} onClick={() => setView((v) => zoomAt(v, 1.5))} className={toolClass}>
          <Plus className="size-4" />
        </button>
        <button type="button" title={t("Zoom out")} aria-label={t("Zoom out")} disabled={view.zoom <= 1} onClick={() => setView((v) => zoomAt(v, 1 / 1.5))} className={toolClass}>
          <Minus className="size-4" />
        </button>
        <button type="button" title={t("Fit photo")} aria-label={t("Fit photo")} disabled={view.zoom === 1} onClick={() => setView(FIT)} className={toolClass}>
          <Maximize className="size-4" />
        </button>
        <button type="button" title={t("Pan view")} aria-label={t("Pan view")} aria-pressed={panning} disabled={view.zoom === 1} onClick={() => setPanMode((p) => !p)} className={`${toolClass} aria-pressed:bg-[var(--editor-accent-dim)] aria-pressed:text-[var(--editor-accent)]`}>
          <Hand className="size-4" />
        </button>
      </div>
    </div>
  );
}
