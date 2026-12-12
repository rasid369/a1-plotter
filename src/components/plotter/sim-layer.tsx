"use client";

import { useEffect, useRef } from "react";
import { segmentAt, type Simulation } from "@/lib/plotter/simulate";

const FALLBACK_COLOR = "#2dd4bf";

export type ViewState = { k: number; tx: number; ty: number };

type Props = {
  sim: Simulation;
  time: number;
  showTravel: boolean;
  colors: string[];
  tips?: number[];
  view: ViewState;
  width: number;
  height: number;
};

export function SimLayer({ sim, time, showTravel, colors, tips, view, width, height }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || width <= 0 || height <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    const pxW = Math.round(width * dpr);
    const pxH = Math.round(height * dpr);
    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const { k, tx, ty } = view;
    const X = (x: number) => tx + x * k;
    const Y = (y: number) => ty - y * k;
    const idx = segmentAt(sim, time);
    if (idx < 0) return;

    const segStart = idx === 0 ? 0 : sim.tEnd[idx - 1];
    const segDur = sim.tEnd[idx] - segStart;
    const frac = segDur > 0 ? Math.min(1, Math.max(0, (time - segStart) / segDur)) : 1;

    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (showTravel) {
      ctx.strokeStyle = "rgba(245, 158, 11, 0.45)";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      for (let i = 0; i < idx; i++) {
        if (sim.draw[i]) continue;
        ctx.moveTo(X(sim.ax[i]), Y(sim.ay[i]));
        ctx.lineTo(X(sim.bx[i]), Y(sim.by[i]));
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const colorOf = (i: number) => colors[sim.pen[i]] ?? colors[0] ?? FALLBACK_COLOR;
    const widthOf = (i: number) => Math.max(1.2, (tips?.[sim.pen[i]] ?? 0.4) * k);
    let runKey = "";
    let open = false;
    for (let i = 0; i < idx; i++) {
      if (!sim.draw[i]) continue;
      const c = colorOf(i);
      const w = widthOf(i);
      const key = `${c}|${w}`;
      if (key !== runKey) {
        if (open) ctx.stroke();
        ctx.strokeStyle = c;
        ctx.lineWidth = w;
        ctx.beginPath();
        runKey = key;
        open = true;
      }
      ctx.moveTo(X(sim.ax[i]), Y(sim.ay[i]));
      ctx.lineTo(X(sim.bx[i]), Y(sim.by[i]));
    }
    if (open) ctx.stroke();
    const activeColor = colorOf(idx);
    ctx.strokeStyle = activeColor;
    ctx.lineWidth = widthOf(idx);

    const px = sim.ax[idx] + (sim.bx[idx] - sim.ax[idx]) * frac;
    const py = sim.ay[idx] + (sim.by[idx] - sim.ay[idx]) * frac;

    if (sim.draw[idx]) {
      ctx.beginPath();
      ctx.moveTo(X(sim.ax[idx]), Y(sim.ay[idx]));
      ctx.lineTo(X(px), Y(py));
      ctx.stroke();
    } else if (showTravel) {
      ctx.strokeStyle = "rgba(245, 158, 11, 0.9)";
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(X(sim.ax[idx]), Y(sim.ay[idx]));
      ctx.lineTo(X(px), Y(py));
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const down = sim.draw[idx] === 1;
    ctx.beginPath();
    ctx.arc(X(px), Y(py), down ? 5 : 4, 0, Math.PI * 2);
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = down ? activeColor : "#f59e0b";
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = down ? activeColor : "#f59e0b";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(X(px), Y(py), 1.6, 0, Math.PI * 2);
    ctx.fillStyle = "#fff";
    ctx.fill();
  }, [sim, time, showTravel, colors, tips, view, width, height]);

  return (
    <canvas
      ref={ref}
      className="pointer-events-none absolute inset-0"
      style={{ width, height }}
      aria-hidden
    />
  );
}
