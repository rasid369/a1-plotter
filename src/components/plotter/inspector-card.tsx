"use client";

import { ChevronDown, TriangleAlert, CheckCircle2 } from "lucide-react";
import { useId, useRef, useState, type ComponentPropsWithRef, type ReactNode } from "react";
import { Switch } from "@/components/ui/switch";
import { InfoTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function clampValue(value: number, min?: number, max?: number): number {
  let next = value;
  if (min !== undefined && next < min) next = min;
  if (max !== undefined && next > max) next = max;
  return next;
}

function formatNumber(value: number, digits: number): string {
  return String(roundTo(value, digits));
}

function stepDigits(step: number, fallback: number): number {
  const text = String(step);
  const dot = text.indexOf(".");
  if (dot === -1) return fallback;
  return Math.max(fallback, text.length - dot - 1);
}

const wellClass =
  "w-full rounded-lg bg-[#080c0f] text-[var(--editor-text)] ring-1 ring-inset ring-white/[0.08] outline-none transition-[background-color,box-shadow] duration-150 placeholder:text-[var(--editor-muted)]/70 hover:ring-white/[0.16] focus:bg-[#06090c] focus:ring-[var(--editor-accent)]/75 focus:shadow-[0_0_0_3px_rgba(45,212,191,0.12)] disabled:pointer-events-none disabled:opacity-50";

export function InspectorCard({
  title,
  icon,
  meta,
  info,
  infoLabel,
  action,
  footer,
  children,
  className,
  bodyClassName,
  collapsible = false,
  defaultOpen = true,
}: {
  title: string;
  icon?: ReactNode;
  meta?: ReactNode;
  info?: ReactNode;
  infoLabel?: string;
  action?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
  className?: string;
  bodyClassName?: string;
  collapsible?: boolean;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  const expanded = collapsible ? open : true;
  const hasContent = Boolean(children || footer);

  return (
    <section
      className={cn(
        "shrink-0 overflow-hidden rounded-xl border border-white/[0.08] bg-[linear-gradient(180deg,rgba(24,33,38,0.92)_0%,rgba(16,22,26,0.96)_100%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_10px_24px_-14px_rgba(0,0,0,0.7)]",
        className,
      )}
    >
      <header
        className={cn(
          "relative flex items-center justify-between gap-2 bg-white/[0.02] px-3 py-2.5",
          collapsible &&
            "group/card-header cursor-pointer select-none transition-colors duration-150 hover:bg-white/[0.05]",
          expanded && hasContent && "border-b border-white/[0.06]",
        )}
      >
        {collapsible ? (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={expanded && hasContent ? bodyId : undefined}
            aria-label={title}
            onClick={() => setOpen((v) => !v)}
            className={cn(
              "absolute inset-0 z-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--editor-accent)]/70",
              expanded && hasContent ? "rounded-t-xl" : "rounded-xl",
            )}
          />
        ) : null}
        <div
          className={cn(
            "relative z-10 flex min-w-0 flex-1 items-center gap-2.5",
            collapsible && "pointer-events-none",
          )}
        >
          {icon ? (
            <span
              className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[var(--editor-accent)]/[0.12] text-[var(--editor-accent)] ring-1 ring-inset ring-[var(--editor-accent)]/[0.22]"
              aria-hidden="true"
            >
              {icon}
            </span>
          ) : null}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1">
              <h3 className="truncate text-[13px] font-semibold leading-tight tracking-[-0.01em] text-[var(--editor-text)]">
                {title}
              </h3>
              {info ? (
                <span className="pointer-events-auto inline-flex">
                  <InfoTooltip
                    content={info}
                    label={infoLabel ?? title}
                    side="bottom"
                    align="start"
                  />
                </span>
              ) : null}
            </div>
            {meta ? (
              <div className="mt-0.5 truncate font-mono text-[10.5px] leading-none tabular-nums text-[var(--editor-muted)]">
                {meta}
              </div>
            ) : null}
          </div>
        </div>
        <div
          className={cn(
            "relative z-10 flex shrink-0 items-center gap-1.5",
            collapsible && "pointer-events-none",
          )}
        >
          {action ? (
            <div className="pointer-events-auto flex items-center">{action}</div>
          ) : null}
          {collapsible ? (
            <span
              aria-hidden="true"
              className="flex size-6 items-center justify-center rounded-md text-[var(--editor-muted)] transition-colors duration-150 group-hover/card-header:bg-white/[0.06] group-hover/card-header:text-[var(--editor-text)]"
            >
              <ChevronDown
                className={cn(
                  "size-3.5 transition-transform duration-150",
                  expanded && "rotate-180",
                )}
              />
            </span>
          ) : null}
        </div>
      </header>
      {expanded && hasContent ? (
        <div id={bodyId} className="flex min-h-0 flex-1 flex-col">
          {children ? (
            <div className={cn("divide-y divide-white/[0.06]", bodyClassName)}>
              {children}
            </div>
          ) : null}
          {footer ? (
            <div className="border-t border-white/[0.06] bg-white/[0.015] px-3 py-2.5">
              {footer}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

export function InspectorGroup({
  title,
  hint,
  hintLabel,
  right,
  children,
  className,
}: {
  title?: string;
  hint?: ReactNode;
  hintLabel?: string;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-2.5 px-3 py-2.5", className)}>
      {title || right ? (
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1">
            {title ? (
              <span className="truncate text-[11px] font-medium tracking-[0.01em] text-[var(--editor-muted)]">
                {title}
              </span>
            ) : null}
            {hint ? (
              <InfoTooltip content={hint} label={hintLabel ?? title ?? "Info"} />
            ) : null}
          </div>
          {right}
        </div>
      ) : null}
      {children}
    </div>
  );
}

export function InspectorRow({
  htmlFor,
  label,
  hint,
  children,
  controlClassName,
}: {
  htmlFor?: string;
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  controlClassName?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 flex-1 items-center gap-1">
        <label
          htmlFor={htmlFor}
          className="text-[12px] leading-snug text-[var(--editor-text)]/85 select-none"
        >
          {label}
        </label>
        {hint ? <InfoTooltip content={hint} label={label} /> : null}
      </div>
      <div className={cn("w-[122px] shrink-0", controlClassName)}>{children}</div>
    </div>
  );
}

export function StudioFieldLabel({
  htmlFor,
  label,
  hint,
  right,
}: {
  htmlFor?: string;
  label: string;
  hint?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-1.5">
      <div className="flex min-w-0 items-center gap-1">
        <label
          htmlFor={htmlFor}
          className="truncate text-[11px] font-medium text-[var(--editor-muted)] select-none"
        >
          {label}
        </label>
        {hint ? <InfoTooltip content={hint} label={label} /> : null}
      </div>
      {right}
    </div>
  );
}

export type StudioNumberInputProps = {
  id: string;
  ariaLabel?: string;
  value: number;
  onCommit: (v: number) => void;
  step?: number;
  digits?: number;
  min?: number;
  max?: number;
  prefix?: ReactNode;
  suffix?: string;
  disabled?: boolean;
  scrubTitle?: string;
};

/** Compact tabular-nums input with horizontal drag-to-scrub on the leading prefix. */
export function StudioNumberInput({
  id,
  ariaLabel,
  value,
  onCommit,
  step = 0.1,
  digits = 2,
  min,
  max,
  prefix,
  suffix,
  disabled,
  scrubTitle,
}: StudioNumberInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const scrubRef = useRef<{
    pointerId: number;
    startX: number;
    startValue: number;
    moved: boolean;
  } | null>(null);

  const basePrecision = stepDigits(step, digits);
  const finePrecision = basePrecision + 1;

  const commitNumber = (raw: number, decimals = basePrecision) => {
    const next = roundTo(clampValue(raw, min, max), decimals);
    onCommit(next);
  };

  const handleScrubDown = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startValue: value,
      moved: false,
    };
    setScrubbing(true);
  };

  const handleScrubMove = (e: React.PointerEvent<HTMLSpanElement>) => {
    const state = scrubRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    const dx = e.clientX - state.startX;
    if (!state.moved && Math.abs(dx) < 3) return;
    state.moved = true;
    const multiplier = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
    const decimals = e.altKey ? finePrecision : basePrecision;
    const steps = Math.trunc(dx / 4);
    setDraft(null);
    commitNumber(state.startValue + steps * step * multiplier, decimals);
  };

  const handleScrubUp = (e: React.PointerEvent<HTMLSpanElement>) => {
    const state = scrubRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const wasClick = !state.moved;
    scrubRef.current = null;
    setScrubbing(false);
    if (wasClick) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  };

  return (
    <div
      className={cn(
        "group/field flex h-8 w-full items-center rounded-lg bg-[#080c0f] ring-1 ring-inset ring-white/[0.08] transition-[background-color,box-shadow] duration-150",
        !disabled && "hover:ring-white/[0.16]",
        "focus-within:bg-[#06090c] focus-within:ring-[var(--editor-accent)]/75 focus-within:shadow-[0_0_0_3px_rgba(45,212,191,0.12)]",
        scrubbing &&
          "bg-[#06090c] ring-[var(--editor-accent)]/75 shadow-[0_0_0_3px_rgba(45,212,191,0.12)]",
        disabled && "opacity-50",
      )}
    >
      {prefix ? (
        <span
          aria-hidden="true"
          title={scrubTitle}
          onPointerDown={handleScrubDown}
          onPointerMove={handleScrubMove}
          onPointerUp={handleScrubUp}
          onPointerCancel={handleScrubUp}
          className={cn(
            "flex h-full shrink-0 items-center pl-2 pr-1 font-mono text-[10.5px] font-medium text-[var(--editor-muted)]/80 select-none transition-colors duration-150",
            !disabled && "cursor-ew-resize group-hover/field:text-[var(--editor-text)]/80",
            scrubbing && "text-[var(--editor-accent)]",
          )}
        >
          {prefix}
        </span>
      ) : null}
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="spinbutton"
        aria-label={ariaLabel}
        aria-valuenow={value}
        aria-valuemin={min}
        aria-valuemax={max}
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        className={cn(
          "h-full min-w-0 flex-1 bg-transparent font-mono text-[12.5px] font-medium tabular-nums text-[var(--editor-text)] outline-none placeholder:text-[var(--editor-muted)]",
          prefix ? "pl-0.5" : "pl-2",
          suffix ? "pr-1" : "pr-2",
        )}
        value={draft ?? formatNumber(value, finePrecision)}
        onFocus={(e) => {
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          const trimmed = raw.trim();
          if (trimmed === "" || trimmed === "-" || trimmed === "." || trimmed === "-.") {
            return;
          }
          const parsed = Number(trimmed);
          if (Number.isFinite(parsed)) {
            commitNumber(parsed, finePrecision);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const dir = e.key === "ArrowUp" ? 1 : -1;
            const multiplier = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
            const decimals = e.altKey ? finePrecision : basePrecision;
            setDraft(null);
            commitNumber(value + dir * step * multiplier, decimals);
          } else if (e.key === "Enter") {
            setDraft(null);
            e.currentTarget.blur();
          } else if (e.key === "Escape") {
            setDraft(null);
            e.currentTarget.blur();
          }
        }}
        onBlur={() => setDraft(null)}
      />
      {suffix ? (
        <span className="pointer-events-none shrink-0 pr-2 font-mono text-[10.5px] text-[var(--editor-muted)]/75 select-none">
          {suffix}
        </span>
      ) : null}
    </div>
  );
}

/** Stacked label + info tooltip + compact precision number input. */
export function StudioNumberField({
  id,
  label,
  hint,
  ...inputProps
}: StudioNumberInputProps & {
  label: string;
  hint?: ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-1">
      <StudioFieldLabel htmlFor={id} label={label} hint={hint} />
      <StudioNumberInput id={id} {...inputProps} />
    </div>
  );
}

export function StudioSelectField({
  id,
  label,
  hint,
  value,
  options,
  onChange,
  leading,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (v: string) => void;
  leading?: ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-1">
      <StudioFieldLabel htmlFor={id} label={label} hint={hint} />
      <div className="relative flex items-center">
        {leading ? (
          <span className="pointer-events-none absolute left-2.5 flex items-center">
            {leading}
          </span>
        ) : null}
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={cn(
            wellClass,
            "h-8 cursor-pointer appearance-none pr-7 text-[12.5px] font-medium",
            leading ? "pl-8" : "pl-2.5",
          )}
        >
          {options.map((o) => (
            <option
              key={o.value}
              value={o.value}
              className="bg-[#12191e] text-[var(--editor-text)]"
            >
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-2 size-3.5 text-[var(--editor-muted)]"
          aria-hidden="true"
        />
      </div>
    </div>
  );
}

export function StudioTextField({
  id,
  label,
  hint,
  value,
  onChange,
  multiline,
  rows = 3,
  mono,
  readOnly,
  placeholder,
  ariaLabel,
}: {
  id: string;
  label?: string;
  hint?: ReactNode;
  value: string;
  onChange: (v: string) => void;
  multiline?: boolean;
  rows?: number;
  mono?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  ariaLabel?: string;
}) {
  return (
    <div className="min-w-0 space-y-1">
      {label ? <StudioFieldLabel htmlFor={id} label={label} hint={hint} /> : null}
      {multiline ? (
        <textarea
          id={id}
          aria-label={ariaLabel}
          rows={rows}
          spellCheck={false}
          readOnly={readOnly}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={cn(
            wellClass,
            "resize-y px-2.5 py-2 leading-snug",
            mono ? "font-mono text-[11px]" : "text-[12.5px]",
          )}
        />
      ) : (
        <input
          id={id}
          aria-label={ariaLabel}
          type="text"
          spellCheck={false}
          readOnly={readOnly}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={cn(
            wellClass,
            "h-8 px-2.5",
            mono ? "font-mono text-[12px]" : "text-[12.5px]",
          )}
        />
      )}
    </div>
  );
}

export function StudioSegButtons<T extends string>({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label?: string;
  hint?: ReactNode;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <div className="space-y-1">
      {label ? <StudioFieldLabel label={label} hint={hint} /> : null}
      <div className="flex gap-0.5 rounded-lg bg-[#080c0f] p-0.5 ring-1 ring-inset ring-white/[0.08]">
        {options.map((o) => {
          const active = value === o.value;
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(o.value)}
              className={cn(
                "h-7 flex-1 truncate rounded-md px-1.5 text-[11.5px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]/70",
                active
                  ? "bg-[var(--editor-accent)]/[0.16] text-[var(--editor-accent)] ring-1 ring-inset ring-[var(--editor-accent)]/25"
                  : "text-[var(--editor-muted)] hover:bg-white/[0.04] hover:text-[var(--editor-text)]",
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function StudioRangeField({
  id,
  label,
  hint,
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
  hint?: ReactNode;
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
    <div className="space-y-1">
      <StudioFieldLabel
        htmlFor={id}
        label={label}
        hint={hint}
        right={
          <span className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10.5px] font-medium tabular-nums text-[var(--editor-text)]/90">
            {format ? format(shown) : shown}
          </span>
        }
      />
      <input
        id={id}
        type="range"
        className="sim-range h-5 w-full cursor-pointer"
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

export function StudioToggleRow({
  id,
  label,
  hint,
  checked,
  onChange,
  meta,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  checked: boolean;
  onChange: (v: boolean) => void;
  meta?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2.5">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1">
          <label
            htmlFor={id}
            className="cursor-pointer text-[12px] leading-snug text-[var(--editor-text)]/90 select-none"
          >
            {label}
          </label>
          {hint ? <InfoTooltip content={hint} label={label} /> : null}
        </div>
        {meta ? (
          <div className="mt-0.5 text-[10.5px] leading-snug text-[var(--editor-muted)]">
            {meta}
          </div>
        ) : null}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

export function StudioButton({
  children,
  tone = "default",
  size = "md",
  active,
  ariaLabel,
  className,
  type = "button",
  ...props
}: ComponentPropsWithRef<"button"> & {
  tone?: "default" | "primary" | "ghost" | "danger";
  size?: "sm" | "md";
  active?: boolean;
  ariaLabel?: string;
}) {
  return (
    <button
      {...props}
      type={type}
      aria-label={ariaLabel ?? props["aria-label"]}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-lg border font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--editor-accent)]/70 disabled:pointer-events-none disabled:opacity-40",
        size === "sm" ? "h-7 px-2 text-[11px]" : "h-8 px-2.5 text-xs",
        tone === "default" &&
          "border-white/[0.09] bg-white/[0.04] text-[var(--editor-text)] hover:border-white/[0.18] hover:bg-white/[0.08]",
        tone === "ghost" &&
          "border-transparent bg-transparent text-[var(--editor-muted)] hover:border-white/[0.08] hover:bg-white/[0.05] hover:text-[var(--editor-text)]",
        tone === "primary" &&
          "border-[var(--editor-accent)]/30 bg-[var(--editor-accent)] text-[#04201c] hover:brightness-110",
        tone === "danger" &&
          "border-white/[0.08] bg-white/[0.02] text-[var(--editor-danger)] hover:border-[var(--editor-danger)]/45 hover:bg-[var(--editor-danger)]/10",
        active &&
          "border-[var(--editor-accent)]/50 bg-[var(--editor-accent)]/[0.14] text-[var(--editor-accent)]",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function StudioAlert({
  tone = "warn",
  children,
}: {
  tone?: "warn" | "danger" | "success";
  children: ReactNode;
}) {
  const Icon = tone === "success" ? CheckCircle2 : TriangleAlert;
  return (
    <p
      className={cn(
        "flex items-start gap-2 rounded-lg border px-2.5 py-2 text-[11.5px] leading-relaxed",
        tone === "warn" &&
          "border-amber-400/30 bg-amber-400/[0.08] text-amber-300",
        tone === "danger" &&
          "border-[var(--editor-danger)]/35 bg-[var(--editor-danger)]/[0.09] text-[var(--editor-danger)]",
        tone === "success" &&
          "border-[var(--editor-accent)]/35 bg-[var(--editor-accent)]/[0.1] text-[var(--editor-accent)]",
      )}
    >
      <Icon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}
