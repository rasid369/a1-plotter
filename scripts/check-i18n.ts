import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { EN } from "../src/lib/i18n/en";

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !p.includes("/i18n/")) out.push(p);
  }
  return out;
}

const call = /\b(?:t|tr)\(\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\$]|\\.)*`)/g;
const used = new Map<string, string>();
for (const file of walk("src")) {
  const src = readFileSync(file, "utf8");
  for (const m of src.matchAll(call)) {
    const raw = m[1];
    const key = JSON.parse(raw[0] === '"' ? raw : JSON.stringify(raw.slice(1, -1)));
    if (!used.has(key)) used.set(key, file);
  }
}

const missing = [...used].filter(([k]) => !(k in EN));
const unused = Object.keys(EN).filter((k) => !used.has(k));
const placeholder = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(",");
const mismatched = Object.entries(EN).filter(([k, v]) => placeholder(k) !== placeholder(v));

console.log(`keys used: ${used.size}, dictionary: ${Object.keys(EN).length}`);
for (const [k, f] of missing) console.log(`MISSING  ${f}: ${k}`);
for (const [k] of mismatched) console.log(`PLACEHOLDERS differ: ${k}`);
console.log(`dictionary entries not referenced by a literal call (informational): ${unused.length}`);
process.exit(missing.length || mismatched.length ? 1 : 0);
