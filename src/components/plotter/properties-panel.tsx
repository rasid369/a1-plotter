"use client";

import {
  AlignCenter,
  Copy,
  FlipHorizontal2,
  FlipVertical2,
  Maximize2,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useT } from "@/lib/i18n";
import { MAKERWORLD_URL } from "@/lib/links";
import {
  DEFAULT_HERSHEY_FONT,
  HERSHEY_FONTS,
  fontChart,
  isChartFont,
} from "@/lib/plotter/hershey";
import {
  BUILTIN_OUTLINE_FONTS,
  FALLBACK_OUTLINE_FONT,
  addUserFont,
  deleteUserFont,
  ensureFont,
  isOutlineFontId,
  listUserFonts,
  type FontInfo,
} from "@/lib/plotter/fonts";
import { SHAPE_LABELS } from "@/lib/plotter/shapes";
import {
  TRACE_PRESETS,
  getImagesVersion,
  getStoredImage,
  mergeTraceSettings,
  subscribeImages,
} from "@/lib/plotter/trace";
import { textEmRatio } from "@/lib/plotter/text-engine";
import { boxTextLayout, isAreaText, isLineText, wrappedLines } from "@/lib/plotter/text-box";
import { rawSize } from "@/lib/plotter/transform";
import type {
  ObjectTransform,
  PlotObject,
  ShapeSource,
  TextSource,
  TraceSettings,
} from "@/lib/plotter/types";
import {
  ActionButton,
  FieldLabel,
  NumberField,
  RangeField,
  Section,
  SegButtons,
  SelectField,
  ToggleRow,
} from "./editor-ui";
import { MakerWorldIcon } from "./brand-icons";

type Props = {
  selected: PlotObject[];
  onTransform: (id: string, patch: Partial<ObjectTransform>) => void;
  onUpdateText: (id: string, patch: Partial<TextSource>) => void;
  guides: Array<{ id: string; name: string }>;
  onUpdateShape: (id: string, patch: Partial<ShapeSource>) => void;
  onRetrace: (
    id: string,
    settings: TraceSettings,
    mode?: "step" | "live" | "commit",
  ) => void;
  onTraceBackdrop: (id: string, show: boolean) => void;
  tracingIds: string[];
  onCenter: (ids: string[]) => void;
  onFit: (id: string) => void;
  onDuplicate: (ids: string[]) => void;
  onRemove: (ids: string[]) => void;
};

export function PropertiesPanel({
  selected,
  onTransform,
  onUpdateText,
  guides,
  onUpdateShape,
  onRetrace,
  onTraceBackdrop,
  tracingIds,
  onCenter,
  onFit,
  onDuplicate,
  onRemove,
}: Props) {
  const t = useT();
  const [lockRatio, setLockRatio] = useState(true);

  if (selected.length === 0) {
    return (
      <Section title={t("Proyek")}>
        <a
          href={MAKERWORLD_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3 rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-panel-2)] p-2.5 transition-colors hover:border-[#00AE42]"
        >
          <MakerWorldIcon className="size-8 shrink-0" />
          <span className="min-w-0">
            <span className="block text-xs font-semibold">{t("Model 3D di MakerWorld")}</span>
            <span className="block text-[11px] leading-snug text-[var(--editor-muted)]">
              {t(
                "Dudukan pulpen, pensil, dan lainnya agar Bambu Lab A1 bisa dipakai sebagai pen plotter.",
              )}
            </span>
            <span className="mt-0.5 block text-[11px] font-medium text-[#00AE42]">
              {t("Oleh {author} di MakerWorld", { author: "@TeQiller" })}
            </span>
          </span>
        </a>
        <p className="text-xs leading-relaxed text-[var(--editor-muted)]">
          {t(
            "Pilih objek di kanvas atau daftar lapisan untuk mengatur posisi, ukuran dan rotasi. Seret di area kosong untuk memilih beberapa objek, roda mouse untuk zoom, dan spasi + seret untuk menggeser kanvas.",
          )}
        </p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px] text-[var(--editor-muted)]">
          <dt>V / H</dt>
          <dd>{t("Pilih / geser kanvas")}</dd>
          <dt>T / P / S</dt>
          <dd>{t("Teks / pena bebas / bentuk")}</dd>
          <dt>L / M</dt>
          <dd>{t("Garis berbelok / ukur jarak")}</dd>
          <dt>Ctrl+Z / Ctrl+Shift+Z</dt>
          <dd>{t("Urungkan / ulangi")}</dd>
          <dt>Ctrl+D</dt>
          <dd>{t("Duplikat")}</dd>
          <dt>{t("Panah")}</dt>
          <dd>{t("Geser 0,1 mm (Shift 1 mm)")}</dd>
          <dt>{t("Alt (saat geser)")}</dt>
          <dd>{t("Matikan snap")}</dd>
        </dl>
      </Section>
    );
  }

  if (selected.length > 1) {
    return (
      <Section title={t("{n} objek dipilih", { n: selected.length })}>
        <div className="flex flex-wrap gap-2">
          <ActionButton onClick={() => onCenter(selected.map((o) => o.id))}>
            <AlignCenter className="size-3.5" /> {t("Tengah bed")}
          </ActionButton>
          <ActionButton onClick={() => onDuplicate(selected.map((o) => o.id))}>
            <Copy className="size-3.5" /> {t("Duplikat")}
          </ActionButton>
          <ActionButton
            tone="danger"
            onClick={() => onRemove(selected.map((o) => o.id))}
          >
            <Trash2 className="size-3.5" /> {t("Hapus")}
          </ActionButton>
        </div>
        <p className="text-xs leading-relaxed text-[var(--editor-muted)]">
          {t(
            "Seret salah satu objek untuk menggeser semuanya. Pilih satu objek untuk mengubah ukuran dan rotasi.",
          )}
        </p>
      </Section>
    );
  }

  const obj = selected[0];
  const tf = obj.transform;
  const raw = rawSize(obj.rawPaths);
  const width = (raw.width * tf.scaleX) / 100;
  const height = (raw.height * tf.scaleY) / 100;
  const set = (patch: Partial<ObjectTransform>) => onTransform(obj.id, patch);

  const textSrc = obj.source.type === "text" ? obj.source : null;
  const lineText = !!textSrc && isLineText(textSrc);
  const areaText = !!textSrc && isAreaText(textSrc);
  const textScaled =
    lineText && (Math.abs(tf.scaleX - 100) > 0.5 || Math.abs(tf.scaleY - 100) > 0.5);
  const sizeFromText = lineText && !textScaled;
  const textFixedHeight = areaText && textSrc?.boxHeight !== undefined;

  const setWidth = (w: number) => {
    if (sizeFromText && textSrc) {
      if (areaText) onUpdateText(obj.id, { boxWidth: Math.max(2, w) });
      return;
    }
    if (raw.width <= 1e-9 || w <= 0) return;
    const sx = (w / raw.width) * 100;
    if (lockRatio) set({ scaleX: sx, scaleY: tf.scaleY * (sx / tf.scaleX) });
    else set({ scaleX: sx });
  };
  const setHeight = (h: number) => {
    if (sizeFromText && textSrc) {
      if (textFixedHeight) onUpdateText(obj.id, { boxHeight: Math.max(2, h) });
      return;
    }
    if (raw.height <= 1e-9 || h <= 0) return;
    const sy = (h / raw.height) * 100;
    if (lockRatio) set({ scaleY: sy, scaleX: tf.scaleX * (sy / tf.scaleY) });
    else set({ scaleY: sy });
  };

  return (
    <>
      <Section
        title={obj.name}
        action={
          obj.locked ? (
            <span className="text-[11px] text-[var(--editor-muted)]">
              {t("Terkunci")}
            </span>
          ) : undefined
        }
      >
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            id="p-x"
            label={t("X tengah")}
            value={tf.x}
            suffix="mm"
            onCommit={(v) => set({ x: v })}
          />
          <NumberField
            id="p-y"
            label={t("Y tengah")}
            value={tf.y}
            suffix="mm"
            onCommit={(v) => set({ y: v })}
          />
          <NumberField
            id="p-w"
            label={areaText ? t("Lebar kotak") : t("Lebar")}
            value={width}
            suffix="mm"
            min={0.1}
            onCommit={setWidth}
            disabled={raw.width <= 1e-9 || (sizeFromText && !areaText)}
          />
          <NumberField
            id="p-h"
            label={areaText ? t("Tinggi kotak") : t("Tinggi")}
            value={height}
            suffix="mm"
            min={0.1}
            onCommit={setHeight}
            disabled={raw.height <= 1e-9 || (sizeFromText && !textFixedHeight)}
          />
        </div>
        {sizeFromText ? (
          <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
            {areaText
              ? t(
                  "Teks kotak: tarik handle untuk mengubah kotak, huruf tetap berukuran sama dan baris menyesuaikan.",
                )
              : t(
                  "Teks titik: tarik handle untuk mengubah ukuran huruf. Ubah ke Teks kotak agar baris otomatis mengikuti lebar.",
                )}
          </p>
        ) : (
          <>
            <ToggleRow
              id="p-lock"
              label={t("Kunci rasio")}
              checked={lockRatio}
              onChange={setLockRatio}
            />
            <RangeField
              id="p-scale"
              label={t("Skala")}
              value={Math.min(400, Math.max(5, (tf.scaleX + tf.scaleY) / 2))}
              min={5}
              max={400}
              step={0.5}
              format={(v) => `${v.toFixed(1)}%`}
              onCommit={(v) => {
                const f = v / ((tf.scaleX + tf.scaleY) / 2);
                set({ scaleX: tf.scaleX * f, scaleY: tf.scaleY * f });
              }}
            />
          </>
        )}
        <div className="grid grid-cols-[1fr_auto] items-end gap-2">
          <RangeField
            id="p-rot"
            label={t("Rotasi")}
            value={tf.rotationDeg}
            min={-180}
            max={180}
            step={1}
            format={(v) => `${v.toFixed(0)}°`}
            onCommit={(v) => set({ rotationDeg: v })}
          />
          <div className="flex gap-1">
            <ActionButton
              title={t("Balik horizontal")}
              onClick={() => set({ flipX: !tf.flipX })}
              className={tf.flipX ? "border-[var(--editor-accent)]" : ""}
            >
              <FlipHorizontal2 className="size-3.5" />
            </ActionButton>
            <ActionButton
              title={t("Balik vertikal")}
              onClick={() => set({ flipY: !tf.flipY })}
              className={tf.flipY ? "border-[var(--editor-accent)]" : ""}
            >
              <FlipVertical2 className="size-3.5" />
            </ActionButton>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <ActionButton onClick={() => onCenter([obj.id])}>
            <AlignCenter className="size-3.5" /> {t("Tengah bed")}
          </ActionButton>
          <ActionButton onClick={() => onFit(obj.id)}>
            <Maximize2 className="size-3.5" /> {t("Muat bed")}
          </ActionButton>
          <ActionButton onClick={() => onDuplicate([obj.id])}>
            <Copy className="size-3.5" /> {t("Duplikat")}
          </ActionButton>
          <ActionButton tone="danger" onClick={() => onRemove([obj.id])}>
            <Trash2 className="size-3.5" /> {t("Hapus")}
          </ActionButton>
        </div>
        {(obj.source.type === "svg" || obj.source.type === "stl") && (
          <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
            {t(
              "Ukuran asli file {w} x {h} mm. Balik vertikal aktif secara default karena sumbu Y SVG/STL terbalik terhadap bed.",
              { w: raw.width.toFixed(1), h: raw.height.toFixed(1) },
            )}
          </p>
        )}
      </Section>

      {obj.source.type === "text" && (
        <TextControls
          source={obj.source}
          inkWidth={width}
          guides={guides.filter((g) => g.id !== obj.id)}
          onChange={(patch) => onUpdateText(obj.id, patch)}
        />
      )}
      {obj.source.type === "shape" &&
        obj.source.shape !== "rect" &&
        obj.source.shape !== "ellipse" &&
        obj.source.shape !== "line" && (
          <Section title={t("Bentuk: {name}", { name: t(SHAPE_LABELS[obj.source.shape]) })}>
            <NumberField
              id="p-count"
              label={
                obj.source.shape === "polygon"
                  ? t("Jumlah sisi")
                  : obj.source.shape === "star"
                    ? t("Jumlah ujung")
                    : t("Jumlah putaran")
              }
              value={obj.source.count}
              step={1}
              digits={0}
              min={obj.source.shape === "spiral" ? 1 : 3}
              max={obj.source.shape === "spiral" ? 20 : 24}
              onCommit={(v) => onUpdateShape(obj.id, { count: Math.round(v) })}
            />
          </Section>
        )}
      {obj.source.type === "trace" && (
        <TraceControls
          key={obj.id}
          imageId={obj.source.imageId}
          settings={mergeTraceSettings(obj.source.settings)}
          showImage={obj.source.showImage !== false}
          busy={tracingIds.includes(obj.id)}
          onChange={(s, mode) => onRetrace(obj.id, s, mode)}
          onBackdrop={(v) => onTraceBackdrop(obj.id, v)}
        />
      )}
    </>
  );
}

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
      <FieldLabel>{t("Peta tombol (klik untuk menyisipkan)")}</FieldLabel>
      <div className="grid max-h-44 grid-cols-8 gap-1 overflow-y-auto rounded-lg border border-[var(--editor-line)] bg-[var(--editor-bg)] p-1.5">
        {entries.map((e) => (
          <button
            key={e.ch}
            type="button"
            title={t("Tombol {ch}", { ch: e.ch })}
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

function FontControls({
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
        text: t("Font tidak ditemukan di perangkat ini, diganti ke Roboto. Unggah ulang fontnya bila perlu."),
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
          text: t("Font tidak ditemukan di perangkat ini, diganti ke Roboto. Unggah ulang fontnya bila perlu."),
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
            ? t("Gunakan file font .ttf, .otf, atau .woff.")
            : res.reason === "size"
              ? t("File font terlalu besar (maksimal 8 MB).")
              : res.reason === "storage"
                ? t("Font tidak bisa disimpan di browser ini.")
                : t("File font tidak bisa dibaca."),
      });
      return;
    }
    setUserFonts((list) => [...list, res.font]);
    setBusy(false);
    setNote({
      kind: "info",
      text: t("Font {name} ditambahkan dan disimpan di browser ini.", { name: res.font.name }),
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
      text: t("Font dihapus dari browser ini dan teks diganti ke Roboto."),
    });
    onChange({ font: FALLBACK_OUTLINE_FONT });
  };

  const isUser = outline && source.font.startsWith("user:");
  const render = source.render ?? "outline";

  return (
    <>
      <SegButtons
        label={t("Jenis font")}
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
            label={t("Font single-stroke (Hershey)")}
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
            label={t("Font normal")}
            value={source.font}
            options={[
              ...BUILTIN_OUTLINE_FONTS.map((f) => ({ value: f.id, label: f.name })),
              ...userFonts.map((f) => ({
                value: f.id,
                label: `${f.name} (${t("unggahan")})`,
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
              {t("Unggah font...")}
            </ActionButton>
            {isUser && (
              <ActionButton tone="danger" onClick={() => void removeFont()}>
                {t("Hapus")}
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
            label={t("Cara menggambar huruf")}
            value={render}
            options={[
              { value: "outline", label: t("Garis tepi") },
              { value: "fill", label: t("Isi (hatch)") },
            ]}
            onChange={(v) => onChange({ render: v })}
          />
          {render === "fill" && (
            <NumberField
              id="t-fillgap"
              label={t("Jarak isian")}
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
                  "Garis tepi ditarik ke dalam sejauh setengah ukuran ujung pena ({tip} mm) supaya tinta tidak melebihi tepi huruf.",
                  { tip: source.penWidth },
                )
              : t(
                  "Atur ukuran ujung pena di tab Mesin (bagian Pena) agar garis tepi dikompensasi dan jarak isian mengikuti pena.",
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

const PT_PER_MM = 1 / 0.352778;

function TextControls({
  source,
  inkWidth,
  guides,
  onChange,
}: {
  source: TextSource;
  inkWidth: number;
  guides: Array<{ id: string; name: string }>;
  onChange: (patch: Partial<TextSource>) => void;
}) {
  const t = useT();
  const [unit, setUnit] = useState<"mm" | "pt">("mm");
  const isLine = isLineText(source);
  const area = isAreaText(source);
  const emPerCap = textEmRatio(source.font);
  const toUnit = (mm: number) => (unit === "pt" ? mm * emPerCap * PT_PER_MM : mm);
  const fromUnit = (v: number) => (unit === "pt" ? v / (emPerCap * PT_PER_MM) : v);
  const overflow = area ? boxTextLayout(source).hidden : 0;
  return (
    <Section title={t("Teks")}>
      <div>
        <FieldLabel htmlFor="t-text">
          {t("Isi teks (Enter untuk baris baru)")}
        </FieldLabel>
        <textarea
          id="t-text"
          rows={3}
          value={source.text}
          onChange={(e) => onChange({ text: e.target.value })}
          className="w-full resize-y rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-bg)] px-2 py-1.5 text-sm outline-none focus:border-[var(--editor-accent)]"
        />
      </div>
      <FontControls source={source} onChange={onChange} />
      {isLine && (
        <SegButtons
          label={t("Jenis teks")}
          value={area ? "area" : "point"}
          options={[
            { value: "point", label: t("Titik") },
            { value: "area", label: t("Kotak (baris otomatis)") },
          ]}
          onChange={(v) =>
            onChange(
              v === "area"
                ? {
                    boxWidth: Math.max(20, Math.round(inkWidth)),
                    boxHeight: undefined,
                  }
                : {
                    text: area ? wrappedLines(source).join("\n") : source.text,
                    boxWidth: undefined,
                    boxHeight: undefined,
                    ...(source.align === "justify" ? { align: "left" as const } : {}),
                  },
            )
          }
        />
      )}
      <SegButtons
        label={t("Satuan ukuran huruf")}
        value={unit}
        options={[
          { value: "mm", label: t("mm (tinggi kapital)") },
          { value: "pt", label: "pt (em)" },
        ]}
        onChange={setUnit}
      />
      {area && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              id="t-boxw"
              label={t("Lebar kotak")}
              value={source.boxWidth ?? 20}
              suffix="mm"
              min={2}
              max={400}
              onCommit={(v) => onChange({ boxWidth: v })}
            />
            <NumberField
              id="t-boxh"
              label={t("Tinggi kotak")}
              value={boxTextLayout(source).height}
              suffix="mm"
              min={2}
              max={400}
              disabled={source.boxHeight === undefined}
              onCommit={(v) => onChange({ boxHeight: v })}
            />
          </div>
          <ToggleRow
            id="t-autoh"
            label={t("Tinggi kotak otomatis")}
            checked={source.boxHeight === undefined}
            onChange={(v) =>
              onChange({
                boxHeight: v ? undefined : boxTextLayout(source).height,
              })
            }
          />
          {source.boxHeight !== undefined && (
            <SegButtons
              label={t("Posisi vertikal")}
              value={source.vAlign ?? "top"}
              options={[
                { value: "top", label: t("Atas") },
                { value: "middle", label: t("Tengah") },
                { value: "bottom", label: t("Bawah") },
              ]}
              onChange={(v) => onChange({ vAlign: v })}
            />
          )}
          {overflow > 0 && (
            <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-[var(--editor-warn,#f59e0b)]">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
              {t(
                "{n} baris tidak muat di kotak dan tidak digambar. Perbesar kotak atau kecilkan huruf.",
                { n: overflow },
              )}
            </p>
          )}
        </>
      )}
      <div className="grid grid-cols-3 gap-2">
        <NumberField
          id="t-size"
          label={unit === "pt" ? t("Ukuran huruf") : t("Tinggi huruf")}
          value={toUnit(source.size)}
          suffix={unit}
          min={unit === "pt" ? 2 : 1}
          max={unit === "pt" ? 600 : 200}
          onCommit={(v) => onChange({ size: Math.max(1, fromUnit(v)) })}
        />
        <NumberField
          id="t-ls"
          label={t("Spasi huruf")}
          value={source.letterSpacing}
          suffix="mm"
          min={-2}
          max={30}
          onCommit={(v) => onChange({ letterSpacing: v })}
        />
        <NumberField
          id="t-lh"
          label={t("Spasi baris")}
          value={source.lineSpacing}
          step={0.05}
          min={0.4}
          max={4}
          onCommit={(v) => onChange({ lineSpacing: v })}
        />
      </div>
      <SegButtons
        label={t("Rata")}
        value={source.align}
        options={[
          { value: "left", label: t("Kiri") },
          { value: "center", label: t("Tengah") },
          { value: "right", label: t("Kanan") },
          ...(area ? [{ value: "justify" as const, label: t("Rata penuh") }] : []),
        ]}
        onChange={(v) => onChange({ align: v })}
      />
      <SegButtons
        label={t("Tata letak")}
        value={source.layout ?? "line"}
        options={[
          { value: "line", label: t("Lurus") },
          { value: "circle", label: t("Melingkar") },
          { value: "path", label: t("Ikuti path") },
        ]}
        onChange={(v) =>
          onChange({
            layout: v,
            ...(v === "path" && !source.pathObjectId && guides[0]
              ? { pathObjectId: guides[0].id }
              : {}),
          })
        }
      />
      {source.layout === "circle" && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              id="t-radius"
              label="Radius"
              value={source.radius ?? 30}
              suffix="mm"
              min={2}
              max={300}
              onCommit={(v) => onChange({ radius: v })}
            />
            <NumberField
              id="t-angle"
              label={t("Sudut tengah")}
              value={source.startAngle ?? 0}
              suffix="°"
              step={5}
              min={-360}
              max={360}
              onCommit={(v) => onChange({ startAngle: v })}
            />
          </div>
          <ToggleRow
            id="t-inside"
            label={t("Di sisi dalam (lengkung bawah)")}
            checked={!!source.inside}
            onChange={(v) => onChange({ inside: v })}
          />
        </>
      )}
      {source.layout === "path" && (
        <>
          {guides.length === 0 ? (
            <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
              {t(
                "Tambahkan objek lain (misalnya lingkaran, spiral, atau coretan) sebagai jalur pemandu, lalu pilih di sini.",
              )}
            </p>
          ) : (
            <SelectField
              id="t-guide"
              label={t("Jalur pemandu")}
              value={source.pathObjectId ?? ""}
              options={[
                { value: "", label: t("Pilih objek...") },
                ...guides.map((g) => ({ value: g.id, label: g.name })),
              ]}
              onChange={(v) => onChange({ pathObjectId: v || undefined })}
            />
          )}
          <NumberField
            id="t-offset"
            label={t("Mulai dari")}
            value={source.pathOffset ?? 0}
            suffix="mm"
            step={1}
            onCommit={(v) => onChange({ pathOffset: v })}
          />
          <ToggleRow
            id="t-reverse"
            label={t("Balik arah jalur")}
            checked={!!source.pathReverse}
            onChange={(v) => onChange({ pathReverse: v })}
          />
          <ActionButton
            onClick={() => onChange({})}
            title={t("Hitung ulang jika objek pemandu bergeser")}
          >
            {t("Terapkan ulang")}
          </ActionButton>
          <p className="text-[11px] leading-relaxed text-[var(--editor-muted)]">
            {t(
              "Teks dipasang mengikuti posisi objek pemandu saat ini. Jika pemandu digeser atau diubah, tekan Terapkan ulang.",
            )}
          </p>
        </>
      )}
    </Section>
  );
}

function TraceControls({
  imageId,
  settings,
  showImage,
  busy,
  onChange,
  onBackdrop,
}: {
  imageId: string;
  settings: TraceSettings;
  showImage: boolean;
  busy: boolean;
  onChange: (s: TraceSettings, mode?: "step" | "live" | "commit") => void;
  onBackdrop: (show: boolean) => void;
}) {
  const t = useT();
  useSyncExternalStore(subscribeImages, getImagesVersion, () => 0);
  const hasImage = !!getStoredImage(imageId);
  const patch = (p: Partial<TraceSettings>) =>
    onChange({ ...settings, ...p }, "step");
  const range = (
    key: keyof TraceSettings,
    id: string,
    label: string,
    min: number,
    max: number,
    step: number,
    unit = "",
  ) => (
    <RangeField
      id={id}
      label={label}
      value={settings[key] as number}
      min={min}
      max={max}
      step={step}
      format={(v) => `${v}${unit}`}
      onLive={(v) => onChange({ ...settings, [key]: v }, "live")}
      onCommit={(v) => onChange({ ...settings, [key]: v }, "commit")}
    />
  );
  const mode = settings.mode;
  const usesInk = mode !== "hatch";
  return (
    <Section title={t("Tracing gambar")}>
      {!hasImage && (
        <p className="flex items-start gap-2 rounded-lg border border-[var(--editor-travel)]/40 bg-[var(--editor-travel)]/10 px-2.5 py-2 text-xs leading-relaxed text-[var(--editor-travel)]">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
          {t(
            "Gambar sumber tidak ditemukan di peramban ini (data situs mungkin dibersihkan). Garis hasil trace tetap bisa dipakai, tapi parameter tidak bisa diubah. Impor gambar lagi untuk trace ulang.",
          )}
        </p>
      )}
      {hasImage && (
        <>
          <SelectField
            id="tr-preset"
            label={t("Preset")}
            value=""
            options={[
              { value: "", label: t("Pilih preset...") },
              ...TRACE_PRESETS.map((p) => ({ value: p.id, label: t(p.label) })),
            ]}
            onChange={(v) => {
              const preset = TRACE_PRESETS.find((p) => p.id === v);
              if (preset)
                onChange(
                  mergeTraceSettings({ ...settings, ...preset.settings }),
                  "step",
                );
            }}
          />
          <SegButtons
            label={t("Mode")}
            value={mode}
            options={[
              { value: "hybrid", label: t("Hibrida") },
              { value: "centerline", label: t("Garis tengah") },
              { value: "contour", label: t("Kontur") },
              { value: "hatch", label: t("Arsir") },
            ]}
            onChange={(m) => patch({ mode: m })}
          />
          <p className="-mt-1 text-[11px] leading-relaxed text-[var(--editor-muted)]">
            {mode === "hybrid" &&
              t(
                "Garis tipis diikuti satu goresan, area hitam tebal diisi arsiran dengan kontur luar.",
              )}
            {mode === "centerline" &&
              t("Semua bentuk dijadikan satu goresan di tengah garis.")}
            {mode === "contour" &&
              t("Tepi bentuk hitam ditelusuri (hasil seperti vektorisasi).")}
            {mode === "hatch" &&
              t("Nada gambar diubah menjadi arsiran bertingkat.")}
          </p>
          <div className="flex items-center justify-between">
            <ToggleRow
              id="tr-bd"
              label={t("Tampilkan gambar sumber")}
              checked={showImage}
              onChange={onBackdrop}
            />
          </div>
          {busy && (
            <p className="text-[11px] text-[var(--editor-accent)]">
              {t("Memproses...")}
            </p>
          )}

          {usesInk && (
            <>
              <ToggleRow
                id="tr-auto"
                label={t("Ambang otomatis (Otsu)")}
                checked={settings.autoThreshold}
                onChange={(v) => patch({ autoThreshold: v })}
              />
              {!settings.autoThreshold &&
                range("threshold", "tr-th", t("Ambang gelap"), 10, 245, 1)}
              <ToggleRow
                id="tr-ad"
                label={t("Ambang adaptif (kertas tidak rata)")}
                checked={settings.adaptive}
                onChange={(v) => patch({ adaptive: v })}
              />
            </>
          )}
          {range("blur", "tr-blur", t("Haluskan (blur)"), 0, 4, 0.1, " px")}
          {range("contrast", "tr-ct", t("Kontras"), 50, 300, 5, "%")}
          {usesInk && (
            <>
              {range("despeckle", "tr-ds", t("Buang bintik"), 0, 80, 1, " px")}
              {range("smooth", "tr-sm", t("Perhalus kurva"), 0, 4, 1)}
              {range("simplify", "tr-sp", t("Penyederhanaan"), 0.1, 4, 0.1, " px")}
              {range(
                "minLength",
                "tr-ml",
                t("Buang garis pendek"),
                0,
                60,
                1,
                " px",
              )}
            </>
          )}
          {(mode === "hybrid" || mode === "centerline") &&
            range("spur", "tr-spur", t("Pangkas ranting"), 0, 30, 1, " px")}
          {mode === "hybrid" && (
            <>
              {range("thickMin", "tr-tm", t("Batas area tebal"), 3, 30, 1, " px")}
              {range(
                "fillSpacing",
                "tr-fs",
                t("Jarak isian"),
                1.5,
                12,
                0.5,
                " px",
              )}
              {range("hatchAngle", "tr-fa", t("Sudut isian"), 0, 175, 5, "°")}
            </>
          )}
          {mode === "hatch" && (
            <>
              {range("hatchSpacing", "tr-hs", t("Jarak garis"), 1, 12, 0.5, " px")}
              {range("hatchAngle", "tr-ha", t("Sudut"), 0, 175, 5, "°")}
              {range("hatchLevels", "tr-hl", t("Level nada (silang)"), 1, 4, 1)}
            </>
          )}
          <ToggleRow
            id="tr-inv"
            label={t("Balik terang/gelap")}
            checked={settings.invert}
            onChange={(v) => patch({ invert: v })}
          />
        </>
      )}
    </Section>
  );
}
