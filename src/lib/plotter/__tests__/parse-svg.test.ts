// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { boundsOf } from "../geometry";
import { parseSvgLayers, parseSvgText } from "../parse-svg";

const wrap = (inner: string, attrs = `viewBox="0 0 100 100"`) =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" ${attrs}>${inner}</svg>`;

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
    const maxY = Math.max(...p.map((q) => q.y));
    expect(maxY).toBeGreaterThan(30);
    expect(maxY).toBeLessThan(50);
  });

  it("reflects control points for smooth cubic (S) and quadratic (T) commands", () => {
    // First cubic ends with cp2 = (20, 40) at (30, 20), so S reflects cp1 to (40, 0) -> dips below y=20.
    const [cubic] = parseSvgText(wrap(`<path d="M0 20 C 10 40, 20 40, 30 20 S 50 0, 60 20"/>`));
    expect(Math.min(...cubic.map((q) => q.y))).toBeLessThan(15);

    // First quad has cp1 = (15, 0) ending at (30, 20), so T reflects cp1 to (45, 40) -> rises above y=20.
    const [quad] = parseSvgText(wrap(`<path d="M0 20 Q 15 0, 30 20 T 60 20"/>`));
    expect(Math.max(...quad.map((q) => q.y))).toBeGreaterThan(25);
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

  it("converts basic shapes including rounded rects", () => {
    const paths = parseSvgText(
      wrap(
        `<line x1="0" y1="0" x2="10" y2="10"/>` +
          `<rect x="20" y="20" width="10" height="5"/>` +
          `<rect x="35" y="20" width="20" height="10" rx="3"/>` +
          `<polyline points="0,0 5,5 10,0"/>` +
          `<polygon points="0,0 10,0 10,10"/>` +
          `<circle cx="50" cy="50" r="10"/>` +
          `<ellipse cx="70" cy="70" rx="10" ry="5"/>`,
      ),
    );
    expect(paths).toHaveLength(7);
    // Rounded rect should have curved corner points instead of just 5 vertices.
    expect(paths[2].length).toBeGreaterThan(8);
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

  it("applies rotate, matrix, skewX, and skewY transforms", () => {
    const [rot] = parseSvgText(
      wrap(`<line x1="10" y1="0" x2="20" y2="0" transform="rotate(90)"/>`),
    );
    expect(rot[0].x).toBeCloseTo(0, 5);
    expect(rot[0].y).toBeCloseTo(10, 5);
    expect(rot[1].x).toBeCloseTo(0, 5);
    expect(rot[1].y).toBeCloseTo(20, 5);

    const [rotPivot] = parseSvgText(
      wrap(`<line x1="20" y1="10" x2="30" y2="10" transform="rotate(90 10 10)"/>`),
    );
    expect(rotPivot[0].x).toBeCloseTo(10, 5);
    expect(rotPivot[0].y).toBeCloseTo(20, 5);

    const [mat] = parseSvgText(
      wrap(`<line x1="1" y1="2" x2="3" y2="4" transform="matrix(2 0 0 3 10 20)"/>`),
    );
    expect(mat[0]).toEqual({ x: 12, y: 26 });
    expect(mat[1]).toEqual({ x: 16, y: 32 });

    const [skew] = parseSvgText(
      wrap(`<line x1="0" y1="10" x2="10" y2="10" transform="skewX(45)"/>`),
    );
    expect(skew[0].x).toBeCloseTo(10, 4);
    expect(skew[1].x).toBeCloseTo(20, 4);
  });

  it("skips defs, clipPath, and hidden elements", () => {
    const paths = parseSvgText(
      wrap(
        `<defs><path d="M0 0 L50 50"/></defs>` +
          `<clipPath id="c"><rect x="0" y="0" width="20" height="20"/></clipPath>` +
          `<g display="none"><line x1="0" y1="0" x2="10" y2="10"/></g>` +
          `<line x1="0" y1="0" x2="10" y2="10" visibility="hidden"/>` +
          `<line x1="5" y1="5" x2="15" y2="5"/>`,
      ),
    );
    expect(paths).toHaveLength(1);
    expect(paths[0]).toEqual([
      { x: 5, y: 5 },
      { x: 15, y: 5 },
    ]);
  });

  it("scales coordinates to millimeters when root has physical units and viewBox", () => {
    const [p] = parseSvgText(
      wrap(`<line x1="0" y1="0" x2="100" y2="50"/>`, `width="50mm" height="25mm" viewBox="0 0 100 50"`),
    );
    expect(p[1].x).toBeCloseTo(50, 5);
    expect(p[1].y).toBeCloseTo(25, 5);

    const [inch] = parseSvgText(
      wrap(`<line x1="0" y1="0" x2="10" y2="0"/>`, `width="1in" height="1in" viewBox="0 0 10 10"`),
    );
    expect(inch[1].x).toBeCloseTo(25.4, 5);
  });

  it("throws on malformed XML", () => {
    expect(() => parseSvgText("<svg><path")).toThrow();
  });

  it("throws when the SVG has nothing to draw", () => {
    expect(() => parseSvgText(wrap(`<text>hello</text>`))).toThrow();
  });
});

describe("parseSvgLayers", () => {
  it("splits paths by inherited stroke/fill colors", () => {
    const layers = parseSvgLayers(
      wrap(
        `<g stroke="#d62828"><line x1="0" y1="0" x2="20" y2="0"/></g>` +
          `<path d="M0 10 L20 10" style="stroke: rgb(0, 0, 255); fill: none"/>` +
          `<line x1="0" y1="20" x2="20" y2="20" stroke="#d62828"/>`,
      ),
    );
    expect(layers).toHaveLength(2);
    expect(layers[0].color).toBe("#d62828");
    expect(layers[0].paths).toHaveLength(2);
    expect(layers[1].color).toBe("#0000ff");
    expect(layers[1].paths).toHaveLength(1);
  });

  it("splits by Inkscape layers when colors are identical", () => {
    const layers = parseSvgLayers(
      wrap(
        `<g inkscape:groupmode="layer" inkscape:label="Sketch" stroke="#000"><line x1="0" y1="0" x2="10" y2="0"/></g>` +
          `<g inkscape:groupmode="layer" inkscape:label="Details" stroke="#000"><line x1="0" y1="5" x2="10" y2="5"/></g>`,
      ),
    );
    expect(layers.map((l) => l.name)).toEqual(["Sketch", "Details"]);
    expect(layers[0].paths).toHaveLength(1);
    expect(layers[1].paths).toHaveLength(1);
  });
});
