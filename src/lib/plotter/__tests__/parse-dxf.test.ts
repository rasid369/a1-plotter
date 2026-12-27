import { describe, expect, it } from "vitest";
import { DEFAULT_MACHINE } from "../defaults";
import { createImportObject } from "../document";
import { parseDxf, parseDxfLayers } from "../parse-dxf";
import { prepareSplitSvgObjects } from "../svg-import";
import { placeObject } from "../transform";

const SAMPLE_MULTI_LAYER_DXF = [
  "0", "SECTION",
  "2", "HEADER",
  "9", "$INSUNITS",
  "70", "4",
  "0", "ENDSEC",
  "0", "SECTION",
  "2", "TABLES",
  "0", "TABLE",
  "2", "LAYER",
  "0", "LAYER",
  "2", "CUTS",
  "62", "1",
  "0", "LAYER",
  "2", "ENGRAVE",
  "62", "5",
  "0", "ENDTAB",
  "0", "ENDSEC",
  "0", "SECTION",
  "2", "BLOCKS",
  "0", "BLOCK",
  "2", "BOLT",
  "10", "0",
  "20", "0",
  "0", "CIRCLE",
  "8", "0",
  "10", "0",
  "20", "0",
  "40", "2",
  "0", "ENDBLK",
  "0", "ENDSEC",
  "0", "SECTION",
  "2", "ENTITIES",
  // LINE on CUTS
  "0", "LINE",
  "8", "CUTS",
  "10", "0",
  "20", "0",
  "11", "40",
  "21", "0",
  // Closed LWPOLYLINE with bulge semicircle on CUTS
  "0", "LWPOLYLINE",
  "8", "CUTS",
  "70", "1",
  "10", "0",
  "20", "10",
  "42", "1",
  "10", "20",
  "20", "10",
  // ARC on ENGRAVE
  "0", "ARC",
  "8", "ENGRAVE",
  "10", "10",
  "20", "10",
  "40", "5",
  "50", "0",
  "51", "90",
  // ELLIPSE on ENGRAVE
  "0", "ELLIPSE",
  "8", "ENGRAVE",
  "10", "30",
  "20", "20",
  "11", "8",
  "21", "0",
  "40", "0.5",
  "41", "0",
  "42", "6.283185",
  // SPLINE on ENGRAVE
  "0", "SPLINE",
  "8", "ENGRAVE",
  "71", "2",
  "40", "0", "40", "0", "40", "0",
  "40", "1", "40", "1", "40", "1",
  "10", "0", "20", "0",
  "10", "10", "20", "15",
  "10", "20", "20", "0",
  // INSERT block BOLT on CUTS
  "0", "INSERT",
  "2", "BOLT",
  "8", "CUTS",
  "10", "15",
  "20", "25",
  "41", "2",
  "42", "2",
  "50", "0",
  "0", "ENDSEC",
  "0", "EOF",
].join("\n");

describe("CAD DXF Importer", () => {
  it("parses multi-layer DXF with ACI colors, LINE, LWPOLYLINE bulge, ARC, ELLIPSE, SPLINE, and BLOCK/INSERT", () => {
    const layers = parseDxfLayers(SAMPLE_MULTI_LAYER_DXF);
    expect(layers).toHaveLength(2);

    const cuts = layers.find((l) => l.name === "CUTS");
    const engrave = layers.find((l) => l.name === "ENGRAVE");
    expect(cuts).toBeDefined();
    expect(engrave).toBeDefined();
    expect(cuts?.color).toBe("#ef4444");
    expect(engrave?.color).toBe("#3b82f6");

    // CUTS has LINE + LWPOLYLINE + INSERT(BOLT circle) = 3 paths
    expect(cuts?.paths).toHaveLength(3);
    // Bulge LWPOLYLINE tessellates arc into > 4 points
    expect(cuts!.paths[1].length).toBeGreaterThan(6);
    // Inserted scaled BOLT circle centered at (15,25) with radius 2*2=4 -> maxX ~ 19
    const boltPts = cuts!.paths[2];
    const maxX = Math.max(...boltPts.map((p) => p.x));
    expect(maxX).toBeCloseTo(19, 1);

    // ENGRAVE has ARC + ELLIPSE + SPLINE = 3 paths
    expect(engrave?.paths).toHaveLength(3);
  });

  it("scales coordinates to millimeters based on $INSUNITS (inches -> mm)", () => {
    const inchDxf = [
      "0", "SECTION", "2", "HEADER",
      "9", "$INSUNITS", "70", "1",
      "0", "ENDSEC",
      "0", "SECTION", "2", "ENTITIES",
      "0", "LINE", "8", "0",
      "10", "0", "20", "0",
      "11", "2", "21", "0",
      "0", "ENDSEC", "0", "EOF",
    ].join("\n");
    const paths = parseDxf(inchDxf);
    expect(paths).toHaveLength(1);
    expect(paths[0][1].x).toBeCloseTo(50.8, 3);
  });

  it("tessellates non-mm ($INSUNITS = meters) bulge arcs & circles smoothly using mm scale and parses classic POLYLINE/VERTEX", () => {
    const meterDxf = [
      "0", "SECTION", "2", "HEADER",
      "9", "$INSUNITS", "70", "6",
      "0", "ENDSEC",
      "0", "SECTION", "2", "ENTITIES",
      // 100mm diameter semicircle in meters (0.0 -> 0.1m with bulge=1 -> r=0.05m = 50mm)
      "0", "LWPOLYLINE", "8", "ARC", "70", "0",
      "10", "0", "20", "0", "42", "1",
      "10", "0.1", "20", "0",
      // Classic POLYLINE/VERTEX/SEQEND square
      "0", "POLYLINE", "8", "POLY", "70", "1",
      "0", "VERTEX", "10", "0", "20", "0",
      "0", "VERTEX", "10", "0.02", "20", "0",
      "0", "VERTEX", "10", "0.02", "20", "0.02",
      "0", "SEQEND",
      "0", "endsec", "0", "eof",
    ].join("\n");
    const layers = parseDxfLayers(meterDxf);
    const arcLayer = layers.find((l) => l.name === "ARC");
    const polyLayer = layers.find((l) => l.name === "POLY");
    expect(arcLayer).toBeDefined();
    expect(arcLayer!.paths[0].length).toBeGreaterThan(20);
    expect(polyLayer).toBeDefined();
    expect(polyLayer!.paths[0]).toHaveLength(4);
    expect(polyLayer!.paths[0][1].x).toBeCloseTo(20, 2);
  });

  it("preserves Y-up CAD orientation (not flipped upside down) when placed on bed", () => {
    const triangleDxf = [
      "0", "SECTION", "2", "ENTITIES",
      "0", "LWPOLYLINE", "8", "OUTLINE", "70", "1",
      "10", "0", "20", "0",
      "10", "40", "20", "0",
      "10", "20", "20", "40",
      "0", "CIRCLE", "8", "HOLES",
      "10", "20", "20", "30", "40", "3",
      "0", "ENDSEC", "0", "EOF",
    ].join("\n");
    const layers = parseDxfLayers(triangleDxf);
    // Single-layer import with flipY = false
    const single = createImportObject("tri", "svg", layers[0].paths, DEFAULT_MACHINE, false);
    expect(single.transform.flipY).toBe(false);
    const placedSingle = placeObject(single)[0];
    // Vertex 0 & 1 are the horizontal base (lower Y), vertex 2 is the top apex (higher Y)
    expect(placedSingle[2].y).toBeGreaterThan(placedSingle[0].y + 30);

    // Multi-layer split with flipY = false: HOLES circle center stays ABOVE triangle base
    const { objects } = prepareSplitSvgObjects("tri", layers, DEFAULT_MACHINE, false);
    const outlinePlaced = placeObject(objects[0])[0];
    const holePlaced = placeObject(objects[1])[0];
    const baseY = outlinePlaced[0].y;
    const holeCenterY = holePlaced.reduce((s, p) => s + p.y, 0) / holePlaced.length;
    expect(holeCenterY).toBeGreaterThan(baseY + 20);
  });
});
