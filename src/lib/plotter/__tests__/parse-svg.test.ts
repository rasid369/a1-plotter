// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { boundsOf } from "../geometry";
import { parseSvgText } from "../parse-svg";

const wrap = (inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${inner}</svg>`;

describe("parseSvgText", () => {
  it("parses a straight path", () => {
    const paths = parseSvgText(wrap(`<path d="M10 10 L50 10 L50 40"/>`));
    expect(paths).toHaveLength(1);
    expect(paths[0][0]).toEqual({ x: 10, y: 10 });
    expect(paths[0][paths[0].length - 1]).toEqual({ x: 50, y: 40 });
  });

  it("handles relative commands and closepath", () => {
    const [p] = parseSvgText(wrap(`<path d="M10 10 h20 v20 h-20 z"/>`));
    const b = boundsOf([p]);
    expect([b.minX, b.minY, b.maxX, b.maxY]).toEqual([10, 10, 30, 30]);
    expect(p[0]).toEqual(p[p.length - 1]);
  });

  it("flattens cubic bezier curves through their end points", () => {
    const [p] = parseSvgText(wrap(`<path d="M0 0 C 0 50, 50 50, 50 0"/>`));
    expect(p.length).toBeGreaterThan(4);
    expect(p[0]).toEqual({ x: 0, y: 0 });
    const last = p[p.length - 1];
    expect(last.x).toBeCloseTo(50, 6);
    expect(last.y).toBeCloseTo(0, 6);
    // the curve bulges towards +y but never reaches the control points' y
    const maxY = Math.max(...p.map((q) => q.y));
    expect(maxY).toBeGreaterThan(30);
    expect(maxY).toBeLessThan(50);
  });

  it("flattens arcs", () => {
    const [p] = parseSvgText(wrap(`<path d="M10 50 A 40 40 0 0 1 90 50"/>`));
    expect(p.length).toBeGreaterThan(4);
    const last = p[p.length - 1];
    expect(last.x).toBeCloseTo(90, 4);
    expect(last.y).toBeCloseTo(50, 4);
    for (const q of p) expect(Math.hypot(q.x - 50, q.y - 50)).toBeCloseTo(40, 1);
  });

  it("splits sub-paths into separate polylines", () => {
    const paths = parseSvgText(wrap(`<path d="M0 0 L10 0 M20 20 L30 20"/>`));
    expect(paths).toHaveLength(2);
  });

  it("converts basic shapes", () => {
    const paths = parseSvgText(
      wrap(
        `<line x1="0" y1="0" x2="10" y2="10"/>` +
          `<rect x="20" y="20" width="10" height="5"/>` +
          `<polyline points="0,0 5,5 10,0"/>` +
          `<polygon points="0,0 10,0 10,10"/>` +
          `<circle cx="50" cy="50" r="10"/>` +
          `<ellipse cx="70" cy="70" rx="10" ry="5"/>`,
      ),
    );
    expect(paths).toHaveLength(6);
  });

  it("closes polygons", () => {
    const [p] = parseSvgText(wrap(`<polygon points="0,0 10,0 10,10"/>`));
    expect(p[0]).toEqual(p[p.length - 1]);
  });

  it("builds circles with the right radius", () => {
    const [p] = parseSvgText(wrap(`<circle cx="50" cy="50" r="10"/>`));
    for (const q of p) expect(Math.hypot(q.x - 50, q.y - 50)).toBeCloseTo(10, 6);
  });

  it("applies translate and scale transforms, including on parent groups", () => {
    const [p] = parseSvgText(
      wrap(`<g transform="translate(10 20)"><path d="M0 0 L5 5" transform="scale(2)"/></g>`),
    );
    expect(p[0]).toEqual({ x: 10, y: 20 });
    expect(p[p.length - 1]).toEqual({ x: 20, y: 30 });
  });

  it("throws on malformed XML", () => {
    expect(() => parseSvgText("<svg><path")).toThrow();
  });

  it("throws when the SVG has nothing to draw", () => {
    expect(() => parseSvgText(wrap(`<text>hello</text>`))).toThrow();
  });
});
