"use client";

import { useEffect, useState } from "react";
import { Crosshair, Download, X } from "lucide-react";
import { useT } from "@/lib/i18n";
import {
  Z_CALIBRATION_LIMITS,
  type ZCalibrationOptions,
} from "@/lib/plotter/z-calibration";
import type { PlotterMachineSettings } from "@/lib/plotter/types";
import { ActionButton, NumberField, PenLiftWarning } from "./editor-ui";

export function ZCalibrationDialog({
  machine,
  busy,
  onGenerate,
  onClose,
}: {
  machine: PlotterMachineSettings;
  busy: boolean;
  onGenerate: (opts: ZCalibrationOptions) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [z, setZ] = useState(0);
  const [x, setX] = useState(Math.round(machine.bedWidth / 2));
  const [y, setY] = useState(Math.round(machine.bedHeight / 2));
  const [holdMinutes, setHoldMinutes] = useState(5);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("Z calibration")}
        className="flex max-h-[90vh] w-full max-w-md flex-col rounded-2xl border border-[var(--editor-line-strong)] bg-[var(--editor-panel)] shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--editor-line)] px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Crosshair className="size-4 text-[var(--editor-accent)]" />
            {t("Z calibration")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Close")}
            className="inline-flex size-7 items-center justify-center rounded-lg text-[var(--editor-muted)] hover:bg-[var(--editor-panel-2)] hover:text-[var(--editor-text)]"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="space-y-3 overflow-y-auto p-4">
          <p className="text-xs leading-relaxed text-[var(--editor-muted)]">
            {t(
              "Creates a .gcode.3mf that slowly lowers the pen to the chosen Z height and holds it there. The head does not move to the poop chute because it uses a timed dwell, not a manual pause.",
            )}
          </p>
          <PenLiftWarning noPause />
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              id="zc-z"
              label={t("Z height to hold")}
              value={z}
              suffix="mm"
              step={0.05}
              min={Z_CALIBRATION_LIMITS.z.min}
              max={Z_CALIBRATION_LIMITS.z.max}
              onCommit={setZ}
            />
            <NumberField
              id="zc-hold"
              label={t("Hold time")}
              value={holdMinutes}
              suffix={t("min")}
              digits={0}
              step={1}
              min={Z_CALIBRATION_LIMITS.holdMinutes.min}
              max={Z_CALIBRATION_LIMITS.holdMinutes.max}
              onCommit={setHoldMinutes}
            />
            <NumberField
              id="zc-x"
              label="X"
              value={x}
              suffix="mm"
              step={5}
              min={0}
              max={machine.bedWidth}
              onCommit={setX}
            />
            <NumberField
              id="zc-y"
              label="Y"
              value={y}
              suffix="mm"
              step={5}
              min={0}
              max={machine.bedHeight}
              onCommit={setY}
            />
          </div>
          <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
            {t("Current pen down Z in Machine: {z} mm.", {
              z: machine.penDownZ,
            })}
          </p>
          <ol className="list-decimal space-y-1 pl-5 text-xs leading-relaxed text-[var(--editor-muted)]">
            <li>{t("Put paper on the bed before starting. There is no pause; the printer homes right away.")}</li>
            <li>{t("Print this file from Bambu Studio or Direct print (LAN).")}</li>
            <li>
              {t(
                "The pen lowers to the Z above and stops. Check whether the tip just touches the paper.",
              )}
            </li>
            <li>
              {t(
                "Adjust pen down Z in Machine until a thin line is drawn without pressing the paper, then cancel the print to finish.",
              )}
            </li>
          </ol>
        </div>
        <div className="flex justify-end gap-2 border-t border-[var(--editor-line)] px-4 py-3">
          <ActionButton onClick={onClose}>{t("Cancel")}</ActionButton>
          <ActionButton
            tone="primary"
            disabled={busy}
            onClick={() => onGenerate({ x, y, z, holdMinutes })}
          >
            <Download className="size-3.5" />
            {t("Download .gcode.3mf")}
          </ActionButton>
        </div>
      </div>
    </div>
  );
}
