"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { LoaderCircle, Maximize, Minus, Plus } from "lucide-react";
import { useT } from "@/lib/i18n";
import { loadColorImage, rectifyBedPhoto } from "@/lib/plotter/bed-photo";
import {
  isDegenerateQuad,
  warpQuadToRect,
  type Quad,
  type RgbaImage,
} from "@/lib/plotter/homography";
import type { PlotterMachineSettings, Point } from "@/lib/plotter/types";
import { ActionButton } from "./editor-ui";

type Layout = { ox: number; oy: number; dw: number; dh: number; ww: number; wh: number };

type Props = {
  file: File;
  machine: PlotterMachineSettings;
  onApply: (image: RgbaImage) => void;
  onClose: () => void;
};

const CORNER_KEYS = [
  "Front left (origin)",
  "Front right",
  "Back right",
  "Back left",
] as const;

const HIT_PX = 22;
const LOUPE = 350;
const LOUPE_ZOOM = 3;
const MIN_ZOOM = 1;
const MAX_ZOOM = 8;

function fitLayout(
  wrapW: number,
  wrapH: number,
  imgW: number,
  imgH: number,
  zoom: number,
  pan: Point,
): Layout {
  const fit = Math.min(wrapW / imgW, wrapH / imgH);
  const dw = imgW * fit * zoom;
  const dh = imgH * fit * zoom;
  return {
    ox: (wrapW - dw) / 2 + pan.x,
    oy: (wrapH - dh) / 2 + pan.y,
    dw,
    dh,
    ww: wrapW,
    wh: wrapH,
  };
}

function clampPan(pan: Point, wrapW: number, wrapH: number, dw: number, dh: number): Point {
  const maxX = Math.max(0, (dw - wrapW) / 2 + 24);
  const maxY = Math.max(0, (dh - wrapH) / 2 + 24);
  return {
    x: Math.min(maxX, Math.max(-maxX, pan.x)),
    y: Math.min(maxY, Math.max(-maxY, pan.y)),
  };
}

function clientToImage(
  clientX: number,
  clientY: number,
  box: DOMRect,
  layout: Layout,
  imgW: number,
  imgH: number,
): Point {
  return {
    x: Math.min(imgW, Math.max(0, ((clientX - box.left - layout.ox) / layout.dw) * imgW)),
    y: Math.min(imgH, Math.max(0, ((clientY - box.top - layout.oy) / layout.dh) * imgH)),
  };
}

function defaultQuad(width: number, height: number): Quad {
  const x0 = width * 0.16;
  const x1 = width * 0.84;
  const y0 = height * 0.16;
  const y1 = height * 0.84;
  return [
    { x: x0, y: y1 },
    { x: x1, y: y1 },
    { x: x1, y: y0 },
    { x: x0, y: y0 },
  ];
}

function cross(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function isConvexQuad(pts: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const c = cross(pts[i], pts[(i + 1) % 4], pts[(i + 2) % 4]);
    if (Math.abs(c) < 1e-6) return false;
    const next = Math.sign(c);
    if (sign === 0) sign = next;
    else if (next !== sign) return false;
  }
  return true;
}

function asQuad(points: Point[]): Quad | null {
  if (points.length !== 4) return null;
  return points as unknown as Quad;
}

function rgbaUrl(image: RgbaImage, quality = 0.86): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
  return canvas.toDataURL("image/jpeg", quality);
}

export function BedPhotoDialog({ file, machine, onApply, onClose }: Props) {
  const t = useT();
  const wrapRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const loupeRef = useRef<HTMLCanvasElement>(null);
  const [src, setSrc] = useState<RgbaImage | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [points, setPoints] = useState<Point[]>([]);
  const [active, setActive] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [layout, setLayout] = useState<Layout | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const photoLoading = !error && !(url && src);
  const panDrag = useRef<{ x: number; y: number; pan: Point; moved: boolean } | null>(null);

  const corners = useMemo(
    () => CORNER_KEYS.map((key) => t(key)),
    [t],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (!src || points.length !== 4) return;
      const step = e.shiftKey ? 8 : 1;
      let dx = 0;
      let dy = 0;
      if (e.key === "ArrowLeft") dx = -step;
      else if (e.key === "ArrowRight") dx = step;
      else if (e.key === "ArrowUp") dy = -step;
      else if (e.key === "ArrowDown") dy = step;
      else if (e.key === "Tab") return;
      else return;
      e.preventDefault();
      setPoints((prev) => {
        const next = prev.map((p, i) =>
          i === active
            ? {
                x: Math.min(src.width, Math.max(0, p.x + dx)),
                y: Math.min(src.height, Math.max(0, p.y + dy)),
              }
            : p,
        );
        const quad = asQuad(next);
        return quad && isConvexQuad(quad) && !isDegenerateQuad(quad) ? next : prev;
      });
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose, src, points.length, active]);

  useEffect(() => {
    let alive = true;
    void loadColorImage(file)
      .then((img) => {
        if (!alive) return;
        setSrc(img);
        setPoints(defaultQuad(img.width, img.height));
        setActive(0);
        const nextUrl = rgbaUrl(img, 0.9);
        if (!nextUrl) throw new Error(t("Canvas is not available in this browser."));
        setUrl(nextUrl);
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : t("The photo could not be read."));
      });
    return () => {
      alive = false;
    };
  }, [file, t]);

  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || !src) return;
    const update = () => {
      const wrapBox = wrap.getBoundingClientRect();
      const next = fitLayout(wrapBox.width, wrapBox.height, src.width, src.height, zoom, pan);
      const clamped = clampPan(pan, next.ww, next.wh, next.dw, next.dh);
      if (clamped.x !== pan.x || clamped.y !== pan.y) {
        setPan(clamped);
        return;
      }
      setLayout(next);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [src, url, zoom, pan]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || !src) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const box = wrap.getBoundingClientRect();
      const cx = e.clientX - box.left;
      const cy = e.clientY - box.top;
      setZoom((prev) => {
        const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, prev * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
        if (next === prev) return prev;
        const before = fitLayout(box.width, box.height, src.width, src.height, prev, pan);
        const after = fitLayout(box.width, box.height, src.width, src.height, next, pan);
        const ix = (cx - before.ox) / before.dw;
        const iy = (cy - before.oy) / before.dh;
        setPan(
          clampPan(
            {
              x: cx - ix * after.dw - (box.width - after.dw) / 2,
              y: cy - iy * after.dh - (box.height - after.dh) / 2,
            },
            box.width,
            box.height,
            after.dw,
            after.dh,
          ),
        );
        if (next === MIN_ZOOM) setPan({ x: 0, y: 0 });
        return next;
      });
    };
    wrap.addEventListener("wheel", onWheel, { passive: false });
    return () => wrap.removeEventListener("wheel", onWheel);
  }, [src, pan]);

  useEffect(() => {
    const quad = asQuad(points);
    const handle = window.setTimeout(() => {
      if (!src || !quad || isDegenerateQuad(quad) || !isConvexQuad(quad)) {
        setPreview(null);
        return;
      }
      const out = warpQuadToRect(src, quad, 168, 168);
      setPreview(out ? rgbaUrl(out, 0.8) : null);
    }, drag === null ? 0 : 80);
    return () => window.clearTimeout(handle);
  }, [src, points, drag]);

  useEffect(() => {
    const canvas = loupeRef.current;
    if (!canvas || !src || !url || drag === null) return;
    const ctx = canvas.getContext("2d");
    const img = imgRef.current;
    if (!ctx || !img) return;
    const p = points[drag];
    if (!p) return;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = Math.round(LOUPE * dpr);
    canvas.height = Math.round(LOUPE * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, LOUPE, LOUPE);
    const sw = LOUPE / LOUPE_ZOOM;
    const sh = LOUPE / LOUPE_ZOOM;
    ctx.drawImage(img, p.x - sw / 2, p.y - sh / 2, sw, sh, 0, 0, LOUPE, LOUPE);
    ctx.strokeStyle = "#5eead4";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(LOUPE / 2, 10);
    ctx.lineTo(LOUPE / 2, LOUPE - 10);
    ctx.moveTo(10, LOUPE / 2);
    ctx.lineTo(LOUPE - 10, LOUPE / 2);
    ctx.stroke();
  }, [src, url, drag, points]);

  const ready = points.length === 4;
  const screenPoints =
    src && layout
      ? points.map((p) => ({
          x: layout.ox + (p.x / src.width) * layout.dw,
          y: layout.oy + (p.y / src.height) * layout.dh,
        }))
      : [];

  const moveCorner = (index: number, next: Point) => {
    setPoints((prev) => {
      const copy = prev.map((p, i) => (i === index ? next : p));
      const quad = asQuad(copy);
      if (!quad || !isConvexQuad(quad) || isDegenerateQuad(quad)) return prev;
      return copy;
    });
  };

  const hitIndex = (px: number, py: number) =>
    screenPoints.findIndex((q) => Math.hypot(q.x - px, q.y - py) <= HIT_PX);

  const zoomBy = (factor: number) => {
    const wrap = wrapRef.current;
    if (!wrap || !src) return;
    const box = wrap.getBoundingClientRect();
    setZoom((prev) => {
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, prev * factor));
      if (next === MIN_ZOOM) setPan({ x: 0, y: 0 });
      else {
        const before = fitLayout(box.width, box.height, src.width, src.height, prev, pan);
        const after = fitLayout(box.width, box.height, src.width, src.height, next, pan);
        const cx = box.width / 2;
        const cy = box.height / 2;
        const ix = (cx - before.ox) / before.dw;
        const iy = (cy - before.oy) / before.dh;
        setPan(
          clampPan(
            {
              x: cx - ix * after.dw - (box.width - after.dw) / 2,
              y: cy - iy * after.dh - (box.height - after.dh) / 2,
            },
            box.width,
            box.height,
            after.dw,
            after.dh,
          ),
        );
      }
      return next;
    });
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!src || !layout) return;
    const box = wrapRef.current?.getBoundingClientRect();
    if (!box) return;
    const px = e.clientX - box.left;
    const py = e.clientY - box.top;
    const hit = hitIndex(px, py);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (hit >= 0) {
      setActive(hit);
      setDrag(hit);
      panDrag.current = null;
      return;
    }
    panDrag.current = { x: e.clientX, y: e.clientY, pan, moved: false };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!src || !layout) return;
    const box = wrapRef.current?.getBoundingClientRect();
    if (!box) return;
    if (drag !== null) {
      moveCorner(drag, clientToImage(e.clientX, e.clientY, box, layout, src.width, src.height));
      return;
    }
    const start = panDrag.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < 4) return;
    start.moved = true;
    setPan(clampPan({ x: start.pan.x + dx, y: start.pan.y + dy }, layout.ww, layout.wh, layout.dw, layout.dh));
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const start = panDrag.current;
    panDrag.current = null;
    setDrag(null);
    if (!start || start.moved || !src || !layout) return;
    const box = wrapRef.current?.getBoundingClientRect();
    if (!box) return;
    moveCorner(active, clientToImage(e.clientX, e.clientY, box, layout, src.width, src.height));
  };

  const apply = () => {
    const quad = asQuad(points);
    if (!src || !quad) return;
    if (isDegenerateQuad(quad) || !isConvexQuad(quad)) {
      setError(t("The four corners are too close or nearly in a line. Mark the four bed corners again."));
      return;
    }
    setBusy(true);
    const out = rectifyBedPhoto(src, quad, machine.bedWidth, machine.bedHeight);
    setBusy(false);
    if (!out) {
      setError(t("The four corners are too close or nearly in a line. Mark the four bed corners again."));
      return;
    }
    onApply(out);
  };

  const loupeSide =
    drag !== null && screenPoints[drag]
      ? screenPoints[drag].x > (layout ? layout.ox + layout.dw / 2 : 0)
        ? "left"
        : "right"
      : "right";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-busy={photoLoading}
        aria-label={t("Align bed photo")}
        className="flex max-h-[92vh] w-full max-w-5xl flex-col gap-3 rounded-2xl border border-[var(--editor-line-strong)] bg-[var(--editor-panel)] p-4 shadow-2xl"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">{t("Align bed photo")}</h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--editor-muted)]">
              {t("Drag each handle onto a bed corner. Front left is the origin (X0 Y0).")}
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-[var(--editor-line)] bg-[var(--editor-bg)] px-2 py-1.5">
            <svg viewBox="0 0 56 56" className="size-12" aria-hidden>
              <rect x="4" y="4" width="48" height="48" rx="3" fill="#1a2228" stroke="#5eead4" strokeWidth="1.2" />
              <text x="28" y="14" textAnchor="middle" fontSize="6" fill="#94a3b8">
                {t("Back")}
              </text>
              <text x="28" y="50" textAnchor="middle" fontSize="6" fill="#94a3b8">
                {t("Front")}
              </text>
              {(
                [
                  [12, 44, 0],
                  [44, 44, 1],
                  [44, 12, 2],
                  [12, 12, 3],
                ] as const
              ).map(([cx, cy, i]) => (
                <g key={i}>
                  <circle cx={cx} cy={cy} r="3.4" fill={active === i ? "#5eead4" : "#334155"} />
                  <text x={cx} y={cy + 1.8} textAnchor="middle" fontSize="5" fill={active === i ? "#04201c" : "#e2e8f0"}>
                    {i + 1}
                  </text>
                </g>
              ))}
            </svg>
            <div className="text-[11px] leading-snug text-[var(--editor-muted)]">
              <div className="font-medium text-[var(--editor-text)]">{t("Bed orientation")}</div>
              <div>{t("Origin is the front-left corner.")}</div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {corners.map((label, i) => (
            <button
              key={label}
              type="button"
              onClick={() => setActive(i)}
              className={`rounded-full border px-2.5 py-1 text-[11px] ${
                active === i
                  ? "border-[var(--editor-accent)] bg-[var(--editor-accent)]/15 text-[var(--editor-text)]"
                  : "border-[var(--editor-line-strong)] text-[var(--editor-muted)] hover:text-[var(--editor-text)]"
              }`}
            >
              {i + 1} · {label}
            </button>
          ))}
        </div>

        <div className="grid min-h-0 flex-1 gap-3 md:grid-cols-[minmax(0,1fr)_11rem]">
          <div
            ref={wrapRef}
            tabIndex={0}
            className="relative h-[58vh] min-h-48 touch-none overflow-hidden rounded-xl border border-[var(--editor-line)] bg-black outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => {
              panDrag.current = null;
              setDrag(null);
            }}
          >
            {photoLoading && (
              <div
                role="status"
                aria-live="polite"
                className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 text-[var(--editor-muted)]"
              >
                <LoaderCircle className="size-6 animate-spin text-[var(--editor-accent)]" />
                <span className="text-xs">{t("Loading...")}</span>
              </div>
            )}
            {url && src && (
              <>
                
                <img
                  ref={imgRef}
                  src={url}
                  alt=""
                  className="absolute max-w-none"
                  style={
                    layout
                      ? { left: layout.ox, top: layout.oy, width: layout.dw, height: layout.dh }
                      : { visibility: "hidden" }
                  }
                  draggable={false}
                />
                {layout && screenPoints.length === 4 && (
                  <svg className="pointer-events-none absolute inset-0 h-full w-full">
                    <path
                      d={`M0 0 H${layout.ww} V${layout.wh} H0 Z M ${screenPoints
                        .map((p) => `${p.x} ${p.y}`)
                        .join(" L ")} Z`}
                      fill="rgba(0,0,0,0.48)"
                      fillRule="evenodd"
                    />
                    <polygon
                      points={screenPoints.map((p) => `${p.x},${p.y}`).join(" ")}
                      fill="rgba(94,234,212,0.08)"
                      stroke="#5eead4"
                      strokeWidth={1.6}
                    />
                    {screenPoints.map((p, i) => (
                      <g key={i}>
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r={active === i || drag === i ? 11 : 9}
                          fill="#04201c"
                          stroke="#5eead4"
                          strokeWidth={active === i || drag === i ? 2.6 : 2}
                        />
                        <text
                          x={p.x}
                          y={p.y + 3.5}
                          textAnchor="middle"
                          fontSize={10}
                          fill="#5eead4"
                          fontFamily="ui-sans-serif, system-ui, sans-serif"
                        >
                          {i + 1}
                        </text>
                        <text
                          x={p.x}
                          y={i < 2 ? p.y + 24 : p.y - 16}
                          textAnchor="middle"
                          fontSize={10}
                          fill="#e2e8f0"
                          fontFamily="ui-sans-serif, system-ui, sans-serif"
                        >
                          {corners[i]}
                        </text>
                      </g>
                    ))}
                  </svg>
                )}
                {drag !== null && (
                  <canvas
                    ref={loupeRef}
                    width={LOUPE}
                    height={LOUPE}
                    className={`pointer-events-none absolute top-3 size-[208px] rounded-full border-2 border-[#5eead4] shadow-lg ${
                      loupeSide === "left" ? "left-3" : "right-3"
                    }`}
                  />
                )}
              </>
            )}
            {url && src && (
            <div
              className="absolute bottom-3 left-3 z-10 flex flex-col overflow-hidden rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-panel)]/90 shadow-lg"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                title={t("Zoom in")}
                aria-label={t("Zoom in")}
                disabled={zoom >= MAX_ZOOM}
                onClick={() => zoomBy(1.25)}
                className="flex size-8 items-center justify-center text-[var(--editor-muted)] hover:bg-[var(--editor-panel-2)] hover:text-[var(--editor-text)] disabled:opacity-35"
              >
                <Plus className="size-4" />
              </button>
              <button
                type="button"
                title={t("Zoom out")}
                aria-label={t("Zoom out")}
                disabled={zoom <= MIN_ZOOM}
                onClick={() => zoomBy(1 / 1.25)}
                className="flex size-8 items-center justify-center text-[var(--editor-muted)] hover:bg-[var(--editor-panel-2)] hover:text-[var(--editor-text)] disabled:opacity-35"
              >
                <Minus className="size-4" />
              </button>
              <button
                type="button"
                title={t("Fit photo")}
                aria-label={t("Fit photo")}
                disabled={zoom === 1 && pan.x === 0 && pan.y === 0}
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className="flex size-8 items-center justify-center text-[var(--editor-muted)] hover:bg-[var(--editor-panel-2)] hover:text-[var(--editor-text)] disabled:opacity-35"
              >
                <Maximize className="size-4" />
              </button>
            </div>
            )}
          </div>

          <aside className="flex flex-col gap-2">
            <span className="text-[11px] text-[var(--editor-muted)]">{t("Top-down preview")}</span>
            <div className="overflow-hidden rounded-lg border border-[var(--editor-line)] bg-black">
              {preview ? (
               
                <img src={preview} alt="" className="block aspect-square w-full object-cover" />
              ) : (
                <div className="flex aspect-square items-center justify-center px-2 text-center text-[11px] text-[var(--editor-muted)]">
                  {photoLoading ? t("Loading...") : t("Adjust the corners to see the flattened bed.")}
                </div>
              )}
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
              {t("Scroll to zoom. Drag the photo to pan. Arrow keys nudge the selected corner. Hold Shift for a larger step.")}
            </p>
          </aside>
        </div>

        {error && <p className="text-xs text-[var(--editor-danger)]">{error}</p>}
        <div className="flex justify-end gap-2">
          <ActionButton
            onClick={() => {
              if (!src) return;
              setPoints(defaultQuad(src.width, src.height));
              setActive(0);
              setError(null);
            }}
            disabled={!src}
          >
            {t("Reset corners")}
          </ActionButton>
          <ActionButton onClick={onClose}>{t("Cancel")}</ActionButton>
          <ActionButton tone="primary" onClick={apply} disabled={!ready || busy}>
            {t("Apply")}
          </ActionButton>
        </div>
      </div>
    </div>
  );
}
