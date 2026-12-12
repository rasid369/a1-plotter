"use client";

import {
  CalendarDays,
  Circle,
  Copy,
  Crosshair,
  DraftingCompass,
  Hand,
  Hexagon,
  LayoutGrid,
  Maximize,
  Minus,
  MousePointer2,
  Orbit,
  Pencil,
  Play,
  Route,
  Ruler,
  Shapes,
  Spline,
  Sparkles,
  Square,
  Star,
  Type,
  Upload,
  type LucideIcon,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import { CALIBRATION_LABELS } from "@/lib/plotter/calibration";
import {
  GENERATOR_CATEGORY_META,
  type GeneratorCategoryId,
} from "@/lib/plotter/generators/categories-meta";
import type { GeneratorTool, ParamValues } from "@/lib/plotter/generators/types";
import { SHAPE_LABELS } from "@/lib/plotter/shapes";
import type { CalibrationPattern, ShapeKind } from "@/lib/plotter/types";
import { cn } from "@/lib/utils";
import type { Tool } from "./editor-types";
import type { GenerateRunOptions } from "./generate-types";

const GeneratorHost = dynamic(() => import("./generator-flyout"), { ssr: false });

const CATEGORY_ICONS: Record<GeneratorCategoryId, LucideIcon> = {
  curves: Orbit,
  structure: LayoutGrid,
  sheets: CalendarDays,
  generative: Sparkles,
};

const SHAPE_ICONS: Record<ShapeKind, LucideIcon> = {
  rect: Square,
  ellipse: Circle,
  line: Minus,
  polygon: Hexagon,
  star: Star,
  spiral: Spline,
};

type Props = {
  tool: Tool;
  shapeKind: ShapeKind;
  simOpen: boolean;
  onTool: (tool: Tool) => void;
  onShapeKind: (kind: ShapeKind) => void;
  onImport: () => void;
  onCalibration: (pattern: CalibrationPattern) => void;
  onToggleSim: () => void;
  hasImage: boolean;
  onGenerate: (tool: GeneratorTool, values: ParamValues, opts: GenerateRunOptions) => Promise<void>;
  hasSelection: boolean;
  onFitView: () => void;
  onCenterSelected: () => void;
  onDuplicateSelected: () => void;
};

function RailButton({
  icon: Icon,
  label,
  shortcut,
  active,
  onClick,
  badge,
  disabled,
}: {
  icon: LucideIcon;
  label: string;
  shortcut?: string;
  active?: boolean;
  onClick: () => void;
  badge?: LucideIcon;
  disabled?: boolean;
}) {
  const Badge = badge;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={shortcut ? `${label} (${shortcut})` : label}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        "relative flex size-9 items-center md:size-10 justify-center rounded-lg border border-transparent text-[var(--editor-muted)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--editor-text)] disabled:pointer-events-none disabled:opacity-35",
        active &&
          "border-[var(--editor-accent)]/40 bg-[var(--editor-accent-dim)] text-[var(--editor-accent)] hover:bg-[var(--editor-accent-dim)] hover:text-[var(--editor-accent)]",
      )}
    >
      <Icon className="size-[18px]" />
      {Badge && (
        <Badge className="absolute bottom-0.5 right-0.5 size-2.5 rounded-sm bg-[var(--editor-panel)] text-[var(--editor-muted)]" />
      )}
    </button>
  );
}

function Sep() {
  return (
    <div className="mx-1 h-6 w-px shrink-0 bg-[var(--editor-line)] md:mx-0 md:my-0.5 md:h-px md:w-full" />
  );
}

function Popover({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const handler = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    window.addEventListener("pointerdown", handler);
    return () => window.removeEventListener("pointerdown", handler);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      ref={ref}
      className="absolute bottom-[calc(100%+8px)] left-0 z-30 w-60 md:bottom-auto md:left-[calc(100%+8px)] md:top-0 rounded-xl border border-[var(--editor-line-strong)] bg-[var(--editor-panel-2)] p-1.5 shadow-2xl shadow-black/50"
    >
      {children}
    </div>
  );
}

export function ToolRail({
  tool,
  shapeKind,
  simOpen,
  onTool,
  onShapeKind,
  onImport,
  onCalibration,
  onToggleSim,
  hasImage,
  onGenerate,
  hasSelection,
  onFitView,
  onCenterSelected,
  onDuplicateSelected,
}: Props) {
  const t = useT();
  const [menu, setMenu] = useState<"shape" | "calib" | GeneratorCategoryId | null>(null);
  const [genLoaded, setGenLoaded] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const ShapeIcon = SHAPE_ICONS[shapeKind];
  const openCategory = GENERATOR_CATEGORY_META.find((c) => c.id === menu)?.id ?? null;

  useEffect(() => {
    if (!openCategory) return;
    const handler = (e: PointerEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) setMenu(null);
    };
    window.addEventListener("pointerdown", handler);
    return () => window.removeEventListener("pointerdown", handler);
  }, [openCategory]);

  return (
    <nav
      ref={navRef}
      aria-label={t("Alat")}
      className="relative flex w-full shrink-0 flex-row flex-wrap items-center justify-center gap-1 border-t border-[var(--editor-line)] bg-[var(--editor-panel)] p-1.5 md:w-[6.5rem] md:content-start md:border-r md:border-t-0 md:p-2"
    >
      <RailButton icon={MousePointer2} label={t("Pilih")} shortcut="V" active={tool === "select"} onClick={() => onTool("select")} />
      <RailButton icon={Hand} label={t("Geser kanvas")} shortcut="H" active={tool === "pan"} onClick={() => onTool("pan")} />
      <Sep />
      <RailButton icon={Type} label={t("Teks (klik di bed)")} shortcut="T" active={tool === "text"} onClick={() => onTool("text")} />
      <RailButton icon={Pencil} label={t("Gambar bebas")} shortcut="P" active={tool === "freehand"} onClick={() => onTool("freehand")} />
      <RailButton icon={Route} label={t("Garis berbelok (klik titik, Enter selesai)")} shortcut="L" active={tool === "polyline"} onClick={() => onTool("polyline")} />

      <div className="relative">
        <RailButton
          icon={Shapes}
          badge={ShapeIcon}
          label={t("Bentuk: {name}", { name: t(SHAPE_LABELS[shapeKind]) })}
          shortcut="S"
          active={tool === "shape"}
          onClick={() => {
            onTool("shape");
            setMenu(menu === "shape" ? null : "shape");
          }}
        />
        <Popover open={menu === "shape"} onClose={() => setMenu(null)}>
          <p className="px-2 pb-1 pt-1.5 text-[11px] uppercase tracking-wider text-[var(--editor-muted)]">
            {t("Bentuk dasar")}
          </p>
          <div className="grid grid-cols-3 gap-1">
            {(Object.keys(SHAPE_LABELS) as ShapeKind[]).map((kind) => {
              const Icon = SHAPE_ICONS[kind];
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => {
                    onShapeKind(kind);
                    onTool("shape");
                    setMenu(null);
                  }}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-lg border border-transparent px-1 py-2 text-[11px] text-[var(--editor-muted)] hover:bg-[var(--accent)] hover:text-[var(--editor-text)]",
                    kind === shapeKind && "border-[var(--editor-accent)]/40 text-[var(--editor-accent)]",
                  )}
                >
                  <Icon className="size-5" />
                  {t(SHAPE_LABELS[kind])}
                </button>
              );
            })}
          </div>
          <p className="px-2 pb-1.5 pt-2 text-[11px] leading-snug text-[var(--editor-muted)]">
            {t("Seret di bed untuk menggambar. Shift membuat persegi/lingkaran sempurna.")}
          </p>
        </Popover>
      </div>

      <Sep />
      <RailButton icon={Upload} label={t("Impor SVG, STL atau gambar")} shortcut="Ctrl+I" onClick={onImport} />

      <div className="relative">
        <RailButton
          icon={Ruler}
          label={t("Pola kalibrasi")}
          active={menu === "calib"}
          onClick={() => setMenu(menu === "calib" ? null : "calib")}
        />
        <Popover open={menu === "calib"} onClose={() => setMenu(null)}>
          <p className="px-2 pb-1 pt-1.5 text-[11px] uppercase tracking-wider text-[var(--editor-muted)]">
            {t("Pola kalibrasi")}
          </p>
          {(Object.keys(CALIBRATION_LABELS) as CalibrationPattern[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                onCalibration(p);
                setMenu(null);
              }}
              className="block w-full rounded-lg px-2 py-1.5 text-left hover:bg-[var(--accent)]"
            >
              <span className="block text-sm text-[var(--editor-text)]">{t(CALIBRATION_LABELS[p].name)}</span>
              <span className="block text-[11px] leading-snug text-[var(--editor-muted)]">
                {t(CALIBRATION_LABELS[p].hint)}
              </span>
            </button>
          ))}
        </Popover>
      </div>

      <Sep />
      {GENERATOR_CATEGORY_META.map((c) => (
        <RailButton
          key={c.id}
          icon={CATEGORY_ICONS[c.id]}
          label={t(c.label)}
          active={menu === c.id}
          onClick={() => {
            setGenLoaded(true);
            setMenu(menu === c.id ? null : c.id);
          }}
        />
      ))}
      {genLoaded && <GeneratorHost open={openCategory} hasImage={hasImage} onGenerate={onGenerate} />}

      <Sep />
      <RailButton icon={DraftingCompass} label={t("Ukur jarak (seret di bed)")} shortcut="M" active={tool === "measure"} onClick={() => onTool("measure")} />
      <RailButton icon={Maximize} label={t("Muat bed ke layar")} shortcut="0" onClick={onFitView} />
      <RailButton icon={Crosshair} label={t("Tengah bed")} disabled={!hasSelection} onClick={onCenterSelected} />
      <RailButton icon={Copy} label={t("Duplikat")} shortcut="Ctrl+D" disabled={!hasSelection} onClick={onDuplicateSelected} />

      <Sep />
      <RailButton icon={Play} label={t("Simulasi jalur pena")} shortcut="Enter" active={simOpen} onClick={onToggleSim} />
    </nav>
  );
}
