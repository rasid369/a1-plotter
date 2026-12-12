import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { DEFAULT_LOCALE, LOCALES } from "../../i18n/locales";
import hershey from "../hershey-data.json";

const srcDir = fileURLToPath(new URL("../../..", import.meta.url));

/** Locales that must translate every string in the app. Others may be partial. */
const COMPLETE_LOCALES = ["id"];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === "locales" || name === "__tests__") continue;
      walk(p, out);
    } else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

/** Every string literal in the source, and the subset passed directly to t() / tr(). */
const allLiterals = new Set<string>();
const translated = new Map<string, string>();

for (const file of walk(srcDir)) {
  const sf = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      allLiterals.add(node.text);
    }
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      (node.expression.text === "t" || node.expression.text === "tr") &&
      node.arguments.length > 0
    ) {
      const arg = node.arguments[0];
      if ((ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) && !translated.has(arg.text)) {
        translated.set(arg.text, file);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

// Font names live in a JSON file but are translated like any other string.
for (const font of Object.values(hershey as unknown as Record<string, { name: string }>)) {
  allLiterals.add(font.name);
}

/** Strings the code builds at runtime and so cannot be found as a literal. */
const DYNAMIC_KEY = /^Pen \d+$/;

const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(",");

describe("locale registry", () => {
  it("starts with English and has unique, valid language codes", () => {
    expect(LOCALES[0].code).toBe(DEFAULT_LOCALE);
    const codes = LOCALES.map((l) => l.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const l of LOCALES) {
      expect(Intl.getCanonicalLocales(l.code)).toHaveLength(1);
      expect(l.name.trim()).not.toBe("");
    }
  });

  it("keeps English as the source language without translations", () => {
    expect(Object.keys(LOCALES[0].messages)).toEqual([]);
  });
});

describe.each(LOCALES.filter((l) => l.code !== DEFAULT_LOCALE))("locale $code", (locale) => {
  const entries = Object.entries(locale.messages);

  it("only translates strings that exist in the source", () => {
    const stale = entries.map(([k]) => k).filter((k) => !allLiterals.has(k) && !DYNAMIC_KEY.test(k));
    expect(stale).toEqual([]);
  });

  it("keeps the same {placeholders} in every source string and translation", () => {
    const mismatched = entries.filter(([k, v]) => placeholders(k) !== placeholders(v)).map(([k]) => k);
    expect(mismatched).toEqual([]);
  });

  it("has no empty translations", () => {
    expect(entries.filter(([, v]) => !v.trim()).map(([k]) => k)).toEqual([]);
  });

  if (COMPLETE_LOCALES.includes(locale.code)) {
    it("translates every t()/tr() string used in the source", () => {
      const missing = [...translated]
        .filter(([k]) => !(k in locale.messages))
        .map(([k, f]) => `${f.slice(srcDir.length)}: ${k}`);
      expect(missing).toEqual([]);
    });
  }
});
