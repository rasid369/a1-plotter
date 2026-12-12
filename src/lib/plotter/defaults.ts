import type { PlotterMachineSettings } from "./types";

/** Bambu Lab A1 firmware limits (M203 X500 Y500 Z30), in mm/s. */
export const A1_MAX_SPEED = { xy: 500, z: 30 } as const;

/** Pen sits in front of the nozzle by this much along Y, mm. */
export const DEFAULT_NOZZLE_DISTANCE = 32;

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
  startGcode: `;===== Bambu Lab A1 - Pen Plotter Start G-code (Hanya Homing Z, Tanpa Bed Leveling) =====
G392 S0 ; matikan deteksi filamen tersumbat
M104 S0 ; pastikan pemanas nozzle mati (probing dingin, aman untuk kertas)
M140 S0 ; pastikan pemanas bed mati
M106 S0 ; matikan kipas
M106 P2 S0

G90 ; koordinat absolut
M83 ; extruder relatif

;===== Homing X, Y, dan Z Saja (1x Sentuh Tengah Bed) =====
G28 ; kalibrasi titik nol X, Y, lalu sentuh tengah bed 1x untuk mencari Z0
G29.2 S0 ; matikan kompensasi mesh bed leveling lama agar bidang datar murni
G1 Z15 F3000 ; angkat Z setinggi 15 mm

;===== Jeda Pasang Pena di Pojok Margin & Ketinggian Aman 15 mm =====
G1 X35 Y35 F6000 ; geser ke pojok margin kiri depan
M400 U1 ; jeda mesin: pasang pena di poop chute, lalu tekan Resume

;===== Pertahankan Kalibrasi Tinggi Gambar (+0.5 mm) =====
G92 Z9.9 ; setara persis dengan G92 Z-0.1 pada ketinggian Z15
G1 Z5 F3000 ; turunkan ke posisi siap jalan (ujung pena masih melayang aman di atas kertas)`,
  endGcode: `;===== Bambu Lab A1 - Pen Plotter End G-code (Anti Coretan Akhir) =====
M400 ; pastikan semua gerakan gambar berhenti total
G91 ; koordinat relatif
G1 Z20 F3000 ; angkat pena 20 mm tegak lurus dengan cepat agar pegas langsung lepas
G90 ; koordinat absolut

M104 S0 ; pastikan pemanas nozzle mati
M140 S0 ; pastikan pemanas bed mati
M106 S0 ; matikan kipas pendingin
M106 P2 S0
M106 P3 S0

G91 ; koordinat relatif (Z absolut tergeser oleh G92 di start G-code)
G1 Z80 F600 ; naikkan toolhead sebelum parkir
G90 ; koordinat absolut

G1 X-48 Y180 F3600 ; parkir nozzle di poop chute

M220 S100 ; reset feedrate
M201.2 K1.0 ; reset akselerasi
M73.2 R1.0 ; reset estimasi waktu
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

M400 ; pastikan semua gerakan dan bunyi selesai sebelum motor dimatikan
M18 X Y Z ; matikan motor`,
};
