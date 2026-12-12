"use client";

import {
  Copy,
  Download,
  FilePlus2,
  FolderOpen,
  Pencil,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLang, useT } from "@/lib/i18n";
import {
  type ProjectMeta,
  duplicateProjectRecord,
  exportProjectText,
  importProjectText,
  listProjects,
  renameProjectRecord,
} from "@/lib/plotter/project-library";
import { ActionButton } from "./editor-ui";

type Props = {
  currentId: string | null;
  onClose: () => void;
  onOpen: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => Promise<void>;
  onDownload: (name: string, text: string) => void;
};

function formatDate(ts: number, lang: string): string {
  return new Date(ts).toLocaleString(lang === "en" ? "en-US" : "id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function LibraryDialog({
  currentId,
  onClose,
  onOpen,
  onNew,
  onDelete,
  onDownload,
}: Props) {
  const t = useT();
  const lang = useLang();
  const [items, setItems] = useState<ProjectMeta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      setItems(await listProjects());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setItems([]);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const run = async (fn: () => Promise<void>) => {
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("Pustaka proyek")}
        className="flex max-h-[85dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--editor-line-strong)] bg-[var(--editor-panel)] shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-[var(--editor-line)] px-4 py-3">
          <h2 className="text-sm font-semibold">{t("Pustaka proyek")}</h2>
          <span className="text-xs text-[var(--editor-muted)]">
            {t("Tersimpan di browser ini")}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <ActionButton onClick={() => fileRef.current?.click()}>
              <Upload className="size-3.5" /> {t("Impor")}
            </ActionButton>
            <ActionButton tone="primary" onClick={onNew}>
              <FilePlus2 className="size-3.5" /> {t("Proyek baru")}
            </ActionButton>
            <button
              type="button"
              aria-label={t("Tutup")}
              onClick={onClose}
              className="inline-flex size-8 items-center justify-center rounded-lg text-[var(--editor-muted)] hover:bg-[var(--editor-panel-2)] hover:text-[var(--editor-text)]"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            void run(async () => {
              const id = await importProjectText(await file.text());
              onOpen(id);
            });
          }}
        />
        {error && (
          <p className="border-b border-[var(--editor-line)] px-4 py-2 text-xs text-[var(--editor-danger)]">
            {t(error)}
          </p>
        )}
        <div className="editor-scroll min-h-0 flex-1 overflow-y-auto p-4">
          {items === null ? (
            <p className="text-sm text-[var(--editor-muted)]">{t("Memuat...")}</p>
          ) : items.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--editor-muted)]">
              {t(
                "Belum ada proyek tersimpan. Proyek yang sedang dikerjakan akan masuk ke sini otomatis.",
              )}
            </p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {items.map((p) => (
                <li
                  key={p.id}
                  className="flex flex-col overflow-hidden rounded-xl border border-[var(--editor-line)] bg-[var(--editor-panel-2)]"
                  data-testid="library-item"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={p.thumb}
                    alt=""
                    className="aspect-square w-full bg-[#10161a] object-contain"
                  />
                  <div className="flex flex-col gap-2 p-3">
                    {renaming?.id === p.id ? (
                      <form
                        className="flex gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const name = renaming.name.trim() || p.name;
                          setRenaming(null);
                          void run(() => renameProjectRecord(p.id, name));
                        }}
                      >
                        <input
                          autoFocus
                          aria-label={t("Nama proyek")}
                          value={renaming.name}
                          onChange={(e) =>
                            setRenaming({ id: p.id, name: e.target.value })
                          }
                          className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--editor-accent)] bg-[var(--editor-bg)] px-2 text-sm outline-none"
                        />
                        <ActionButton tone="primary" onClick={() => {}}>
                          {t("Simpan")}
                        </ActionButton>
                      </form>
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium">
                            {p.name}
                          </div>
                          <div className="text-[11px] text-[var(--editor-muted)]">
                            {t("{n} objek", { n: p.objectCount })} · {formatDate(p.updatedAt, lang)}
                          </div>
                        </div>
                        {p.id === currentId && (
                          <span className="shrink-0 rounded-full bg-[var(--editor-accent-dim)] px-2 py-0.5 text-[10px] font-medium text-[var(--editor-accent)]">
                            {t("Aktif")}
                          </span>
                        )}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      <ActionButton
                        onClick={() => onOpen(p.id)}
                        disabled={p.id === currentId}
                      >
                        <FolderOpen className="size-3.5" /> {t("Buka")}
                      </ActionButton>
                      <ActionButton
                        title={t("Ganti nama")}
                        onClick={() => setRenaming({ id: p.id, name: p.name })}
                      >
                        <Pencil className="size-3.5" />
                      </ActionButton>
                      <ActionButton
                        title={t("Duplikat")}
                        onClick={() =>
                          void run(
                            async () =>
                              void (await duplicateProjectRecord(p.id)),
                          )
                        }
                      >
                        <Copy className="size-3.5" />
                      </ActionButton>
                      <ActionButton
                        title={t("Ekspor .a1plot.json")}
                        onClick={() =>
                          void run(async () => {
                            const out = await exportProjectText(p.id);
                            if (out) onDownload(out.name, out.text);
                          })
                        }
                      >
                        <Download className="size-3.5" />
                      </ActionButton>
                      {confirmDelete === p.id ? (
                        <ActionButton
                          tone="danger"
                          onClick={() => {
                            setConfirmDelete(null);
                            void run(() => onDelete(p.id));
                          }}
                        >
                          {t("Ya, hapus")}
                        </ActionButton>
                      ) : (
                        <ActionButton
                          tone="danger"
                          title={t("Hapus")}
                          onClick={() => setConfirmDelete(p.id)}
                        >
                          <Trash2 className="size-3.5" />
                        </ActionButton>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
