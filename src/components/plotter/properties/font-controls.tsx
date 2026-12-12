"use client";

import { TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import { DEFAULT_HERSHEY_FONT, HERSHEY_FONTS, fontChart, isChartFont } from "@/lib/plotter/hershey";
import { BUILTIN_OUTLINE_FONTS, FALLBACK_OUTLINE_FONT, addUserFont, deleteUserFont, ensureFont, isOutlineFontId, listUserFonts, type FontInfo } from "@/lib/plotter/fonts";
import type { TextSource } from "@/lib/plotter/types";
import { ActionButton, FieldLabel, NumberField, SegButtons, SelectField } from "../editor-ui";

function FontChart({
  font,
  onPick,
}: {
  font: string;
  onPick: (ch: string) => void;
}) {
  const t = useT();
  const entries = fontChart(font);
  return (
    <div>
      <FieldLabel>{t("Glyph map (click to insert)")}</FieldLabel>
      <div className="grid max-h-44 grid-cols-8 gap-1 overflow-y-auto rounded-lg border border-[var(--editor-line)] bg-[var(--editor-bg)] p-1.5">
        {entries.map((e) => (
          <button
            key={e.ch}
            type="button"
            title={t("Key {ch}", { ch: e.ch })}
            onClick={() => onPick(e.ch)}
            className="relative flex aspect-square items-center justify-center rounded border border-transparent text-[var(--editor-text)] hover:border-[var(--editor-accent)]"
          >
            <svg
              viewBox={`-2 -6 ${e.advance + 4} 38`}
              className="h-full w-full p-0.5"
            >
              <path
                d={e.d}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.6}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="absolute left-0.5 top-0 font-mono text-[8px] text-[var(--editor-muted)]">
              {e.ch}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

type FontNote = { kind: "info" | "warn"; text: string };

export function FontControls({
  source,
  onChange,
}: {
  source: TextSource;
  onChange: (patch: Partial<TextSource>) => void;
}) {
  const t = useT();
  const outline = isOutlineFontId(source.font);
  const [userFonts, setUserFonts] = useState<FontInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<FontNote | null>(null);
  const lastOutline = useRef(FALLBACK_OUTLINE_FONT);
  const lastStroke = useRef(DEFAULT_HERSHEY_FONT);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (outline) lastOutline.current = source.font;
    else lastStroke.current = source.font;
  }, [outline, source.font]);

  useEffect(() => {
    let alive = true;
    listUserFonts().then((list) => alive && setUserFonts(list));
    return () => {
      alive = false;
    };
  }, []);

  const apply = async (fontId: string, extra: Partial<TextSource> = {}) => {
    if (!isOutlineFontId(fontId)) {
      setNote(null);
      onChange({ font: fontId, ...extra });
      return;
    }
    setBusy(true);
    const ok = await ensureFont(fontId);
    if (!ok) {
      await ensureFont(FALLBACK_OUTLINE_FONT);
      setNote({
        kind: "warn",
        text: t("The font was not found on this device and was replaced with Roboto. Upload it again if needed."),
      });
      setBusy(false);
      onChange({ font: FALLBACK_OUTLINE_FONT, ...extra });
      return;
    }
    setNote(null);
    setBusy(false);
    onChange({ font: fontId, ...extra });
  };

  useEffect(() => {
    if (!outline) return;
    let alive = true;
    ensureFont(source.font).then((ok) => {
      if (alive && !ok) {
        setNote({
          kind: "warn",
          text: t("The font was not found on this device and was replaced with Roboto. Upload it again if needed."),
        });
      }
    });
    return () => {
      alive = false;
    };
  }, [outline, source.font, t]);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    const res = await addUserFont(file);
    if (!res.ok) {
      setBusy(false);
      setNote({
        kind: "warn",
        text:
          res.reason === "type"
            ? t("Use a .ttf, .otf or .woff font file.")
            : res.reason === "size"
              ? t("The font file is too large (8 MB maximum).")
              : res.reason === "storage"
                ? t("The font could not be stored in this browser.")
                : t("The font file could not be read."),
      });
      return;
    }
    setUserFonts((list) => [...list, res.font]);
    setBusy(false);
    setNote({
      kind: "info",
      text: t("Font {name} was added and saved in this browser.", { name: res.font.name }),
    });
    onChange({ font: res.font.id });
  };

  const removeFont = async () => {
    const id = source.font;
    await deleteUserFont(id);
    setUserFonts((list) => list.filter((f) => f.id !== id));
    await ensureFont(FALLBACK_OUTLINE_FONT);
    setNote({
      kind: "info",
      text: t("The font was removed from this browser and the text now uses Roboto."),
    });
    onChange({ font: FALLBACK_OUTLINE_FONT });
  };

  const isUser = outline && source.font.startsWith("user:");
  const render = source.render ?? "outline";

  return (
    <>
      <SegButtons
        label={t("Font type")}
        value={outline ? "outline" : "stroke"}
        options={[
          { value: "stroke", label: t("Single-stroke") },
          { value: "outline", label: t("Normal") },
        ]}
        onChange={(v) =>
          void apply(v === "outline" ? lastOutline.current : lastStroke.current)
        }
      />
      {!outline ? (
        <>
          <SelectField
            id="t-font"
            label={t("Single-stroke font (Hershey)")}
            value={source.font}
            options={HERSHEY_FONTS.map((f) => ({ value: f.id, label: t(f.name) }))}
            onChange={(v) => void apply(v)}
          />
          {isChartFont(source.font) && (
            <FontChart
              font={source.font}
              onPick={(ch) => onChange({ text: source.text + ch })}
            />
          )}
        </>
      ) : (
        <>
          <SelectField
            id="t-font"
            label={t("Normal font")}
            value={source.font}
            options={[
              ...BUILTIN_OUTLINE_FONTS.map((f) => ({ value: f.id, label: f.name })),
              ...userFonts.map((f) => ({
                value: f.id,
                label: `${f.name} (${t("uploaded")})`,
              })),
            ]}
            onChange={(v) => void apply(v)}
          />
          <div className="flex gap-2">
            <ActionButton
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="flex-1"
            >
              {t("Upload font...")}
            </ActionButton>
            {isUser && (
              <ActionButton tone="danger" onClick={() => void removeFont()}>
                {t("Delete")}
              </ActionButton>
            )}
            <input
              ref={fileRef}
              id="t-font-file"
              type="file"
              accept=".ttf,.otf,.woff"
              className="hidden"
              onChange={(e) => {
                void upload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
          <SegButtons
            label={t("How letters are drawn")}
            value={render}
            options={[
              { value: "outline", label: t("Outline") },
              { value: "fill", label: t("Fill (hatch)") },
            ]}
            onChange={(v) => onChange({ render: v })}
          />
          {render === "fill" && (
            <NumberField
              id="t-fillgap"
              label={t("Fill spacing")}
              value={source.fillSpacing ?? source.penWidth ?? 0.4}
              suffix="mm"
              step={0.05}
              min={0.2}
              max={5}
              onCommit={(v) => onChange({ fillSpacing: v })}
            />
          )}
          <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
            {source.penWidth !== undefined
              ? t(
                  "Outlines are pulled inward by half the pen tip size ({tip} mm) so the ink does not go past the letter edge.",
                  { tip: source.penWidth },
                )
              : t(
                  "Set the pen tip size in the Machine tab (Pens section) so outlines are compensated and the fill spacing follows the pen.",
                )}
          </p>
        </>
      )}
      {note && (
        <p
          className={
            note.kind === "warn"
              ? "flex items-start gap-1.5 text-[11px] leading-relaxed text-[var(--editor-warn,#f59e0b)]"
              : "text-[11px] leading-relaxed text-[var(--editor-muted)]"
          }
        >
          {note.kind === "warn" && <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />}
          {note.text}
        </p>
      )}
    </>
  );
}
