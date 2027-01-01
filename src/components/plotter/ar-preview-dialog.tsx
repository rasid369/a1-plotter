"use client";

import { LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { InfoTooltip, TooltipProvider } from "@/components/ui/tooltip";
import { useT } from "@/lib/i18n";
import { ArError, arViewUrl, renderArPng, sendArDesign, type ArErrorKind, type ArSession } from "@/lib/plotter/ar-preview";
import { loadBedCalibration } from "@/lib/plotter/bed-calibration";
import type { PenGroup } from "@/lib/plotter/pens";
import { qrSvg } from "@/lib/plotter/qr-svg";
import { StudioButton } from "./inspector-card";
import { SurfaceHeightField } from "./surface-height-field";

type State =
  | { phase: "sending" }
  | { phase: "ready"; session: ArSession }
  | { phase: "error"; kind: ArErrorKind };

function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function ArPreviewDialog({
  groups,
  paper,
  surfaceHeight = 0,
  onSurfaceHeight,
  onClose: close,
}: {
  groups: PenGroup[];
  paper: string;
  surfaceHeight?: number;
  onSurfaceHeight: (height: number) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [design] = useState({ groups, paper });
  const [thickness, setThickness] = useState(surfaceHeight);
  // Saved once on close so dragging the slider adds a single undo step.
  const onClose = useCallback(() => {
    if (thickness !== surfaceHeight) onSurfaceHeight(thickness);
    close();
  }, [thickness, surfaceHeight, onSurfaceHeight, close]);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({ phase: "sending" });
  const [now, setNow] = useState(0);
  const png = useRef<Promise<Blob> | null>(null);
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    return () => previous?.focus?.();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement && e.target.type !== "range";
      if (e.key === "Escape" && !typing) onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  useEffect(() => {
    const controller = new AbortController();
    const send = async () => {
      try {
        png.current ??= renderArPng(design.groups, loadBedCalibration(), design.paper);
        const blob = await png.current;
        if (controller.signal.aborted) return;
        const session = await sendArDesign(blob, controller.signal);
        if (controller.signal.aborted) return;
        setNow(Date.now());
        setState({ phase: "ready", session });
      } catch (err) {
        if (controller.signal.aborted) return;
        const kind = err instanceof ArError ? err.kind : "render";
        if (kind === "render") png.current = null;
        setState({ phase: "error", kind });
      }
    };
    void send();
    return () => controller.abort();
  }, [design, attempt]);

  const session = state.phase === "ready" ? state.session : null;
  useEffect(() => {
    if (!session) return;
    const timer = window.setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= session.expiresAt) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [session]);

  const svg = useMemo(
    () => (session ? qrSvg(arViewUrl(session.viewUrl, thickness)) : ""),
    [session, thickness],
  );
  const left = session ? session.expiresAt - now : 0;

  const errors: Record<ArErrorKind, string> = {
    unreachable: t("The online relay could not be reached. Check your internet connection and try again."),
    unsupported: t("This relay does not support AR preview yet. It needs to be updated first."),
    busy: t("The relay is busy. Wait a minute and try again."),
    render: t("The design could not be prepared for AR preview."),
  };

  const again = () => {
    setState({ phase: "sending" });
    setAttempt((n) => n + 1);
  };

  return (
    <TooltipProvider>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          ref={dialog}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-busy={state.phase === "sending"}
          aria-label={t("AR preview")}
          className="flex max-h-full w-full max-w-sm flex-col gap-3 overflow-y-auto rounded-2xl border border-[var(--editor-line-strong)] bg-[var(--editor-panel)] p-4 shadow-2xl outline-none"
        >
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-sm font-semibold">{t("AR preview")}</h2>
            <InfoTooltip
              content={t(
                "An image of your design is sent once through the online relay and deleted as soon as your phone downloads it. The camera view stays on the phone. Bed corner markers are required.",
              )}
              label={t("AR preview")}
            />
          </div>

          {state.phase === "sending" && (
            <div role="status" className="flex items-center gap-2 text-xs text-[var(--editor-muted)]">
              <LoaderCircle className="size-4 animate-spin" />
              {t("Preparing a QR code...")}
            </div>
          )}

          {session && left > 0 && (
            <>
              <div
                role="img"
                aria-label={t("AR preview QR code")}
                className="mx-auto rounded-xl bg-white p-3"
                dangerouslySetInnerHTML={{ __html: svg }}
              />
              <p className="text-center text-xs text-[var(--editor-text)]">
                {t("Scan with your phone to see the design on the bed.")}
              </p>
              <p className="text-center text-xs tabular-nums text-[var(--editor-muted)]">
                {t("Works once. Expires in {time}.", { time: clock(left) })}
              </p>
            </>
          )}

          {session && left <= 0 && (
            <p role="alert" className="text-xs leading-relaxed text-red-300">
              {t("This QR code has expired. Create a new one.")}
            </p>
          )}

          {state.phase === "error" && (
            <p role="alert" className="text-xs leading-relaxed text-red-300">
              {errors[state.kind]}
            </p>
          )}

          <SurfaceHeightField
            id="ar-thickness"
            value={thickness}
            onChange={setThickness}
          />

          <div className="flex justify-end gap-2">
            <StudioButton tone="ghost" onClick={onClose}>
              {t("Close")}
            </StudioButton>
            {state.phase !== "sending" && (
              <StudioButton tone={session && left > 0 ? "default" : "primary"} onClick={again}>
                {session ? t("New QR code") : t("Try again")}
              </StudioButton>
            )}
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}
