"use client";

import { Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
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
import { randomSeed } from "@/lib/plotter/rng";
import {
  deleteElement,
  listElements,
  type SavedElement,
} from "@/lib/plotter/saved-elements";
import {
  ActionButton,
  Section,
  SelectField,
  TextField,
  ToggleRow,
} from "./editor-ui";
import { ParamForm } from "./param-form";

type Props = {
  selectedCount: number;
  /** Tip of the selected pen when it has a custom tip; default for spacing-like params. */
  tipSize?: number;
  elementsVersion: number;
  onAdvanced: (tool: AdvModifierTool, values: ParamValues, replace: boolean) => void;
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
  tipSize,
  elementsVersion,
  onAdvanced,
  onPalette,
  onDistribute,
  onSaveElement,
  onInsertElement,
}: Props) {
  const t = useT();
  const [toolId, setToolId] = useState(ADV_MODIFIERS[0].id);
  const [valuesById, setValuesById] = useState<Record<string, ParamValues>>({});
  const [replace, setReplace] = useState(false);
  const [paletteId, setPaletteId] = useState(PEN_PALETTES[0].id);
  const [name, setName] = useState("");
  const [elements, setElements] = useState<SavedElement[]>([]);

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
      <Section title={t("Modifier lanjutan")}>
        <SelectField
          id="adv-tool"
          label={t("Alat")}
          value={tool.id}
          options={ADV_MODIFIERS.map((x) => ({ value: x.id, label: t(x.label) }))}
          onChange={setToolId}
        />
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
          <ToggleRow
            id="adv-replace"
            label={t("Ganti objek asal")}
            checked={replace}
            onChange={setReplace}
          />
        )}
        <ActionButton
          tone="primary"
          disabled={selectedCount < need}
          onClick={() => onAdvanced(tool, values, replace)}
        >
          {t("Terapkan")}
        </ActionButton>
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {tool.input === "pair"
            ? t("Pilih dua objek: bentuk awal dan bentuk akhir (tahan Shift saat klik).")
            : t("Berlaku untuk setiap objek yang dipilih.")}
        </p>
      </Section>

      <Section title={t("Palet pena")}>
        <SelectField
          id="adv-palette"
          label={t("Preset warna")}
          value={palette.id}
          options={PEN_PALETTES.map((x) => ({ value: x.id, label: t(x.label) }))}
          onChange={setPaletteId}
        />
        <div className="flex gap-1">
          {palette.colors.map((c) => (
            <span
              key={c}
              className="h-5 flex-1 rounded border border-[var(--editor-line-strong)]"
              style={{ background: c }}
            />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <ActionButton onClick={() => onPalette(palette.colors)}>
            {t("Terapkan ke pena")}
          </ActionButton>
          <ActionButton onClick={onDistribute}>{t("Bagi rata objek")}</ActionButton>
        </div>
        <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
          {t("Bagi rata menetapkan pena secara bergiliran ke objek terpilih (atau semua objek).")}
        </p>
      </Section>

      <Section title={t("Elemen tersimpan")}>
        <TextField
          id="el-name"
          label={t("Nama elemen")}
          value={name}
          onChange={setName}
        />
        <ActionButton
          disabled={selectedCount < 1}
          onClick={() => {
            onSaveElement(name.trim());
            setName("");
          }}
        >
          {t("Simpan seleksi")}
        </ActionButton>
        {elements.length === 0 ? (
          <p className="text-[11px] text-[var(--editor-muted)]">
            {t("Belum ada elemen tersimpan.")}
          </p>
        ) : (
          <ul className="space-y-1">
            {elements.map((el) => (
              <li
                key={el.id}
                className="flex items-center gap-1 rounded-lg border border-[var(--editor-line)] bg-[var(--editor-panel-2)] px-2 py-1"
              >
                <button
                  type="button"
                  className="min-w-0 flex-1 truncate text-left text-xs text-[var(--editor-text)] hover:underline"
                  title={t("Tambahkan ke bed")}
                  onClick={() => onInsertElement(el)}
                >
                  {el.name}
                </button>
                <button
                  type="button"
                  aria-label={t("Hapus")}
                  title={t("Hapus")}
                  className="text-[var(--editor-muted)] hover:text-[var(--editor-text)]"
                  onClick={() => void deleteElement(el.id).then(reload)}
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
