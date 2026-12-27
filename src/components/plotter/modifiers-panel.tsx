"use client";

import { Scissors, Sparkles } from "lucide-react";
import { useState } from "react";
import { useT } from "@/lib/i18n";
import {
  DEFAULT_MODIFIER_PARAMS,
  MAX_COPIES,
  type MaskOptions,
  type MirrorAxis,
  type ModifierKind,
  type ModifierParams,
} from "@/lib/plotter/modifiers";
import {
  InspectorCard,
  InspectorGroup,
  StudioButton,
  StudioNumberField,
  StudioSegButtons,
  StudioSelectField,
  StudioToggleRow,
} from "./inspector-card";

type Props = {
  selectedCount: number;
  onModifier: <K extends ModifierKind>(
    kind: K,
    params: ModifierParams[K],
    replace: boolean,
  ) => void;
  onMask: (opts: MaskOptions, replace: boolean) => void;
};

const KINDS: Array<{ value: ModifierKind; label: string; desc: string }> = [
  { value: "linear", label: "Linear array", desc: "Repeats copies in a tidy grid of rows and columns." },
  { value: "radial", label: "Radial array", desc: "Repeats copies around a circle or arc." },
  { value: "spiral", label: "Spiral array", desc: "Repeats copies along a growing spiral path." },
  { value: "mirror", label: "Mirror array", desc: "Flips across an axis or builds a kaleidoscope." },
  { value: "dashes", label: "Dashes", desc: "Breaks continuous strokes into clean dashed lines." },
  { value: "bow", label: "Bow", desc: "Bends the artwork smoothly like an arch or bridge." },
  { value: "bulge", label: "Bulge", desc: "Pushes lines outward or pinches them inward from the centre." },
  { value: "swirl", label: "Swirl", desc: "Twists lines around a central vortex." },
  { value: "ripple", label: "Ripple", desc: "Adds rhythmic linear or concentric wave ripples." },
];

export function ModifiersPanel({ selectedCount, onModifier, onMask }: Props) {
  const t = useT();
  const scrubHint = t("Drag horizontally to adjust");
  const [kind, setKind] = useState<ModifierKind>("linear");
  const [params, setParams] = useState<ModifierParams>(DEFAULT_MODIFIER_PARAMS);
  const [replace, setReplace] = useState(true);
  const [mask, setMask] = useState<MaskOptions>({ keep: "inside" });
  const [maskReplace, setMaskReplace] = useState(false);

  const set = <K extends ModifierKind>(
    k: K,
    patch: Partial<ModifierParams[K]>,
  ) => setParams((p) => ({ ...p, [k]: { ...p[k], ...patch } }));

  const num = <K extends ModifierKind>(
    k: K,
    field: keyof ModifierParams[K] & string,
    label: string,
    opts: {
      suffix?: string;
      step?: number;
      min?: number;
      max?: number;
      digits?: number;
    } = {},
  ) => (
    <StudioNumberField
      id={`mod-${k}-${field}`}
      label={label}
      scrubTitle={scrubHint}
      value={params[k][field] as number}
      suffix={opts.suffix}
      step={opts.step ?? 1}
      min={opts.min}
      max={opts.max}
      digits={opts.digits ?? 1}
      onCommit={(v) => set(k, { [field]: v } as Partial<ModifierParams[K]>)}
    />
  );

  const int = <K extends ModifierKind>(
    k: K,
    field: keyof ModifierParams[K] & string,
    label: string,
    min: number,
    max: number,
  ) =>
    num(k, field, label, {
      step: 1,
      min,
      max,
      digits: 0,
    });

  const p = params;
  const activeKind = KINDS.find((k) => k.value === kind) ?? KINDS[0];

  const applyWarpStrength = (level: "subtle" | "medium" | "strong") => {
    const f = level === "subtle" ? 0.5 : level === "strong" ? 2 : 1;
    if (kind === "bow") set("bow", { amount: Math.round(14 * f) });
    else if (kind === "bulge") set("bulge", { strength: Math.round(45 * f) });
    else if (kind === "swirl") set("swirl", { angle: Math.round(90 * f) });
    else if (kind === "ripple") set("ripple", { amplitude: Number((2.5 * f).toFixed(1)) });
    else if (kind === "dashes") set("dashes", { dash: Number((3 * f).toFixed(1)), gap: Number((2 * f).toFixed(1)) });
  };
  const hasQuickLevels =
    kind === "bow" || kind === "bulge" || kind === "swirl" || kind === "ripple" || kind === "dashes";

  return (
    <>
      <InspectorCard
        title={t("Arrays and modifiers")}
        icon={<Sparkles className="size-3.5" />}
        meta={t(activeKind.label)}
        collapsible
        defaultOpen={false}
        footer={
          <StudioButton
            tone="primary"
            className="w-full"
            onClick={() => onModifier(kind, params[kind], replace)}
          >
            {t("Apply")}
          </StudioButton>
        }
      >
        <InspectorGroup>
          <StudioSelectField
            id="mod-kind"
            label={t("Tools")}
            value={kind}
            options={KINDS.map((k) => ({ value: k.value, label: t(k.label) }))}
            onChange={(v) => setKind(v as ModifierKind)}
          />
          <p className="text-[11px] leading-snug text-[var(--editor-muted)]">
            {t(activeKind.desc)}
          </p>
          {hasQuickLevels && (
            <div className="flex flex-wrap gap-1">
              {(["subtle", "medium", "strong"] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => applyWarpStrength(lvl)}
                  className="rounded-md border border-white/[0.08] bg-[#0a0f13] px-2 py-0.5 text-[11px] font-medium text-[var(--editor-text)] transition-colors hover:border-[var(--editor-accent)]/50 hover:bg-[var(--editor-accent)]/[0.12]"
                >
                  {t(lvl === "subtle" ? "Subtle" : lvl === "medium" ? "Medium" : "Strong")}
                </button>
              ))}
            </div>
          )}

          {kind === "linear" && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {int("linear", "countX", t("Count X"), 1, MAX_COPIES)}
                {int("linear", "countY", t("Count Y"), 1, MAX_COPIES)}
              </div>
              <StudioSegButtons
                label={t("Spacing")}
                value={p.linear.spacingMode}
                options={[
                  { value: "gap", label: t("Gap") },
                  { value: "pitch", label: t("Centre to centre") },
                ]}
                onChange={(v) => set("linear", { spacingMode: v })}
              />
              <div className="grid grid-cols-2 gap-2">
                {num("linear", "spacingX", t("Spacing X"), { suffix: "mm", step: 0.5 })}
                {num("linear", "spacingY", t("Spacing Y"), { suffix: "mm", step: 0.5 })}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {num("linear", "angle", t("Grid angle"), { suffix: "°", step: 5 })}
                {num("linear", "rotatePerCopy", t("Rotate/copy"), { suffix: "°", step: 5 })}
                {num("linear", "scalePerCopy", t("Scale/copy"), {
                  suffix: "%",
                  step: 5,
                  min: 1,
                  max: 1000,
                })}
              </div>
              <StudioToggleRow
                id="mod-linear-brick"
                label={t("Staggered rows (brick)")}
                checked={p.linear.brick}
                onChange={(v) => set("linear", { brick: v })}
              />
            </>
          )}

          {kind === "radial" && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {int("radial", "count", t("Count"), 1, MAX_COPIES)}
                {num("radial", "sweep", t("Sweep"), {
                  suffix: "°",
                  step: 15,
                  min: -720,
                  max: 720,
                })}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {num("radial", "startAngle", t("Start angle"), { suffix: "°", step: 5 })}
                {num("radial", "pivotX", t("Centre X"), { suffix: "mm", step: 1 })}
                {num("radial", "pivotY", t("Centre Y"), { suffix: "mm", step: 1 })}
              </div>
              {num("radial", "scalePerCopy", t("Scale/copy"), {
                suffix: "%",
                step: 5,
                min: 1,
                max: 1000,
              })}
              <StudioToggleRow
                id="mod-radial-rot"
                label={t("Rotate copies along the circle")}
                checked={p.radial.rotateCopies}
                onChange={(v) => set("radial", { rotateCopies: v })}
              />
            </>
          )}

          {kind === "spiral" && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {int("spiral", "count", t("Count"), 2, MAX_COPIES)}
                {num("spiral", "turns", t("Turns"), {
                  step: 0.25,
                  min: -50,
                  max: 50,
                  digits: 2,
                })}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {num("spiral", "startRadius", t("Start radius"), { suffix: "mm", step: 1 })}
                {num("spiral", "endRadius", t("End radius"), { suffix: "mm", step: 1 })}
                {num("spiral", "startAngle", t("Start angle"), { suffix: "°", step: 5 })}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {num("spiral", "scaleStart", t("Start scale"), {
                  suffix: "%",
                  step: 5,
                  min: 1,
                  max: 1000,
                })}
                {num("spiral", "scaleEnd", t("End scale"), {
                  suffix: "%",
                  step: 5,
                  min: 1,
                  max: 1000,
                })}
                {num("spiral", "rotatePerCopy", t("Rotate/copy"), { suffix: "°", step: 5 })}
              </div>
              <StudioToggleRow
                id="mod-spiral-rot"
                label={t("Rotate copies along the spiral")}
                checked={p.spiral.rotateCopies}
                onChange={(v) => set("spiral", { rotateCopies: v })}
              />
            </>
          )}

          {kind === "mirror" && (
            <>
              <StudioSegButtons
                label={t("Mode")}
                value={p.mirror.mode}
                options={[
                  { value: "axis", label: t("Axis") },
                  { value: "kaleidoscope", label: t("Kaleidoscope") },
                ]}
                onChange={(v) => set("mirror", { mode: v })}
              />
              {p.mirror.mode === "axis" ? (
                <>
                  <StudioSelectField
                    id="mod-mirror-axis"
                    label={t("Mirror axis")}
                    value={p.mirror.axis}
                    options={[
                      { value: "vertical", label: t("Vertical") },
                      { value: "horizontal", label: t("Horizontal") },
                      { value: "both", label: t("Both") },
                      { value: "custom", label: t("Free angle") },
                    ]}
                    onChange={(v) => set("mirror", { axis: v as MirrorAxis })}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    {p.mirror.axis === "custom" &&
                      num("mirror", "angle", t("Axis angle"), { suffix: "°", step: 5 })}
                    {num("mirror", "offset", t("Axis distance from centre"), {
                      suffix: "mm",
                      step: 0.5,
                    })}
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    {int("mirror", "slices", t("Slice count"), 2, 64)}
                    {num("mirror", "angle", t("Axis angle"), { suffix: "°", step: 5 })}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {num("mirror", "pivotX", t("Centre X"), { suffix: "mm", step: 1 })}
                    {num("mirror", "pivotY", t("Centre Y"), { suffix: "mm", step: 1 })}
                  </div>
                </>
              )}
            </>
          )}

          {kind === "dashes" && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {num("dashes", "dash", t("Dash length"), {
                  suffix: "mm",
                  step: 0.5,
                  min: 0.05,
                  max: 500,
                  digits: 2,
                })}
                {num("dashes", "gap", t("Gap"), {
                  suffix: "mm",
                  step: 0.5,
                  min: 0,
                  max: 500,
                  digits: 2,
                })}
              </div>
              <StudioSelectField
                id="mod-dash-start"
                label={t("Start at")}
                value={p.dashes.start}
                options={[
                  { value: "start", label: t("Path start") },
                  { value: "center", label: t("Path centre") },
                  { value: "symmetric", label: t("Symmetric (ends always on a dash)") },
                ]}
                onChange={(v) =>
                  set("dashes", { start: v as "start" | "center" | "symmetric" })
                }
              />
              {num("dashes", "offset", t("Pattern shift"), { suffix: "mm", step: 0.5 })}
            </>
          )}

          {kind === "bow" && (
            <>
              <StudioSegButtons
                label={t("Bend axis")}
                value={p.bow.axis}
                options={[
                  { value: "x", label: t("Horizontal") },
                  { value: "y", label: t("Vertical") },
                ]}
                onChange={(v) => set("bow", { axis: v })}
              />
              <div className="grid grid-cols-2 gap-2">
                {num("bow", "amount", t("Bend amount"), {
                  suffix: "mm",
                  step: 1,
                  min: -500,
                  max: 500,
                })}
                <StudioSelectField
                  id="mod-bow-curve"
                  label={t("Curve")}
                  value={p.bow.curve}
                  options={[
                    { value: "parabola", label: t("Parabola") },
                    { value: "sine", label: t("Sine") },
                  ]}
                  onChange={(v) => set("bow", { curve: v as "parabola" | "sine" })}
                />
              </div>
            </>
          )}

          {kind === "bulge" && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {num("bulge", "strength", t("Strength"), {
                  suffix: "%",
                  step: 10,
                  min: -90,
                  max: 500,
                  digits: 0,
                })}
                {num("bulge", "radius", t("Radius (0 = auto)"), {
                  suffix: "mm",
                  step: 1,
                  min: 0,
                  max: 1000,
                })}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {num("bulge", "centerX", t("Centre X"), { suffix: "mm", step: 1 })}
                {num("bulge", "centerY", t("Centre Y"), { suffix: "mm", step: 1 })}
              </div>
            </>
          )}

          {kind === "swirl" && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {num("swirl", "angle", t("Angle"), {
                  suffix: "°",
                  step: 15,
                  min: -3600,
                  max: 3600,
                  digits: 0,
                })}
                {num("swirl", "radius", t("Radius (0 = auto)"), {
                  suffix: "mm",
                  step: 1,
                  min: 0,
                  max: 1000,
                })}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {num("swirl", "centerX", t("Centre X"), { suffix: "mm", step: 1 })}
                {num("swirl", "centerY", t("Centre Y"), { suffix: "mm", step: 1 })}
              </div>
              <StudioSelectField
                id="mod-swirl-falloff"
                label={t("Falloff")}
                value={p.swirl.falloff}
                options={[
                  { value: "smooth", label: t("Smooth") },
                  { value: "linear", label: t("Linear") },
                  { value: "none", label: t("None (uniform)") },
                ]}
                onChange={(v) =>
                  set("swirl", { falloff: v as "linear" | "smooth" | "none" })
                }
              />
            </>
          )}

          {kind === "ripple" && (
            <>
              <StudioSegButtons
                label={t("Type")}
                value={p.ripple.kind}
                options={[
                  { value: "linear", label: t("Linear") },
                  { value: "radial", label: t("Radial") },
                ]}
                onChange={(v) => set("ripple", { kind: v })}
              />
              <div className="grid grid-cols-2 gap-2">
                {num("ripple", "amplitude", t("Amplitude"), {
                  suffix: "mm",
                  step: 0.5,
                  min: -200,
                  max: 200,
                  digits: 2,
                })}
                {num("ripple", "wavelength", t("Wavelength"), {
                  suffix: "mm",
                  step: 1,
                  min: 0.5,
                  max: 500,
                })}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {p.ripple.kind === "linear" &&
                  num("ripple", "direction", t("Wave direction"), { suffix: "°", step: 5 })}
                {num("ripple", "phase", t("Phase"), { suffix: "°", step: 15 })}
              </div>
              {p.ripple.kind === "radial" && (
                <div className="grid grid-cols-2 gap-2">
                  {num("ripple", "centerX", t("Centre X"), { suffix: "mm", step: 1 })}
                  {num("ripple", "centerY", t("Centre Y"), { suffix: "mm", step: 1 })}
                </div>
              )}
            </>
          )}

          <StudioToggleRow
            id="mod-replace"
            label={t("Replace original")}
            checked={replace}
            onChange={setReplace}
          />
        </InspectorGroup>
      </InspectorCard>

      <InspectorCard
        title={t("Mask")}
        icon={<Scissors className="size-3.5" />}
        meta={selectedCount >= 2 ? t("Ready") : t("2+ shapes")}
        collapsible
        defaultOpen={false}
        info={
          selectedCount < 2
            ? t("Select two or more objects (hold Shift while clicking).")
            : t(
                "The topmost object (a closed shape) becomes a mask that cuts the objects below it.",
              )
        }
        footer={
          <StudioButton
            tone="primary"
            className="w-full"
            disabled={selectedCount < 2}
            onClick={() => onMask(mask, maskReplace)}
          >
            {t("Apply mask")}
          </StudioButton>
        }
      >
        <InspectorGroup>
          <StudioSegButtons
            label={t("Keep")}
            value={mask.keep}
            options={[
              { value: "inside", label: t("Inside") },
              { value: "outside", label: t("Outside") },
            ]}
            onChange={(v) => setMask({ keep: v })}
          />
          <StudioToggleRow
            id="mask-replace"
            label={t("Replace original")}
            checked={maskReplace}
            onChange={setMaskReplace}
          />
        </InspectorGroup>
      </InspectorCard>
    </>
  );
}
