"use client";

import { useCallback, useEffect, useState } from "react";

export type ToastState = {
  kind: "info" | "error";
  text: string;
};

export type ShowToast = (kind: ToastState["kind"], text: string) => void;

const TOAST_MS = 6000;

/** A single auto-dismissing toast message. */
export function useToast() {
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback<ShowToast>((kind, text) => {
    setToast({ kind, text });
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(id);
  }, [toast]);

  return { toast, showToast, dismissToast };
}
