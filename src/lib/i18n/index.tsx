"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from "react";
import { useSyncExternalStore } from "react";
import { EN } from "./en";

export type Lang = "id" | "en";
export type Params = Record<string, string | number>;

const STORAGE_KEY = "a1plot.lang";
const listeners = new Set<() => void>();
let current: Lang = "en";
let resolved = false;

function detect(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "id" || saved === "en") return saved;
  } catch {
    /* storage unavailable */
  }
  return "en";
}

function resolve(): Lang {
  if (!resolved) {
    current = detect();
    resolved = true;
  }
  return current;
}

export function getLang(): Lang {
  return resolve();
}

export function setLang(lang: Lang): void {
  current = lang;
  resolved = true;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* storage unavailable */
  }
  for (const l of listeners) l();
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function fill(text: string, params?: Params): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

/**
 * Translates an Indonesian source string. Indonesian is the key and the default text;
 * English comes from the dictionary and falls back to the source when missing.
 * Safe outside React: it reads the current language at call time.
 */
export function tr(text: string, params?: Params): string {
  const out = resolve() === "en" ? (EN[text] ?? text) : text;
  return fill(out, params);
}

export type TFn = (text: string, params?: Params) => string;

const LangContext = createContext<Lang>("en");

export function LanguageProvider({ children }: { children: ReactNode }) {
  const lang = useSyncExternalStore(subscribe, getLang, () => "en" as Lang);
  useEffect(() => {
    document.documentElement.lang = lang;
    const meta = document.querySelector('meta[name="description"]');
    meta?.setAttribute("content", tr(DESCRIPTION));
  }, [lang]);
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}

export const DESCRIPTION =
  "Editor pen plotter untuk Bambu Lab A1: susun SVG, STL, teks, gambar dan coretan di bed, simulasikan jalur pena, lalu ekspor G-code atau .gcode.3mf.";

export function useLang(): Lang {
  return useContext(LangContext);
}

/** Translation function that changes identity when the language changes. */
export function useT(): TFn {
  const lang = useContext(LangContext);
  const t = useCallback<TFn>(
    (text, params) => {
      const out = lang === "en" ? (EN[text] ?? text) : text;
      return fill(out, params);
    },
    [lang],
  );
  return useMemo(() => t, [t]);
}
