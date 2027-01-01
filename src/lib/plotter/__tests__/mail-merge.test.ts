import { describe, expect, it } from "vitest";
import { DEFAULT_MACHINE } from "../defaults";
import { createTextObject, DEFAULT_TEXT_SOURCE, EMPTY_DOCUMENT } from "../document";
import { generatePlotterGcode } from "../gcode";
import { applyJobExtras } from "../gcode-extras";
import {
  buildMailMergeJobGroups,
  findTemplatePlaceholders,
  generateSampleCsv,
  parseCsv,
  renderMergedDocument,
  substituteTemplate,
} from "../mail-merge";
import { getPens } from "../pens";
import type { PlotDocument } from "../types";

function makeDoc(name: string): PlotDocument {
  return { ...EMPTY_DOCUMENT, name, objects: [] };
}

describe("CSV Batch Mail Merge", () => {
  it("parses RFC-4180 CSV with UTF-8 BOM, quoted commas, escaped quotes, and semicolons", () => {
    const csv =
      '\uFEFFName,Table,Note\r\n"Pratama, Alice",1,"He said ""Hello"""\r\nBudi,2,"Line 1\nLine 2"\r\n';
    const parsed = parseCsv(csv);
    expect(parsed.delimiter).toBe(",");
    expect(parsed.headers).toEqual(["Name", "Table", "Note"]);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toEqual({
      Name: "Pratama, Alice",
      Table: "1",
      Note: 'He said "Hello"',
    });
    expect(parsed.rows[1].Note).toBe("Line 1\nLine 2");

    const semi = parseCsv("Nama;Meja\nCitra;VIP 3\n");
    expect(semi.delimiter).toBe(";");
    expect(semi.rows[0]).toEqual({ Nama: "Citra", Meja: "VIP 3" });
  });

  it("detects unique {{placeholders}} and substitutes case-insensitively", () => {
    const doc = makeDoc("Cards");
    const t1 = createTextObject(
      { x: 100, y: 120 },
      { ...DEFAULT_TEXT_SOURCE, text: "Welcome, {{ Name }}!\nTable {{table}}" },
    );
    const t2 = createTextObject(
      { x: 100, y: 80 },
      { ...DEFAULT_TEXT_SOURCE, text: "Seat for {{name}}" },
    );
    doc.objects.push(t1, t2);

    expect(findTemplatePlaceholders(doc)).toEqual(["Name", "table"]);
    expect(
      substituteTemplate("Hi {{ NAME }}, seat {{Table}} ({{Unknown}})", {
        name: "Alice",
        table: "A4",
      }),
    ).toBe("Hi Alice, seat A4 ({{Unknown}})");
  });

  it("advances handwriting seed per row so every merged card is uniquely hand-written", () => {
    const doc = makeDoc("Notes");
    doc.objects.push(
      createTextObject(
        { x: 120, y: 120 },
        {
          ...DEFAULT_TEXT_SOURCE,
          text: "Thank you, {{Name}}",
          handwriting: { enabled: true, amount: 55, slant: 6, seed: 42 },
        },
      ),
    );
    const p0 = renderMergedDocument(doc, { Name: "Same" }, 0);
    const p1 = renderMergedDocument(doc, { Name: "Same" }, 1);
    expect(p0.objects[0].rawPaths).not.toEqual(p1.objects[0].rawPaths);
  });

  it("builds multi-page JobGroups with custom M117 & M400 U1 paper-swap pauses between rows", () => {
    const doc = makeDoc("Badges");
    doc.objects.push(
      createTextObject(
        { x: 120, y: 120 },
        { ...DEFAULT_TEXT_SOURCE, text: "{{Name}}" },
      ),
    );
    const rows = [{ Name: "Alice" }, { Name: "Budi" }, { Name: "Citra" }];
    const groups = buildMailMergeJobGroups(doc, rows, getPens(doc), {
      optimize: false,
      pauseBetweenPages: true,
    });
    expect(groups).toHaveLength(3);
    expect(groups[0].pauseBefore).toBeUndefined();
    expect(groups[1].pauseBefore).toBe(true);
    expect(groups[1].pauseLabel).toBe("Page 2/3: Budi");
    expect(groups[2].pauseBefore).toBe(true);
    expect(groups[2].pauseLabel).toBe("Page 3/3: Citra");

    const allPaths = groups.flatMap((g) => g.paths);
    const base = generatePlotterGcode(allPaths, DEFAULT_MACHINE, { sourceName: "Badges" });
    const finalGcode = applyJobExtras(base.gcode, DEFAULT_MACHINE, {
      groups: groups.map((g) => ({
        pen: g.pen,
        pathCount: g.paths.filter((p) => p.length >= 2).length,
        pauseBefore: g.pauseBefore,
        pauseLabel: g.pauseLabel,
      })),
      dryRun: false,
    });
    expect(finalGcode).toContain("; Page 2/3: Budi");
    expect(finalGcode).toContain("M117 Page 2/3: Budi");
    expect(finalGcode).toContain("M117 Page 3/3: Citra");
    const basePauses = (base.gcode.match(/M400 U1/g) ?? []).length;
    const finalPauses = (finalGcode.match(/M400 U1/g) ?? []).length;
    expect(finalPauses - basePauses).toBe(2);
  });

  it("generates a valid sample CSV matching detected placeholders", () => {
    const csv = generateSampleCsv(["GuestName", "Seat"]);
    const parsed = parseCsv(csv);
    expect(parsed.headers).toEqual(["GuestName", "Seat"]);
    expect(parsed.rows).toHaveLength(3);
  });

  it("quotes sample headers that contain a comma", () => {
    const csv = generateSampleCsv(["Last, First", "Table"]);
    expect(csv.split("\n")[0]).toBe('"Last, First",Table');
    const parsed = parseCsv(csv);
    expect(parsed.headers).toEqual(["Last, First", "Table"]);
    expect(parsed.rows[0]["Last, First"]).toBe("Alice Pratama");
    expect(parsed.rows[0].Table).toBe("Table 1");
  });

  it("builds a default sample CSV with more than three columns", () => {
    const parsed = parseCsv(generateSampleCsv([]));
    expect(parsed.headers.length).toBeGreaterThan(3);
    expect(parsed.rows).toHaveLength(3);
    expect(new Set(Object.values(parsed.rows[0])).size).toBe(parsed.headers.length);
    expect(parsed.rows[0]).not.toEqual(parsed.rows[1]);
  });

  it("fills extra placeholder columns with distinct sample values", () => {
    const parsed = parseCsv(
      generateSampleCsv(["Name", "First", "Last", "Table", "Seat", "Email", "Company"]),
    );
    expect(parsed.headers).toEqual([
      "Name",
      "First",
      "Last",
      "Table",
      "Seat",
      "Email",
      "Company",
    ]);
    const row = parsed.rows[0];
    expect(row.Name).toBe("Alice Pratama");
    expect(row.First).toBe("Alice");
    expect(row.Last).toBe("Pratama");
    expect(row.Table).toBe("Table 1");
    expect(row.Seat).not.toBe(row.Table);
    expect(row.Email).toMatch(/@/);
    expect(row.Company).toBeTruthy();
    expect(new Set(Object.values(row)).size).toBe(parsed.headers.length);
  });
});
