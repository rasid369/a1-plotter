"use client";

import { useEffect, useRef, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function Section({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-xl border border-[var(--editor-line)] bg-[var(--editor-panel-2)]/45 p-3 shadow-[0_1px_0_rgba(255,255,255,0.03)_inset]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--editor-text)]/80">
          <span className="h-3 w-0.5 rounded-full bg-[var(--editor-accent)]" aria-hidden />
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

const fieldClass =
  "h-8 w-full rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-bg)] px-2 text-sm text-[var(--editor-text)] outline-none transition-colors placeholder:text-[var(--editor-muted)] focus:border-[var(--editor-accent)] disabled:opacity-50";

export function HelpTip({ text }: { text: string }) {
  return (
    <span className="group relative inline-flex">
      <button
        type="button"
        title={text}
        aria-label={text}
        className="inline-flex size-4 shrink-0 items-center justify-center rounded-full border border-[var(--editor-line-strong)] text-[10px] font-semibold leading-none text-[var(--editor-muted)] hover:border-[var(--editor-muted)] hover:text-[var(--editor-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]"
      >
        ?
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1.5 hidden w-60 -translate-x-1/2 rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-panel)] px-2 py-1.5 text-[11px] leading-relaxed text-[var(--editor-text)] shadow-lg group-hover:block group-focus-within:block"
      >
        {text}
      </span>
    </span>
  );
}

export function FieldLabel({
  children,
  htmlFor,
  hint,
}: {
  children: React.ReactNode;
  htmlFor?: string;
  hint?: string;
}) {
  return (
    <div className="mb-1 flex items-center gap-1">
      <label htmlFor={htmlFor} className="block text-[11px] text-[var(--editor-muted)]">
        {children}
      </label>
      {hint ? <HelpTip text={hint} /> : null}
    </div>
  );
}

function fmt(n: number, digits: number): string {
  const r = Number(n.toFixed(digits));
  return String(r);
}

export function NumberField({
  id,
  label,
  value,
  onCommit,
  step = 0.1,
  digits = 2,
  min,
  max,
  suffix,
  disabled,
  hint,
}: {
  id: string;
  label: string;
  value: number;
  onCommit: (v: number) => void;
  step?: number;
  digits?: number;
  min?: number;
  max?: number;
  suffix?: string;
  disabled?: boolean;
  hint?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="min-w-0">
      <FieldLabel htmlFor={id} hint={hint}>
        {label}
      </FieldLabel>
      <div className="relative">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          step={step}
          min={min}
          max={max}
          disabled={disabled}
          className={cn(fieldClass, suffix && "pr-8")}
          value={draft ?? fmt(value, digits)}
          onChange={(e) => {
            setDraft(e.target.value);
            const v = Number(e.target.value);
            if (e.target.value !== "" && Number.isFinite(v)) {
              onCommit(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v)));
            }
          }}
          onBlur={() => setDraft(null)}
        />
        {suffix && (
          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-[var(--editor-muted)]">
            {suffix}
          </span>
        )}
      </div>
    </div>
  );
}

export function TextField({
  id,
  label,
  value,
  onChange,
  multiline,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  multiline?: boolean;
}) {
  return (
    <div className="min-w-0">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {multiline ? (
        <textarea
          id={id}
          rows={3}
          spellCheck={false}
          className={cn(fieldClass, "h-auto py-1.5")}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          id={id}
          type="text"
          spellCheck={false}
          className={fieldClass}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  );
}

export function RangeField({
  id,
  label,
  value,
  min,
  max,
  step,
  format,
  onCommit,
  onLive,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format?: (v: number) => string;
  onCommit: (v: number) => void;
  onLive?: (v: number) => void;
}) {
  const [draft, setDraft] = useState<number | null>(null);
  const shown = draft ?? value;
  const commit = () => {
    if (draft !== null) {
      onCommit(draft);
      setDraft(null);
    }
  };
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <span className="font-mono text-[11px] text-[var(--editor-text)]">
          {format ? format(shown) : shown}
        </span>
      </div>
      <input
        id={id}
        type="range"
        className="sim-range h-5 w-full"
        min={min}
        max={max}
        step={step}
        value={shown}
        onChange={(e) => {
          const v = Number(e.target.value);
          setDraft(v);
          onLive?.(v);
        }}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
    </div>
  );
}

export function SelectField({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <select
        id={id}
        className={fieldClass}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function ToggleRow({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="text-sm text-[var(--editor-text)]">
        {label}
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

export function SegButtons<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <div className="flex gap-1 rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-bg)] p-0.5">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className={cn(
              "h-7 flex-1 rounded-md text-xs text-[var(--editor-muted)] transition-colors hover:text-[var(--editor-text)]",
              value === o.value && "bg-[var(--editor-accent-dim)] text-[var(--editor-accent)]",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ActionButton({
  children,
  onClick,
  disabled,
  tone = "default",
  title,
  className,
  type = "button",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  tone?: "default" | "primary" | "danger";
  title?: string;
  className?: string;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn(
        "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors disabled:pointer-events-none disabled:opacity-40",
        tone === "default" &&
          "border-[var(--editor-line-strong)] bg-[var(--editor-panel-2)] text-[var(--editor-text)] hover:border-[var(--editor-muted)]",
        tone === "primary" &&
          "border-transparent bg-[var(--editor-accent)] text-[#04201c] hover:brightness-110",
        tone === "danger" &&
          "border-[var(--editor-line-strong)] bg-transparent text-[var(--editor-danger)] hover:border-[var(--editor-danger)]/60",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-sm space-y-3 rounded-2xl border border-[var(--editor-line-strong)] bg-[var(--editor-panel)] p-4 shadow-2xl"
      >
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="text-xs leading-relaxed text-[var(--editor-muted)]">{message}</p>
        <div className="flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="inline-flex h-8 items-center rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-panel-2)] px-3 text-xs font-medium hover:border-[var(--editor-muted)]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex h-8 items-center rounded-lg bg-[var(--editor-danger)] px-3 text-xs font-medium text-white hover:brightness-110"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function PenLiftWarning({ noPause }: { noPause?: boolean }) {
  const t = useT();
  return (
    <div
      role="alert"
      className="flex gap-2 rounded-lg border border-[var(--editor-travel)]/40 bg-[var(--editor-travel)]/10 p-2.5 text-xs leading-relaxed text-[var(--editor-travel)]"
    >
      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
      <p>
        <span className="font-semibold">{t("Lift the pen first.")}</span>{" "}
        {noPause
          ? t(
              "The printer does a 1-point bed calibration while homing, so the pen tip must not touch the bed.",
            )
          : t(
              "The printer does a 1-point bed calibration while homing, so the pen tip must not touch the bed. Mount the pen when the printer pauses.",
            )}
      </p>
    </div>
  );
}
