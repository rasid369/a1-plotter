"use client";

import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Lock,
  LockOpen,
  Pencil,
  Ruler,
  Shapes,
  Trash2,
  Type,
  FileCode,
  Box,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { useT } from "@/lib/i18n";
import type { ObjectKind, PlotObject } from "@/lib/plotter/types";
import { cn } from "@/lib/utils";

const KIND_ICONS: Record<ObjectKind, LucideIcon> = {
  svg: FileCode,
  stl: Box,
  text: Type,
  freehand: Pencil,
  shape: Shapes,
  trace: ImageIcon,
  calibration: Ruler,
};

type Props = {
  objects: PlotObject[];
  selectedIds: string[];
  onSelect: (ids: string[]) => void;
  onPatch: (id: string, patch: Partial<PlotObject>) => void;
  onRemove: (ids: string[]) => void;
  onReorder: (id: string, direction: "up" | "down") => void;
};

function IconButton({
  label,
  onClick,
  children,
  active,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        "flex size-6 items-center justify-center rounded text-[var(--editor-muted)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--editor-text)]",
        active && "text-[var(--editor-accent)]",
      )}
    >
      {children}
    </button>
  );
}

export function LayersPanel({ objects, selectedIds, onSelect, onPatch, onRemove, onReorder }: Props) {
  const t = useT();
  const [editing, setEditing] = useState<string | null>(null);
  const rows = [...objects].reverse();

  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex items-center justify-between px-3 pb-1 pt-3">
        <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--editor-text)]/80">
          <span className="h-3 w-0.5 rounded-full bg-[var(--editor-accent)]" aria-hidden />
          {t("Lapisan")}
        </h2>
        <span className="font-mono text-[11px] text-[var(--editor-muted)]">{objects.length}</span>
      </div>
      <ul className="editor-scroll min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-2">
        {rows.length === 0 && (
          <li className="px-2 py-3 text-xs leading-relaxed text-[var(--editor-muted)]">
            {t("Belum ada objek.")}
          </li>
        )}
        {rows.map((o) => {
          const Icon = KIND_ICONS[o.source.type];
          const isSel = selectedIds.includes(o.id);
          return (
            <li key={o.id}>
              <div
                role="button"
                tabIndex={0}
                aria-pressed={isSel}
                onClick={(e) => {
                  if (e.shiftKey) {
                    onSelect(isSel ? selectedIds.filter((id) => id !== o.id) : [...selectedIds, o.id]);
                  } else {
                    onSelect([o.id]);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onSelect([o.id]);
                }}
                className={cn(
                  "group flex cursor-pointer items-center gap-1.5 rounded-lg border border-transparent px-2 py-1.5 hover:bg-[var(--editor-panel-2)]",
                  isSel && "border-[var(--editor-accent)]/30 bg-[var(--editor-accent-dim)]",
                  !o.visible && "opacity-50",
                )}
              >
                <Icon className="size-4 shrink-0 text-[var(--editor-muted)]" />
                {editing === o.id ? (
                  <input
                    autoFocus
                    defaultValue={o.name}
                    className="min-w-0 flex-1 rounded bg-[var(--editor-bg)] px-1 text-sm outline-none ring-1 ring-[var(--editor-accent)]"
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
                    className="min-w-0 flex-1 truncate text-sm"
                    onDoubleClick={() => setEditing(o.id)}
                    title={t("Klik dua kali untuk mengganti nama")}
                  >
                    {o.name}
                  </span>
                )}
                <div className="flex items-center opacity-70 group-hover:opacity-100">
                  <IconButton label={t("Naikkan urutan")} onClick={() => onReorder(o.id, "up")}>
                    <ChevronUp className="size-3.5" />
                  </IconButton>
                  <IconButton label={t("Turunkan urutan")} onClick={() => onReorder(o.id, "down")}>
                    <ChevronDown className="size-3.5" />
                  </IconButton>
                  <IconButton
                    label={o.locked ? t("Buka kunci") : t("Kunci")}
                    active={o.locked}
                    onClick={() => onPatch(o.id, { locked: !o.locked })}
                  >
                    {o.locked ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}
                  </IconButton>
                  <IconButton
                    label={o.visible ? t("Sembunyikan") : t("Tampilkan")}
                    onClick={() => onPatch(o.id, { visible: !o.visible })}
                  >
                    {o.visible ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                  </IconButton>
                  <IconButton label={t("Hapus")} onClick={() => onRemove([o.id])}>
                    <Trash2 className="size-3.5" />
                  </IconButton>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
