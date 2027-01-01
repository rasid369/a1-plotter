import { describe, expect, it } from "vitest";
import { DEFAULT_MACHINE } from "../machine-defaults";
import {
  buildSimulation,
  estimatePlotSeconds,
  formatDuration,
  pathIndexAt,
  simulationClock,
  timeAtPathIndex,
} from "../simulate";
import type { Polyline } from "../types";

describe("estimatePlotSeconds", () => {
  it("matches buildSimulation(...).total across multi-pen paths and custom draw speeds", () => {
    const paths: Polyline[] = [
      [
        { x: 10, y: 10 },
        { x: 80, y: 10 },
        { x: 80, y: 60 },
      ],
      [
        { x: 120, y: 30 },
        { x: 190, y: 140 },
      ],
      [{ x: 5, y: 5 }], // degenerate single-point path should be skipped identically
      [
        { x: 20, y: 180 },
        { x: 60, y: 210 },
        { x: 110, y: 190 },
      ],
    ];
    const pathPens = [0, 1, 0, 2];
    const penSpeeds = [40, 85, 25];

    const sim = buildSimulation(paths, DEFAULT_MACHINE, undefined, pathPens, penSpeeds);
    const est = estimatePlotSeconds(paths, DEFAULT_MACHINE, undefined, pathPens, penSpeeds);

    expect(est).toBeCloseTo(sim.total, 10);
  });

  it("returns 0 for empty path lists", () => {
    expect(estimatePlotSeconds([], DEFAULT_MACHINE)).toBe(0);
  });

  it("tracks drawable path indices and maps time <-> path index accurately", () => {
    const paths: Polyline[] = [
      [{ x: 10, y: 10 }, { x: 40, y: 10 }],
      [{ x: 5, y: 5 }], // skipped degenerate path
      [{ x: 40, y: 20 }, { x: 80, y: 20 }],
      [{ x: 80, y: 40 }, { x: 120, y: 40 }],
    ];
    const sim = buildSimulation(paths, DEFAULT_MACHINE);
    expect(sim.pathCount).toBe(3);
    expect(pathIndexAt(sim, 0)).toBe(0);
    expect(pathIndexAt(sim, sim.total)).toBe(2);

    for (let k = 0; k < sim.pathCount; k++) {
      const tk = timeAtPathIndex(sim, k);
      expect(pathIndexAt(sim, tk)).toBe(k);
    }

    expect(timeAtPathIndex(sim, 1)).toBeGreaterThan(0);
    expect(timeAtPathIndex(sim, 2)).toBeGreaterThan(timeAtPathIndex(sim, 1));
  });
});

describe("simulationClock", () => {
  it("shows the same job duration as the Output estimate, including start/end overhead", () => {
    const pathTotal = 18;
    const jobSeconds = 71;
    const start = simulationClock(0, pathTotal, jobSeconds);
    const end = simulationClock(pathTotal, pathTotal, jobSeconds);
    const mid = simulationClock(pathTotal / 2, pathTotal, jobSeconds);

    expect(formatDuration(start.elapsed)).toBe("0:00");
    expect(formatDuration(start.total)).toBe("1:11");
    expect(formatDuration(end.elapsed)).toBe("1:11");
    expect(formatDuration(end.total)).toBe("1:11");
    expect(mid.elapsed).toBeCloseTo(jobSeconds / 2, 10);
    expect(formatDuration(pathTotal)).toBe("0:18");
  });

  it("falls back to path time when the job estimate is unavailable", () => {
    const clock = simulationClock(9, 18, 0);
    expect(clock.elapsed).toBe(9);
    expect(clock.total).toBe(18);
  });
});
