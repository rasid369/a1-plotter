"use client";

import { Bookmark, Crop, Layers2, Palette, RefreshCw, Trash2, Wand2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ActionTooltip } from "@/components/ui/tooltip";
import { useT } from "@/lib/i18n";
import {
  ADV_MODIFIERS,
  PEN_PALETTES,
  type AdvModifierTool,
} from "@/lib/plotter/advanced-modifiers";
import {
  defaultValues,
  type ParamValues,
} from "@/lib/plotter/generators/types";
import type { OcclusionOptions } from "@/lib/plotter/occlusion";
import { randomSeed } from "@/lib/plotter/rng";
import {
  deleteElement,
  listElements,
  type SavedElement,
} from "@/lib/plotter/saved-elements";
import {
  InspectorCard,
  InspectorGroup,
  StudioButton,
  StudioNumberField,
  StudioSelectField,
  StudioTextField,
  StudioToggleRow,
} from "./inspector-card";
import { ParamForm } from "./param-form";

type Props = {
  selectedCount: number;
  visibleCount?: number;
  /** Tip of the selected pen when it has a custom tip; default for spacing-like params. */
  tipSize?: number;
  elementsVersion: number;
  onAdvanced: (tool: AdvModifierTool, values: ParamValues, replace: boolean) => void;
  onOcclude?: (
    opts: Omit<OcclusionOptions, "targetIds"> & { scope: "selection" | "all" },
  ) => void;
  onClipToPaper?: (scope: "selection" | "all") => void;
  onReloop?: (scope: "selection" | "all") => void;
  hasPaper?: boolean;
  onPalette: (colors: string[]) => void;
  onDistribute: () => void;
  onSaveElement: (name: string) => void;
  onInsertElement: (el: SavedElement) => void;
};

function initial(tool: AdvModifierTool): ParamValues {
  const v = defaultValues(tool.params);
  if ("seed" in v) v.seed = randomSeed();
  return v;
}

export function AdvancedPanel({
  selectedCount,
  visibleCount = 0,
  tipSize,
  elementsVersion,
  onAdvanced,
  onOcclude,
  onClipToPaper,
  onReloop,
  hasPaper = false,
  onPalette,
  onDistribute,
  onSaveElement,
  onInsertElement,
}: Props) {
  const t = useT();
  const scrubHint = t("Drag horizontally to adjust");
  const [toolId, setToolId] = useState(ADV_MODIFIERS[0].id);
  const [valuesById, setValuesById] = useState<Record<string, ParamValues>>({});
  const [replace, setReplace] = useState(false);
  const [paletteId, setPaletteId] = useState(PEN_PALETTES[0].id);
  const [name, setName] = useState("");
  const [elements, setElements] = useState<SavedElement[]>([]);
  const [occMargin, setOccMargin] = useState(0);
  const [occStrokes, setOccStrokes] = useState(false);

  const tool = ADV_MODIFIERS.find((x) => x.id === toolId) ?? ADV_MODIFIERS[0];
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const stored = valuesById[tool.id] ?? initial(tool);
  const tipKey = tool.tipParam ? `${tool.id}.${tool.tipParam}` : "";
  const values: ParamValues =
    tool.tipParam && tipSize !== undefined && !touched[tipKey]
      ? { ...stored, [tool.tipParam]: tipSize }
      : stored;
  const palette = PEN_PALETTES.find((x) => x.id === paletteId) ?? PEN_PALETTES[0];
  const need = tool.input === "pair" ? 2 : 1;

  const reload = useCallback(() => {
    void listElements().then(setElements);
  }, []);
  useEffect(() => {
    reload();
  }, [reload, elementsVersion]);

  return (
    <>
      <InspectorCard
        title={t("Advanced modifiers")}
        icon={<Wand2 className="size-3.5" />}
        meta={
          selectedCount >= need
            ? t("{n} ready", { n: selectedCount })
            : need === 2
              ? t("Select 2 objects")
              : t("Select an object")
        }
        info={
          tool.input === "pair"
            ? t(
                "Select two objects: the start shape and the end shape (hold Shift while clicking).",
              )
            : t("Applies to every selected object.")
        }
        footer={
          <StudioButton
            tone="primary"
            className="w-full"
            disabled={selectedCount < need}
            onClick={() => onAdvanced(tool, values, replace)}
          >
            {selectedCount < need
              ? need === 2
                ? t("Select 2 objects to apply")
                : t("Select an object to apply")
              : t("Apply")}
          </StudioButton>
        }
      >
        <InspectorGroup>
          <StudioSelectField
            id="adv-tool"
            label={t("Tools")}
            value={tool.id}
            options={ADV_MODIFIERS.map((x) => ({ value: x.id, label: t(x.label) }))}
            onChange={setToolId}
          />
          {tool.description && (
            <p className="text-[11px] leading-snug text-[var(--editor-muted)]">
              {t(tool.description)}
            </p>
          )}
          {tool.presets && tool.presets.length > 0 && (
            <div className="space-y-1">
              <span className="block text-[11px] font-medium text-[var(--editor-muted)]">
                {t("Quick presets")}
              </span>
              <div className="flex flex-wrap gap-1">
                {tool.presets.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() => {
                      const nextTouched: Record<string, boolean> = {};
                      for (const k of Object.keys(pr.values)) {
                        nextTouched[`${tool.id}.${k}`] = true;
                      }
                      setTouched((all) => ({ ...all, ...nextTouched }));
                      setValuesById((all) => ({
                        ...all,
                        [tool.id]: { ...(all[tool.id] ?? initial(tool)), ...pr.values },
                      }));
                    }}
                    className="rounded-md border border-white/[0.08] bg-[#0a0f13] px-2 py-0.5 text-[11px] font-medium text-[var(--editor-text)] transition-colors hover:border-[var(--editor-accent)]/50 hover:bg-[var(--editor-accent)]/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]/70"
                  >
                    {t(pr.label)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <ParamForm
            idPrefix={`adv-${tool.id}`}
            params={tool.params}
            values={values}
            onChange={(id, v) => {
              setTouched((all) => ({ ...all, [`${tool.id}.${id}`]: true }));
              setValuesById((all) => ({
                ...all,
                [tool.id]: { ...(all[tool.id] ?? initial(tool)), [id]: v },
              }));
            }}
          />
          {tool.layer !== "under" && (
            <StudioToggleRow
              id="adv-replace"
              label={t("Replace original")}
              checked={replace}
              onChange={setReplace}
            />
          )}
        </InspectorGroup>
      </InspectorCard>

      {(onClipToPaper || onReloop) && (
        <InspectorCard
          title={t("Plotter utilities")}
          icon={<Crop className="size-3.5" />}
          info={t(
            "vpype-style cleanup utilities: trim paths extending outside the paper margin or stagger closed-loop start seams. Undo anytime with Ctrl+Z.",
          )}
        >
          <InspectorGroup>
            {onClipToPaper && (
              <StudioButton
                className="w-full"
                disabled={visibleCount === 0}
                onClick={() => onClipToPaper(selectedCount > 0 ? "selection" : "all")}
              >
                <Crop className="size-3.5 text-[var(--editor-accent)]" />
                {hasPaper
                  ? t("Clip to paper margin")
                  : t("Clip to bed margin")}
              </StudioButton>
            )}
            {onReloop && (
              <StudioButton
                className="w-full"
                disabled={visibleCount === 0}
                onClick={() => onReloop(selectedCount > 0 ? "selection" : "all")}
              >
                <RefreshCw className="size-3.5 text-[var(--editor-accent)]" />
                {t("Reloop closed paths")}
              </StudioButton>
            )}
          </InspectorGroup>
        </InspectorCard>
      )}

      {onOcclude && (
        <InspectorCard
          title={t("Auto occlusion")}
          icon={<Layers2 className="size-3.5" />}
          meta={visibleCount >= 2 ? t("{n} layers", { n: visibleCount }) : t("2+ layers")}
          info={t(
            "Automatically clips lower-layer lines hidden behind upper closed shapes (vpype-occult style). Undo anytime with Ctrl+Z.",
          )}
        >
          <InspectorGroup>
            <StudioNumberField
              id="adv-occ-margin"
              label={t("Halo gap")}
              scrubTitle={scrubHint}
              value={occMargin}
              suffix="mm"
              step={0.1}
              min={0}
              max={10}
              onCommit={setOccMargin}
            />
            <StudioToggleRow
              id="adv-occ-strokes"
              label={t("Occlude behind text & open strokes")}
              hint={t(
                "Expands single-stroke text and open lines by 0.8 mm so background lines break cleanly behind them.",
              )}
              checked={occStrokes}
              onChange={setOccStrokes}
            />
            <div className="grid grid-cols-2 gap-1.5">
              <StudioButton
                tone="primary"
                disabled={visibleCount < 2}
                onClick={() =>
                  onOcclude({
                    scope: "all",
                    marginMm: occMargin,
                    includeOpenStrokes: occStrokes,
                    strokePaddingMm: 0.8,
                  })
                }
              >
                {t("All layers")}
              </StudioButton>
              <StudioButton
                disabled={selectedCount < 2}
                onClick={() =>
                  onOcclude({
                    scope: "selection",
                    marginMm: occMargin,
                    includeOpenStrokes: occStrokes,
                    strokePaddingMm: 0.8,
                  })
                }
              >
                {t("Selected")}
              </StudioButton>
            </div>
          </InspectorGroup>
        </InspectorCard>
      )}

      <InspectorCard
        title={t("Pen palette")}
        icon={<Palette className="size-3.5" />}
        info={t("Spreading assigns pens in turn to the selected objects (or all objects).")}
      >
        <InspectorGroup>
          <StudioSelectField
            id="adv-palette"
            label={t("Colour preset")}
            value={palette.id}
            options={PEN_PALETTES.map((x) => ({ value: x.id, label: t(x.label) }))}
            onChange={setPaletteId}
          />
          <div className="flex gap-1 rounded-lg bg-[#080c0f] p-1 ring-1 ring-inset ring-white/[0.08]">
            {palette.colors.map((c) => (
              <span
                key={c}
                className="h-4 flex-1 rounded-sm"
                style={{ background: c }}
              />
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <StudioButton onClick={() => onPalette(palette.colors)}>
              {t("Apply to pens")}
            </StudioButton>
            <StudioButton onClick={onDistribute}>{t("Spread objects")}</StudioButton>
          </div>
        </InspectorGroup>
      </InspectorCard>

      <InspectorCard
        title={t("Saved elements")}
        icon={<Bookmark className="size-3.5" />}
        action={
          <span className="rounded-md bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums text-[var(--editor-muted)] ring-1 ring-inset ring-white/[0.06]">
            {elements.length}
          </span>
        }
      >
        <InspectorGroup>
          <StudioTextField
            id="el-name"
            label={t("Element name")}
            value={name}
            onChange={setName}
          />
          <StudioButton
            className="w-full"
            disabled={selectedCount < 1}
            onClick={() => {
              onSaveElement(name.trim());
              setName("");
            }}
          >
            {t("Save selection")}
          </StudioButton>
        </InspectorGroup>

        <InspectorGroup>
          {elements.length === 0 ? (
            <p className="py-1 text-center text-[11.5px] text-[var(--editor-muted)]">
              {t("No saved elements yet.")}
            </p>
          ) : (
            <ul className="space-y-1">
              {elements.map((el) => (
                <li
                  key={el.id}
                  className="flex items-center gap-1.5 rounded-lg border border-white/[0.06] bg-[#0a0f13]/75 px-2.5 py-1.5 transition-colors hover:border-white/[0.12]"
                >
                  <ActionTooltip content={t("Add to bed")} side="top">
                    <button
                      type="button"
                      className="min-w-0 flex-1 truncate text-left text-[12px] font-medium text-[var(--editor-text)] hover:text-[var(--editor-accent)] focus-visible:outline-none focus-visible:underline"
                      onClick={() => onInsertElement(el)}
                    >
                      {el.name}
                    </button>
                  </ActionTooltip>
                  <ActionTooltip content={t("Delete")} side="top">
                    <button
                      type="button"
                      aria-label={t("Delete")}
                      className="flex size-6 items-center justify-center rounded-md text-[var(--editor-muted)] transition-colors hover:bg-[var(--editor-danger)]/15 hover:text-[var(--editor-danger)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]/70"
                      onClick={() => void deleteElement(el.id).then(reload)}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </ActionTooltip>
                </li>
              ))}
            </ul>
          )}
        </InspectorGroup>
      </InspectorCard>
    </>
  );
}
