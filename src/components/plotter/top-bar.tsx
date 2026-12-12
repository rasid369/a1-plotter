"use client";

import {
  Download,
  Eraser,
  FileArchive,
  FolderOpen,
  Library,
  Printer,
  PanelRight,
  PenLine,
  Redo2,
  RotateCcw,
  Save,
  Undo2,
} from "lucide-react";
import { setLang, useLang, useT } from "@/lib/i18n";
import { GITHUB_URL } from "@/lib/links";
import { cn } from "@/lib/utils";
import { GithubIcon } from "./brand-icons";

type Props = {
  name: string;
  onRename: (name: string) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  canExport: boolean;
  exporting3mf: boolean;
  onDownloadGcode: () => void;
  onDownload3mf: () => void;
  lanPrintEnabled: boolean;
  onLanPrint: () => void;
  onSaveProject: () => void;
  onOpenProject: () => void;
  onOpenLibrary: () => void;
  onResetSettings: () => void;
  onResetProject: () => void;
  panelOpen: boolean;
  onTogglePanel: () => void;
};

function Btn({
  label,
  onClick,
  disabled,
  children,
  primary,
  className,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  primary?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium text-[var(--editor-muted)] transition-colors hover:bg-[var(--editor-panel-2)] hover:text-[var(--editor-text)] disabled:pointer-events-none disabled:opacity-35",
        primary &&
          "bg-[var(--editor-accent)] px-3 text-[#04201c] hover:bg-[var(--editor-accent)] hover:text-[#04201c] hover:brightness-110",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function TopBar({
  name,
  onRename,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  canExport,
  exporting3mf,
  onDownloadGcode,
  onDownload3mf,
  lanPrintEnabled,
  onLanPrint,
  onSaveProject,
  onOpenProject,
  onOpenLibrary,
  onResetSettings,
  onResetProject,
  panelOpen,
  onTogglePanel,
}: Props) {
  const t = useT();
  const lang = useLang();
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-[var(--editor-line)] bg-[var(--editor-panel)] px-2 md:px-3">
      <div className="flex items-center gap-2 pr-1">
        <span className="flex size-7 items-center justify-center rounded-lg bg-[var(--editor-accent-dim)] text-[var(--editor-accent)]">
          <PenLine className="size-4" />
        </span>
        <span className="hidden text-sm font-semibold tracking-tight lg:inline">
          A1 Plotter
        </span>
      </div>
      <input
        aria-label={t("Nama proyek")}
        value={name}
        onChange={(e) => onRename(e.target.value)}
        className="h-8 min-w-0 max-w-56 flex-1 rounded-lg border border-transparent bg-transparent px-2 text-sm outline-none hover:border-[var(--editor-line-strong)] focus:border-[var(--editor-accent)]"
      />
      <div className="flex items-center">
        <Btn label={t("Urungkan (Ctrl+Z)")} onClick={onUndo} disabled={!canUndo}>
          <Undo2 className="size-4" />
        </Btn>
        <Btn label={t("Ulangi (Ctrl+Shift+Z)")} onClick={onRedo} disabled={!canRedo}>
          <Redo2 className="size-4" />
        </Btn>
      </div>
      <div className="ml-auto flex items-center gap-1">
        <div
          role="group"
          aria-label={t("Bahasa")}
          className="mr-1 inline-flex h-8 items-center rounded-lg border border-[var(--editor-line-strong)] p-0.5 text-[11px] font-semibold"
        >
          {(["id", "en"] as const).map((code) => (
            <button
              key={code}
              type="button"
              lang={code}
              aria-pressed={lang === code}
              title={code === "id" ? "Bahasa Indonesia" : "English"}
              onClick={() => setLang(code)}
              className={cn(
                "h-6 rounded-md px-2 transition-colors",
                lang === code
                  ? "bg-[var(--editor-accent)] text-[#04201c]"
                  : "text-[var(--editor-muted)] hover:text-[var(--editor-text)]",
              )}
            >
              {code.toUpperCase()}
            </button>
          ))}
        </div>
        <Btn
          label={t("Reset pengaturan ke default")}
          onClick={onResetSettings}
          className="hidden sm:inline-flex"
        >
          <RotateCcw className="size-4" />
        </Btn>
        <Btn
          label={t("Kosongkan proyek")}
          onClick={onResetProject}
          className="hidden sm:inline-flex"
        >
          <Eraser className="size-4" />
        </Btn>
        <a
          href={GITHUB_URL}
          target="_blank"
          rel="noopener noreferrer"
          title="GitHub"
          aria-label="GitHub"
          className="inline-flex h-8 items-center justify-center rounded-lg px-2 text-[var(--editor-muted)] transition-colors hover:bg-[var(--editor-panel-2)] hover:text-[var(--editor-text)]"
        >
          <GithubIcon className="size-4" />
        </a>
        <Btn label={t("Pustaka proyek")} onClick={onOpenLibrary}>
          <Library className="size-4" />
          <span className="hidden xl:inline">{t("Pustaka")}</span>
        </Btn>
        <Btn
          label={t("Buka proyek (.json)")}
          onClick={onOpenProject}
          className="hidden sm:inline-flex"
        >
          <FolderOpen className="size-4" />
          <span className="hidden xl:inline">{t("Buka")}</span>
        </Btn>
        <Btn
          label={t("Simpan proyek (.json)")}
          onClick={onSaveProject}
          className="hidden sm:inline-flex"
        >
          <Save className="size-4" />
          <span className="hidden xl:inline">{t("Simpan")}</span>
        </Btn>
        <Btn
          label={t("Tampilkan / sembunyikan panel")}
          onClick={onTogglePanel}
          className={cn(
            "lg:hidden",
            panelOpen && "text-[var(--editor-accent)]",
          )}
        >
          <PanelRight className="size-4" />
        </Btn>
        <Btn
          label={t("Unduh G-code")}
          onClick={onDownloadGcode}
          disabled={!canExport}
        >
          <Download className="size-4" />
          <span className="hidden md:inline">G-code</span>
        </Btn>
        {lanPrintEnabled && (
          <Btn label={t("Print langsung (LAN)")} onClick={onLanPrint}>
            <Printer className="size-4" />
            <span className="hidden md:inline">LAN</span>
          </Btn>
        )}
        <Btn
          label={t("Unduh .gcode.3mf untuk Bambu Studio")}
          onClick={onDownload3mf}
          disabled={!canExport || exporting3mf}
          primary
        >
          <FileArchive className="size-4" />
          <span className="hidden md:inline">
            {exporting3mf ? t("Membuat...") : ".gcode.3mf"}
          </span>
        </Btn>
      </div>
    </header>
  );
}
