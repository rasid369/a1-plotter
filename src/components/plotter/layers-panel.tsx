"use client";

import {
  Box,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  FileCode,
  Image as ImageIcon,
  Layers,
  Lock,
  LockOpen,
  Pencil,
  Ruler,
  Scissors,
  Shapes,
  Sparkles,
  Trash2,
  Type,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { ActionTooltip } from "@/components/ui/tooltip";
import { useT } from "@/lib/i18n";
import type { ObjectKind, Pen, PlotObject } from "@/lib/plotter/types";
import { cn } from "@/lib/utils";
import { InspectorCard } from "./inspector-card";

const KIND_ICONS: Record<ObjectKind, LucideIcon> = {
  svg: FileCode,
  stl: Box,
  text: Type,
  freehand: Pencil,
  shape: Shapes,
  trace: ImageIcon,
  calibration: Ruler,
  generator: Sparkles,
};

type Props = {
  objects: PlotObject[];
  pens?: Pen[];
  selectedIds: string[];
  onSelect: (ids: string[]) => void;
  onPatch: (id: string, patch: Partial<PlotObject>) => void;
  onRemove: (ids: string[]) => void;
  onReorder: (id: string, direction: "up" | "down") => void;
};

function LayerActionButton({
  label,
  onClick,
  children,
  active,
  danger,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  active?: boolean;
  danger?: boolean;
}) {
  return (
    <ActionTooltip content={label} side="top">
      <button
        type="button"
        aria-label={label}
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        className={cn(
          "flex size-6 items-center justify-center rounded-md text-[var(--editor-muted)] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]/70",
          danger
            ? "hover:bg-[var(--editor-danger)]/15 hover:text-[var(--editor-danger)]"
            : "hover:bg-white/[0.08] hover:text-[var(--editor-text)]",
          active && "text-[var(--editor-accent)]",
        )}
      >
        {children}
      </button>
    </ActionTooltip>
  );
}

export function LayersPanel({
  objects,
  pens = [],
  selectedIds,
  onSelect,
  onPatch,
  onRemove,
  onReorder,
}: Props) {
  const t = useT();
  const [editing, setEditing] = useState<string | null>(null);
  const rows = [...objects].reverse();
  const allSelected = objects.length > 0 && selectedIds.length === objects.length;

  return (
    <InspectorCard
      title={t("Layers")}
      icon={<Layers className="size-3.5" />}
      action={
        <div className="flex items-center gap-1.5">
          {objects.length > 1 && (
            <button
              type="button"
              onClick={() =>
                onSelect(allSelected ? [] : objects.map((o) => o.id))
              }
              className="rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--editor-muted)] transition-colors hover:bg-white/[0.1] hover:text-[var(--editor-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]/70"
            >
              {allSelected ? t("Clear") : t("Select all")}
            </button>
          )}
          <span className="rounded-md bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums text-[var(--editor-muted)] ring-1 ring-inset ring-white/[0.06]">
            {objects.length}
          </span>
        </div>
      }
      className="flex max-h-64 flex-col"
      bodyClassName="min-h-0 flex-1 divide-y-0"
    >
      <ul className="editor-scroll max-h-48 space-y-0.5 overflow-y-auto p-2">
        {rows.length === 0 && (
          <li className="px-2 py-3 text-center text-[12px] text-[var(--editor-muted)]">
            {t("No objects yet.")}
          </li>
        )}
        {rows.map((o) => {
          const Icon = KIND_ICONS[o.source.type];
          const isSel = selectedIds.includes(o.id);
          const isCut = o.role === "cut";
          const penColor =
            pens.find((p) => p.id === o.penId)?.color ?? pens[0]?.color;
          return (
            <li key={o.id}>
              <div
                role="button"
                tabIndex={0}
                aria-pressed={isSel}
                onClick={(e) => {
                  if (e.shiftKey) {
                    onSelect(
                      isSel
                        ? selectedIds.filter((id) => id !== o.id)
                        : [...selectedIds, o.id],
                    );
                  } else {
                    onSelect([o.id]);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onSelect([o.id]);
                }}
                className={cn(
                  "group flex cursor-pointer items-center gap-1.5 rounded-lg border border-transparent px-2 py-1.5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]/70",
                  isSel
                    ? "border-[var(--editor-accent)]/30 bg-[var(--editor-accent)]/[0.12] text-[var(--editor-text)]"
                    : "hover:bg-white/[0.04]",
                  !o.visible && "opacity-45",
                )}
              >
                {isCut ? (
                  <ActionTooltip content={t("Cut layer")} side="top">
                    <Scissors className="size-3.5 shrink-0 text-[#f97316]" />
                  </ActionTooltip>
                ) : (
                  <Icon
                    className={cn(
                      "size-3.5 shrink-0",
                      isSel ? "text-[var(--editor-accent)]" : "text-[var(--editor-muted)]",
                    )}
                  />
                )}
                {!isCut && penColor && pens.length > 1 && (
                  <span
                    className="size-2 shrink-0 rounded-full ring-1 ring-white/25"
                    style={{ background: penColor }}
                  />
                )}
                {editing === o.id ? (
                  <input
                    autoFocus
                    defaultValue={o.name}
                    className="h-6 min-w-0 flex-1 rounded bg-[#080c0f] px-1.5 text-[12.5px] outline-none ring-1 ring-[var(--editor-accent)]"
                    onClick={(e) => e.stopPropagation()}
                    onBlur={(e) => {
                      onPatch(o.id, { name: e.target.value.trim() || o.name });
                      setEditing(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                      if (e.key === "Escape") setEditing(null);
                      e.stopPropagation();
                    }}
                  />
                ) : (
                  <span
                    className="min-w-0 flex-1 truncate text-[12.5px]"
                    onDoubleClick={() => setEditing(o.id)}
                    title={t("Double-click to rename")}
                  >
                    {o.name}
                  </span>
                )}
                <div className="flex items-center opacity-75 transition-opacity group-hover:opacity-100">
                  <LayerActionButton
                    label={t("Bring forward")}
                    onClick={() => onReorder(o.id, "up")}
                  >
                    <ChevronUp className="size-3.5" />
                  </LayerActionButton>
                  <LayerActionButton
                    label={t("Send backward")}
                    onClick={() => onReorder(o.id, "down")}
                  >
                    <ChevronDown className="size-3.5" />
                  </LayerActionButton>
                  <LayerActionButton
                    label={o.locked ? t("Unlock") : t("Lock")}
                    active={o.locked}
                    onClick={() => onPatch(o.id, { locked: !o.locked })}
                  >
                    {o.locked ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}
                  </LayerActionButton>
                  <LayerActionButton
                    label={o.visible ? t("Hide") : t("Show")}
                    onClick={() => onPatch(o.id, { visible: !o.visible })}
                  >
                    {o.visible ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                  </LayerActionButton>
                  <LayerActionButton
                    label={t("Delete")}
                    danger
                    onClick={() => onRemove([o.id])}
                  >
                    <Trash2 className="size-3.5" />
                  </LayerActionButton>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </InspectorCard>
  );
}
