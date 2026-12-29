"use client";

import {
  Box,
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
  Scissors,
  Shapes,
  Smartphone,
  Spline,
  Sparkles,
  Square,
  Star,
  Type,
  Upload,
  type LucideIcon,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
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
import { RAIL_FLYOUT_ATTR, RailFlyout } from "./rail-flyout";

const GeneratorHost = dynamic(() => import("./generator-flyout"), { ssr: false });

const CATEGORY_ICONS: Record<GeneratorCategoryId, LucideIcon> = {
  curves: Orbit,
  structure: LayoutGrid,
  sheets: CalendarDays,
  generative: Sparkles,
  threed: Box,
  cut: Scissors,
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
  onPhonePhoto: () => void;
  onArPreview: () => void;
  canArPreview: boolean;
  onCalibration: (pattern: CalibrationPattern) => void;
  onToggleSim: () => void;
  hasImage: boolean;
  onGenerate: (tool: GeneratorTool, values: ParamValues, opts: GenerateRunOptions) => Promise<void>;
  hasSelection: boolean;
  onFitView: () => void;
  onCenterSelected: () => void;
  onDuplicateSelected: () => void;
};

/** "AR" lettering inside viewfinder corners. */
function ArIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M2 7V4a2 2 0 0 1 2-2h3M17 2h3a2 2 0 0 1 2 2v3M22 17v3a2 2 0 0 1-2 2h-3M7 22H4a2 2 0 0 1-2-2v-3" />
      <path d="M5.5 16 8.25 8 11 16M6.4 13.4h3.7" />
      <path d="M14 16V8h2.3a2.3 2.3 0 0 1 0 4.6H14M16.2 12.6 18.6 16" />
    </svg>
  );
}

function RailButton({
  icon: Icon,
  label,
  shortcut,
  active,
  onClick,
  badge,
  disabled,
}: {
  icon: LucideIcon | typeof ArIcon;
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
        "relative flex size-9 shrink-0 items-center justify-center md:size-10 rounded-lg border border-transparent text-[var(--editor-muted)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--editor-text)] disabled:pointer-events-none disabled:opacity-35",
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
    <div className="mx-1 h-6 w-px shrink-0 bg-[var(--editor-line)] md:mx-0 md:my-0.5 md:h-px md:w-8" />
  );
}

function Popover({
  open,
  getAnchor,
  children,
}: {
  open: boolean;
  getAnchor: () => HTMLElement | null;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <RailFlyout getAnchor={getAnchor} className="w-60 p-1.5">
      {children}
    </RailFlyout>
  );
}
export function ToolRail({
  tool,
  shapeKind,
  simOpen,
  onTool,
  onShapeKind,
  onImport,
  onPhonePhoto,
  onArPreview,
  canArPreview,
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
  const shapeRef = useRef<HTMLDivElement>(null);
  const calibRef = useRef<HTMLDivElement>(null);
  const categoryRefs = useRef<Partial<Record<GeneratorCategoryId, HTMLElement | null>>>({});
  const ShapeIcon = SHAPE_ICONS[shapeKind];
  const openCategory = GENERATOR_CATEGORY_META.find((c) => c.id === menu)?.id ?? null;
  const getShapeAnchor = useCallback(() => shapeRef.current, []);
  const getCalibAnchor = useCallback(() => calibRef.current, []);
  const getCategoryAnchor = useCallback(
    (id: GeneratorCategoryId) => categoryRefs.current[id] ?? null,
    [],
  );

  const menuOpen = menu !== null;
  useEffect(() => {
    if (!menuOpen) return;
    // Flyouts render in a portal, so they count as "inside" via their data attribute.
    const handler = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (navRef.current?.contains(target) || target?.closest(`[${RAIL_FLYOUT_ATTR}]`)) return;
      setMenu(null);
    };
    window.addEventListener("pointerdown", handler);
    return () => window.removeEventListener("pointerdown", handler);
  }, [menuOpen]);

  return (
    <nav
      ref={navRef}
      aria-label={t("Tools")}
      className="editor-scroll flex w-full shrink-0 flex-row items-center gap-1 overflow-x-auto overflow-y-hidden border-t border-[var(--editor-line)] bg-[var(--editor-panel)] p-1.5 before:flex-1 after:flex-1 md:w-14 md:flex-col md:overflow-x-hidden md:overflow-y-auto md:border-r md:border-t-0 md:p-2 md:before:hidden md:after:hidden"
    >
      <RailButton icon={MousePointer2} label={t("Select")} shortcut="V" active={tool === "select"} onClick={() => onTool("select")} />
      <RailButton icon={Hand} label={t("Pan canvas")} shortcut="H" active={tool === "pan"} onClick={() => onTool("pan")} />
      <Sep />
      <RailButton icon={Type} label={t("Text (click on bed)")} shortcut="T" active={tool === "text"} onClick={() => onTool("text")} />
      <RailButton icon={Pencil} label={t("Freehand draw")} shortcut="P" active={tool === "freehand"} onClick={() => onTool("freehand")} />
      <RailButton icon={Route} label={t("Polyline (click points, Enter to finish)")} shortcut="L" active={tool === "polyline"} onClick={() => onTool("polyline")} />

      <div ref={shapeRef} className="shrink-0">
        <RailButton
          icon={Shapes}
          badge={ShapeIcon}
          label={t("Shape: {name}", { name: t(SHAPE_LABELS[shapeKind]) })}
          shortcut="S"
          active={tool === "shape"}
          onClick={() => {
            onTool("shape");
            setMenu(menu === "shape" ? null : "shape");
          }}
        />
        <Popover open={menu === "shape"} getAnchor={getShapeAnchor}>
          <p className="px-2 pb-1 pt-1.5 text-[11px] uppercase tracking-wider text-[var(--editor-muted)]">
            {t("Basic shapes")}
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
            {t("Drag on the bed to draw. Hold Shift for a perfect square/circle.")}
          </p>
        </Popover>
      </div>

      <Sep />
      <RailButton icon={Upload} label={t("Import SVG, DXF, STL or image")} shortcut="Ctrl+I" onClick={onImport} />
      <RailButton icon={Smartphone} label={t("Photo from phone")} onClick={onPhonePhoto} />
      <RailButton icon={ArIcon} label={t("AR preview")} disabled={!canArPreview} onClick={onArPreview} />

      <div ref={calibRef} className="shrink-0">
        <RailButton
          icon={Ruler}
          label={t("Calibration patterns")}
          active={menu === "calib"}
          onClick={() => setMenu(menu === "calib" ? null : "calib")}
        />
        <Popover open={menu === "calib"} getAnchor={getCalibAnchor}>
          <p className="px-2 pb-1 pt-1.5 text-[11px] uppercase tracking-wider text-[var(--editor-muted)]">
            {t("Calibration patterns")}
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
        <div
          key={c.id}
          ref={(el) => {
            categoryRefs.current[c.id] = el;
          }}
          className="shrink-0"
        >
          <RailButton
            icon={CATEGORY_ICONS[c.id]}
            label={t(c.label)}
            active={menu === c.id}
            onClick={() => {
              setGenLoaded(true);
              setMenu(menu === c.id ? null : c.id);
            }}
          />
        </div>
      ))}
      {genLoaded && (
        <GeneratorHost
          open={openCategory}
          getAnchor={getCategoryAnchor}
          hasImage={hasImage}
          onGenerate={onGenerate}
        />
      )}

      <Sep />
      <RailButton icon={DraftingCompass} label={t("Measure distance (drag on the bed)")} shortcut="M" active={tool === "measure"} onClick={() => onTool("measure")} />
      <RailButton icon={Maximize} label={t("Fit bed to screen")} shortcut="0" onClick={onFitView} />
      <RailButton icon={Crosshair} label={t("Center on bed")} disabled={!hasSelection} onClick={onCenterSelected} />
      <RailButton icon={Copy} label={t("Duplicate")} shortcut="Ctrl+D" disabled={!hasSelection} onClick={onDuplicateSelected} />

      <Sep />
      <RailButton icon={Play} label={t("Simulate pen path")} shortcut="Enter" active={simOpen} onClick={onToggleSim} />
    </nav>
  );
}
