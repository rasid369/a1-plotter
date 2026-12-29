import { BAMBU_CONFIG_BLOCK } from "./bambu-config-block";
import { boundsOf, dist, pathLength, roundCoord } from "./geometry";
import { measureGcodeMotion } from "./motion-time";
import type {
  PlotJobStats,
  PlotterMachineSettings,
  Point,
  Polyline,
} from "./types";

function feed(mmPerSec: number): number {
  return Math.round(mmPerSec * 60);
}

function fmt(n: number, digits = 3): string {
  const r = roundCoord(n, digits);
  return String(r);
}

/** Absolute Z where the start G-code leaves the head, or null when unknown. */
function zAfterStart(startGcode: string): number | null {
  let z: number | null = null;
  let absolute = true;
  for (const raw of startGcode.split(/\r?\n/)) {
    const cmd = raw.replace(/;.*$/, "").trim().toUpperCase();
    if (/^G90\b/.test(cmd)) absolute = true;
    else if (/^G91\b/.test(cmd)) absolute = false;
    else if (/^G28\b/.test(cmd)) z = null;
    else if (/^G(?:0?[01]|92)\s/.test(cmd)) {
      const m = cmd.match(/\bZ(-?[\d.]+)/);
      if (!m) continue;
      const v = Number(m[1]);
      if (absolute || cmd.startsWith("G92")) z = v;
      else if (z !== null) z += v;
    }
  }
  return z;
}

/** Tiny relative E so Bambu Studio classifies the move as Extrude (viewer layers). */
function eForSegment(a: Point, b: Point): string {
  const len = dist(a, b);
  // Matches user's near-zero flow plotter profile (~0.00004 mm filament / mm path).
  const e = Math.max(0.00001, len * 0.00004);
  return e.toFixed(5).replace(/0+$/, "").replace(/\.$/, "");
}

export function validatePathsOnBed(
  paths: Polyline[],
  machine: PlotterMachineSettings,
): string | null {
  if (!paths.length) return "There are no paths to draw.";
  const b = boundsOf(paths);
  if (b.minX < -0.01 || b.minY < -0.01) {
    return `Paths extend outside the bed (min ${fmt(b.minX)}, ${fmt(b.minY)}). Move the offset or reduce the scale.`;
  }
  if (b.maxX > machine.bedWidth + 0.01 || b.maxY > machine.bedHeight + 0.01) {
    return `Paths extend outside the A1 bed ${machine.bedWidth}×${machine.bedHeight} (max ${fmt(b.maxX)}, ${fmt(b.maxY)}).`;
  }
  return null;
}

export function computeStats(paths: Polyline[]): PlotJobStats {
  let segmentCount = 0;
  let drawLengthMm = 0;
  let travelLengthMm = 0;
  let prevEnd: Point | null = null;

  for (const path of paths) {
    if (path.length < 2) continue;
    segmentCount += path.length - 1;
    drawLengthMm += pathLength(path);
    if (prevEnd) travelLengthMm += dist(prevEnd, path[0]);
    prevEnd = path[path.length - 1];
  }

  return {
    pathCount: paths.filter((p) => p.length >= 2).length,
    segmentCount,
    drawLengthMm,
    travelLengthMm,
    bounds: boundsOf(paths),
  };
}

/** Bambu Studio writes multi-line config values on one comment line, with a literal "\n" between lines. */
function configGcode(text: string): string {
  return text.trimEnd().split(/\r?\n/).join("\\n").replace(/"/g, '\\"');
}

/** Patch live machine values into the full Studio CONFIG_BLOCK (≥80 keys required). */
function patchedConfigBlock(machine: PlotterMachineSettings): string {
  const layer = machine.penDownZ > 0 ? machine.penDownZ : 0.1;
  let block = BAMBU_CONFIG_BLOCK.trim();
  const replacements: Array<[RegExp, string]> = [
    [/^; layer_height = .*$/m, `; layer_height = ${fmt(layer, 2)}`],
    [
      /^; initial_layer_print_height = .*$/m,
      `; initial_layer_print_height = ${fmt(layer, 2)}`,
    ],
    [/^; travel_speed = .*$/m, `; travel_speed = ${machine.travelSpeed}`],
    [/^; outer_wall_speed = .*$/m, `; outer_wall_speed = ${machine.drawSpeed}`],
    [/^; z_hop = .*$/m, `; z_hop = ${machine.penUpZ}`],
    [
      /^; printable_area = .*$/m,
      `; printable_area = 0x0,${machine.bedWidth}x0,${machine.bedWidth}x${machine.bedHeight},0x${machine.bedHeight}`,
    ],
    [/^; printable_height = .*$/m, `; printable_height = ${machine.bedHeight}`],
    [/^; machine_start_gcode = .*$/m, `; machine_start_gcode = ${configGcode(machine.startGcode)}`],
    [/^; machine_end_gcode = .*$/m, `; machine_end_gcode = ${configGcode(machine.endGcode)}`],
  ];
  for (const [re, value] of replacements) {
    // A function keeps "$&" and similar sequences in user G-code from being interpreted.
    block = block.replace(re, () => value);
  }
  return block;
}

export function formatBambuDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  if (total === 0) return "0s";
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

const PROGRESS_M73_RE = /^M73 P\d+ R\d+$/;
const HEADER_TIME_RE = /^; model printing time: .*; total estimated time: .*$/;

/**
 * Computes physics-based move durations (trapezoidal XY travel, cornering XY draw,
 * Z-hop acceleration, E retract overhead, and G28/G29 homing) across the executable
 * G-code, then stamps the Bambu Studio timing header and dynamic `M73 P<pct> R<remMin>`.
 */
export function stampGcodeTiming(gcode: string): string {
  const rawLines = gcode.split("\n");
  const execStart = rawLines.indexOf("; EXECUTABLE_BLOCK_START");
  const execEnd = rawLines.indexOf("; EXECUTABLE_BLOCK_END");
  const from = execStart >= 0 ? execStart + 1 : 0;
  const to = execEnd >= 0 ? execEnd : rawLines.length;

  // Strip any previously stamped M73 progress lines inside the executable block so re-stamping is idempotent.
  const lines: string[] = [];
  for (let i = 0; i < rawLines.length; i++) {
    if (i >= from && i < to && PROGRESS_M73_RE.test(rawLines[i].trim())) continue;
    lines.push(rawLines[i]);
  }

  const startIdx = lines.indexOf("; EXECUTABLE_BLOCK_START");
  const endIdx = lines.indexOf("; EXECUTABLE_BLOCK_END");
  const scanFrom = startIdx >= 0 ? startIdx + 1 : 0;
  const scanTo = endIdx >= 0 ? endIdx : lines.length;

  const { seconds, pathCount, pathEndTimes } = measureGcodeMotion(lines, scanFrom, scanTo);

  const totalSec = pathCount > 0 ? seconds : 0;
  const totalMin = totalSec > 0 ? Math.max(1, Math.ceil(totalSec / 60)) : 0;
  const durationText = formatBambuDuration(totalSec);

  const out: string[] = [];
  let lastP = 0;
  let lastR = totalMin;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (HEADER_TIME_RE.test(line)) {
      out.push(`; model printing time: ${durationText}; total estimated time: ${durationText}`);
      continue;
    }
    if (i === endIdx) {
      out.push("M73 P100 R0");
      out.push(line);
      continue;
    }
    out.push(line);
    if (i === startIdx) {
      out.push(`M73 P0 R${totalMin}`);
      continue;
    }
    const atSec = pathEndTimes.get(i);
    if (atSec !== undefined && totalSec > 0) {
      const pct = Math.min(99, Math.max(0, Math.floor((atSec / totalSec) * 100)));
      const remSec = Math.max(0, totalSec - atSec);
      const remMin = remSec > 0 ? Math.ceil(remSec / 60) : 0;
      if (pct !== lastP || remMin !== lastR) {
        out.push(`M73 P${pct} R${remMin}`);
        lastP = pct;
        lastR = remMin;
      }
    }
  }

  return out.join("\n");
}

export function generatePlotterGcode(
  paths: Polyline[],
  machine: PlotterMachineSettings,
  meta: { sourceName?: string } = {},
): { gcode: string; stats: PlotJobStats; warning: string | null } {
  const warning = validatePathsOnBed(paths, machine);
  const stats = computeStats(paths);
  const layerZ = machine.penDownZ > 0 ? machine.penDownZ : 0.1;
  const lines: string[] = [];

  // Header shape that BambuStudio G-code Viewer recognizes.
  lines.push("; HEADER_BLOCK_START");
  lines.push("; BambuStudio 02.09.02.62");
  lines.push("; generated by BambuStudio");
  lines.push("; A1 Plotter pen paths (compatible preview)");
  lines.push(`; source: ${meta.sourceName || "unknown"}`);
  lines.push("; model printing time: 0s; total estimated time: 0s");
  lines.push("; total layer number: 1");
  lines.push("; total filament length [mm] : 0.00");
  lines.push("; total filament volume [cm^3] : 0.00");
  lines.push("; total filament weight [g] : 0.00");
  lines.push("; filament_density: 1.24");
  lines.push("; filament_diameter: 1.75");
  lines.push(`; max_z_height: ${fmt(layerZ, 2)}`);
  lines.push("; filament: 1");
  lines.push("; support_material_on_wipe_tower: 0");
  lines.push("; HEADER_BLOCK_END");
  lines.push("");
  lines.push(patchedConfigBlock(machine));
  lines.push("");
  lines.push("; EXECUTABLE_BLOCK_START");
  lines.push("M73 P0 R0");
  lines.push("; FEATURE: Custom");
  lines.push("; MACHINE_START_GCODE_START");
  lines.push(machine.startGcode.trimEnd());
  lines.push("; MACHINE_START_GCODE_END");
  lines.push("; filament start gcode");
  lines.push("");
  lines.push("");
  lines.push(";VT0 H-1");
  lines.push("G90");
  lines.push("G21");
  lines.push("M83 ; use relative distances for extrusion");
  lines.push("; CHANGE_LAYER");
  lines.push(`; Z_HEIGHT: ${fmt(layerZ, 2)}`);
  lines.push(`; LAYER_HEIGHT: ${fmt(layerZ, 2)}`);
  lines.push("; layer num/total_layer_count: 1/1");
  lines.push("M73 L1");
  lines.push("M991 S0 P0 ;notify layer change");
  lines.push("M106 S0");
  lines.push("");

  const travelF = feed(machine.travelSpeed);
  const drawF = feed(machine.drawSpeed);
  const zF = feed(machine.zHopSpeed);
  const penUp = machine.penUpZ;
  const penDown = machine.penDownZ;

  const first = paths.find((path) => path.length >= 2)?.[0];
  const startZ = zAfterStart(machine.startGcode);
  if (first && startZ !== null && startZ > penUp) {
    // Leave the pen-mount corner at the safe height and only lower above the first path.
    lines.push(`G1 X${fmt(first.x)} Y${fmt(first.y)} F${travelF}`);
  }

  for (const path of paths) {
    if (path.length < 2) continue;
    const start = path[0];

    lines.push("; PATH");
    lines.push(`G1 Z${fmt(penUp)} F${zF}`);
    lines.push(`G1 X${fmt(start.x)} Y${fmt(start.y)} F${travelF}`);
    lines.push(`G1 Z${fmt(penDown)} F${zF}`);
    lines.push("G1 E.1 F1800");
    lines.push("; FEATURE: Outer wall");
    lines.push("; LINE_WIDTH: 0.12");
    lines.push(`G1 F${drawF}`);

    for (let i = 1; i < path.length; i++) {
      const prev = path[i - 1];
      const p = path[i];
      lines.push(`G1 X${fmt(p.x)} Y${fmt(p.y)} E${eForSegment(prev, p)}`);
    }

    lines.push("G1 E-.1 F1800");
  }

  lines.push("");
  lines.push("; FEATURE: Custom");
  lines.push("; MACHINE_END_GCODE_START");
  lines.push("; filament end gcode");
  lines.push("");
  lines.push(machine.endGcode.trimEnd());
  lines.push("; MACHINE_END_GCODE_END");
  lines.push("M73 P100 R0");
  lines.push("; EXECUTABLE_BLOCK_END");
  lines.push("");

  return { gcode: stampGcodeTiming(lines.join("\n")), stats, warning };
}
