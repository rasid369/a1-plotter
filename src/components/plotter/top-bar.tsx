"use client";

import {
  Download,
  Eraser,
  FileArchive,
  FolderOpen,
  Languages,
  Library,
  Printer,
  PanelRight,
  PenLine,
  Redo2,
  RotateCcw,
  Save,
  Undo2,
} from "lucide-react";
import { LOCALES, setLang, useLang, useT } from "@/lib/i18n";
import { GITHUB_URL } from "@/lib/links";
import { cn } from "@/lib/utils";
import { GithubIcon, KofiIcon } from "./brand-icons";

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
        "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg px-1.5 text-xs font-medium text-[var(--editor-muted)] transition-colors hover:bg-[var(--editor-panel-2)] hover:text-[var(--editor-text)] disabled:pointer-events-none disabled:opacity-35 sm:px-2",
        primary &&
          "bg-[var(--editor-accent)] px-2 text-[#04201c] hover:bg-[var(--editor-accent)] hover:text-[#04201c] hover:brightness-110 sm:px-3",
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
    <header className="flex h-12 shrink-0 items-center gap-1 border-b border-[var(--editor-line)] bg-[var(--editor-panel)] px-2 sm:gap-2 md:px-3">
      <div className="flex shrink-0 items-center gap-2 pr-0.5 sm:pr-1">
        <span className="flex size-7 items-center justify-center rounded-lg bg-[var(--editor-accent-dim)] text-[var(--editor-accent)]">
          <PenLine className="size-4" />
        </span>
        <span className="hidden text-sm font-semibold tracking-tight lg:inline">
          A1 Plotter
        </span>
      </div>
      <input
        aria-label={t("Project name")}
        value={name}
        onChange={(e) => onRename(e.target.value)}
        className="hidden h-8 min-w-0 max-w-56 flex-1 rounded-lg border border-transparent bg-transparent px-2 text-sm outline-none hover:border-[var(--editor-line-strong)] focus:border-[var(--editor-accent)] sm:block"
      />
      <div className="flex shrink-0 items-center">
        <Btn label={t("Undo (Ctrl+Z)")} onClick={onUndo} disabled={!canUndo}>
          <Undo2 className="size-4" />
        </Btn>
        <Btn label={t("Redo (Ctrl+Shift+Z)")} onClick={onRedo} disabled={!canRedo}>
          <Redo2 className="size-4" />
        </Btn>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1">
        <label
          title={t("Language")}
          className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[var(--editor-line-strong)] pl-1.5 text-[var(--editor-muted)] transition-colors focus-within:border-[var(--editor-accent)] focus-within:text-[var(--editor-text)] hover:bg-[var(--editor-panel-2)] hover:text-[var(--editor-text)] sm:mr-1 sm:pl-2"
        >
          <Languages className="size-3.5 shrink-0 sm:size-4" aria-hidden />
          <select
            aria-label={t("Language")}
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            className="h-full max-w-[5rem] cursor-pointer appearance-none truncate bg-transparent py-0 pl-0.5 pr-1.5 text-xs font-medium text-inherit outline-none sm:max-w-none sm:pl-1 sm:pr-2"
          >
            {LOCALES.map((l) => (
              <option key={l.code} value={l.code} lang={l.code} className="bg-[var(--editor-panel)] text-[var(--editor-text)]">
                {l.name}
              </option>
            ))}
          </select>
        </label>
        <Btn
          label={t("Reset settings to default")}
          onClick={onResetSettings}
          className="hidden sm:inline-flex"
        >
          <RotateCcw className="size-4" />
        </Btn>
        <Btn
          label={t("Clear project")}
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
          className="hidden h-8 shrink-0 items-center justify-center rounded-lg px-2 text-[var(--editor-muted)] transition-colors hover:bg-[var(--editor-panel-2)] hover:text-[var(--editor-text)] sm:inline-flex"
        >
          <GithubIcon className="size-4" />
        </a>
        <a
          href="https://ko-fi.com/r45id"
          target="_blank"
          rel="noopener noreferrer"
          title={t("Support on Ko-fi")}
          aria-label={t("Support on Ko-fi")}
          className="hidden h-8 shrink-0 items-center justify-center rounded-lg px-2 text-[var(--editor-muted)] transition-colors hover:bg-[var(--editor-panel-2)] hover:text-[#FF5E5B] sm:inline-flex"
        >
          <KofiIcon className="size-4" />
        </a>
        <Btn label={t("Project library")} onClick={onOpenLibrary}>
          <Library className="size-4" />
          <span className="hidden xl:inline">{t("Library")}</span>
        </Btn>
        <Btn
          label={t("Open project (.json)")}
          onClick={onOpenProject}
          className="hidden sm:inline-flex"
        >
          <FolderOpen className="size-4" />
          <span className="hidden xl:inline">{t("Open")}</span>
        </Btn>
        <Btn
          label={t("Save project (.json)")}
          onClick={onSaveProject}
          className="hidden sm:inline-flex"
        >
          <Save className="size-4" />
          <span className="hidden xl:inline">{t("Save")}</span>
        </Btn>
        <Btn
          label={t("Show / hide panel")}
          onClick={onTogglePanel}
          className={cn(
            "lg:hidden",
            panelOpen && "text-[var(--editor-accent)]",
          )}
        >
          <PanelRight className="size-4" />
        </Btn>
        <Btn
          label={t("Download G-code")}
          onClick={onDownloadGcode}
          disabled={!canExport}
        >
          <Download className="size-4" />
          <span className="hidden md:inline">G-code</span>
        </Btn>
        {lanPrintEnabled && (
          <Btn label={t("Direct print (LAN)")} onClick={onLanPrint}>
            <Printer className="size-4" />
            <span className="hidden md:inline">LAN</span>
          </Btn>
        )}
        <Btn
          label={t("Download .gcode.3mf for Bambu Studio")}
          onClick={onDownload3mf}
          disabled={!canExport || exporting3mf}
          primary
        >
          <FileArchive className="size-4" />
          <span className="hidden md:inline">
            {exporting3mf ? t("Building...") : ".gcode.3mf"}
          </span>
        </Btn>
      </div>
    </header>
  );
}
