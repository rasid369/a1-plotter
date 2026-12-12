"use client";

import { useCallback, useEffect, useState } from "react";
import { IS_WEB } from "@/lib/app-mode";
import type { PrinterPrefs } from "../lan-print";

export function loadPrinterPrefs(): PrinterPrefs {
  try {
    return {
      host: localStorage.getItem("a1plot.host") || "",
      accessCode: localStorage.getItem("a1plot.accessCode") || "",
      serial: localStorage.getItem("a1plot.serial") || "",
    };
  } catch {
    return { host: "", accessCode: "", serial: "" };
  }
}

export type LanDialogState = "closed" | "open" | "hidden";

/** Direct LAN print availability, dialog state and the saved printer credentials. */
export function useLanPrint() {
  const [serverEnabled, setServerEnabled] = useState(false);
  const [dialog, setDialog] = useState<LanDialogState>("closed");
  const [printer, setPrinter] = useState<PrinterPrefs>({
    host: "",
    accessCode: "",
    serial: "",
  });
  const [prefsLoaded, setPrefsLoaded] = useState(false);

  /** Call once the saved project has been restored; it is safe to read localStorage by then. */
  const loadPrefs = useCallback(() => {
    setPrinter(loadPrinterPrefs());
    setPrefsLoaded(true);
  }, []);

  useEffect(() => {
    if (!prefsLoaded) return;
    try {
      localStorage.setItem("a1plot.host", printer.host);
      localStorage.setItem("a1plot.accessCode", printer.accessCode);
      localStorage.setItem("a1plot.serial", printer.serial);
    } catch {
      /* ignore */
    }
  }, [printer, prefsLoaded]);

  useEffect(() => {
    if (IS_WEB) return;
    let cancelled = false;
    void fetch("/api/print")
      .then((r) => r.json())
      .then((data: { lanPrintEnabled?: boolean }) => {
        if (!cancelled) setServerEnabled(Boolean(data.lanPrintEnabled));
      })
      .catch(() => {
        if (!cancelled) setServerEnabled(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const openDialog = useCallback(() => setDialog("open"), []);
  const hideDialog = useCallback(() => setDialog("hidden"), []);

  return {
    /** LAN printing is possible: desktop/dev build and the server allows it. */
    available: !IS_WEB && serverEnabled,
    dialog,
    openDialog,
    hideDialog,
    printer,
    setPrinter,
    loadPrefs,
  };
}
