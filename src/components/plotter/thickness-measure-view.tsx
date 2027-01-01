"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ImagePlus, LoaderCircle, Maximize, Minus, Plus, Smartphone } from "lucide-react";
import { useT } from "@/lib/i18n";
import { findBedAlignment } from "@/lib/plotter/bed-alignment-client";
import { loadColorImage } from "@/lib/plotter/bed-photo";
import { IMAGE_FILE_ACCEPT, isSupportedRasterImage } from "@/lib/plotter/image-file";
import { MAX_SURFACE_HEIGHT, measureSurfaceHeight, surfaceGuide, type SurfaceView } from "@/lib/plotter/surface-height";
import type { Point } from "@/lib/plotter/types";
import { ActionButton } from "./editor-ui";
import { PhonePhotoDialog } from "./phone-photo-dialog";

export type MeasurePhoto = Omit<SurfaceView, "point"> & { url: string; width: number; height: number };

const MAX_ZOOM = 10;
const ORIGIN: Point = { x: 0, y: 0 };

function PhotoPicker({
  label,
  photo,
  point,
  guide,
  onPick,
}: {
  label: string;
  photo: MeasurePhoto;
  point: Point | null;
  guide?: [Point, Point] | null;
  onPick: (p: Point) => void;
}) {
  const t = useT();
  const wrapRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; pan: Point; moved: boolean } | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [view, setView] = useState({ zoom: 1, pan: ORIGIN });
  const fit = Math.min(box.w / photo.width, box.h / photo.height) || 0;
  const k = fit * view.zoom;
  const ox = (box.w - photo.width * k) / 2 + view.pan.x;
  const oy = (box.h - photo.height * k) / 2 + view.pan.y;
  const toScreen = (p: Point) => ({ x: ox + p.x * k, y: oy + p.y * k });
  const clampPoint = (p: Point) => ({
    x: Math.min(photo.width, Math.max(0, p.x)),
    y: Math.min(photo.height, Math.max(0, p.y)),
  });

  const clampPan = (pan: Point, zoom: number): Point => {
    const mx = Math.max(0, (photo.width * fit * zoom - box.w) / 2 + (zoom > 1 ? 40 : 0));
    const my = Math.max(0, (photo.height * fit * zoom - box.h) / 2 + (zoom > 1 ? 40 : 0));
    return { x: Math.min(mx, Math.max(-mx, pan.x)), y: Math.min(my, Math.max(-my, pan.y)) };
  };

  const zoomAt = (factor: number, cx: number, cy: number) => {
    setView((prev) => {
      const zoom = Math.min(MAX_ZOOM, Math.max(1, prev.zoom * factor));
      const r = zoom / prev.zoom;
      const dx = cx - box.w / 2;
      const dy = cy - box.h / 2;
      return { zoom, pan: clampPan({ x: dx - (dx - prev.pan.x) * r, y: dy - (dy - prev.pan.y) * r }, zoom) };
    });
  };
  const zoomRef = useRef(zoomAt);

  useLayoutEffect(() => {
    zoomRef.current = zoomAt;
  });

  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const update = () => setBox({ w: wrap.clientWidth, h: wrap.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(wrap);
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = wrap.getBoundingClientRect();
      zoomRef.current(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top);
    };
    wrap.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      observer.disconnect();
      wrap.removeEventListener("wheel", onWheel);
    };
  }, []);

  const mark = point && toScreen(point);
  const focus = mark && mark.x >= 0 && mark.y >= 0 && mark.x <= box.w && mark.y <= box.h ? mark : { x: box.w / 2, y: box.h / 2 };
  const line = guide?.map(toScreen);
  const tools = [
    { label: t("Zoom in"), Icon: Plus, off: view.zoom >= MAX_ZOOM, run: () => zoomAt(1.4, focus.x, focus.y) },
    { label: t("Zoom out"), Icon: Minus, off: view.zoom <= 1, run: () => zoomAt(1 / 1.4, focus.x, focus.y) },
    { label: t("Fit photo"), Icon: Maximize, off: view.zoom === 1, run: () => setView({ zoom: 1, pan: ORIGIN }) },
  ];

  return (
    <div
      ref={wrapRef}
      role="application"
      aria-label={label}
      tabIndex={0}
      className="relative h-[36vh] min-h-48 cursor-crosshair touch-none select-none overflow-hidden rounded-xl border border-[var(--editor-line)] bg-black outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)] md:h-[56vh]"
      onKeyDown={(e) => {
        if (!point || !k) return;
        const step = (e.shiftKey ? 8 : 1) / k;
        const d: Record<string, [number, number]> = {
          ArrowLeft: [-step, 0],
          ArrowRight: [step, 0],
          ArrowUp: [0, -step],
          ArrowDown: [0, step],
        };
        const m = d[e.key];
        if (!m) return;
        e.preventDefault();
        onPick(clampPoint({ x: point.x + m[0], y: point.y + m[1] }));
      }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, pan: view.pan, moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        if (!d.moved && Math.hypot(dx, dy) < 4) return;
        d.moved = true;
        setView({ zoom: view.zoom, pan: clampPan({ x: d.pan.x + dx, y: d.pan.y + dy }, view.zoom) });
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        if (!d || d.moved || !k) return;
        const r = e.currentTarget.getBoundingClientRect();
        const p = { x: (e.clientX - r.left - 1 - ox) / k, y: (e.clientY - r.top - 1 - oy) / k };
        if (p.x >= 0 && p.y >= 0 && p.x <= photo.width && p.y <= photo.height) onPick(p);
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
    >
      <img
        src={photo.url}
        alt=""
        draggable={false}
        className="pointer-events-none absolute max-w-none"
        style={{ left: ox, top: oy, width: photo.width * k, height: photo.height * k }}
      />
      <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
        {line && (
          <line x1={line[0].x} y1={line[0].y} x2={line[1].x} y2={line[1].y} stroke="#facc15" strokeWidth={1.5} strokeDasharray="5 4" />
        )}
        {mark && (
          <g transform={`translate(${mark.x} ${mark.y})`} fill="none">
            <path d="M-14 0H-4M4 0H14M0 -14V-4M0 4V14" stroke="#000" strokeWidth={4} />
            <path d="M-14 0H-4M4 0H14M0 -14V-4M0 4V14" stroke="#5eead4" strokeWidth={2} />
            <circle r={1.5} fill="#5eead4" />
          </g>
        )}
      </svg>
      <span className="pointer-events-none absolute left-2 top-2 rounded-md bg-black/70 px-2 py-1 text-[11px] text-white">
        {label}
      </span>
      <div
        className="absolute bottom-2 left-2 flex flex-col overflow-hidden rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-panel)]/90"
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        {tools.map(({ label: name, Icon, off, run }) => (
          <button
            key={name}
            type="button"
            title={name}
            aria-label={name}
            disabled={off}
            onClick={run}
            className="flex size-8 items-center justify-center text-[var(--editor-muted)] hover:bg-[var(--editor-panel-2)] hover:text-[var(--editor-text)] disabled:opacity-35"
          >
            <Icon className="size-4" />
          </button>
        ))}
      </div>
    </div>
  );
}

export function ThicknessMeasureView({
  first,
  onDone,
  onCancel,
  onPhoneOpen,
}: {
  first: MeasurePhoto;
  onDone: (height: number) => void;
  onCancel: () => void;
  onPhoneOpen: (open: boolean) => void;
}) {
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const run = useRef(0);
  const [second, setSecond] = useState<MeasurePhoto | null>(null);
  const [a, setA] = useState<Point | null>(null);
  const [b, setB] = useState<Point | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () => () => {
      run.current++;
    },
    [],
  );

  const load = async (file: File | undefined) => {
    if (!file) return;
    if (!isSupportedRasterImage(file)) {
      setError(t("Use a JPG, PNG, WebP or HEIC photo of the bed."));
      return;
    }
    const id = ++run.current;
    setLoading(true);
    setError(null);
    setSecond(null);
    setB(null);
    try {
      const img = await loadColorImage(file);
      const found = await findBedAlignment(file, img);
      if (id !== run.current) return;
      if (!found.quad) {
        setError(t("The bed markers were not found in the second photo. Choose a photo that shows the whole bed."));
        return;
      }
      if (!found.camera) {
        setError(t("Thickness correction is not available for this photo."));
        return;
      }
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error(t("Canvas is not available in this browser."));
      ctx.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
      setSecond({
        url: canvas.toDataURL("image/jpeg", 0.9),
        width: img.width,
        height: img.height,
        quad: found.quad,
        camera: found.camera,
      });
    } catch (err) {
      if (id === run.current) setError(err instanceof Error ? err.message : t("The photo could not be read."));
    } finally {
      if (id === run.current) setLoading(false);
    }
  };

  const result = second && a && b ? measureSurfaceHeight({ ...first, point: a }, { ...second, point: b }) : null;
  const message =
    error ??
    (!second
      ? t("Choose a second photo of the same setup.")
      : !result
        ? t("Mark the same point in both photos. Scroll to zoom, drag to pan, and use the arrow keys to nudge.")
        : result.ok
          ? t("Measured thickness: {mm} mm", { mm: result.height })
          : result.reason === "angle"
            ? t("The two photos were taken from angles that are too similar. Choose a photo from another side.")
            : result.reason === "range"
              ? t("The measured thickness is outside 0 to {max} mm. Check the marked points.", { max: MAX_SURFACE_HEIGHT })
              : t("The two points do not match. Mark the same spot in both photos, along the dashed line."));
  const failed = !!error || (!!result && !result.ok);
  const pick = () => fileRef.current?.click();
  const [phone, setPhone] = useState(false);
  const showPhone = (open: boolean) => {
    setPhone(open);
    onPhoneOpen(open);
  };

  return (
    <>
      {phone &&
        createPortal(
          // React events bubble through portals to the backdrop of the parent dialog.
          <div onMouseDown={(e) => e.stopPropagation()}>
            <PhonePhotoDialog
              onClose={() => showPhone(false)}
              onPhoto={(file) => {
                showPhone(false);
                void load(file);
              }}
            />
          </div>,
          document.body,
        )}
      <input
        ref={fileRef}
        type="file"
        accept={IMAGE_FILE_ACCEPT}
        aria-label={t("Second photo")}
        className="hidden"
        onChange={(e) => {
          void load(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <div className="grid shrink-0 gap-3 md:min-h-0 md:shrink md:grid-cols-2">
        <PhotoPicker label={t("First photo")} photo={first} point={a} onPick={setA} />
        {second ? (
          <PhotoPicker
            label={t("Second photo")}
            photo={second}
            point={b}
            guide={a ? surfaceGuide({ ...first, point: a }, second) : null}
            onPick={setB}
          />
        ) : (
          <div className="flex h-[36vh] min-h-48 items-center justify-center rounded-xl border border-dashed border-[var(--editor-line-strong)] bg-[var(--editor-bg)] md:h-[56vh]">
            {loading ? (
              <span role="status" className="flex items-center gap-2 text-xs text-[var(--editor-muted)]">
                <LoaderCircle className="size-4 animate-spin text-[var(--editor-accent)]" />
                {t("Looking for bed markers...")}
              </span>
            ) : (
              <div className="flex flex-col gap-2">
                <ActionButton onClick={pick}>
                  <ImagePlus className="size-4" aria-hidden />
                  {t("Choose second photo")}
                </ActionButton>
                <ActionButton onClick={() => showPhone(true)}>
                  <Smartphone className="size-4" aria-hidden />
                  {t("Photo from phone")}
                </ActionButton>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p
          role="status"
          aria-live="polite"
          className={`min-w-0 grow basis-full text-xs leading-relaxed sm:basis-64 ${failed ? "text-amber-300" : result?.ok ? "font-medium text-[var(--editor-accent)]" : "text-[var(--editor-muted)]"}`}
        >
          {message}
        </p>
        <div className="ml-auto flex flex-wrap justify-end gap-2">
          {second && (
            <>
              <ActionButton onClick={pick}>{t("Change photo")}</ActionButton>
              <ActionButton onClick={() => showPhone(true)}>{t("Photo from phone")}</ActionButton>
            </>
          )}
          <ActionButton onClick={onCancel}>{t("Cancel")}</ActionButton>
          <ActionButton tone="primary" disabled={!result?.ok} onClick={() => result?.ok && onDone(result.height)}>
            {t("Use thickness")}
          </ActionButton>
        </div>
      </div>
    </>
  );
}
