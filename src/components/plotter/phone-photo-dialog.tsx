"use client";

import { LoaderCircle } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { InfoTooltip, TooltipProvider } from "@/components/ui/tooltip";
import { useT } from "@/lib/i18n";
import {
  createRelaySession,
  downloadRelayPhoto,
  pollRelaySession,
  type RelaySession,
} from "@/lib/plotter/photo-relay";
import { qrSvg } from "@/lib/plotter/qr-svg";
import { StudioButton } from "./inspector-card";

type Phase = "connecting" | "waiting" | "choose" | "error";

type Props = { onClose: () => void } & (
  | { onBedPhoto: (file: File) => void; onImport: (file: File) => void; onPhoto?: undefined }
  /** Receives the photo directly, without asking where it should go. */
  | { onPhoto: (file: File) => void; onBedPhoto?: undefined; onImport?: undefined }
);

export function PhonePhotoDialog({ onClose, onBedPhoto, onImport, onPhoto }: Props) {
  const t = useT();
  const [phase, setPhase] = useState<Phase>("connecting");
  const [session, setSession] = useState<RelaySession | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const direct = useRef(onPhoto);
  useEffect(() => {
    direct.current = onPhoto;
  });
  const hint = t(
    "Scan the QR code with your phone, take a photo, and it is sent back to this computer. Keep the phone on the same Wi-Fi as this computer when using a local relay. The photo is stored on the relay only until this computer downloads it, or until the session expires.",
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  useEffect(() => {
    let alive = true;
    void createRelaySession()
      .then((next) => {
        if (!alive) return;
        setSession(next);
        setPhase("waiting");
      })
      .catch(() => {
        if (!alive) return;
        setError(t("The photo relay could not be reached."));
        setPhase("error");
      });
    return () => {
      alive = false;
    };
  }, [t, attempt]);

  useEffect(() => {
    if (!session || phase !== "waiting") return;
    let alive = true;
    let busy = false;
    const tick = async () => {
      if (busy) return;
      busy = true;
      try {
        if (Date.now() > session.expiresAt) {
          if (!alive) return;
          setError(t("This photo session expired. Start again to get a new QR code."));
          setPhase("error");
          return;
        }
        const status = await pollRelaySession(session);
        if (!alive) return;
        if (status === "expired") {
          setError(t("This photo session expired. Start again to get a new QR code."));
          setPhase("error");
          return;
        }
        if (status === "ready") {
          try {
            const photo = await downloadRelayPhoto(session);
            if (!alive) return;
            if (direct.current) {
              direct.current(photo);
              return;
            }
            setFile(photo);
            setPhase("choose");
          } catch {
            if (!alive) return;
            setError(t("The photo could not be downloaded."));
            setPhase("error");
          }
        }
      } catch {
        if (!alive) return;
        setError(t("The photo relay could not be reached."));
        setPhase("error");
      } finally {
        busy = false;
      }
    };
    const id = window.setInterval(() => {
      void tick();
    }, 1500);
    void tick();
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [phase, session, t]);

  const svg = useMemo(() => (session ? qrSvg(session.captureUrl) : ""), [session]);

  return (
    <TooltipProvider>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-busy={phase === "connecting" || phase === "waiting"}
          aria-label={phase === "choose" ? t("Where should this photo go?") : t("Photo from phone")}
          className="flex w-full max-w-sm flex-col gap-3 rounded-2xl border border-[var(--editor-line-strong)] bg-[var(--editor-panel)] p-4 shadow-2xl"
        >
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-sm font-semibold">
              {phase === "choose" ? t("Where should this photo go?") : t("Photo from phone")}
            </h2>
            {phase !== "choose" && <InfoTooltip content={hint} label={t("Photo from phone")} />}
          </div>

          {phase === "connecting" && (
            <div className="flex items-center gap-2 text-xs text-[var(--editor-muted)]">
              <LoaderCircle className="size-4 animate-spin" />
              {t("Preparing a QR code...")}
            </div>
          )}

          {phase === "waiting" && session && (
            <>
              <div
                className="mx-auto rounded-xl bg-white p-3"
                dangerouslySetInnerHTML={{ __html: svg }}
              />
              <p className="text-center text-xs text-[var(--editor-muted)]">
                {t("Waiting for a photo from the phone...")}
              </p>
            </>
          )}

          {phase === "choose" && file && onBedPhoto && onImport && (
            <div className="flex flex-col gap-2">
              <StudioButton
                tone="primary"
                onClick={() => {
                  onBedPhoto(file);
                  onClose();
                }}
              >
                {t("Use as bed photo")}
              </StudioButton>
              <StudioButton
                onClick={() => {
                  onImport(file);
                  onClose();
                }}
              >
                {t("Import to canvas")}
              </StudioButton>
            </div>
          )}

          {phase === "error" && error && (
            <p role="alert" className="text-xs leading-relaxed text-red-300">{error}</p>
          )}

          <div className="flex justify-end gap-2">
            <StudioButton tone="ghost" onClick={onClose}>
              {t("Cancel")}
            </StudioButton>
            {phase === "error" && (
              <StudioButton
                tone="primary"
                onClick={() => {
                  setSession(null);
                  setError(null);
                  setPhase("connecting");
                  setAttempt((n) => n + 1);
                }}
              >
                {t("Try again")}
              </StudioButton>
            )}
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}
