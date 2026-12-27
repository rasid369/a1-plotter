import { describe, expect, it } from "vitest";
import { DEFAULT_MACHINE } from "../defaults";
import { formatBambuDuration, generatePlotterGcode } from "../gcode";
import { summarizeGcode } from "../gcode-3mf";
import {
  A1_MOTION,
  computePolylineSegmentTimes,
  estimateStartEndSeconds,
  junctionSpeed,
  measureGcodeMotion,
  trapezoidTime,
  xyTravelTime,
  zMoveTime,
} from "../motion-time";
import { buildSimulation, estimatePlotSeconds } from "../simulate";

describe("motion-time physics", () => {
  it("keeps slow long moves close to d/v while penalizing high-speed short moves", () => {
    // 100 mm @ 30 mm/s (slow pen): almost pure cruise
    const slow = trapezoidTime(100, 30, A1_MOTION.drawAccel, A1_MOTION.xyJerk, A1_MOTION.xyJerk);
    expect(slow).toBeGreaterThan(100 / 30);
    expect(slow).toBeLessThan((100 / 30) * 1.02);

    // 5 mm @ 500 mm/s: never reaches 500 mm/s (triangular accel/decel profile)
    const fastShort = trapezoidTime(5, 500, A1_MOTION.drawAccel, A1_MOTION.xyJerk, A1_MOTION.xyJerk);
    expect(fastShort).toBeGreaterThan((5 / 500) * 5);
  });

  it("reduces cornering speed at sharp turns and keeps full speed on straight continuations", () => {
    const straight = junctionSpeed(10, 0, 10, 10, 0, 10, 500);
    const rightAngle = junctionSpeed(10, 0, 10, 0, 10, 10, 500);
    const hairpin = junctionSpeed(10, 0, 10, -10, 0, 10, 500);

    expect(straight).toBe(500);
    expect(rightAngle).toBeGreaterThan(A1_MOTION.xyJerk);
    expect(rightAngle).toBeLessThan(80);
    expect(hairpin).toBe(A1_MOTION.xyJerk);
  });

  it("applies 2-pass lookahead so dense collinear short segments match a single straight segment", () => {
    // A 10 mm straight line split into twenty 0.5 mm collinear segments must take
    // nearly the same time as one 10 mm segment (never jumping straight to 500 mm/s).
    const single = computePolylineSegmentTimes(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      500,
    );
    const subdividedPts = Array.from({ length: 21 }, (_, i) => ({ x: i * 0.5, y: 0 }));
    const subdivided = computePolylineSegmentTimes(subdividedPts, 500);
    const totalSub = subdivided.reduce((a, b) => a + b, 0);

    expect(totalSub).toBeCloseTo(single[0], 3);

    // Same total length (20 mm) as a sharp zigzag must be much slower than a straight 20 mm line
    const straight20 = computePolylineSegmentTimes(
      [
        { x: 0, y: 0 },
        { x: 20, y: 0 },
      ],
      500,
    )[0];
    const zigzagPts = Array.from({ length: 21 }, (_, i) => ({
      x: i,
      y: i % 2 === 0 ? 0 : 1,
    }));
    const zigzagTotal = computePolylineSegmentTimes(zigzagPts, 500).reduce((a, b) => a + b, 0);
    expect(zigzagTotal).toBeGreaterThan(straight20 * 2.5);
  });

  it("counts G28 full/axis homing and G29 bed leveling while ignoring G29.2", () => {
    const fullHome = measureGcodeMotion(["G28"], 0, 1).seconds;
    expect(fullHome).toBe(A1_MOTION.homingSeconds);

    const customProbe = measureGcodeMotion(["G28 X", "G1 X120 Y120 F6000", "G28 Z P0 T140"], 0, 3).seconds;
    expect(customProbe).toBeGreaterThan(A1_MOTION.homingXSeconds + A1_MOTION.homingZSeconds);

    const withMesh = measureGcodeMotion(["G28", "G29", "G29.2 S0"], 0, 3).seconds;
    expect(withMesh).toBe(A1_MOTION.homingSeconds + A1_MOTION.bedLevelingSeconds);

    const startEnd = estimateStartEndSeconds(DEFAULT_MACHINE);
    expect(startEnd).toBeGreaterThan(A1_MOTION.homingSeconds);
  });

  it("keeps stampGcodeTiming header, summarizeGcode, and UI estimate aligned", () => {
    const machine = {
      ...DEFAULT_MACHINE,
      drawSpeed: 500,
      travelSpeed: 500,
      zHopSpeed: 30,
      penDownZ: -0.7,
      penUpZ: 5,
    };
    const paths = Array.from({ length: 40 }, (_, i) => [
      { x: 20, y: 20 + i * 3 },
      { x: 50, y: 20 + i * 3 },
      { x: 50, y: 22 + i * 3 },
      { x: 20, y: 22 + i * 3 },
    ]);

    const { gcode } = generatePlotterGcode(paths, machine);
    const summary = summarizeGcode(gcode);
    const expectedHeader = formatBambuDuration(summary.seconds);
    expect(gcode).toContain(`; model printing time: ${expectedHeader}; total estimated time: ${expectedHeader}`);

    const sim = buildSimulation(paths, machine);
    const plotSec = estimatePlotSeconds(paths, machine);
    expect(plotSec).toBeCloseTo(sim.total, 10);

    const uiSec = plotSec + estimateStartEndSeconds(machine);
    // UI estimate (plotSec + start/end) should track G-code summary closely (within a few seconds of first-move start offset).
    expect(Math.abs(uiSec - summary.seconds)).toBeLessThan(2);

    // Sanity check: Z and travel helpers are strictly positive for nonzero distances.
    expect(zMoveTime(5.7, 30)).toBeGreaterThan(5.7 / 30);
    expect(xyTravelTime(15, 500)).toBeGreaterThan(15 / 500);
  });
});
