"use client";

import { Crosshair, RotateCcw } from "lucide-react";
import { useT } from "@/lib/i18n";
import { A1_MAX_SPEED } from "@/lib/plotter/defaults";
import { DEFAULT_MACHINE } from "@/lib/plotter/machine-defaults";
import type { PlotterMachineSettings } from "@/lib/plotter/types";
import { MAX_NOZZLE_DISTANCE, machineNozzleDistance } from "@/lib/plotter/pens";
import { customProbePoint, hasHomingBlock } from "@/lib/plotter/homing";
import { ActionButton, FieldLabel, NumberField, Section, ToggleRow } from "./editor-ui";

type Props = {
  machine: PlotterMachineSettings;
  onChange: (patch: Partial<PlotterMachineSettings>) => void;
  onReset: () => void;
  onZCalibrate: () => void;
};

const areaClass =
  "w-full resize-y rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-bg)] px-2 py-1.5 font-mono text-[11px] leading-snug outline-none focus:border-[var(--editor-accent)]";

export function MachinePanel({ machine, onChange, onReset, onZCalibrate }: Props) {
  const t = useT();
  const isDefault = (Object.keys(DEFAULT_MACHINE) as Array<keyof PlotterMachineSettings>).every(
    (k) => machine[k] === DEFAULT_MACHINE[k],
  );
  return (
    <>
      <Section
        title="Bambu Lab A1"
        action={
          <ActionButton onClick={onReset} disabled={isDefault} title={t("Restore defaults")}>
            <RotateCcw className="size-3.5" /> Reset
          </ActionButton>
        }
      >
        <p className="text-xs leading-relaxed text-[var(--editor-muted)]">
          {t(
            "Bed {w} x {h} mm. The values below come from your plotter's Bambu Studio profile.",
            { w: machine.bedWidth, h: machine.bedHeight },
          )}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <NumberField id="m-margin" label={t("Margin")} value={machine.margin} suffix="mm" min={0} max={60} onCommit={(v) => onChange({ margin: v })} />
          <NumberField
            id="m-dz"
            label={t("Pen down Z")}
            hint={t(
              "Negative Z is closer to the bed (down). 0 is the default. -10 is the bed surface, where the nozzle touches the bed. A smaller or more negative value presses the pen harder.",
            )}
            value={machine.penDownZ}
            suffix="mm"
            step={0.05}
            onCommit={(v) => onChange({ penDownZ: v })}
          />
          <NumberField id="m-uz" label={t("Pen up Z")} value={machine.penUpZ} suffix="mm" step={0.5} onCommit={(v) => onChange({ penUpZ: v })} />
          <NumberField id="m-zs" label={t("Z speed")} value={machine.zHopSpeed} suffix="mm/s" step={5} min={1} max={A1_MAX_SPEED.z} onCommit={(v) => onChange({ zHopSpeed: v })} />
          <NumberField id="m-ds" label={t("Draw speed")} value={machine.drawSpeed} suffix="mm/s" step={10} min={10} max={A1_MAX_SPEED.xy} onCommit={(v) => onChange({ drawSpeed: v })} />
          <NumberField id="m-ts" label={t("Travel speed")} value={machine.travelSpeed} suffix="mm/s" step={25} min={10} max={A1_MAX_SPEED.xy} onCommit={(v) => onChange({ travelSpeed: v })} />
        </div>
        <ActionButton onClick={onZCalibrate} title={t("Create a .gcode.3mf to check the pen height")}>
          <Crosshair className="size-3.5" /> {t("Z calibration")}
        </ActionButton>
      </Section>
      <Section title={t("Nozzle to pen offset")}>
        <ToggleRow
          id="m-offset"
          label={t("Enable nozzle to pen offset")}
          checked={machine.nozzleOffset !== false}
          onChange={(v) => onChange({ nozzleOffset: v })}
        />
        <NumberField
          id="m-nd"
          label={t("Nozzle to pen distance")}
          value={machineNozzleDistance(machine)}
          suffix="mm"
          step={1}
          digits={1}
          min={0}
          max={MAX_NOZZLE_DISTANCE}
          onCommit={(v) => onChange({ nozzleDistance: v })}
        />
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {machine.nozzleOffset !== false
            ? t(
                "The pen sits in front of the nozzle (this distance applies to all pens, and can be set per pen in the Project tab). The canvas shows the pen position; G-code and the Bambu Studio preview show the nozzle position, so they are shifted. The red area at the top of the canvas cannot be reached by the pen.",
              )
            : t("Off: G-code uses the canvas coordinates as they are (the pen is assumed to be right under the nozzle).")}
        </p>
      </Section>
      <Section title={t("Bed leveling")}>
        <ToggleRow
          id="m-level"
          label={t("Enable bed leveling")}
          checked={!!machine.bedLeveling}
          onChange={(v) => onChange({ bedLeveling: v })}
        />
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {machine.bedLeveling
            ? t(
                "The machine homes, then probes the flatness of the drawing area (the paper, or the drawing bounds when there is no paper). The pen MUST be removed during this step; install it at the next pause.",
              )
            : t("Off: home X, Y and Z only (a single touch at the bed centre).")}
        </p>
        <ToggleRow
          id="m-probe"
          label={t("Custom probe point")}
          checked={!!machine.customProbe}
          onChange={(v) => onChange({ customProbe: v })}
        />
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {machine.customProbe
            ? t(
                "After homing X and Y, the nozzle probes Z at the point shown on the canvas. That point is the nozzle position, not the pen position. Drag it to move it. The pen MUST be removed during probing.",
              )
            : t("Off: Z homing uses the printer default touch.")}
        </p>
        {machine.customProbe && (
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              id="m-probe-x"
              label="X"
              value={customProbePoint(machine).x}
              suffix="mm"
              step={1}
              min={0}
              max={machine.bedWidth}
              onCommit={(v) => onChange({ customProbeX: v })}
            />
            <NumberField
              id="m-probe-y"
              label="Y"
              value={customProbePoint(machine).y}
              suffix="mm"
              step={1}
              min={0}
              max={machine.bedHeight}
              onCommit={(v) => onChange({ customProbeY: v })}
            />
          </div>
        )}
        {!hasHomingBlock(machine.startGcode) && (
          <p className="text-[11px] leading-relaxed text-amber-400">
            {t(
              "The homing block (G28 through G1 Z) was not found in the Start G-code, so this toggle has no effect.",
            )}
          </p>
        )}
      </Section>
      <Section title={t("Start / end G-code")}>
        <div>
          <FieldLabel htmlFor="m-start">Start G-code</FieldLabel>
          <textarea
            id="m-start"
            rows={8}
            spellCheck={false}
            className={areaClass}
            value={machine.startGcode}
            onChange={(e) => onChange({ startGcode: e.target.value })}
          />
        </div>
        <div>
          <FieldLabel htmlFor="m-end">End G-code</FieldLabel>
          <textarea
            id="m-end"
            rows={6}
            spellCheck={false}
            className={areaClass}
            value={machine.endGcode}
            onChange={(e) => onChange({ endGcode: e.target.value })}
          />
        </div>
      </Section>
    </>
  );
}
