import { textObjectPaths } from "./document";
import { optimizePaths } from "./optimize";
import { expandPasses, groupPathsByPasses, type JobGroup } from "./passes";
import { longestPath } from "./text-layout";
import {
  DEFAULT_OBJECT_TRANSFORM,
  placeObject,
  rawBounds,
  rawCenter,
} from "./transform";
import type { Pen, PlotDocument, PlotObject, TextSource } from "./types";

export type CsvRow = Record<string, string>;

export type CsvTable = {
  headers: string[];
  rows: CsvRow[];
  delimiter: "," | ";";
};

const PLACEHOLDER_RE = /\{\{\s*([^{}]+?)\s*\}\}/g;

function detectDelimiter(text: string): "," | ";" {
  let commas = 0;
  let semis = 0;
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes) {
      if (ch === "\n" || ch === "\r") break;
      if (ch === ",") commas++;
      else if (ch === ";") semis++;
    }
  }
  return semis > commas ? ";" : ",";
}

/**
 * RFC-4180 CSV parser supporting UTF-8 BOM, auto-detected `,` or `;` delimiter,
 * quoted fields with escaped `""`, and embedded commas or newlines.
 */
export function parseCsv(raw: string): CsvTable {
  const text = raw.replace(/^\uFEFF/, "");
  const delimiter = detectDelimiter(text);
  const records: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(field);
        field = "";
      } else if (ch === "\r" || ch === "\n") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(field);
        field = "";
        if (row.some((cell) => cell.trim() !== "")) records.push(row);
        row = [];
      } else {
        field += ch;
      }
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.trim() !== "")) records.push(row);
  }

  if (records.length === 0) return { headers: [], rows: [], delimiter };

  const headers = records[0].map((h, i) => h.trim() || `Column ${i + 1}`);
  const rows: CsvRow[] = [];
  for (let r = 1; r < records.length; r++) {
    const rec = records[r];
    const obj: CsvRow = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = (rec[c] ?? "").trim();
    }
    rows.push(obj);
  }
  return { headers, rows, delimiter };
}

/** Finds unique `{{column}}` placeholder names across all visible text objects. */
export function findTemplatePlaceholders(doc: PlotDocument): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const obj of doc.objects) {
    if (!obj.visible || obj.source.type !== "text") continue;
    for (const m of obj.source.text.matchAll(PLACEHOLDER_RE)) {
      const key = m[1].trim();
      const lower = key.toLowerCase();
      if (key && !seen.has(lower)) {
        seen.add(lower);
        out.push(key);
      }
    }
  }
  return out;
}

/** Replaces `{{column}}` tokens in `template` using case-insensitive header matching. */
export function substituteTemplate(template: string, row: CsvRow): string {
  const lookup = new Map<string, string>();
  for (const [k, v] of Object.entries(row)) {
    lookup.set(k.trim().toLowerCase(), v);
  }
  return template.replace(PLACEHOLDER_RE, (full, rawKey: string) => {
    const key = rawKey.trim().toLowerCase();
    return lookup.has(key) ? (lookup.get(key) ?? "") : full;
  });
}

function alignMergedTextTransform(
  obj: PlotObject,
  source: TextSource,
  nextRawPaths: PlotObject["rawPaths"],
): PlotObject["transform"] {
  if (source.layout === "path") {
    const c = rawCenter(nextRawPaths);
    return { ...DEFAULT_OBJECT_TRANSFORM, x: c.x, y: c.y };
  }
  if (source.layout === "circle" || source.boxWidth !== undefined) {
    return obj.transform;
  }
  const oldB = rawBounds(obj.rawPaths);
  const newB = rawBounds(nextRawPaths);
  const oldW = oldB.maxX - oldB.minX;
  const newW = newB.maxX - newB.minX;
  let localDx = 0;
  if (source.align === "left") {
    localDx = (newW - oldW) * 0.5;
  } else if (source.align === "right") {
    localDx = (oldW - newW) * 0.5;
  }
  if (Math.abs(localDx) < 1e-6) return obj.transform;
  const rad = (obj.transform.rotationDeg * Math.PI) / 180;
  const sx = (obj.transform.scaleX / 100) * (obj.transform.flipX ? -1 : 1);
  const dx = localDx * sx;
  return {
    ...obj.transform,
    x: obj.transform.x + dx * Math.cos(rad),
    y: obj.transform.y + dx * Math.sin(rad),
  };
}


export function renderMergedDocument(
  doc: PlotDocument,
  row: CsvRow,
  rowIndex: number,
): PlotDocument {
  const objects = doc.objects.map((obj) => {
    if (!obj.visible || obj.source.type !== "text") return obj;
    const replaced = substituteTemplate(obj.source.text, row);
    const hasHw = Boolean(obj.source.handwriting?.enabled);
    if (replaced === obj.source.text && !hasHw) return obj;

    const nextSource: TextSource = {
      ...obj.source,
      text: replaced,
      ...(hasHw && obj.source.handwriting
        ? {
            handwriting: {
              ...obj.source.handwriting,
              seed: (obj.source.handwriting.seed + rowIndex * 7919) | 0,
            },
          }
        : {}),
    };

    let guide = null;
    if (nextSource.layout === "path") {
      const guideObj = doc.objects.find(
        (g) => g.id === nextSource.pathObjectId && g.id !== obj.id,
      );
      guide = guideObj ? longestPath(placeObject(guideObj)) : null;
    }

    const nextRaw = textObjectPaths(nextSource, guide);
    const nextTransform = alignMergedTextTransform(obj, nextSource, nextRaw);
    return {
      ...obj,
      source: nextSource,
      rawPaths: nextRaw,
      transform: nextTransform,
    };
  });

  return { ...doc, objects };
}

/** Short human-readable label for a CSV row used in `M117` LCD pause messages. */
export function rowSummaryLabel(row: CsvRow, rowIndex: number): string {
  const firstVal = Object.values(row).find((v) => v.trim().length > 0);
  const clean = (firstVal ?? `Row ${rowIndex + 1}`)
    .replace(/[\r\n;]+/g, " ")
    .trim()
    .slice(0, 24);
  return clean || `Row ${rowIndex + 1}`;
}


export function buildMailMergeJobGroups(
  doc: PlotDocument,
  rows: CsvRow[],
  pens: Pen[],
  opts?: {
    optimize?: boolean;
    pauseBetweenPages?: boolean;
    includeCutInMain?: boolean;
  },
): JobGroup[] {
  const optimize = opts?.optimize ?? true;
  const pauseBetweenPages = opts?.pauseBetweenPages ?? true;
  const includeCutInMain = opts?.includeCutInMain ?? Boolean(doc.cut?.includeInMain);
  const out: JobGroup[] = [];
  const total = rows.length;

  for (let i = 0; i < total; i++) {
    const merged = renderMergedDocument(doc, rows[i], i);
    const activeObjects = includeCutInMain
      ? merged.objects
      : merged.objects.filter((o) => o.role !== "cut");
    let buckets = groupPathsByPasses(activeObjects, pens);
    if (optimize) {
      buckets = buckets.map((b) => ({ ...b, paths: optimizePaths(b.paths) }));
    }
    const pageGroups = expandPasses(buckets, doc.repeat);
    const summary = rowSummaryLabel(rows[i], i);
    const pageLabel = `Page ${i + 1}/${total}: ${summary}`;

    pageGroups.forEach((group, gi) => {
      const pauseBefore = i > 0 && gi === 0 && pauseBetweenPages;
      out.push({
        ...group,
        ...(pauseBefore ? { pauseBefore: true, pauseLabel: pageLabel } : {}),
      });
    });
  }

  return out;
}

export function csvField(value: string, delimiter: "," | ";" = ","): string {
  if (!/[",\r\n]/.test(value) && !value.includes(delimiter)) return value;
  return `"${value.replace(/"/g, '""')}"`;
}

const DEFAULT_SAMPLE_COLUMNS = [
  "Name",
  "First",
  "Last",
  "Table",
  "Seat",
  "Note",
  "Company",
  "City",
];

const SAMPLE_PEOPLE = [
  {
    name: "Alice Pratama",
    first: "Alice",
    last: "Pratama",
    table: "Table 1",
    seat: "A1",
    note: "Thank you for coming",
    company: "Nusantara Studio",
    city: "Jakarta",
    email: "alice@example.com",
    phone: "0812-1001",
    title: "Guest of honor",
    address: "12 Melati Street",
    date: "12 June 2027",
  },
  {
    name: "Budi Santoso",
    first: "Budi",
    last: "Santoso",
    table: "Table 2",
    seat: "B2",
    note: "Warmest regards",
    company: "Harbor Works",
    city: "Bandung",
    email: "budi@example.com",
    phone: "0813-2002",
    title: "Family guest",
    address: "8 Kenanga Street",
    date: "12 June 2027",
  },
  {
    name: "Citra Wijaya",
    first: "Citra",
    last: "Wijaya",
    table: "Table 3",
    seat: "C3",
    note: "See you on the dance floor",
    company: "Lotus Atelier",
    city: "Surabaya",
    email: "citra@example.com",
    phone: "0811-3003",
    title: "Plus one",
    address: "21 Anggrek Street",
    date: "12 June 2027",
  },
] as const;

const SAMPLE_EXTRAS = [
  ["VIP", "Gold pass", "Morning session", "North wing"],
  ["Family", "Silver pass", "Afternoon session", "East wing"],
  ["Friend", "Bronze pass", "Evening session", "West wing"],
] as const;

function columnKey(col: string): string {
  return col.trim().toLowerCase().replace(/[_-]+/g, " ");
}

function sampleCell(col: string, rowIndex: number, colIndex: number): string {
  const person = SAMPLE_PEOPLE[rowIndex % SAMPLE_PEOPLE.length];
  const key = columnKey(col);
  if (
    key === "last, first" ||
    key === "first, last" ||
    key.includes("full name") ||
    key.includes("nama lengkap")
  ) {
    return person.name;
  }
  if (key === "first" || key.includes("first name") || key.includes("nama depan")) {
    return person.first;
  }
  if (
    key === "last" ||
    key.includes("last name") ||
    key.includes("surname") ||
    key.includes("nama belakang")
  ) {
    return person.last;
  }
  if (key.includes("email") || key.includes("surel")) return person.email;
  if (
    key.includes("phone") ||
    key.includes("tel") ||
    key.includes("hp") ||
    key.includes("whatsapp")
  ) {
    return person.phone;
  }
  if (key.includes("company") || key.includes("perusahaan") || key.includes("organisasi")) {
    return person.company;
  }
  if (key.includes("city") || key.includes("kota")) return person.city;
  if (key.includes("address") || key.includes("alamat")) return person.address;
  if (key.includes("title") || key.includes("jabatan") || key.includes("role")) {
    return person.title;
  }
  if (key.includes("date") || key.includes("tanggal")) return person.date;
  if (key.includes("seat") || key.includes("kursi")) return person.seat;
  if (key.includes("table") || key.includes("meja")) return person.table;
  if (
    key.includes("note") ||
    key.includes("msg") ||
    key.includes("quote") ||
    key.includes("pesan")
  ) {
    return person.note;
  }
  if (key.includes("name") || key.includes("nama") || key.includes("guest")) {
    return person.name;
  }
  const extras = SAMPLE_EXTRAS[rowIndex % SAMPLE_EXTRAS.length];
  return extras[colIndex % extras.length] ?? `${col} ${rowIndex + 1}`;
}

/** Generates a 3-row sample CSV matching detected placeholders (or default columns). */
export function generateSampleCsv(placeholders: string[]): string {
  const cols = placeholders.length > 0 ? placeholders : DEFAULT_SAMPLE_COLUMNS;
  const headerLine = cols.map((col) => csvField(col)).join(",");
  const rowLines = SAMPLE_PEOPLE.map((_, ri) =>
    cols.map((col, ci) => csvField(sampleCell(col, ri, ci))).join(","),
  );
  return [headerLine, ...rowLines].join("\n");
}
