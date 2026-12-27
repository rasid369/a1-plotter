"use client";

import {
  ArrowDownToLine,
  ArrowUpDown,
  ArrowUpFromLine,
  ChevronRight,
  Crosshair,
  FileCode2,
  Gauge,
  Maximize2,
  MoveHorizontal,
  RotateCcw,
  Ruler,
  ScanLine,
  SlidersHorizontal,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { ActionTooltip } from "@/components/ui/tooltip";
import { useT } from "@/lib/i18n";
import { A1_MAX_SPEED } from "@/lib/plotter/defaults";
import { customProbePoint, hasHomingBlock } from "@/lib/plotter/homing";
import { DEFAULT_MACHINE } from "@/lib/plotter/machine-defaults";
import {
  MAX_NOZZLE_DISTANCE,
  machineNozzleDistance,
  machineNozzleOffsetX,
} from "@/lib/plotter/pens";
import type { PlotterMachineSettings } from "@/lib/plotter/types";
import { cn } from "@/lib/utils";
import {
  InspectorCard,
  InspectorGroup,
  InspectorRow,
  StudioAlert,
  StudioNumberField,
  StudioNumberInput,
  StudioTextField,
  StudioToggleRow,
} from "./inspector-card";

type Props = {
  machine: PlotterMachineSettings;
  onChange: (patch: Partial<PlotterMachineSettings>) => void;
  onReset: () => void;
  onZCalibrate: () => void;
};

function isMachineModified(machine: PlotterMachineSettings): boolean {
  const coreKeys: Array<keyof PlotterMachineSettings> = [
    "bedWidth",
    "bedHeight",
    "margin",
    "penDownZ",
    "penUpZ",
    "drawSpeed",
    "travelSpeed",
    "zHopSpeed",
    "startGcode",
    "endGcode",
  ];
  if (coreKeys.some((k) => machine[k] !== DEFAULT_MACHINE[k])) return true;
  if ((machine.nozzleOffset !== false) !== (DEFAULT_MACHINE.nozzleOffset !== false)) return true;
  if (machineNozzleDistance(machine) !== machineNozzleDistance(DEFAULT_MACHINE)) return true;
  if (machineNozzleOffsetX(machine) !== machineNozzleOffsetX(DEFAULT_MACHINE)) return true;
  if (Boolean(machine.bedLeveling) !== Boolean(DEFAULT_MACHINE.bedLeveling)) return true;
  if (Boolean(machine.customProbe) !== Boolean(DEFAULT_MACHINE.customProbe)) return true;
  if (machine.customProbe) {
    const a = customProbePoint(machine);
    const b = customProbePoint(DEFAULT_MACHINE);
    if (a.x !== b.x || a.y !== b.y) return true;
  }
  return false;
}

export function MachinePanel({ machine, onChange, onReset, onZCalibrate }: Props) {
  const t = useT();
  const modified = isMachineModified(machine);
  const scrubHint = t("Drag horizontally to adjust");
  const nozzleOffsetOn = machine.nozzleOffset !== false;

  return (
    <>
      <InspectorCard
        title="Bambu Lab A1"
        icon={<SlidersHorizontal className="size-3.5" />}
        meta={`${machine.bedWidth} × ${machine.bedHeight} mm`}
        info={t(
          "Bed {w} x {h} mm. The values below come from your plotter's Bambu Studio profile.",
          { w: machine.bedWidth, h: machine.bedHeight },
        )}
        infoLabel="Bambu Lab A1"
        action={
          <ActionTooltip content={t("Restore defaults")} side="bottom" align="end">
            <button
              type="button"
              onClick={onReset}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-[11px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]/70",
                modified
                  ? "border-white/[0.12] bg-white/[0.05] text-[var(--editor-text)] hover:border-white/[0.2] hover:bg-white/[0.09]"
                  : "border-transparent bg-transparent text-[var(--editor-muted)] hover:border-white/[0.08] hover:bg-white/[0.04] hover:text-[var(--editor-text)]",
              )}
            >
              {modified && (
                <span
                  className="size-1.5 rounded-full bg-[var(--editor-accent)]"
                  aria-hidden="true"
                />
              )}
              <RotateCcw className="size-3" aria-hidden="true" />
              {t("Reset")}
            </button>
          </ActionTooltip>
        }
        footer={
          <ActionTooltip
            content={t("Create a .gcode.3mf to check the pen height")}
            side="top"
          >
            <button
              type="button"
              onClick={onZCalibrate}
              className="group/cal flex h-8 w-full items-center justify-between gap-2 rounded-lg border border-white/[0.09] bg-white/[0.035] px-2.5 text-xs font-medium text-[var(--editor-text)] transition-colors duration-150 hover:border-[var(--editor-accent)]/40 hover:bg-[var(--editor-accent)]/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]/70"
            >
              <span className="flex items-center gap-2">
                <Crosshair
                  className="size-3.5 text-[var(--editor-accent)]"
                  aria-hidden="true"
                />
                {t("Z calibration")}
              </span>
              <ChevronRight
                className="size-3.5 text-[var(--editor-muted)] transition-transform duration-150 group-hover/cal:translate-x-0.5 group-hover/cal:text-[var(--editor-text)] motion-reduce:transform-none"
                aria-hidden="true"
              />
            </button>
          </ActionTooltip>
        }
      >
        <InspectorGroup title={t("Pen height")}>
          <div className="grid grid-cols-2 gap-2">
            <StudioNumberField
              id="m-dz"
              label={t("Pen down Z")}
              hint={t(
                "Negative Z is closer to the bed (down). 0 is the default. -10 is the bed surface, where the nozzle touches the bed. A smaller or more negative value presses the pen harder.",
              )}
              prefix={<ArrowDownToLine className="size-3" />}
              scrubTitle={scrubHint}
              value={machine.penDownZ}
              suffix="mm"
              step={0.05}
              onCommit={(v) => onChange({ penDownZ: v })}
            />
            <StudioNumberField
              id="m-uz"
              label={t("Pen up Z")}
              hint={t("Height the pen lifts to during travel moves between paths.")}
              prefix={<ArrowUpFromLine className="size-3" />}
              scrubTitle={scrubHint}
              value={machine.penUpZ}
              suffix="mm"
              step={0.5}
              onCommit={(v) => onChange({ penUpZ: v })}
            />
          </div>
        </InspectorGroup>

        <InspectorGroup title={t("Speed")}>
          <div className="grid grid-cols-2 gap-2">
            <StudioNumberField
              id="m-ds"
              label={t("Draw speed")}
              prefix={<Gauge className="size-3" />}
              scrubTitle={scrubHint}
              value={machine.drawSpeed}
              suffix="mm/s"
              step={10}
              digits={0}
              min={10}
              max={A1_MAX_SPEED.xy}
              onCommit={(v) => onChange({ drawSpeed: v })}
            />
            <StudioNumberField
              id="m-ts"
              label={t("Travel speed")}
              prefix={<MoveHorizontal className="size-3" />}
              scrubTitle={scrubHint}
              value={machine.travelSpeed}
              suffix="mm/s"
              step={25}
              digits={0}
              min={10}
              max={A1_MAX_SPEED.xy}
              onCommit={(v) => onChange({ travelSpeed: v })}
            />
          </div>
          <InspectorRow
            htmlFor="m-zs"
            label={t("Z speed")}
            hint={t("Vertical speed when lifting or lowering the pen.")}
          >
            <StudioNumberInput
              id="m-zs"
              prefix={<ArrowUpDown className="size-3" />}
              scrubTitle={scrubHint}
              value={machine.zHopSpeed}
              suffix="mm/s"
              step={5}
              digits={0}
              min={1}
              max={A1_MAX_SPEED.z}
              onCommit={(v) => onChange({ zHopSpeed: v })}
            />
          </InspectorRow>
        </InspectorGroup>

        <InspectorGroup>
          <InspectorRow
            htmlFor="m-margin"
            label={t("Margin")}
            hint={t(
              "Keep-out border around the bed edges that objects stay inside when fitted.",
            )}
          >
            <StudioNumberInput
              id="m-margin"
              prefix={<Maximize2 className="size-3" />}
              scrubTitle={scrubHint}
              value={machine.margin}
              suffix="mm"
              step={1}
              digits={1}
              min={0}
              max={60}
              onCommit={(v) => onChange({ margin: v })}
            />
          </InspectorRow>
        </InspectorGroup>
      </InspectorCard>

      <InspectorCard
        title={t("Nozzle to pen offset")}
        icon={<Ruler className="size-3.5" />}
        meta={
          nozzleOffsetOn
            ? `X ${machineNozzleOffsetX(machine)} · Y ${machineNozzleDistance(machine)} mm`
            : t("Off")
        }
        info={
          nozzleOffsetOn
            ? t(
                "Offset of the pen relative to the nozzle (+Y front, -Y behind; +X right, -X left). Applies to all pens unless overridden in the Project tab. The canvas shows the pen position; G-code shifts to the nozzle position. Red hatched areas on the canvas cannot be reached by the pen.",
              )
            : t(
                "Off: G-code uses the canvas coordinates as they are (the pen is assumed to be right under the nozzle).",
              )
        }
        action={
          <Switch
            id="m-offset"
            aria-label={t("Enable nozzle to pen offset")}
            checked={nozzleOffsetOn}
            onCheckedChange={(v) => onChange({ nozzleOffset: v })}
          />
        }
      >
        <InspectorGroup>
          <div className="grid grid-cols-2 gap-2">
            <StudioNumberField
              id="m-nx"
              label={t("X offset")}
              prefix="X"
              scrubTitle={scrubHint}
              value={machineNozzleOffsetX(machine)}
              suffix="mm"
              step={1}
              digits={1}
              min={-MAX_NOZZLE_DISTANCE}
              max={MAX_NOZZLE_DISTANCE}
              disabled={!nozzleOffsetOn}
              onCommit={(v) => onChange({ nozzleOffsetX: v })}
            />
            <StudioNumberField
              id="m-nd"
              label={t("Y offset")}
              prefix="Y"
              scrubTitle={scrubHint}
              value={machineNozzleDistance(machine)}
              suffix="mm"
              step={1}
              digits={1}
              min={-MAX_NOZZLE_DISTANCE}
              max={MAX_NOZZLE_DISTANCE}
              disabled={!nozzleOffsetOn}
              onCommit={(v) => onChange({ nozzleDistance: v })}
            />
          </div>
        </InspectorGroup>
      </InspectorCard>

      <InspectorCard
        title={t("Bed leveling")}
        icon={<ScanLine className="size-3.5" />}
      >
        <InspectorGroup>
          <StudioToggleRow
            id="m-level"
            label={t("Enable bed leveling")}
            hint={
              machine.bedLeveling
                ? t(
                    "The machine homes, then probes the flatness of the drawing area (the paper, or the drawing bounds when there is no paper). The pen MUST be removed during this step; install it at the next pause.",
                  )
                : t("Off: home X, Y and Z only (a single touch at the bed centre).")
            }
            checked={!!machine.bedLeveling}
            onChange={(v) => onChange({ bedLeveling: v })}
          />
          <StudioToggleRow
            id="m-probe"
            label={t("Custom probe point")}
            hint={
              machine.customProbe
                ? t(
                    "After homing X and Y, the nozzle probes Z at the point shown on the canvas. That point is the nozzle position, not the pen position. Drag it to move it. The pen MUST be removed during probing.",
                  )
                : t("Off: Z homing uses the printer default touch.")
            }
            checked={!!machine.customProbe}
            onChange={(v) => onChange({ customProbe: v })}
          />
          {machine.customProbe && (
            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <StudioNumberField
                id="m-probe-x"
                label="X"
                prefix="X"
                scrubTitle={scrubHint}
                value={customProbePoint(machine).x}
                suffix="mm"
                step={1}
                digits={1}
                min={0}
                max={machine.bedWidth}
                onCommit={(v) => onChange({ customProbeX: v })}
              />
              <StudioNumberField
                id="m-probe-y"
                label="Y"
                prefix="Y"
                scrubTitle={scrubHint}
                value={customProbePoint(machine).y}
                suffix="mm"
                step={1}
                digits={1}
                min={0}
                max={machine.bedHeight}
                onCommit={(v) => onChange({ customProbeY: v })}
              />
            </div>
          )}
          {!hasHomingBlock(machine.startGcode) && (
            <StudioAlert tone="warn">
              {t(
                "The homing block (G28 through G1 Z) was not found in the Start G-code, so this toggle has no effect.",
              )}
            </StudioAlert>
          )}
        </InspectorGroup>
      </InspectorCard>

      <InspectorCard
        title={t("Start / end G-code")}
        icon={<FileCode2 className="size-3.5" />}
      >
        <InspectorGroup>
          <StudioTextField
            id="m-start"
            label="Start G-code"
            multiline
            rows={7}
            mono
            value={machine.startGcode}
            onChange={(v) => onChange({ startGcode: v })}
          />
          <StudioTextField
            id="m-end"
            label="End G-code"
            multiline
            rows={5}
            mono
            value={machine.endGcode}
            onChange={(v) => onChange({ endGcode: v })}
          />
        </InspectorGroup>
      </InspectorCard>
    </>
  );
}
