import { id } from "./id";

/** Translations for one language: English source string to translated string. */
export type Messages = Record<string, string>;

export type Locale = {
  /** BCP 47 language code, also used as the `lang` attribute and for date formatting. */
  code: string;
  /** The language's own name, shown in the language picker. */
  name: string;
  messages: Messages;
};

/**
 * Every language the UI offers. English is the source language: the strings in the code
 * are English, so it needs no translations.
 *
 * To add a language, create `locales/<code>.ts` (copy `id.ts`) and add one entry here.
 * Strings missing from a locale fall back to English.
 */
export const LOCALES: readonly Locale[] = [
  { code: "en", name: "English", messages: {} },
  { code: "id", name: "Bahasa Indonesia", messages: id },
];

export const DEFAULT_LOCALE = "en";

export function findLocale(code: string | null | undefined): Locale | undefined {
  return LOCALES.find((l) => l.code === code);
}
