import { DEFAULT_MACHINE as BASE_MACHINE, dropLegacyReadyMove } from "./defaults";
import type { PlotterMachineSettings } from "./types";

/** Drops `;` comments (whole-line and trailing) and the blank runs they leave behind. */
export function stripGcodeComments(text: string): string {
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const hadComment = raw.includes(";");
    const line = raw.replace(/;.*$/, "").trimEnd();
    if (line === "") {
      if (!hadComment && out.length && out[out.length - 1] !== "") out.push("");
      continue;
    }
    out.push(line);
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  return out.join("\n");
}

export function stripMachineComments(
  m: PlotterMachineSettings,
): PlotterMachineSettings {
  return {
    ...m,
    startGcode: dropLegacyReadyMove(stripGcodeComments(m.startGcode)),
    endGcode: stripGcodeComments(m.endGcode),
  };
}

export const DEFAULT_MACHINE: PlotterMachineSettings =
  stripMachineComments(BASE_MACHINE);
