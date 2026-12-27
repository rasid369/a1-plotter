import { stampGcodeTiming } from "./gcode";
import { roundCoord } from "./geometry";
import type { HopSettings, Pen, PlotterMachineSettings } from "./types";

export type JobExtras = {
  groups: Array<{
    pen: Pen;
    pathCount: number;
    pauseBefore?: boolean;
    pauseLabel?: string;
  }>;
  dryRun: boolean;
  hop?: HopSettings;
};

const fmt = (n: number) => String(roundCoord(n, 3));

/**
 * Post-processes the plotter G-code for features that do not belong in the base
 * generator: per-pen pressure, pen change pauses, and dry runs. The base
 * generator emits `; PATH` followed by Z-up, XY travel and Z-down for every path.
 */
export function applyJobExtras(
  gcode: string,
  machine: PlotterMachineSettings,
  extras: JobExtras,
): string {
  const needsPens =
    extras.groups.length > 1 ||
    extras.groups.some(
      (g) =>
        g.pen.downZ !== undefined ||
        g.pen.tipSize !== undefined ||
        g.pen.drawSpeed !== undefined,
    );
  const hop = extras.hop?.enabled && !extras.dryRun ? extras.hop : null;
  if (!needsPens && !extras.dryRun && !hop) return gcode;

  const baseDown = machine.penDownZ;
  const highestDown = Math.max(
    baseDown,
    ...extras.groups.map((g) => g.pen.downZ ?? baseDown),
  );
  const nearZ = hop ? Math.max(hop.nearZ, highestDown + 0.3) : machine.penUpZ;
  const farZ = hop?.farZ ?? machine.penUpZ;
  let nearHops = 0;
  let farHops = 0;
  let lastXY: { x: number; y: number } | null = null;
  let scanned = 0;
  const XY = /^G1 X(-?[\d.]+) Y(-?[\d.]+)/;
  const zF = Math.round(machine.zHopSpeed * 60);
  const lines = gcode.split("\n");
  const out: string[] = [];

  const firstPathOfGroup: number[] = [];
  let acc = 0;
  for (const g of extras.groups) {
    firstPathOfGroup.push(acc);
    acc += g.pathCount;
  }
  const groupAt = (pathIndex: number) => {
    let gi = 0;
    for (let i = 0; i < firstPathOfGroup.length; i++)
      if (pathIndex >= firstPathOfGroup[i]) gi = i;
    return gi;
  };

  let pathIndex = -1;
  let sinceMarker = Infinity;
  let repeatNo = 1;
  const repeatTotal = 1 + extras.groups.filter((g) => g.pauseBefore).length;

  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    for (; scanned < out.length; scanned++) {
      const m = pathIndex >= 0 ? out[scanned].match(XY) : null;
      if (m) lastXY = { x: Number(m[1]), y: Number(m[2]) };
    }
    if (line === "; PATH") {
      pathIndex++;
      sinceMarker = 0;
      const gi = groupAt(pathIndex);
      if (gi > 0 && firstPathOfGroup[gi] === pathIndex) {
        const group = extras.groups[gi];
        const penChanged = group.pen.id !== extras.groups[gi - 1].pen.id;
        const pen = group.pen;
        if (group.pauseBefore) repeatNo++;
        const customLabel = group.pauseLabel?.replace(/[\r\n]+/g, " ").trim();
        if (extras.dryRun) {
          if (group.pauseBefore) {
            out.push(
              customLabel
                ? `; ${customLabel} (pause skipped in dry run)`
                : `; REPEAT ${repeatNo} OF ${repeatTotal} (pause skipped in dry run)`,
            );
          }
          if (penChanged) out.push(`; PEN CHANGE (skipped in dry run): ${pen.name}`);
        } else if (penChanged || group.pauseBefore) {
          if (group.pauseBefore) {
            out.push(
              customLabel
                ? `; ${customLabel}`
                : `; REPEAT ${repeatNo} OF ${repeatTotal}`,
            );
          }
          if (penChanged) {
            out.push(
              `; PEN CHANGE: ${pen.name} (${pen.color})${pen.tipSize !== undefined ? ` tip ${fmt(pen.tipSize)} mm` : ""}`,
            );
          }
          out.push(`G1 Z${fmt(machine.penUpZ + 6)} F${zF}`);
          out.push("G1 X35 Y35 F6000");
          out.push("M400");
          out.push(
            group.pauseBefore
              ? customLabel
                ? `M117 ${customLabel}${penChanged ? `: change pen ${pen.name}` : ""}`
                : `M117 Repeat ${repeatNo} of ${repeatTotal}${penChanged ? `: change pen ${pen.name}` : ""}`
              : `M117 Change pen: ${pen.name}`,
          );
          out.push("M400 U1");
        }
      }
      out.push(line);
      continue;
    }
    if (pathIndex >= 0 && line.startsWith("; LINE_WIDTH:")) {
      const tip = extras.groups[groupAt(pathIndex)]?.pen.tipSize;
      if (tip !== undefined) {
        out.push(`; LINE_WIDTH: ${fmt(tip)}`);
        continue;
      }
    }
    sinceMarker++;
    if (pathIndex >= 0 && /^G1 F\d+$/.test(line)) {
      const speed = extras.groups[groupAt(pathIndex)]?.pen.drawSpeed;
      if (speed !== undefined && speed > 0) {
        out.push(`G1 F${Math.round(speed * 60)}`);
        continue;
      }
    }
    if (hop && sinceMarker === 1 && /^G1 Z[-\d.]+ F\d+$/.test(line)) {
      const next = lines[li + 1]?.match(XY);
      let z = farZ;
      if (next && lastXY) {
        const d = Math.hypot(Number(next[1]) - lastXY.x, Number(next[2]) - lastXY.y);
        if (d < hop.threshold) z = nearZ;
      }
      if (z === nearZ && z !== farZ) nearHops++;
      else farHops++;
      out.push(`G1 Z${fmt(z)} F${zF}`);
      continue;
    }
    if (sinceMarker === 3 && /^G1 Z[-\d.]+ F\d+$/.test(line)) {
      const pen = extras.groups[groupAt(Math.max(0, pathIndex))]?.pen;
      const downZ = extras.dryRun ? machine.penUpZ : (pen?.downZ ?? baseDown);
      out.push(`G1 Z${fmt(downZ)} F${zF}`);
      continue;
    }
    out.push(line);
  }

  if (hop) {
    const at = out.indexOf("; EXECUTABLE_BLOCK_START");
    out.splice(
      at >= 0 ? at + 1 : 0,
      0,
      `; DYNAMIC HOP: distance < ${fmt(hop.threshold)} mm lifts to Z${fmt(nearZ)} (${nearHops}x), otherwise Z${fmt(farZ)} (${farHops}x)`,
    );
  }
  if (extras.dryRun) {
    const at = out.indexOf("; EXECUTABLE_BLOCK_START");
    out.splice(
      at >= 0 ? at + 1 : 0,
      0,
      "; DRY RUN: the pen never lowers, motion test only",
    );
  }
  return stampGcodeTiming(out.join("\n"));
}
