import { describe, expect, it } from "vitest";
import { id as ID } from "../../i18n/locales/id";
import { DEFAULT_MACHINE } from "../machine-defaults";
import { generatePlotterGcode } from "../gcode";
import { collectPlacedPaths } from "../document";
import { boundsOf } from "../geometry";
import { buildTemplateDocument, getTemplate, TEMPLATES } from "../templates";

describe("templates", () => {
  it("has unique ids and names", () => {
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length);
    expect(new Set(TEMPLATES.map((t) => t.name)).size).toBe(TEMPLATES.length);
  });

  it("has an Indonesian translation for every name and description", () => {
    const missing = TEMPLATES.flatMap((t) => [t.name, t.description]).filter((s) => !(s in ID));
    expect(missing).toEqual([]);
  });

  it("looks templates up by id", () => {
    expect(getTemplate("hello")?.id).toBe("hello");
    expect(getTemplate("nope")).toBeUndefined();
  });

  describe.each(TEMPLATES.map((t) => [t.id, t] as const))("%s", (_id, template) => {
    const doc = buildTemplateDocument(template, DEFAULT_MACHINE);

    it("produces objects that actually draw something", () => {
      expect(doc.objects.length).toBeGreaterThan(0);
      expect(collectPlacedPaths(doc).length).toBeGreaterThan(0);
    });

    it("fits inside the bed margins", () => {
      const b = boundsOf(collectPlacedPaths(doc));
      const m = DEFAULT_MACHINE;
      expect(b.minX).toBeGreaterThanOrEqual(m.margin - 0.01);
      expect(b.minY).toBeGreaterThanOrEqual(m.margin - 0.01);
      expect(b.maxX).toBeLessThanOrEqual(m.bedWidth - m.margin + 0.01);
      expect(b.maxY).toBeLessThanOrEqual(m.bedHeight - m.margin + 0.01);
    });

    it("exports G-code without a bed warning", () => {
      const { warning, gcode } = generatePlotterGcode(collectPlacedPaths(doc), DEFAULT_MACHINE);
      expect(warning).toBeNull();
      expect(gcode).toContain("G1");
    });

    it("gets fresh object ids on every build", () => {
      const again = buildTemplateDocument(template, DEFAULT_MACHINE);
      const first = new Set(doc.objects.map((o) => o.id));
      expect(again.objects.some((o) => first.has(o.id))).toBe(false);
    });
  });
});
