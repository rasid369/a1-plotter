"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { estimateStartEndSeconds } from "@/lib/plotter/motion-time";
import { drawSpeedOf, tipOf } from "@/lib/plotter/pens";
import {
  EMPTY_SIMULATION,
  buildSimulation,
  estimatePlotSeconds,
  pathIndexAt,
  timeAtPathIndex,
} from "@/lib/plotter/simulate";
import type { PlotterMachineSettings, Pen, Polyline } from "@/lib/plotter/types";

/** At 1x speed a whole simulation takes this many seconds, however long the real job is. */
const SIM_BASE_SECONDS = 20;

type Options = {
  jobPaths: Polyline[];
  jobPathPens: number[];
  pens: Pen[];
  machine: PlotterMachineSettings;
};

/** Animated plot simulation: playback state, scrubbing and the data the canvas draws. */
export function useSimulation({ jobPaths, jobPathPens, pens, machine }: Options) {
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [showTravel, setShowTravel] = useState(true);

  const penDrawSpeeds = useMemo(
    () => pens.map((p) => drawSpeedOf(p, machine)),
    [pens, machine],
  );

  const startEndSeconds = useMemo(
    () => estimateStartEndSeconds(machine),
    [machine.startGcode, machine.endGcode],
  );

  const estimateSeconds = useMemo(() => {
    const plotSec = estimatePlotSeconds(
      jobPaths,
      machine,
      undefined,
      jobPathPens,
      penDrawSpeeds,
    );
    return plotSec > 0 ? plotSec + startEndSeconds : 0;
  }, [jobPaths, machine, jobPathPens, penDrawSpeeds, startEndSeconds]);

  // Only allocate the 7 typed segment arrays when the simulation overlay is actually open.
  const sim = useMemo(
    () =>
      open
        ? buildSimulation(jobPaths, machine, undefined, jobPathPens, penDrawSpeeds)
        : EMPTY_SIMULATION,
    [open, jobPaths, machine, jobPathPens, penDrawSpeeds],
  );

  useEffect(() => {
    if (!open || !playing) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      const rate = Math.max(sim.total, 1) / SIM_BASE_SECONDS;
      let ended = false;
      setTime((t) => {
        const next = t + dt * rate * speed;
        if (next >= sim.total) {
          ended = true;
          return sim.total;
        }
        return next;
      });
      if (ended) {
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [open, playing, speed, sim.total]);

  const toggle = useCallback(() => {
    setOpen((wasOpen) => {
      if (wasOpen) {
        setPlaying(false);
        return false;
      }
      setTime(0);
      setPlaying(true);
      return true;
    });
  }, []);

  const pause = useCallback(() => setPlaying(false), []);

  const playPause = useCallback(() => {
    if (!playing && time >= sim.total) setTime(0);
    setPlaying((p) => !p);
  }, [playing, time, sim.total]);

  const restart = useCallback(() => {
    setTime(0);
    setPlaying(true);
  }, []);

  const scrub = useCallback((v: number) => {
    setPlaying(false);
    setTime(v);
  }, []);

  const currentPathIndex = useMemo(
    () => (open && sim.count > 0 ? pathIndexAt(sim, Math.min(time, sim.total)) : 0),
    [open, sim, time],
  );

  const scrubToPath = useCallback(
    (index: number) => {
      setPlaying(false);
      setTime(timeAtPathIndex(sim, index));
    },
    [sim],
  );

  /** Props for the canvas overlay, or null while the simulation is closed or empty. */
  const overlay = useMemo(
    () =>
      open && sim.count > 0
        ? {
            sim,
            time: Math.min(time, sim.total),
            showTravel,
            colors: pens.map((p) => p.color),
            tips: pens.map((p) => tipOf(p)),
          }
        : null,
    [open, sim, time, showTravel, pens],
  );

  return {
    sim,
    estimateSeconds,
    open,
    playing,
    time,
    speed,
    showTravel,
    currentPathIndex,
    setSpeed,
    setShowTravel,
    toggle,
    pause,
    playPause,
    restart,
    scrub,
    scrubToPath,
    overlay,
  };
}
