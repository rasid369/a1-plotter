"use client";

import { Maximize, Minus, Plus } from "lucide-react";
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { simplifyPath } from "@/lib/plotter/geometry";
import { textObjectPaths } from "@/lib/plotter/document";
import { hitTest } from "@/lib/plotter/hit";
import { isLineText, resizeTextObject } from "@/lib/plotter/text-box";
import type { Rect } from "@/lib/plotter/paper";
import type { Simulation } from "@/lib/plotter/simulate";
import { boxCorners, orientedBox, rawSize, rotatePoint } from "@/lib/plotter/transform";
import type {
  Bounds,
  ObjectTransform,
  PlotObject,
  PlotterMachineSettings,
  Point,
  Polyline,
  ShapeKind,
} from "@/lib/plotter/types";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { MeasureOverlay, ObjectsLayer } from "./canvas/canvas-layers";
import {
  HANDLE_DIR,
  type HandleId,
  type ResizeHandle,
  findOutOfBounds,
  gizmoGeometry,
  marqueeHits,
  normalizeDeg,
  resizeFromHandle,
  selectionBounds,
  shapeFromDrag,
  snapMove,
} from "./canvas/canvas-math";
import type { Tool } from "./editor-types";
import { SimLayer, type ViewState } from "./sim-layer";

type Drag =
  | { type: "pan"; sx: number; sy: number; tx0: number; ty0: number }
  | {
      type: "move";
      startMm: Point;
      ids: string[];
      orig: Map<string, ObjectTransform>;
      bounds: Bounds;
      checkpointed: boolean;
      moved: boolean;
      toggleId: string | null;
    }
  | {
      type: "scale";
      id: string;
      handle: ResizeHandle;
      t0: ObjectTransform;
      anchor: Point;
      w0: number;
      h0: number;
      rawW: number;
      rawH: number;
      obj0: PlotObject;
      checkpointed: boolean;
    }
  | { type: "rotate"; id: string; center: Point; checkpointed: boolean }
  | { type: "marquee"; start: Point; additive: boolean }
  | { type: "stroke"; points: Point[] }
  | { type: "measure"; a: Point }
  | { type: "shape"; start: Point }
  | { type: "text"; start: Point }
  | { type: "probe" }
  | null;

type Preview = {
  marquee?: { a: Point; b: Point };
  stroke?: Point[];
  shape?: { a: Point; b: Point; shift: boolean };
  textBox?: { a: Point; b: Point };
  guides?: { x?: number; y?: number };
};

type Props = {
  objects: PlotObject[];
  selectedIds: string[];
  machine: PlotterMachineSettings;
  tool: Tool;
  shapeKind: ShapeKind;
  simulation: {
    sim: Simulation;
    time: number;
    showTravel: boolean;
    colors: string[];
    tips: number[];
  } | null;
  fitSignal: number;
  paper: { outer: Rect; inner: Rect; color: string } | null;
  bedPhoto: { url: string; opacity: number } | null;
  paperFillOpacity: number;
  penColors: Record<string, string>;
  penTips: Record<string, number>;
  /** Height of the strip at the top of the bed the pen cannot reach, mm. */
  unreachableMm: number;
  customProbe: { x: number; y: number } | null;
  onCustomProbe?: (point: { x: number; y: number }) => void;
  lockRatio: boolean;
  onSelect: (ids: string[]) => void;
  onCheckpoint: () => void;
  onTransform: (ids: string[], fn: (o: PlotObject) => PlotObject) => void;
  onCreateText: (at: Point, box?: { width: number; height: number }) => void;
  onCreateShape: (
    shape: ShapeKind,
    center: Point,
    width: number,
    height: number,
    rotationDeg: number,
  ) => void;
  onStroke: (paths: Polyline[]) => void;
  onPolyline: (paths: Polyline[]) => void;
  onToolChange: (tool: Tool) => void;
};

export function CanvasEditor({
  objects,
  selectedIds,
  machine,
  tool,
  shapeKind,
  simulation,
  fitSignal,
  paper,
  bedPhoto,
  paperFillOpacity,
  penColors,
  penTips,
  unreachableMm,
  customProbe,
  onCustomProbe,
  lockRatio,
  onSelect,
  onCheckpoint,
  onTransform,
  onCreateText,
  onCreateShape,
  onStroke,
  onPolyline,
  onToolChange,
}: Props) {
  const t = useT();
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<ViewState>({ k: 3, tx: 0, ty: 0 });
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  });
  const [cursor, setCursor] = useState<Point | null>(null);
  const [preview, setPreview] = useState<Preview>({});
  const [polyPts, setPolyPts] = useState<Point[]>([]);
  const [measure, setMeasure] = useState<{ a: Point; b: Point } | null>(null);
  const lastPolyClick = useRef<{ t: number; p: Point } | null>(null);
  const [prevTool, setPrevTool] = useState(tool);
  if (prevTool !== tool) {
    setPrevTool(tool);
    setPolyPts([]);
    setMeasure(null);
  }
  const [spaceDown, setSpaceDown] = useState(false);
  const spaceRef = useRef(false);
  const drag = useRef<Drag>(null);
  const pointers = useRef(new Map<number, Point>());
  const pinch = useRef<{ dist: number; k: number; mid: Point; mm: Point } | null>(null);
  const fittedOnce = useRef(false);

  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedObjects = useMemo(
    () => objects.filter((o) => selected.has(o.id)),
    [objects, selected],
  );

  const fit = useCallback(() => {
    const { w, h } = size;
    if (w <= 0 || h <= 0) return;
    const pad = 56;
    const k = Math.max(0.5, Math.min((w - pad) / machine.bedWidth, (h - pad) / machine.bedHeight));
    setView({
      k,
      tx: (w - machine.bedWidth * k) / 2,
      ty: (h + machine.bedHeight * k) / 2,
    });
  }, [size, machine.bedWidth, machine.bedHeight]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize({ w: Math.round(r.width), h: Math.round(r.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (size.w > 0 && !fittedOnce.current) {
      fittedOnce.current = true;
      fit();
    }
  }, [size, fit]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (fitSignal > 0) fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitSignal]);

  useEffect(() => {
    const isTyping = (t: EventTarget | null) =>
      t instanceof HTMLElement &&
      (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !isTyping(e.target)) {
        e.preventDefault();
        spaceRef.current = true;
        setSpaceDown(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        spaceRef.current = false;
        setSpaceDown(false);
      }
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const v = viewRef.current;
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      const k = Math.min(80, Math.max(0.5, v.k * factor));
      const mmX = (sx - v.tx) / v.k;
      const mmY = (v.ty - sy) / v.k;
      setView({ k, tx: sx - mmX * k, ty: sy + mmY * k });
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);

  const toMm = (clientX: number, clientY: number): Point => {
    const rect = svgRef.current!.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (clientX - rect.left - v.tx) / v.k, y: (v.ty - (clientY - rect.top)) / v.k };
  };

  const toScreen = useCallback(
    (p: Point): Point => ({ x: view.tx + p.x * view.k, y: view.ty - p.y * view.k }),
    [view],
  );

  const outOfBounds = useMemo(
    () => findOutOfBounds(objects, machine, unreachableMm),
    [objects, machine, unreachableMm],
  );

  function startPinch() {
    const pts = [...pointers.current.values()];
    if (pts.length < 2) return;
    const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    const rect = svgRef.current!.getBoundingClientRect();
    const v = viewRef.current;
    pinch.current = {
      dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
      k: v.k,
      mid,
      mm: { x: (mid.x - rect.left - v.tx) / v.k, y: (v.ty - (mid.y - rect.top)) / v.k },
    };
    drag.current = null;
    setPreview({});
  }

  useEffect(() => {
    if (tool !== "polyline" || polyPts.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        if (polyPts.length >= 2) onPolyline([polyPts]);
        setPolyPts([]);
      } else if (e.key === "Escape") {
        setPolyPts([]);
      } else if (e.key === "Backspace" || e.key === "Delete") {
        setPolyPts(polyPts.slice(0, -1));
      } else {
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [tool, polyPts, onPolyline]);

  function addPolyPoint(mm: Point) {
    const first = polyPts[0];
    const last = polyPts[polyPts.length - 1];
    const now = performance.now();
    const prev = lastPolyClick.current;
    lastPolyClick.current = { t: now, p: mm };
    const doubleClick =
      prev !== null &&
      now - prev.t < 350 &&
      Math.hypot(mm.x - prev.p.x, mm.y - prev.p.y) * view.k < 6;
    if (doubleClick && polyPts.length >= 2) {
      onPolyline([polyPts]);
      setPolyPts([]);
      return;
    }
    if (first && polyPts.length >= 3 && Math.hypot(mm.x - first.x, mm.y - first.y) * view.k < 8) {
      onPolyline([[...polyPts, first]]);
      setPolyPts([]);
      return;
    }
    if (last && Math.hypot(mm.x - last.x, mm.y - last.y) < 0.05) return;
    setPolyPts([...polyPts, mm]);
  }

  function onPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    const svg = svgRef.current;
    if (!svg) return;
    svg.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      startPinch();
      return;
    }
    if (pointers.current.size > 2) return;

    const mm = toMm(e.clientX, e.clientY);
    const panning = e.button === 1 || tool === "pan" || spaceRef.current;
    if (panning) {
      drag.current = { type: "pan", sx: e.clientX, sy: e.clientY, tx0: view.tx, ty0: view.ty };
      return;
    }
    if (e.button !== 0) return;

    if (customProbe && onCustomProbe) {
      const tol = 10 / view.k;
      if (Math.hypot(mm.x - customProbe.x, mm.y - customProbe.y) <= tol) {
        drag.current = { type: "probe" };
        return;
      }
    }

    if (tool === "polyline") {
      addPolyPoint(mm);
      return;
    }
    if (tool === "measure") {
      drag.current = { type: "measure", a: mm };
      setMeasure({ a: mm, b: mm });
      return;
    }
    if (tool === "freehand") {
      drag.current = { type: "stroke", points: [mm] };
      setPreview({ stroke: [mm] });
      return;
    }
    if (tool === "shape") {
      drag.current = { type: "shape", start: mm };
      setPreview({ shape: { a: mm, b: mm, shift: e.shiftKey } });
      return;
    }
    if (tool === "text") {
      drag.current = { type: "text", start: mm };
      setPreview({ textBox: { a: mm, b: mm } });
      return;
    }

    const handle = (e.target as SVGElement).dataset?.handle as HandleId | undefined;
    if (handle && selectedObjects.length === 1) {
      const obj = selectedObjects[0];
      const box = orientedBox(obj);
      const size = rawSize(obj.rawPaths);
      if (handle === "rot") {
        drag.current = { type: "rotate", id: obj.id, center: box.center, checkpointed: false };
      } else {
        const [dx, dy] = HANDLE_DIR[handle];
        const local = rotatePoint({ x: -dx * box.hw, y: -dy * box.hh }, box.rotationDeg);
        drag.current = {
          type: "scale",
          id: obj.id,
          handle,
          t0: { ...obj.transform },
          anchor: { x: box.center.x + local.x, y: box.center.y + local.y },
          w0: box.hw * 2,
          h0: box.hh * 2,
          rawW: size.width,
          rawH: size.height,
          obj0: obj,
          checkpointed: false,
        };
      }
      return;
    }

    const tol = 7 / view.k;
    const hitId = hitTest(objects, mm, tol);
    if (hitId) {
      let ids = selectedIds;
      let toggleId: string | null = null;
      if (e.shiftKey) {
        if (selected.has(hitId)) toggleId = hitId;
        else ids = [...selectedIds, hitId];
      } else if (!selected.has(hitId)) {
        ids = [hitId];
      }
      if (ids !== selectedIds) onSelect(ids);
      const moving = objects.filter((o) => ids.includes(o.id) && !o.locked);
      drag.current = {
        type: "move",
        startMm: mm,
        ids: moving.map((o) => o.id),
        orig: new Map(moving.map((o) => [o.id, { ...o.transform }])),
        bounds: selectionBounds(moving),
        checkpointed: false,
        moved: false,
        toggleId,
      };
      return;
    }

    drag.current = { type: "marquee", start: mm, additive: e.shiftKey };
    setPreview({ marquee: { a: mm, b: mm } });
  }

  function onPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    if (pointers.current.has(e.pointerId)) {
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pointers.current.size >= 2 && pinch.current) {
      const pts = [...pointers.current.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      const p = pinch.current;
      const k = Math.min(80, Math.max(0.5, p.k * (dist / Math.max(1, p.dist))));
      const rect = svgRef.current!.getBoundingClientRect();
      setView({
        k,
        tx: mid.x - rect.left - p.mm.x * k,
        ty: mid.y - rect.top + p.mm.y * k,
      });
      return;
    }

    const mm = toMm(e.clientX, e.clientY);
    setCursor(mm);
    const d = drag.current;
    if (!d) return;

    switch (d.type) {
      case "pan":
        setView((v) => ({ ...v, tx: d.tx0 + e.clientX - d.sx, ty: d.ty0 + e.clientY - d.sy }));
        break;

      case "move": {
        let dx = mm.x - d.startMm.x;
        let dy = mm.y - d.startMm.y;
        if (!d.moved && Math.hypot(dx, dy) * view.k < 3) return;
        if (!d.ids.length) return;
        if (e.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        const snapped = snapMove(d.bounds, dx, dy, {
          machine,
          tol: 6 / view.k,
          shift: e.shiftKey,
          alt: e.altKey,
        });
        dx = snapped.dx;
        dy = snapped.dy;
        const guides = snapped.guides;
        if (!d.checkpointed) {
          onCheckpoint();
          d.checkpointed = true;
        }
        d.moved = true;
        const finalDx = dx;
        const finalDy = dy;
        onTransform(d.ids, (o) => {
          const t0 = d.orig.get(o.id);
          return t0
            ? { ...o, transform: { ...o.transform, x: t0.x + finalDx, y: t0.y + finalDy } }
            : o;
        });
        setPreview({ guides });
        break;
      }

      case "scale": {
        const rot = d.t0.rotationDeg;
        const { newW, newH, dx, dy } = resizeFromHandle({
          mm,
          anchor: d.anchor,
          rotationDeg: rot,
          handle: d.handle,
          w0: d.w0,
          h0: d.h0,
          shift: e.shiftKey,
          lockRatio,
        });
        if (!d.checkpointed) {
          onCheckpoint();
          d.checkpointed = true;
        }
        if (d.obj0.source.type === "text" && isLineText(d.obj0.source)) {
          const resize = {
            newW,
            newH,
            w0: d.w0,
            h0: d.h0,
            dx: dx as -1 | 0 | 1,
            dy: dy as -1 | 0 | 1,
          };
          onTransform([d.id], () =>
            resizeTextObject(d.obj0, resize, (src) => textObjectPaths(src)),
          );
          break;
        }
        const c = rotatePoint({ x: (dx * newW) / 2, y: (dy * newH) / 2 }, rot);
        const cx = d.anchor.x + c.x;
        const cy = d.anchor.y + c.y;
        onTransform([d.id], (o) => ({
          ...o,
          transform: {
            ...o.transform,
            x: cx,
            y: cy,
            scaleX: d.rawW > 1e-9 ? Math.max(0.1, (newW / d.rawW) * 100) : o.transform.scaleX,
            scaleY: d.rawH > 1e-9 ? Math.max(0.1, (newH / d.rawH) * 100) : o.transform.scaleY,
          },
        }));
        break;
      }

      case "rotate": {
        let deg = (Math.atan2(mm.y - d.center.y, mm.x - d.center.x) * 180) / Math.PI - 90;
        if (e.shiftKey) deg = Math.round(deg / 15) * 15;
        deg = Math.round(normalizeDeg(deg) * 10) / 10;
        if (!d.checkpointed) {
          onCheckpoint();
          d.checkpointed = true;
        }
        onTransform([d.id], (o) => ({ ...o, transform: { ...o.transform, rotationDeg: deg } }));
        break;
      }

      case "marquee":
        setPreview({ marquee: { a: d.start, b: mm } });
        break;

      case "measure":
        setMeasure({ a: d.a, b: mm });
        break;

      case "stroke": {
        const last = d.points[d.points.length - 1];
        if (Math.hypot(mm.x - last.x, mm.y - last.y) >= 0.25) {
          d.points.push(mm);
          setPreview({ stroke: [...d.points] });
        }
        break;
      }

      case "shape":
        setPreview({ shape: { a: d.start, b: mm, shift: e.shiftKey } });
        break;

      case "text":
        setPreview({ textBox: { a: d.start, b: mm } });
        break;

      case "probe":
        onCustomProbe?.({
          x: Math.min(machine.bedWidth, Math.max(0, mm.x)),
          y: Math.min(machine.bedHeight, Math.max(0, mm.y)),
        });
        break;
    }
  }

  function onPointerUp(e: ReactPointerEvent<SVGSVGElement>) {
    pointers.current.delete(e.pointerId);
    if (pinch.current && pointers.current.size < 2) pinch.current = null;
    const d = drag.current;
    drag.current = null;
    if (!d) {
      setPreview({});
      return;
    }
    const mm = toMm(e.clientX, e.clientY);

    switch (d.type) {
      case "move":
        if (!d.moved && d.toggleId) onSelect(selectedIds.filter((id) => id !== d.toggleId));
        break;
      case "marquee": {
        const a = d.start;
        const dragged = Math.hypot(mm.x - a.x, mm.y - a.y) * view.k > 4;
        if (!dragged) {
          if (!d.additive) onSelect([]);
        } else {
          const hit = marqueeHits(objects, a, mm);
          onSelect(d.additive ? [...new Set([...selectedIds, ...hit])] : hit);
        }
        break;
      }
      case "stroke": {
        const pts = d.points;
        if (pts.length === 1) pts.push({ x: pts[0].x + 0.1, y: pts[0].y });
        const simplified = simplifyPath(pts, 0.08);
        if (simplified.length >= 2) onStroke([simplified]);
        break;
      }
      case "shape": {
        const dragged = Math.hypot(mm.x - d.start.x, mm.y - d.start.y) > 2;
        if (!dragged) {
          const size = 30;
          onCreateShape(shapeKind, d.start, size, shapeKind === "line" ? 1 : size, 0);
        } else {
          const s = shapeFromDrag(shapeKind, d.start, mm, e.shiftKey);
          onCreateShape(shapeKind, s.center, s.width, s.height, s.rotation);
        }
        onToolChange("select");
        break;
      }
      case "text": {
        const w = Math.abs(mm.x - d.start.x);
        const h = Math.abs(mm.y - d.start.y);
        if (w * view.k > 12 && h * view.k > 12) {
          onCreateText(
            { x: (mm.x + d.start.x) / 2, y: (mm.y + d.start.y) / 2 },
            { width: w, height: h },
          );
        } else {
          onCreateText(d.start);
        }
        onToolChange("select");
        break;
      }
      default:
        break;
    }
    setPreview({});
  }

  const sel = selectedObjects.length === 1 && !selectedObjects[0].locked ? selectedObjects[0] : null;
  const gizmo = useMemo(() => {
    if (!sel || !sel.rawPaths.length) return null;
    return gizmoGeometry(sel, toScreen, view.k);
  }, [sel, toScreen, view.k]);

  const cursorStyle = spaceDown || tool === "pan"
    ? "grab"
    : tool === "select"
      ? "default"
      : tool === "text"
        ? "text"
        : "crosshair";

  const k = view.k;
  const { bedWidth: bw, bedHeight: bh, margin } = machine;
  const gridMajor = [] as number[];
  for (let x = 0; x <= bw; x += 50) gridMajor.push(x);
  const gridMajorY = [] as number[];
  for (let y = 0; y <= bh; y += 50) gridMajorY.push(y);

  const shapePrev = preview.shape
    ? shapeFromDrag(shapeKind, preview.shape.a, preview.shape.b, preview.shape.shift)
    : null;

  return (
    <div ref={wrapRef} className="relative h-full w-full overflow-hidden bg-[var(--editor-bg)]">
      <svg
        ref={svgRef}
        className="absolute inset-0 h-full w-full touch-none select-none"
        style={{ cursor: cursorStyle }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => setCursor(null)}
        role="application"
        aria-label={t("A1 bed canvas 256 x 256 mm")}
      >
        <defs>
          <pattern id="grid10" width={10} height={10} patternUnits="userSpaceOnUse">
            <path d="M10 0H0V10" fill="none" stroke="rgba(180,205,215,0.07)" strokeWidth={0.15} />
          </pattern>
          <pattern
            id="unreachable"
            width={8}
            height={8}
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line x1={0} y1={0} x2={0} y2={8} stroke="rgba(248,113,113,0.55)" strokeWidth={2} />
          </pattern>
        </defs>

        <g transform={`matrix(${k} 0 0 ${-k} ${view.tx} ${view.ty})`}>
          <rect x={0} y={0} width={bw} height={bh} fill="var(--editor-paper)" />
          {bedPhoto && (
            <g transform={`translate(0 ${bh}) scale(1 -1)`} opacity={bedPhoto.opacity} pointerEvents="none">
              <image
                href={bedPhoto.url}
                x={0}
                y={0}
                width={bw}
                height={bh}
                preserveAspectRatio="none"
              />
            </g>
          )}
          <rect x={0} y={0} width={bw} height={bh} fill="url(#grid10)" />
          {gridMajor.map((x) => (
            <line key={`vx${x}`} x1={x} y1={0} x2={x} y2={bh} stroke="rgba(180,205,215,0.12)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          {gridMajorY.map((y) => (
            <line key={`hy${y}`} x1={0} y1={y} x2={bw} y2={y} stroke="rgba(180,205,215,0.12)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          {paper && (
            <g>
              <rect x={paper.outer.x} y={paper.outer.y} width={paper.outer.w} height={paper.outer.h} fill={paper.color} fillOpacity={paperFillOpacity} stroke="rgba(120,130,140,0.7)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
              <rect x={paper.inner.x} y={paper.inner.y} width={paper.inner.w} height={paper.inner.h} fill="none" stroke="rgba(251,191,36,0.55)" strokeDasharray="3 3" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            </g>
          )}
          <rect
            x={margin}
            y={margin}
            width={bw - margin * 2}
            height={bh - margin * 2}
            fill="none"
            stroke="rgba(45,212,191,0.35)"
            strokeDasharray="5 4"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
          <rect x={0} y={0} width={bw} height={bh} fill="none" stroke="var(--editor-line-strong)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          {unreachableMm > 0 && (
            <g pointerEvents="none">
              <rect x={0} y={Math.max(0, bh - unreachableMm)} width={bw} height={Math.min(bh, unreachableMm)} fill="rgba(248,113,113,0.12)" />
              <rect x={0} y={Math.max(0, bh - unreachableMm)} width={bw} height={Math.min(bh, unreachableMm)} fill="url(#unreachable)" />
              <line x1={0} y1={bh - unreachableMm} x2={bw} y2={bh - unreachableMm} stroke="rgba(248,113,113,0.8)" strokeWidth={1} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
            </g>
          )}

          <g style={{ "--view-k": k } as CSSProperties}>
            <ObjectsLayer objects={objects} dim={!!simulation} penColors={penColors} penTips={penTips} />
          </g>

          {customProbe && (
            <g pointerEvents="none">
              <circle
                cx={customProbe.x}
                cy={customProbe.y}
                r={4.5}
                fill="rgba(56,189,248,0.18)"
                stroke="#38bdf8"
                strokeWidth={1.4}
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1={customProbe.x - 7}
                y1={customProbe.y}
                x2={customProbe.x + 7}
                y2={customProbe.y}
                stroke="#38bdf8"
                strokeWidth={1.2}
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1={customProbe.x}
                y1={customProbe.y - 7}
                x2={customProbe.x}
                y2={customProbe.y + 7}
                stroke="#38bdf8"
                strokeWidth={1.2}
                vectorEffect="non-scaling-stroke"
              />
            </g>
          )}

          {preview.guides?.x !== undefined && (
            <line x1={preview.guides.x} y1={-5} x2={preview.guides.x} y2={bh + 5} stroke="#f472b6" strokeWidth={1} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
          )}
          {preview.guides?.y !== undefined && (
            <line x1={-5} y1={preview.guides.y} x2={bw + 5} y2={preview.guides.y} stroke="#f472b6" strokeWidth={1} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
          )}

          {preview.stroke && preview.stroke.length > 1 && (
            <polyline
              points={preview.stroke.map((p) => `${p.x},${p.y}`).join(" ")}
              fill="none"
              stroke="#5eead4"
              strokeWidth={1.4}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </g>

        {/* Origin and axis labels (screen space so text stays upright). */}
        <g fontFamily="var(--font-mono)" fontSize={10} fill="#6f838d">
          <circle cx={view.tx} cy={view.ty} r={3} fill="var(--editor-accent)" />
          <text x={view.tx + 6} y={view.ty + 14}>0,0</text>
          {gridMajor.slice(1).map((x) => (
            <text key={`lx${x}`} x={view.tx + x * k + 3} y={view.ty + 14}>{x}</text>
          ))}
          {gridMajorY.slice(1).map((y) => (
            <text key={`ly${y}`} x={view.tx - 6} y={view.ty - y * k + 3} textAnchor="end">{y}</text>
          ))}
        </g>

        {/* Warning outlines for objects leaving the safe area. */}
        {[...outOfBounds.entries()].map(([id, kind]) => {
          const o = objects.find((x) => x.id === id);
          if (!o) return null;
          const pts = boxCorners(orientedBox(o)).map(toScreen);
          return (
            <polygon
              key={`w${id}`}
              points={pts.map((p) => `${p.x},${p.y}`).join(" ")}
              fill={kind === "bed" ? "rgba(248,113,113,0.08)" : "none"}
              stroke={kind === "bed" ? "#f87171" : "#f59e0b"}
              strokeWidth={1.2}
              strokeDasharray="4 3"
              pointerEvents="none"
            />
          );
        })}

        {/* Selection boxes. */}
        {selectedObjects.length > 1 &&
          selectedObjects.map((o) => (
            <polygon
              key={`s${o.id}`}
              points={boxCorners(orientedBox(o)).map(toScreen).map((p) => `${p.x},${p.y}`).join(" ")}
              fill="none"
              stroke="#5eead4"
              strokeWidth={1}
              strokeDasharray="3 3"
              pointerEvents="none"
            />
          ))}

        {gizmo && (
          <g>
            <polygon
              points={gizmo.corners.map((p) => `${p.x},${p.y}`).join(" ")}
              fill="rgba(45,212,191,0.05)"
              stroke="#2dd4bf"
              strokeWidth={1.2}
              pointerEvents="none"
            />
            <line x1={gizmo.top.x} y1={gizmo.top.y} x2={gizmo.rot.x} y2={gizmo.rot.y} stroke="#2dd4bf" strokeWidth={1} pointerEvents="none" />
            {gizmo.handles.map((h) => (
              <rect
                key={h.id}
                data-handle={h.id}
                x={h.p.x - 5}
                y={h.p.y - 5}
                width={10}
                height={10}
                rx={2}
                fill="#07090b"
                stroke="#2dd4bf"
                strokeWidth={1.5}
                style={{
                  cursor:
                    h.id === "n" || h.id === "s"
                      ? "ns-resize"
                      : h.id === "e" || h.id === "w"
                        ? "ew-resize"
                        : h.id === "ne" || h.id === "sw"
                          ? "nesw-resize"
                          : "nwse-resize",
                }}
              />
            ))}
            <circle
              data-handle="rot"
              cx={gizmo.rot.x}
              cy={gizmo.rot.y}
              r={6}
              fill="#07090b"
              stroke="#2dd4bf"
              strokeWidth={1.5}
              style={{ cursor: "alias" }}
            />
          </g>
        )}

        {preview.marquee && (
          <rect
            x={Math.min(toScreen(preview.marquee.a).x, toScreen(preview.marquee.b).x)}
            y={Math.min(toScreen(preview.marquee.a).y, toScreen(preview.marquee.b).y)}
            width={Math.abs(toScreen(preview.marquee.a).x - toScreen(preview.marquee.b).x)}
            height={Math.abs(toScreen(preview.marquee.a).y - toScreen(preview.marquee.b).y)}
            fill="rgba(45,212,191,0.08)"
            stroke="#2dd4bf"
            strokeDasharray="4 3"
            pointerEvents="none"
          />
        )}

        {preview.textBox && (
          <rect
            x={Math.min(toScreen(preview.textBox.a).x, toScreen(preview.textBox.b).x)}
            y={Math.min(toScreen(preview.textBox.a).y, toScreen(preview.textBox.b).y)}
            width={Math.abs(toScreen(preview.textBox.a).x - toScreen(preview.textBox.b).x)}
            height={Math.abs(toScreen(preview.textBox.a).y - toScreen(preview.textBox.b).y)}
            fill="rgba(45,212,191,0.06)"
            stroke="#2dd4bf"
            strokeDasharray="4 3"
            pointerEvents="none"
          />
        )}

        {tool === "polyline" && polyPts.length > 0 && (
          <g pointerEvents="none">
            <polyline
              points={[...polyPts, ...(cursor ? [cursor] : [])]
                .map((p) => `${toScreen(p).x},${toScreen(p).y}`)
                .join(" ")}
              fill="none"
              stroke="#5eead4"
              strokeWidth={1.4}
              strokeDasharray={cursor ? undefined : "4 3"}
              strokeLinejoin="round"
            />
            {polyPts.map((p, i) => (
              <circle
                key={i}
                cx={toScreen(p).x}
                cy={toScreen(p).y}
                r={i === 0 && polyPts.length >= 3 ? 5 : 3}
                fill="var(--editor-panel)"
                stroke="#5eead4"
                strokeWidth={1.4}
              />
            ))}
          </g>
        )}

        {tool === "measure" && measure && (
          <MeasureOverlay a={toScreen(measure.a)} b={toScreen(measure.b)} mmA={measure.a} mmB={measure.b} />
        )}

        {shapePrev && (
          <g
            transform={`translate(${toScreen(shapePrev.center).x} ${toScreen(shapePrev.center).y}) rotate(${-shapePrev.rotation})`}
            pointerEvents="none"
          >
            {shapeKind === "ellipse" ? (
              <ellipse rx={(shapePrev.width * k) / 2} ry={(shapePrev.height * k) / 2} fill="none" stroke="#5eead4" strokeDasharray="4 3" />
            ) : shapeKind === "line" ? (
              <line x1={(-shapePrev.width * k) / 2} x2={(shapePrev.width * k) / 2} y1={0} y2={0} stroke="#5eead4" strokeDasharray="4 3" />
            ) : (
              <rect
                x={(-shapePrev.width * k) / 2}
                y={(-shapePrev.height * k) / 2}
                width={shapePrev.width * k}
                height={shapePrev.height * k}
                fill="none"
                stroke="#5eead4"
                strokeDasharray="4 3"
              />
            )}
          </g>
        )}
      </svg>

      {simulation && (
        <SimLayer
          sim={simulation.sim}
          time={simulation.time}
          showTravel={simulation.showTravel}
          colors={simulation.colors}
          tips={simulation.tips}
          view={view}
          width={size.w}
          height={size.h}
        />
      )}

      <div className="pointer-events-none absolute bottom-3 left-3 rounded-md border border-[var(--editor-line)] bg-[var(--editor-panel)]/90 px-2.5 py-1 font-mono text-[11px] text-[var(--editor-muted)]">
        {cursor ? `X ${cursor.x.toFixed(1)}  Y ${cursor.y.toFixed(1)} mm` : "X -  Y - mm"}
        <span className="mx-2 text-[var(--editor-line-strong)]">|</span>
        {Math.round((view.k / 3.78) * 100)}%
      </div>

      <div className="absolute bottom-3 right-3 flex items-center gap-1 rounded-md border border-[var(--editor-line)] bg-[var(--editor-panel)]/90 p-1">
        {[
          { label: "Zoom out", icon: Minus, f: 1 / 1.3 },
          { label: "Zoom in", icon: Plus, f: 1.3 },
        ].map(({ label, icon: Icon, f }) => (
          <button
            key={label}
            type="button"
            aria-label={t(label)}
            title={t(label)}
            className="flex size-7 items-center justify-center rounded text-[var(--editor-muted)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--editor-text)]"
            onClick={() => {
              const v = viewRef.current;
              const cx = size.w / 2;
              const cy = size.h / 2;
              const nk = Math.min(80, Math.max(0.5, v.k * f));
              const mmX = (cx - v.tx) / v.k;
              const mmY = (v.ty - cy) / v.k;
              setView({ k: nk, tx: cx - mmX * nk, ty: cy + mmY * nk });
            }}
          >
            <Icon className="size-4" />
          </button>
        ))}
        <button
          type="button"
          aria-label={t("Fit bed to screen")}
          title={t("Fit bed to screen (0)")}
          className={cn(
            "flex size-7 items-center justify-center rounded text-[var(--editor-muted)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--editor-text)]",
          )}
          onClick={fit}
        >
          <Maximize className="size-4" />
        </button>
      </div>
    </div>
  );
}

