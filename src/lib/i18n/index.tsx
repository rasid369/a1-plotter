"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from "react";
import { useSyncExternalStore } from "react";
import { DEFAULT_LOCALE, LOCALES, findLocale } from "./locales";
import { DESCRIPTION } from "./meta";

/** A language code from the locale registry, for example "en" or "id". */
export type Lang = string;
export type Params = Record<string, string | number>;

const STORAGE_KEY = "a1plot.lang";
const listeners = new Set<() => void>();
let current: Lang = DEFAULT_LOCALE;
let resolved = false;

function detect(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (findLocale(saved)) return saved as Lang;
  } catch {
    /* storage unavailable */
  }
  return DEFAULT_LOCALE;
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
  if (!findLocale(lang)) return;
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
 * Looks `text` up in the translations of `lang`. The text itself is the English source,
 * so a language without an entry for it (and English) shows the source unchanged.
 */
function translate(lang: Lang, text: string): string {
  return findLocale(lang)?.messages[text] ?? text;
}

/**
 * Translates an English source string for the current language.
 * Safe outside React: it reads the current language at call time.
 */
export function tr(text: string, params?: Params): string {
  return fill(translate(resolve(), text), params);
}

export type TFn = (text: string, params?: Params) => string;

const LangContext = createContext<Lang>(DEFAULT_LOCALE);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const lang = useSyncExternalStore(subscribe, getLang, () => DEFAULT_LOCALE);
  useEffect(() => {
    document.documentElement.lang = lang;
    const meta = document.querySelector('meta[name="description"]');
    meta?.setAttribute("content", translate(lang, DESCRIPTION));
  }, [lang]);
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}

export function useLang(): Lang {
  return useContext(LangContext);
}

/** Translation function that changes identity when the language changes. */
export function useT(): TFn {
  const lang = useContext(LangContext);
  const t = useCallback<TFn>((text, params) => fill(translate(lang, text), params), [lang]);
  return useMemo(() => t, [t]);
}

export { LOCALES };
