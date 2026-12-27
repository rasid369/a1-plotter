"use client";

import {
  Copy,
  Download,
  FilePlus2,
  FolderOpen,
  Pencil,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLang, useT } from "@/lib/i18n";
import {
  type ProjectMeta,
  duplicateProjectRecord,
  exportProjectText,
  importProjectText,
  listProjects,
  makeThumbnail,
  renameProjectRecord,
} from "@/lib/plotter/project-library";
import { buildTemplateDocument, TEMPLATES } from "@/lib/plotter/templates";
import type { PlotterMachineSettings } from "@/lib/plotter/types";
import { ActionButton } from "./editor-ui";

type SortBy = "updated" | "name" | "objects";

type Props = {
  currentId: string | null;
  machine: PlotterMachineSettings;
  onTemplate: (id: string) => void;
  onClose: () => void;
  onOpen: (id: string) => void;
  onNew: () => void;
  onRenameCurrent?: (name: string) => void;
  onDelete: (id: string) => Promise<void>;
  onDownload: (name: string, text: string) => void;
};

function formatDate(ts: number, lang: string): string {
  return new Date(ts).toLocaleString(lang === "en" ? "en-US" : lang, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function LibraryDialog({
  currentId,
  machine,
  onTemplate,
  onClose,
  onOpen,
  onNew,
  onRenameCurrent,
  onDelete,
  onDownload,
}: Props) {
  const t = useT();
  const lang = useLang();
  const [items, setItems] = useState<ProjectMeta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("updated");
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

  const templateThumbs = useMemo(
    () =>
      TEMPLATES.map((tpl) => ({
        tpl,
        thumb: makeThumbnail(buildTemplateDocument(tpl, machine), machine),
      })),
    [machine],
  );

  const visibleItems = useMemo(() => {
    if (!items) return null;
    const needle = query.trim().toLowerCase();
    const filtered = needle
      ? items.filter((p) => p.name.toLowerCase().includes(needle))
      : items;
    const sorted = [...filtered];
    if (sortBy === "name") {
      sorted.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === "objects") {
      sorted.sort((a, b) => b.objectCount - a.objectCount || b.updatedAt - a.updatedAt);
    } else {
      sorted.sort((a, b) => b.updatedAt - a.updatedAt);
    }
    return sorted;
  }, [items, query, sortBy]);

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("Project library")}
        className="flex max-h-[88dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--editor-line-strong)] bg-[var(--editor-panel)] shadow-2xl"
      >
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--editor-line)] px-4 py-3">
          <h2 className="text-sm font-semibold">{t("Project library")}</h2>
          <span className="text-xs text-[var(--editor-muted)]">
            {t("Saved in this browser")}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <ActionButton onClick={() => fileRef.current?.click()}>
              <Upload className="size-3.5" /> {t("Import")}
            </ActionButton>
            <ActionButton tone="primary" onClick={onNew}>
              <FilePlus2 className="size-3.5" /> {t("New project")}
            </ActionButton>
            <button
              type="button"
              aria-label={t("Close")}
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
          <section aria-labelledby="template-heading" className="mb-5">
            <h3
              id="template-heading"
              className="text-[11px] font-semibold uppercase tracking-wider text-[var(--editor-muted)]"
            >
              {t("Start from a template")}
            </h3>
            <p className="mt-1 text-xs text-[var(--editor-muted)]">
              {t("Opens as a new project. Your current project stays in the library.")}
            </p>
            <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {templateThumbs.map(({ tpl, thumb }) => (
                <li key={tpl.id}>
                  <button
                    type="button"
                    onClick={() => onTemplate(tpl.id)}
                    title={t(tpl.description)}
                    aria-label={`${t("Use template")}: ${t(tpl.name)}`}
                    data-testid="template-card"
                    className="group flex w-full flex-col overflow-hidden rounded-xl border border-[var(--editor-line)] bg-[var(--editor-panel-2)] text-left transition-colors hover:border-[var(--editor-accent)] focus-visible:border-[var(--editor-accent)] focus-visible:outline-none"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={thumb}
                      alt=""
                      className="aspect-square w-full bg-[#0e1419] object-contain"
                    />
                    <span className="truncate px-2.5 py-2 text-xs font-medium group-hover:text-[var(--editor-accent)]">
                      {t(tpl.name)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--editor-muted)]">
              {t("Project gallery")}
              {items && items.length > 0 && (
                <span className="ml-1.5 font-mono text-[10.5px] font-normal normal-case tabular-nums text-[var(--editor-muted)]">
                  ({visibleItems?.length ?? 0}/{items.length})
                </span>
              )}
            </h3>
            {items && items.length > 0 && (
              <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
                <div className="relative flex min-w-0 flex-1 items-center sm:flex-initial">
                  <Search className="pointer-events-none absolute left-2.5 size-3.5 text-[var(--editor-muted)]" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t("Search projects...")}
                    aria-label={t("Search projects...")}
                    className="h-8 w-full rounded-lg border border-[var(--editor-line)] bg-[#0a0f13] pl-8 pr-2.5 text-xs text-[var(--editor-text)] placeholder:text-[var(--editor-muted)]/60 focus:border-[var(--editor-accent)] focus:outline-none sm:w-52"
                  />
                </div>
                <select
                  aria-label={t("Sort projects")}
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortBy)}
                  className="h-8 shrink-0 rounded-lg border border-[var(--editor-line)] bg-[#0a0f13] px-2.5 text-xs text-[var(--editor-text)] focus:border-[var(--editor-accent)] focus:outline-none"
                >
                  <option value="updated">{t("Newest first")}</option>
                  <option value="name">{t("Name (A-Z)")}</option>
                  <option value="objects">{t("Most objects")}</option>
                </select>
              </div>
            )}
          </div>

          {visibleItems === null ? (
            <p className="text-sm text-[var(--editor-muted)]">{t("Loading...")}</p>
          ) : items && items.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--editor-muted)]">
              {t(
                "No saved projects yet. The project you are working on is added here automatically.",
              )}
            </p>
          ) : visibleItems.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--editor-muted)]">
              {t("No projects match your search.")}
            </p>
          ) : (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
              {visibleItems.map((p) => {
                const isActive = p.id === currentId;
                return (
                  <li
                    key={p.id}
                    className={`group/card flex flex-col overflow-hidden rounded-xl border bg-[var(--editor-panel-2)] transition-colors ${
                      isActive
                        ? "border-[var(--editor-accent)]/60 ring-1 ring-[var(--editor-accent)]/30"
                        : "border-[var(--editor-line)] hover:border-[var(--editor-line-strong)]"
                    }`}
                    data-testid="library-item"
                  >
                    <button
                      type="button"
                      disabled={isActive}
                      onClick={() => onOpen(p.id)}
                      aria-label={`${t("Open")}: ${p.name}`}
                      className="relative block w-full overflow-hidden bg-[#0e1419] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--editor-accent)] disabled:cursor-default"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={p.thumb}
                        alt=""
                        className="aspect-square w-full object-contain transition-transform duration-200 group-hover/card:scale-[1.02]"
                      />
                      {!isActive && (
                        <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-all duration-150 group-hover/card:bg-black/35 group-hover/card:opacity-100">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0a0f13]/90 px-3 py-1 text-xs font-medium text-[var(--editor-text)] shadow-lg">
                            <FolderOpen className="size-3.5 text-[var(--editor-accent)]" />
                            {t("Open")}
                          </span>
                        </span>
                      )}
                      {(p.paperLabel || (p.penColors && p.penColors.length > 0)) && (
                        <div className="pointer-events-none absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1.5">
                          {p.paperLabel ? (
                            <span className="rounded bg-[#0a0f13]/85 px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--editor-text)] ring-1 ring-white/10">
                              {p.paperLabel}
                            </span>
                          ) : (
                            <span />
                          )}
                          {p.penColors && p.penColors.length > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#0a0f13]/85 px-1.5 py-1 ring-1 ring-white/10">
                              {p.penColors.map((c, idx) => (
                                <span
                                  key={`${c}-${idx}`}
                                  className="size-2 rounded-full border border-white/25"
                                  style={{ backgroundColor: c }}
                                />
                              ))}
                            </span>
                          )}
                        </div>
                      )}
                    </button>

                    <div className="flex flex-1 flex-col gap-2 p-3">
                      {renaming?.id === p.id ? (
                        <form
                          className="flex gap-1.5"
                          onSubmit={(e) => {
                            e.preventDefault();
                            const name = renaming.name.trim() || p.name;
                            setRenaming(null);
                            void run(async () => {
                              await renameProjectRecord(p.id, name);
                              if (p.id === currentId) onRenameCurrent?.(name);
                            });
                          }}
                        >
                          <input
                            autoFocus
                            aria-label={t("Project name")}
                            value={renaming.name}
                            onChange={(e) =>
                              setRenaming({ id: p.id, name: e.target.value })
                            }
                            className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--editor-accent)] bg-[var(--editor-bg)] px-2 text-sm outline-none"
                          />
                          <ActionButton type="submit" tone="primary">
                            {t("Save")}
                          </ActionButton>
                        </form>
                      ) : (
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-sm font-medium">
                              {p.name}
                            </div>
                            <div className="text-[11px] text-[var(--editor-muted)]">
                              {t("{n} objects", { n: p.objectCount })} ·{" "}
                              {formatDate(p.updatedAt, lang)}
                            </div>
                          </div>
                          {isActive && (
                            <span className="shrink-0 rounded-full bg-[var(--editor-accent-dim)] px-2 py-0.5 text-[10px] font-medium text-[var(--editor-accent)]">
                              {t("Active")}
                            </span>
                          )}
                        </div>
                      )}
                      <div className="mt-auto flex flex-wrap gap-1">
                        <ActionButton
                          onClick={() => onOpen(p.id)}
                          disabled={isActive}
                        >
                          <FolderOpen className="size-3.5" /> {t("Open")}
                        </ActionButton>
                        <ActionButton
                          title={t("Rename")}
                          onClick={() => setRenaming({ id: p.id, name: p.name })}
                        >
                          <Pencil className="size-3.5" />
                        </ActionButton>
                        <ActionButton
                          title={t("Duplicate")}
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
                          title={t("Export .a1plot.json")}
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
                            {t("Yes, delete")}
                          </ActionButton>
                        ) : (
                          <ActionButton
                            tone="danger"
                            title={t("Delete")}
                            onClick={() => setConfirmDelete(p.id)}
                          >
                            <Trash2 className="size-3.5" />
                          </ActionButton>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
