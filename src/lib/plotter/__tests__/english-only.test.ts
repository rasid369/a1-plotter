import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Source strings, comments and generated G-code are English. Translations live only in
 * `lib/i18n/locales`, so Indonesian (or any other language) must not appear anywhere else.
 */
const srcDir = fileURLToPath(new URL("../../..", import.meta.url));

const INDONESIAN =
  /\b(tidak|yang|untuk|dengan|atau|harus|dari|pada|gagal|sudah|belum|karena|kalau|supaya|agar|jika|wajib|pastikan|matikan|koordinat|jeda|angkat|turunkan|kosong|terlalu|tersedia|ditolak|diizinkan|jarak|garis|ukuran|jumlah|pena|bisa|lebih|proyek|objek|pengaturan|kertas|simpan|hapus|buka|batal)\b/i;

function collect(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === "locales" || name === "__tests__") continue;
      collect(full, out);
    } else if (/\.(ts|tsx)$/.test(name) && name !== "bambu-config-block.ts") out.push(full);
  }
  return out;
}

describe("source text is English", () => {
  it.each(collect(srcDir).map((f) => [relative(srcDir, f), f] as const))("%s", (_name, file) => {
    const hits = readFileSync(file, "utf8")
      .split(/\r?\n/)
      .map((line, i) => ({ line: line.trim(), n: i + 1 }))
      .filter(({ line }) => INDONESIAN.test(line))
      .map(({ line, n }) => `${n}: ${line}`);
    expect(hits).toEqual([]);
  });
});
