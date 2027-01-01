"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { LoaderCircle, Maximize, Minus, Plus, ScanLine } from "lucide-react";
import { InfoTooltip, TooltipProvider } from "@/components/ui/tooltip";
import { useT } from "@/lib/i18n";
import { BED_MARKERS, supportsBedAlignment, type BedAlignment } from "@/lib/plotter/bed-alignment";
import { findBedAlignment } from "@/lib/plotter/bed-alignment-client";
import {
  calibrateBedQuad,
  isCalibrated,
  loadBedCalibration,
  MAX_CALIBRATION_ROTATION,
  MAX_CALIBRATION_SHIFT,
  NO_CALIBRATION,
  parseBedCalibration,
  saveBedCalibration,
  type BedCalibration,
} from "@/lib/plotter/bed-calibration";
import { loadColorImage, rectifyBedPhoto } from "@/lib/plotter/bed-photo";
import {
  isDegenerateQuad,
  warpQuadToRect,
  type Quad,
  type RgbaImage,
} from "@/lib/plotter/homography";
import { raiseBedQuad } from "@/lib/plotter/surface-height";
import type { PlotterMachineSettings, Point, Polyline } from "@/lib/plotter/types";
import { BedCalibrationView } from "./bed-calibration-view";
import { ActionButton } from "./editor-ui";
import { StudioNumberField } from "./inspector-card";
import { SurfaceHeightField } from "./surface-height-field";
import { ThicknessMeasureView } from "./thickness-measure-view";

const NO_PATHS: Polyline[] = [];

type Layout = { ox: number; oy: number; dw: number; dh: number; ww: number; wh: number };

type Props = {
  file: File;
  machine: PlotterMachineSettings;
  /** Drawing in bed millimetres, shown while calibrating. */
  paths?: Polyline[];
  surfaceHeight?: number;
  onApply: (image: RgbaImage, surfaceHeight: number) => void;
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

export function BedPhotoDialog({ file, machine, paths = NO_PATHS, surfaceHeight = 0, onApply, onClose }: Props) {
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
  const [detected, setDetected] = useState<{ src: RgbaImage; result: BedAlignment } | null>(null);
  const photoLoading = !error && !(url && src);
  const panDrag = useRef<{ x: number; y: number; pan: Point; moved: boolean } | null>(null);
  const edited = useRef(false);
  const autoSupported = supportsBedAlignment(machine.bedWidth, machine.bedHeight);
  const auto = autoSupported && detected && detected.src === src ? detected.result : null;
  const [calibration, setCalibration] = useState<BedCalibration>(loadBedCalibration);
  const [calibrating, setCalibrating] = useState(false);
  const [thickness, setThickness] = useState(surfaceHeight);
  const [measuring, setMeasuring] = useState(false);
  const phoneOpen = useRef(false);
  const bedQuad = auto?.quad ?? null;
  const camera = auto?.camera;
  const detectedQuad = useMemo(
    () => (bedQuad ? raiseBedQuad(bedQuad, camera, thickness) : null),
    [bedQuad, camera, thickness],
  );
  const showMeasure = measuring && !!bedQuad && !!camera;
  const autoQuad = useMemo(
    () => (detectedQuad ? calibrateBedQuad(detectedQuad, calibration) : null),
    [detectedQuad, calibration],
  );
  const showCalibration = calibrating && !!detectedQuad;
  const autoApplied =
    !!autoQuad && points.length === 4 && autoQuad.every((p, i) => p.x === points[i].x && p.y === points[i].y);

  const corners = useMemo(
    () => CORNER_KEYS.map((key) => t(key)),
    [t],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (phoneOpen.current) return;
      const typing = e.target instanceof HTMLInputElement;
      if (e.key === "Escape") {
        if (typing) return;
        if (showMeasure) setMeasuring(false);
        else if (showCalibration) setCalibrating(false);
        else onClose();
        return;
      }
      if (typing || showMeasure || !src || points.length !== 4) return;
      if (showCalibration && detectedQuad) {
        const mm = e.shiftKey ? 1 : 0.1;
        const mx = e.key === "ArrowLeft" ? -mm : e.key === "ArrowRight" ? mm : 0;
        const my = e.key === "ArrowDown" ? -mm : e.key === "ArrowUp" ? mm : 0;
        if (!mx && !my) return;
        e.preventDefault();
        const next = parseBedCalibration({ ...calibration, x: calibration.x + mx, y: calibration.y + my });
        setCalibration(next);
        setPoints(calibrateBedQuad(detectedQuad, next));
        return;
      }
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
      edited.current = true;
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
  }, [onClose, src, points.length, active, showCalibration, showMeasure, detectedQuad, calibration]);

  useEffect(() => {
    let alive = true;
    void loadColorImage(file)
      .then((img) => {
        if (!alive) return;
        edited.current = false;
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

  useEffect(() => {
    if (!src || !autoSupported) return;
    let alive = true;
    void findBedAlignment(file, src)
      .catch((): BedAlignment => ({ quad: null, markers: [], failure: "markers" }))
      .then((result) => {
        if (!alive) return;
        const saved = loadBedCalibration();
        setCalibration(saved);
        setCalibrating(false);
        setDetected({ src, result });
        if (result.quad && !edited.current) {
          setPoints(calibrateBedQuad(raiseBedQuad(result.quad, result.camera, surfaceHeight), saved));
        }
      });
    return () => {
      alive = false;
    };
  }, [file, src, autoSupported, surfaceHeight]);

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
  }, [src, url, zoom, pan, showCalibration, showMeasure]);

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
  }, [src, pan, showCalibration, showMeasure]);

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
    edited.current = true;
    setPoints((prev) => {
      const copy = prev.map((p, i) => (i === index ? next : p));
      const quad = asQuad(copy);
      if (!quad || !isConvexQuad(quad) || isDegenerateQuad(quad)) return prev;
      return copy;
    });
  };

  const updateCalibration = (next: BedCalibration) => {
    if (!detectedQuad) return;
    const c = parseBedCalibration(next);
    setCalibration(c);
    setPoints(calibrateBedQuad(detectedQuad, c));
  };

  const updateThickness = (next: number) => {
    if (!bedQuad) return;
    edited.current = false;
    setThickness(next);
    setPoints(calibrateBedQuad(raiseBedQuad(bedQuad, camera, next), calibration));
    setError(null);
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
      edited.current = true;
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
    if (detectedQuad) saveBedCalibration(calibration);
    onApply(out, thickness);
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
        className="flex max-h-[92vh] w-full max-w-5xl flex-col gap-3 overflow-y-auto rounded-2xl border border-[var(--editor-line-strong)] bg-[var(--editor-panel)] p-4 shadow-2xl"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">{t("Align bed photo")}</h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--editor-muted)]">
              {showMeasure
                ? t("Leave the object in place and take a second photo from a clearly different angle. Then click the same point on top of the object in both photos.")
                : showCalibration
                ? t("Drag the photo or use the arrow keys until the plotted lines sit under the pink drawing. Scroll to zoom, hold Shift and drag to pan.")
                : t("Drag each handle onto a bed corner. Front left is the origin (X0 Y0).")}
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

        <div className={showCalibration || showMeasure ? "hidden" : "flex flex-wrap items-center gap-1.5"}>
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

        {showMeasure && url && src && bedQuad && camera ? (
          <ThicknessMeasureView
            first={{ url, width: src.width, height: src.height, quad: bedQuad, camera }}
            onCancel={() => setMeasuring(false)}
            onPhoneOpen={(open) => {
              phoneOpen.current = open;
            }}
            onDone={(h) => {
              updateThickness(h);
              setMeasuring(false);
            }}
          />
        ) : (
        <div className="grid shrink-0 gap-3 md:min-h-0 md:flex-1 md:shrink md:grid-cols-[minmax(0,1fr)_11rem]">
          {showCalibration && src && detectedQuad ? (
            <BedCalibrationView
              src={src}
              quad={detectedQuad}
              paths={paths}
              value={calibration}
              onChange={updateCalibration}
            />
          ) : (
          <div
            ref={wrapRef}
            tabIndex={0}
            className="relative h-[42vh] min-h-48 md:h-[58vh] touch-none overflow-hidden rounded-xl border border-[var(--editor-line)] bg-black outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]"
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
                    {auto?.markers.map((m) => (
                      <polygon
                        key={m.id}
                        points={m.corners
                          .map(
                            (p) =>
                              `${layout.ox + (p.x / src.width) * layout.dw},${layout.oy + (p.y / src.height) * layout.dh}`,
                          )
                          .join(" ")}
                        fill="none"
                        stroke={auto.quad ? "#facc15" : "#94a3b8"}
                        strokeWidth={1.2}
                      />
                    ))}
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
          )}

          {showCalibration ? (
            <TooltipProvider>
              <aside aria-label={t("Alignment calibration")} className="flex flex-col gap-2.5">
                <div className="flex items-center gap-1">
                  <h3 className="text-xs font-medium text-[var(--editor-text)]">{t("Alignment calibration")}</h3>
                  <InfoTooltip
                    label={t("About alignment calibration")}
                    content={t(
                      "Plot a drawing, leave the paper in place, and photograph the bed. Then shift and rotate the photo until the plotted lines match the drawing. The correction is saved in this browser when you apply the photo and is reused for later photos.",
                    )}
                  />
                </div>
                {paths.length === 0 && (
                  <p className="text-[11px] leading-snug text-amber-300">
                    {t("Add the drawing you plotted to the canvas to compare it here.")}
                  </p>
                )}
                <StudioNumberField
                  id="bed-cal-x"
                  label={t("Shift X")}
                  prefix="X"
                  suffix="mm"
                  value={calibration.x}
                  min={-MAX_CALIBRATION_SHIFT}
                  max={MAX_CALIBRATION_SHIFT}
                  step={0.1}
                  digits={2}
                  scrubTitle={t("Drag horizontally to adjust")}
                  onCommit={(x) => updateCalibration({ ...calibration, x })}
                />
                <StudioNumberField
                  id="bed-cal-y"
                  label={t("Shift Y")}
                  prefix="Y"
                  suffix="mm"
                  value={calibration.y}
                  min={-MAX_CALIBRATION_SHIFT}
                  max={MAX_CALIBRATION_SHIFT}
                  step={0.1}
                  digits={2}
                  scrubTitle={t("Drag horizontally to adjust")}
                  onCommit={(y) => updateCalibration({ ...calibration, y })}
                />
                <StudioNumberField
                  id="bed-cal-rotation"
                  label={t("Rotation")}
                  prefix="R"
                  suffix="°"
                  value={calibration.rotation}
                  min={-MAX_CALIBRATION_ROTATION}
                  max={MAX_CALIBRATION_ROTATION}
                  step={0.05}
                  digits={2}
                  scrubTitle={t("Drag horizontally to adjust")}
                  onCommit={(rotation) => updateCalibration({ ...calibration, rotation })}
                />
                <div className="flex gap-1.5">
                  <ActionButton
                    className="flex-1"
                    disabled={!isCalibrated(calibration)}
                    onClick={() => updateCalibration(NO_CALIBRATION)}
                  >
                    {t("Reset")}
                  </ActionButton>
                  <ActionButton className="flex-1" onClick={() => setCalibrating(false)}>
                    {t("Done")}
                  </ActionButton>
                </div>
              </aside>
            </TooltipProvider>
          ) : (
          <aside className="flex flex-col gap-2">
            <span className="text-[11px] text-[var(--editor-muted)]">{t("Top-down preview")}</span>
            <div className="w-full max-w-44 overflow-hidden rounded-lg border border-[var(--editor-line)] bg-black">
              {preview ? (
               
                <img src={preview} alt="" className="block aspect-square w-full object-cover" />
              ) : (
                <div className="flex aspect-square items-center justify-center px-2 text-center text-[11px] text-[var(--editor-muted)]">
                  {photoLoading ? t("Loading...") : t("Adjust the corners to see the flattened bed.")}
                </div>
              )}
            </div>
            {autoSupported && src && (
              <section
                aria-label={t("Automatic bed alignment")}
                className="flex flex-col gap-1.5 rounded-lg border border-[var(--editor-line)] bg-[var(--editor-bg)] p-2"
              >
                <h3 className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--editor-text)]">
                  {auto ? (
                    <ScanLine className="size-3.5 shrink-0 text-[var(--editor-accent)]" aria-hidden />
                  ) : (
                    <LoaderCircle className="size-3.5 shrink-0 animate-spin text-[var(--editor-accent)]" aria-hidden />
                  )}
                  {t("Automatic bed alignment")}
                </h3>
                <p role="status" aria-live="polite" className="text-[11px] leading-snug text-[var(--editor-muted)]">
                  {!auto
                    ? t("Looking for bed markers...")
                    : auto.quad
                      ? autoApplied
                        ? t("Aligned using {n} of {total} markers.", {
                            n: auto.markers.length,
                            total: BED_MARKERS.length,
                          })
                        : t("Found {n} of {total} markers. Corners were adjusted manually.", {
                            n: auto.markers.length,
                            total: BED_MARKERS.length,
                          })
                      : auto.failure === "cropped"
                        ? t("Part of the bed is outside the photo. Retake it or place the corners manually.")
                        : auto.failure === "mismatch"
                          ? t("The markers do not match the expected layout. Place the corners manually.")
                          : t("Found {n} of {total} markers. Place the corners manually.", {
                              n: auto.markers.length,
                              total: BED_MARKERS.length,
                            })}
                </p>
                {autoQuad && (
                  <>
                    {isCalibrated(calibration) && (
                      <p className="font-mono text-[10.5px] leading-snug text-[var(--editor-muted)]">
                        X {calibration.x} · Y {calibration.y} mm · {calibration.rotation}°
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      <ActionButton
                        className="h-7 flex-1 px-2 text-[11px]"
                        disabled={autoApplied}
                        onClick={() => {
                          edited.current = false;
                          setPoints(autoQuad);
                          setError(null);
                        }}
                      >
                        {t("Reapply")}
                      </ActionButton>
                      <ActionButton
                        className="h-7 flex-1 px-2 text-[11px]"
                        onClick={() => {
                          edited.current = false;
                          setPoints(autoQuad);
                          setError(null);
                          setCalibrating(true);
                        }}
                      >
                        {t("Calibrate")}
                      </ActionButton>
                    </div>
                    <div className="mt-1 flex flex-col gap-1.5 border-t border-[var(--editor-line)] pt-2">
                      {camera ? (
                        <TooltipProvider>
                          <SurfaceHeightField id="bed-thickness" value={thickness} onChange={updateThickness} />
                          <ActionButton className="h-7 px-2 text-[11px]" onClick={() => setMeasuring(true)}>
                            {t("Measure from 2 photos")}
                          </ActionButton>
                        </TooltipProvider>
                      ) : (
                        <p className="text-[11px] leading-snug text-amber-300">
                          {t("Thickness correction is not available for this photo.")}
                        </p>
                      )}
                    </div>
                  </>
                )}
              </section>
            )}
            <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
              {t("Scroll to zoom. Drag the photo to pan. Arrow keys nudge the selected corner. Hold Shift for a larger step.")}
            </p>
          </aside>
          )}
        </div>
        )}

        {error && <p className="text-xs text-[var(--editor-danger)]">{error}</p>}
        <div className={showMeasure ? "hidden" : "flex justify-end gap-2"}>
          <ActionButton
            onClick={() => {
              if (!src) return;
              edited.current = true;
              setPoints(defaultQuad(src.width, src.height));
              setActive(0);
              setError(null);
            }}
            disabled={!src || showCalibration}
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
