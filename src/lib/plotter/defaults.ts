import type { PlotterMachineSettings } from "./types";

/** Bambu Lab A1 firmware limits (M203 X500 Y500 Z30), in mm/s. */
export const A1_MAX_SPEED = { xy: 500, z: 30 } as const;

/** Pen sits in front of the nozzle by this much along Y, mm (+ front, - behind). */
export const DEFAULT_NOZZLE_DISTANCE = 32;

/** Pen sits along X relative to the nozzle, mm (+ right, - left). */
export const DEFAULT_NOZZLE_OFFSET_X = 0;

/**
 * Drops the old move that lowered Z to 5 mm at the corner right after resuming,
 * so the head keeps its safe height until it is above the first path.
 */
export function dropLegacyReadyMove(startGcode: string): string {
  return startGcode.replace(/(^G92 Z(?:24\.9|9\.9)\b[^\r\n]*)(?:\r?\n)+G1 Z5 F3000[^\r\n]*\s*$(?![\s\S])/m, "$1");
}

/** Derived from user's Bambu Studio A1 Plotter profiles + strip.gcode sample. */
export const DEFAULT_MACHINE: PlotterMachineSettings = {
  bedWidth: 256,
  bedHeight: 256,
  margin: 5,
  penDownZ: 0,
  penUpZ: 5,
  drawSpeed: 100,
  travelSpeed: 500,
  zHopSpeed: 30,
  nozzleOffset: true,
  nozzleDistance: DEFAULT_NOZZLE_DISTANCE,
  nozzleOffsetX: DEFAULT_NOZZLE_OFFSET_X,
  startGcode: `;===== Bambu Lab A1 - Pen Plotter Start G-code (Z homing only, no bed leveling) =====
G392 S0 ; disable clog detection
M104 S0 ; make sure the nozzle heater is off (cold probing, safe for paper)
M140 S0 ; make sure the bed heater is off
M106 S0 ; fans off
M106 P2 S0

G90 ; absolute coordinates
M83 ; relative extruder

;===== Home X, Y and Z only (one touch at the bed center) =====
G28 ; home X and Y, then touch the bed center once to find Z0
G29.2 S0 ; disable the old bed mesh compensation so the plane stays flat
G1 Z30 F3000 ; raise Z to 30 mm

;===== Pause to mount the pen at the margin corner, safe height 30 mm =====
G1 X35 Y35 F6000 ; move to the front-left margin corner
M400 U1 ; pause: mount the pen, then press Resume

;===== Keep the drawing height calibration (+0.5 mm) =====
G92 Z24.9 ; equivalent to G92 Z-0.1 at a height of Z30`,
  endGcode: `;===== Bambu Lab A1 - Pen Plotter End G-code (no stray marks at the end) =====
M400 ; wait until all drawing moves have fully stopped
G91 ; relative coordinates
G1 Z20 F3000 ; lift the pen 20 mm straight up quickly so the spring releases at once
G90 ; absolute coordinates

M104 S0 ; make sure the nozzle heater is off
M140 S0 ; make sure the bed heater is off
M106 S0 ; cooling fan off
M106 P2 S0
M106 P3 S0

G91 ; relative coordinates (absolute Z is shifted by the G92 in the start G-code)
G1 Z80 F600 ; raise the toolhead before parking
G90 ; absolute coordinates

G1 X-48 Y180 F3600 ; park the nozzle at the poop chute

M220 S100 ; reset feedrate
M201.2 K1.0 ; reset acceleration
M73.2 R1.0 ; reset time estimate
M1002 set_gcode_claim_speed_level : 0

;=====printer finish sound=========
M17
M400 S1
M1006 S1
M1006 A0 B20 L100 C37 D20 M40 E42 F20 N60
M1006 A0 B10 L100 C44 D10 M60 E44 F10 N60
M1006 A0 B10 L100 C46 D10 M80 E46 F10 N80
M1006 A44 B20 L100 C39 D20 M60 E48 F20 N60
M1006 A0 B10 L100 C44 D10 M60 E44 F10 N60
M1006 A0 B10 L100 C0 D10 M60 E0 F10 N60
M1006 A0 B10 L100 C39 D10 M60 E39 F10 N60
M1006 A0 B10 L100 C0 D10 M60 E0 F10 N60
M1006 A0 B10 L100 C44 D10 M60 E44 F10 N60
M1006 A0 B10 L100 C0 D10 M60 E0 F10 N60
M1006 A0 B10 L100 C39 D10 M60 E39 F10 N60
M1006 A0 B10 L100 C0 D10 M60 E0 F10 N60
M1006 A0 B10 L100 C48 D10 M60 E44 F10 N80
M1006 A0 B10 L100 C0 D10 M60 E0 F10 N80
M1006 A44 B20 L100 C49 D20 M80 E41 F20 N80
M1006 A0 B20 L100 C0 D20 M60 E0 F20 N80
M1006 A0 B20 L100 C37 D20 M30 E37 F20 N60
M1006 W
;=====printer finish sound=========

M400 ; wait until all moves and sounds finish before the motors are disabled
M18 X Y Z ; disable motors`,
};
