"use client";

import { CheckCircle2, Pause, Play, Printer, Send, Square, TriangleAlert, Wifi, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { type TFn, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { ActionButton, FieldLabel, PenLiftWarning, SegButtons } from "./editor-ui";

export type PrinterPrefs = { host: string; accessCode: string; serial: string };

type Status = {
  state: string;
  percent: number | null;
  remainingMin: number | null;
  layer: number | null;
  totalLayers: number | null;
  jobName: string;
  gcodeFile: string;
  nozzleTemp: number | null;
  bedTemp: number | null;
  wifiSignal: string;
  errorCode: number;
  hmsCount: number;
};

export type LanResumeInfo = {
  path: number;
  total: number;
  penOrder: Array<{ id: string; name: string; color: string }>;
};

type Props = {
  printer: PrinterPrefs;
  onPrinter: (p: PrinterPrefs) => void;
  getGcode: () => string;
  baseName: string;
  bedWidth: number;
  empty: boolean;
  resumeInfo?: LanResumeInfo | null;
};

const inputClass =
  "h-8 w-full rounded-lg border border-[var(--editor-line-strong)] bg-[var(--editor-bg)] px-2 text-sm outline-none focus:border-[var(--editor-accent)]";

const STATE_LABEL: Record<string, string> = {
  IDLE: "Idle",
  PREPARE: "Preparing",
  RUNNING: "Printing",
  PAUSE: "Paused",
  FINISH: "Finished",
  FAILED: "Failed",
  UNKNOWN: "Unknown",
};

const ACTIVE_STATES = new Set(["PREPARE", "RUNNING", "PAUSE"]);
const POLL_MS = 3000;

function formatRemaining(min: number | null, t: TFn): string {
  if (min === null) return "-";
  if (min < 60) return t("{m} min", { m: min });
  return t("{h} h {m} min", { h: Math.floor(min / 60), m: min % 60 });
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch("/api/print", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || "The printer request failed.");
  return data;
}

function LanPrintBody({ printer, onPrinter, getGcode, baseName, bedWidth, empty, resumeInfo }: Props) {
  const t = useT();
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState<null | "test" | "send" | "control">(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [format, setFormat] = useState<"3mf" | "gcode">("3mf");
  const [confirm, setConfirm] = useState<null | "send" | "stop">(null);
  const [watching, setWatching] = useState(false);
  const sentAt = useRef<{ at: number; job: string } | null>(null);
  const sawActive = useRef(false);
  const [accepted, setAccepted] = useState<boolean | null>(null);

  const ready = !!printer.host && !!printer.accessCode && !!printer.serial;
  const conn = {
    host: printer.host,
    accessCode: printer.accessCode,
    serial: printer.serial,
  };

  const refresh = useCallback(
    async (quiet: boolean) => {
      try {
        const data = await call<{ status: Status }>({ action: "status", ...conn });
        setStatus(data.status);
        if (!quiet) setError(null);
        return data.status;
      } catch (err) {
        if (!quiet) setError(err instanceof Error ? err.message : String(err));
        return null;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [printer.host, printer.accessCode, printer.serial],
  );

  const test = async () => {
    setBusy("test");
    setMessage(null);
    setError(null);
    const s = await refresh(false);
    setBusy(null);
    if (s) {
      setMessage("Connected to the printer.");
      setWatching(true);
    }
  };

  const send = async () => {
    setConfirm(null);
    setBusy("send");
    setMessage(null);
    setError(null);
    setAccepted(null);
    try {
      const data = await call<{ message: string; remote: string }>({
        action: "send",
        ...conn,
        filename: `${baseName}-a1-plotter`,
        gcode: getGcode(),
        format,
        bedWidth,
      });
      setMessage(data.message);
      if (format === "3mf") {
        sentAt.current = { at: Date.now(), job: data.remote.replace(/\.gcode(\.3mf)?$/, "") };
        setWatching(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const control = async (action: "pause" | "resume" | "stop") => {
    setConfirm(null);
    setBusy("control");
    setError(null);
    try {
      const data = await call<{ message: string }>({ action, ...conn });
      setMessage(data.message);
      setTimeout(() => void refresh(true), 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  useEffect(() => {
    if (!watching || !ready) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const s = await refresh(true);
      if (stopped) return;
      const sent = sentAt.current;
      if (sent && s) {
        if (ACTIVE_STATES.has(s.state) || s.jobName === sent.job) setAccepted(true);
        else if (Date.now() - sent.at > 40_000) setAccepted(false);
      }
      if (s && ACTIVE_STATES.has(s.state)) sawActive.current = true;
      const settled = s && !ACTIVE_STATES.has(s.state) && (!sent || sawActive.current);
      if (settled) {
        sentAt.current = null;
        sawActive.current = false;
        setWatching(false);
        return;
      }
      timer = setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [watching, ready, refresh]);

  const active = status ? ACTIVE_STATES.has(status.state) : false;
  const canSend = ready && !empty && !busy && !active;

  return (
    <div className="space-y-3">
      {resumeInfo && (
        <div className="space-y-2 rounded-lg border border-[var(--editor-accent)]/40 bg-[var(--editor-accent-dim)] px-2.5 py-2 text-xs leading-relaxed text-[var(--editor-text)]">
          <p className="font-medium text-[var(--editor-accent)]">
            {t("Resuming from path {n} of {total}", {
              n: resumeInfo.path,
              total: resumeInfo.total,
            })}
          </p>
          {resumeInfo.penOrder[0] && (
            <p className="flex items-center gap-1.5 text-[var(--editor-muted)]">
              <span>{t("Starting pen:")}</span>
              <span
                className="size-2.5 shrink-0 rounded-full border border-white/20"
                style={{ backgroundColor: resumeInfo.penOrder[0].color }}
              />
              <span className="font-medium text-[var(--editor-text)]">
                {t(resumeInfo.penOrder[0].name)}
              </span>
            </p>
          )}
          {resumeInfo.penOrder.length > 1 && (
            <div className="border-t border-[var(--editor-accent)]/25 pt-1.5">
              <p className="font-medium text-[var(--editor-text)]">
                {t("Pen order (the printer pauses at each change)")}
              </p>
              <ol className="mt-1 space-y-1">
                {resumeInfo.penOrder.map((p, i) => (
                  <li key={p.id} className="flex items-center gap-2 text-[var(--editor-muted)]">
                    <span className="flex size-4 shrink-0 items-center justify-center rounded-full border border-[var(--editor-line-strong)] text-[10px] font-semibold text-[var(--editor-text)]">
                      {i + 1}
                    </span>
                    <span
                      className="size-2.5 shrink-0 rounded-full border border-white/20"
                      style={{ backgroundColor: p.color }}
                    />
                    <span className="min-w-0 break-words text-[var(--editor-text)]">{t(p.name)}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
      <div>
        <FieldLabel htmlFor="lan-host">{t("Printer IP")}</FieldLabel>
        <input
          id="lan-host"
          className={inputClass}
          value={printer.host}
          onChange={(e) => onPrinter({ ...printer, host: e.target.value })}
          placeholder="192.168.1.x"
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <FieldLabel htmlFor="lan-code">Access code</FieldLabel>
          <input
            id="lan-code"
            type="password"
            className={inputClass}
            value={printer.accessCode}
            onChange={(e) => onPrinter({ ...printer, accessCode: e.target.value })}
            autoComplete="off"
          />
        </div>
        <div>
          <FieldLabel htmlFor="lan-serial">Serial</FieldLabel>
          <input
            id="lan-serial"
            className={inputClass}
            value={printer.serial}
            onChange={(e) => onPrinter({ ...printer, serial: e.target.value })}
          />
        </div>
      </div>

      <ActionButton onClick={() => void test()} disabled={!ready || !!busy}>
        <Wifi className="size-3.5" /> {busy === "test" ? t("Testing...") : t("Test connection and status")}
      </ActionButton>

      {status && (
        <div className="space-y-2 rounded-lg border border-[var(--editor-line)] bg-[var(--editor-panel-2)] p-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium">{STATE_LABEL[status.state] ? t(STATE_LABEL[status.state]) : status.state}</span>
            <span className="font-mono text-[11px] text-[var(--editor-muted)]">
              {t("Nozzle {temp}° / Bed {bed}°", {
                temp: status.nozzleTemp !== null ? Math.round(status.nozzleTemp) : "-",
                bed: status.bedTemp !== null ? Math.round(status.bedTemp) : "-",
              })}
            </span>
          </div>
          {(active || status.state === "FINISH") && (
            <>
              <div className="h-1.5 overflow-hidden rounded-full bg-[var(--editor-bg)]">
                <div
                  className="h-full bg-[var(--editor-accent)] transition-[width]"
                  style={{ width: `${Math.min(100, Math.max(0, status.percent ?? 0))}%` }}
                />
              </div>
              <div className="flex justify-between font-mono text-[11px] text-[var(--editor-muted)]">
                <span>{status.percent ?? 0}%</span>
                <span>
                  {t("Layer {a}/{b}", { a: status.layer ?? "-", b: status.totalLayers ?? "-" })}
                </span>
                <span>{t("Left {time}", { time: formatRemaining(status.remainingMin, t) })}</span>
              </div>
            </>
          )}
          {status.jobName && (
            <p className="truncate text-[11px] text-[var(--editor-muted)]" title={status.jobName}>
              {t("Job: {name}", { name: status.jobName })}
            </p>
          )}
          {(status.errorCode !== 0 || status.hmsCount > 0) && (
            <p className="text-[11px] text-[var(--editor-danger)]">
              {t("The printer reported a warning ({hms} HMS, code {code}). Check the printer screen.", {
                hms: status.hmsCount,
                code: status.errorCode,
              })}
            </p>
          )}
          {active && (
            <div className="flex gap-2">
              {status.state === "PAUSE" ? (
                <ActionButton onClick={() => void control("resume")} disabled={busy === "control"}>
                  <Play className="size-3.5" /> {t("Resume")}
                </ActionButton>
              ) : (
                <ActionButton onClick={() => void control("pause")} disabled={busy === "control"}>
                  <Pause className="size-3.5" /> {t("Pause")}
                </ActionButton>
              )}
              {confirm === "stop" ? (
                <>
                  <ActionButton tone="danger" onClick={() => void control("stop")}>
                    {t("Yes, cancel")}
                  </ActionButton>
                  <ActionButton onClick={() => setConfirm(null)}>{t("No")}</ActionButton>
                </>
              ) : (
                <ActionButton tone="danger" onClick={() => setConfirm("stop")}>
                  <Square className="size-3.5" /> {t("Cancel")}
                </ActionButton>
              )}
            </div>
          )}
        </div>
      )}

      <SegButtons
        label={t("Send format")}
        value={format}
        options={[
          { value: "3mf", label: t(".gcode.3mf (send and print)") },
          { value: "gcode", label: t("Raw G-code (send only)") },
        ]}
        onChange={setFormat}
      />
      <p className="-mt-1 text-[11px] leading-relaxed text-[var(--editor-muted)]">
        {format === "3mf"
          ? t(
              "Sent as a .gcode.3mf project over FTPS, then started with the project_file command.",
            )
          : t(
              "Raw G-code is only stored on the printer and is not printed right away. Start the print manually from the printer screen.",
            )}
      </p>

      <PenLiftWarning />

      {format === "3mf" && confirm === "send" ? (
        <div className="space-y-2 rounded-lg border border-[var(--editor-travel)]/40 bg-[var(--editor-travel)]/10 p-2.5">
          <p className="text-xs leading-relaxed text-[var(--editor-travel)]">
            {t(
              "The printer will start moving right away. Make sure the pen is lifted, the paper is flat and secured, and the drawing area is clear.",
            )}
          </p>
          <div className="flex gap-2">
            <ActionButton tone="primary" onClick={() => void send()}>
              <Printer className="size-3.5" /> {t("Yes, print")}
            </ActionButton>
            <ActionButton onClick={() => setConfirm(null)}>{t("Cancel")}</ActionButton>
          </div>
        </div>
      ) : (
        <ActionButton
          tone="primary"
          onClick={() => (format === "3mf" ? setConfirm("send") : void send())}
          disabled={!canSend}
          className={cn(busy === "send" && "animate-pulse")}
        >
          {format === "3mf" ? <Printer className="size-3.5" /> : <Send className="size-3.5" />}{" "}
          {busy === "send"
            ? t("Sending...")
            : format === "3mf"
              ? t("Send and print")
              : t("Send to printer")}
        </ActionButton>
      )}

      {accepted === true && (
        <p className="text-[11px] text-[var(--editor-accent)]">{t("The printer has accepted the job.")}</p>
      )}
      {accepted === false && (
        <p className="text-[11px] text-[var(--editor-danger)]">
          {t("The printer has not started the job after 40 seconds. Check the printer screen or try another format.")}
        </p>
      )}
      {message && (
        <p className="flex items-start gap-2 rounded-lg border border-[var(--editor-accent)]/40 bg-[var(--editor-accent-dim)] px-2.5 py-2 text-xs leading-relaxed text-[var(--editor-accent)]">
          <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" />
          {message}
        </p>
      )}
      {error && (
        <p className="flex items-start gap-2 rounded-lg border border-[var(--editor-danger)]/40 bg-[var(--editor-danger)]/10 px-2.5 py-2 text-xs leading-relaxed text-[var(--editor-danger)]">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

export function LanPrintDialog({
  open,
  onClose,
  ...props
}: Props & { open: boolean; onClose: () => void }) {
  const t = useT();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose]);

  return (
    <div
      className={cn(
        "fixed inset-0 z-50 items-center justify-center bg-black/60 p-4",
        open ? "flex" : "hidden",
      )}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("Direct print (LAN)")}
        className="flex max-h-[90vh] w-full max-w-md flex-col rounded-2xl border border-[var(--editor-line-strong)] bg-[var(--editor-panel)] shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--editor-line)] px-4 py-3">
          <h2 className="text-sm font-semibold">{t("Direct print (LAN)")}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Close")}
            className="inline-flex size-7 items-center justify-center rounded-lg text-[var(--editor-muted)] hover:bg-[var(--editor-panel-2)] hover:text-[var(--editor-text)]"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-4">
          <LanPrintBody {...props} />
        </div>
      </div>
    </div>
  );
}
