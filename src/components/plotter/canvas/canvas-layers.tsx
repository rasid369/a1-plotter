"use client";

import { memo, useSyncExternalStore } from "react";
import { parseHexRgb } from "@/lib/plotter/color-separation";
import {
  TRACE_BASE_MM,
  getImagesVersion,
  getStoredColorImage,
  getStoredImage,
  subscribeImages,
  traceBackdropUrl,
} from "@/lib/plotter/trace";
import { rawCenter } from "@/lib/plotter/transform";
import {
  DEFAULT_TRACE_IMAGE_OPACITY,
  type PlotObject,
  type Point,
  type Polyline,
} from "@/lib/plotter/types";

const D_CACHE = new WeakMap<Polyline[], string>();

/** SVG path data for a set of polylines, cached per array instance. */
export function pathD(paths: Polyline[]): string {
  const cached = D_CACHE.get(paths);
  if (cached) return cached;
  const parts: string[] = [];
  for (const path of paths) {
    if (path.length < 2) continue;
    let s = `M${path[0].x.toFixed(3)} ${path[0].y.toFixed(3)}`;
    for (let i = 1; i < path.length; i++) {
      s += `L${path[i].x.toFixed(3)} ${path[i].y.toFixed(3)}`;
    }
    parts.push(s);
  }
  const d = parts.join("");
  D_CACHE.set(paths, d);
  return d;
}

/** SVG transform that places an object's raw paths on the bed. */
export function objectMatrix(o: PlotObject): string {
  const c = rawCenter(o.rawPaths);
  const t = o.transform;
  const sx = (t.scaleX / 100) * (t.flipX ? -1 : 1);
  const sy = (t.scaleY / 100) * (t.flipY ? -1 : 1);
  return `translate(${t.x} ${t.y}) rotate(${t.rotationDeg}) scale(${sx} ${sy}) translate(${-c.x} ${-c.y})`;
}

/** Distance readout drawn between two points while the measure tool is dragged. Screen space. */
export function MeasureOverlay({
  a,
  b,
  mmA,
  mmB,
}: {
  a: Point;
  b: Point;
  mmA: Point;
  mmB: Point;
}) {
  const dx = mmB.x - mmA.x;
  const dy = mmB.y - mmA.y;
  const len = Math.hypot(dx, dy);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const label = `${len.toFixed(2)} mm  (dX ${dx.toFixed(2)}, dY ${dy.toFixed(2)})  ${angle.toFixed(1)}°`;
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const w = label.length * 6.4 + 12;
  return (
    <g pointerEvents="none">
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#fbbf24" strokeWidth={1.5} />
      <circle cx={a.x} cy={a.y} r={3.5} fill="#fbbf24" />
      <circle cx={b.x} cy={b.y} r={3.5} fill="#fbbf24" />
      {len > 0 && (
        <>
          <rect x={mx - w / 2} y={my - 26} width={w} height={20} rx={5} fill="rgba(10,16,18,0.88)" stroke="#fbbf24" />
          <text x={mx} y={my - 12} textAnchor="middle" fontSize={11} fill="#fde68a" fontFamily="ui-monospace, monospace">
            {label}
          </text>
        </>
      )}
    </g>
  );
}

function clampTraceOpacity(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_TRACE_IMAGE_OPACITY;
  }
  return Math.min(1, Math.max(0.05, value));
}

/** The source photo of a traced object, drawn behind its paths. */
function TraceBackdrop({ imageId, opacity }: { imageId: string; opacity: number }) {
  useSyncExternalStore(subscribeImages, getImagesVersion, () => 0);
  const color = getStoredColorImage(imageId);
  const gray = getStoredImage(imageId);
  const img = color ?? gray;
  const url = img ? traceBackdropUrl(imageId) : null;
  if (!img || !url) return null;
  const k = TRACE_BASE_MM / Math.max(img.width, img.height);
  return (
    <image
      href={url}
      x={0}
      y={0}
      width={img.width * k}
      height={img.height * k}
      opacity={opacity}
      preserveAspectRatio="none"
      style={{ pointerEvents: "none" }}
    />
  );
}

function hexLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

const ObjectItem = memo(function ObjectItem({
  obj,
  stroke,
  tip,
  realisticInk,
  lightPaper,
}: {
  obj: PlotObject;
  stroke: string;
  tip: number;
  realisticInk: boolean;
  lightPaper: boolean;
}) {
  const resolvedStroke =
    realisticInk && lightPaper && obj.role !== "cut" && hexLuminance(stroke) > 0.78
      ? "#1e293b"
      : stroke;
  const hideTrace = obj.source.type === "trace" && obj.source.hideTrace === true;
  const showBackdrop =
    obj.source.type === "trace" && (hideTrace || obj.source.showImage !== false);
  return (
    <g transform={objectMatrix(obj)}>
      {showBackdrop && obj.source.type === "trace" && (
        <TraceBackdrop
          imageId={obj.source.imageId}
          opacity={clampTraceOpacity(obj.source.imageOpacity)}
        />
      )}
      <path
        d={pathD(obj.rawPaths)}
        opacity={hideTrace ? 0 : 1}
        fill="none"
        stroke={resolvedStroke}
        strokeDasharray={obj.role === "cut" ? "6 4" : undefined}
        strokeOpacity={realisticInk && obj.role !== "cut" ? 0.78 : 1}
        style={{
          strokeWidth: realisticInk
            ? `max(0.45px, calc(var(--view-k) * ${tip}px))`
            : `max(1.4px, calc(var(--view-k) * ${tip}px))`,
          mixBlendMode:
            realisticInk && obj.role !== "cut"
              ? lightPaper
                ? "multiply"
                : "screen"
              : undefined,
        }}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </g>
  );
});

/** All visible objects, drawn with their pen colour and tip width. Memoised per object for drag/pan/zoom speed. */
export const ObjectsLayer = memo(function ObjectsLayer({
  objects,
  dim,
  penColors,
  penTips,
  realisticInk = false,
  paperHex,
}: {
  objects: PlotObject[];
  dim: boolean;
  penColors: Record<string, string>;
  penTips: Record<string, number>;
  realisticInk?: boolean;
  paperHex?: string;
}) {
  const lightPaper = paperHex ? hexLuminance(paperHex) > 0.55 : false;
  return (
    <g
      opacity={dim ? 0.22 : 1}
      style={realisticInk ? { isolation: "isolate" } : undefined}
    >
      {objects.map((o) =>
        o.visible && o.rawPaths.length ? (
          <ObjectItem
            key={o.id}
            obj={o}
            stroke={
              o.role === "cut"
                ? "#f97316"
                : (penColors?.[o.penId ?? ""] ?? penColors?.[""] ?? "#d6e0e5")
            }
            tip={penTips?.[o.penId ?? ""] ?? penTips?.[""] ?? 0.4}
            realisticInk={realisticInk}
            lightPaper={lightPaper}
          />
        ) : null,
      )}
    </g>
  );
});
