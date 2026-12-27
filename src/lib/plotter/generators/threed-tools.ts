import { BUILTIN_OUTLINE_FONTS, ensureFont, getOutlineFont } from "../fonts";
import { hersheyTextPaths } from "../hershey";
import { outlineTextPaths } from "../outline-text";
import { makeNoise, makeRng } from "../rng";
import { closedRings, fillRings } from "../shape-ops";
import {
  add3,
  buildCapsuleMesh,
  buildCubeMesh,
  buildCylinderMesh,
  buildSphereMesh,
  buildTorusMesh,
  cross3,
  extractMeshEdges,
  len3,
  lerp3,
  norm3,
  projectPoint,
  projectPolylines3D,
  renderHeightFieldScanlines,
  renderLitMesh,
  scale3,
  sub3,
  v3,
  type Camera3D,
  type Tri3,
  type Vec3,
} from "../threed";
import type { Polyline, TextAlign } from "../types";
import { bool, num, str, type GeneratorTool } from "./types";
import { seedParam } from "./util";

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

// ---------------------------------------------------------------------------
// 1. Volume — wrap a 3D form in contour bands with hidden-line removal
// ---------------------------------------------------------------------------

function volumeEval(form: string, u: number, v: number, thickness: number): Vec3 {
  const a = u * TAU;
  switch (form) {
    case "torus": {
      const b = v * TAU;
      const r = 0.16 + thickness * 0.24;
      const R = 1 - r;
      const cr = R + r * Math.cos(b);
      return v3(cr * Math.cos(a), r * Math.sin(b), cr * Math.sin(a));
    }
    case "cone": {
      const r = Math.max(0.002, (1 - v) * 0.78);
      return v3(r * Math.cos(a), (v - 0.5) * 1.65, r * Math.sin(a));
    }
    case "cylinder": {
      const r = 0.65;
      return v3(r * Math.cos(a), (v - 0.5) * 1.65, r * Math.sin(a));
    }
    case "capsule": {
      const r = 0.52;
      const body = 0.85;
      const half = body * 0.5;
      if (v < 0.3) {
        const phi = -Math.PI * 0.5 + (v / 0.3) * (Math.PI * 0.5);
        return v3(r * Math.cos(phi) * Math.cos(a), -half + r * Math.sin(phi), r * Math.cos(phi) * Math.sin(a));
      }
      if (v > 0.7) {
        const phi = ((v - 0.7) / 0.3) * (Math.PI * 0.5);
        return v3(r * Math.cos(phi) * Math.cos(a), half + r * Math.sin(phi), r * Math.cos(phi) * Math.sin(a));
      }
      const t = (v - 0.3) / 0.4;
      return v3(r * Math.cos(a), -half + t * body, r * Math.sin(a));
    }
    default: {
      // Sphere
      const phi = (v - 0.5) * Math.PI;
      const cp = Math.cos(phi);
      return v3(cp * Math.cos(a), Math.sin(phi), cp * Math.sin(a));
    }
  }
}

function volumeOccluder(form: string, thickness: number): Tri3[] {
  switch (form) {
    case "torus": {
      const r = 0.16 + thickness * 0.24;
      return buildTorusMesh(28, 16, 1 - r, r);
    }
    case "cone":
      return buildCylinderMesh(24, 6, 0.002, 0.78, 1.65);
    case "cylinder":
      return buildCylinderMesh(24, 6, 0.65, 0.65, 1.65);
    case "capsule":
      return buildCapsuleMesh(24, 18, 0.52, 0.85);
    default:
      return buildSphereMesh(24, 16, 1, 1, 1);
  }
}

const volumeTool: GeneratorTool = {
  id: "volume",
  group: "threed",
  label: "Volume",
  description: "Wrap a 3D form in contour bands with hidden-line removal.",
  parametric: true,
  shuffleKeys: ["form", "wrap", "bands", "yaw", "pitch", "thickness", "hiddenLine", "showOutline"],
  presets: [
    {
      id: "classic-sphere",
      label: "Classic Sphere",
      values: { form: "sphere", wrap: "horizontal", bands: 28, yaw: 24, pitch: 22, hiddenLine: true },
    },
    {
      id: "striped-torus",
      label: "Striped Torus",
      values: { form: "torus", wrap: "both", bands: 24, yaw: 32, pitch: 38, thickness: 0.65, hiddenLine: true },
    },
    {
      id: "wire-capsule",
      label: "Wire Capsule",
      values: { form: "capsule", wrap: "vertical", bands: 22, yaw: 18, pitch: 26, hiddenLine: false },
    },
  ],
  params: [
    {
      id: "form",
      label: "Form",
      type: "select",
      default: "sphere",
      options: [
        { value: "sphere", label: "Sphere" },
        { value: "torus", label: "Torus" },
        { value: "cone", label: "Cone" },
        { value: "cylinder", label: "Cylinder" },
        { value: "capsule", label: "Capsule" },
      ],
    },
    {
      id: "wrap",
      label: "Wrap",
      type: "select",
      default: "horizontal",
      options: [
        { value: "horizontal", label: "Around" },
        { value: "vertical", label: "Over the top" },
        { value: "both", label: "Both" },
      ],
    },
    { id: "bands", label: "Bands", type: "number", default: 28, min: 4, max: 90, step: 1 },
    { id: "yaw", label: "Yaw", type: "number", default: 24, min: -180, max: 180, step: 5, suffix: "°" },
    { id: "pitch", label: "Pitch", type: "number", default: 22, min: -90, max: 90, step: 5, suffix: "°" },
    {
      id: "roll",
      label: "Roll",
      type: "number",
      default: 0,
      min: -180,
      max: 180,
      step: 5,
      suffix: "°",
      advanced: true,
    },
    {
      id: "smoothness",
      label: "Smoothness",
      type: "number",
      default: 80,
      min: 16,
      max: 240,
      step: 4,
      advanced: true,
    },
    {
      id: "thickness",
      label: "Tube thickness",
      type: "number",
      default: 0.55,
      min: 0.15,
      max: 0.95,
      step: 0.05,
      digits: 2,
      advanced: true,
      when: (p) => str(p, "form") === "torus",
    },
    {
      id: "hiddenLine",
      label: "Hide back lines",
      hint: "Removes lines on the far side of the 3D solid.",
      type: "toggle",
      default: true,
      advanced: true,
    },
    {
      id: "showOutline",
      label: "Show silhouette",
      type: "toggle",
      default: true,
      advanced: true,
    },
  ],
  run: (p) => {
    const form = str(p, "form");
    const wrap = str(p, "wrap");
    const bands = Math.max(2, Math.round(num(p, "bands")));
    const segs = Math.max(16, Math.round(num(p, "smoothness")));
    const thickness = num(p, "thickness");
    const cam: Camera3D = {
      yaw: num(p, "yaw"),
      pitch: num(p, "pitch"),
      roll: num(p, "roll"),
      perspective: 0.14,
    };
    const curves: Vec3[][] = [];

    if (wrap === "horizontal" || wrap === "both") {
      const closed = form === "torus";
      for (let b = 0; b < bands; b++) {
        const v = closed ? b / bands : (b + 0.5) / bands;
        const pts: Vec3[] = [];
        for (let i = 0; i <= segs; i++) {
          pts.push(volumeEval(form, i / segs, v, thickness));
        }
        curves.push(pts);
      }
    }
    if (wrap === "vertical" || wrap === "both") {
      const count = wrap === "both" ? Math.max(4, Math.round(bands * 0.65)) : bands;
      const vSteps = Math.max(16, Math.round(segs * 0.75));
      for (let b = 0; b < count; b++) {
        const u = b / count;
        const pts: Vec3[] = [];
        for (let j = 0; j <= vSteps; j++) {
          pts.push(volumeEval(form, u, j / vSteps, thickness));
        }
        curves.push(pts);
      }
    }

    const occluder = volumeOccluder(form, thickness);
    if (bool(p, "showOutline")) {
      curves.push(...extractMeshEdges(occluder, cam, { onlyCreases: true, creaseDeg: 32 }));
    }

    return projectPolylines3D(curves, cam, {
      occluders: occluder,
      hiddenLines: bool(p, "hiddenLine"),
      sampleStep: 0.032,
      eps: 0.022,
    });
  },
};

// ---------------------------------------------------------------------------
// 2. Solid — Platonic solids with explode, extrude, twist & vertex dots
// ---------------------------------------------------------------------------

type PolyData = { verts: Vec3[]; faces: number[][] };

function platonicData(kind: string): PolyData {
  const phi = (1 + Math.sqrt(5)) / 2;
  switch (kind) {
    case "tetrahedron": {
      const verts = [
        norm3(v3(1, 1, 1)),
        norm3(v3(-1, -1, 1)),
        norm3(v3(-1, 1, -1)),
        norm3(v3(1, -1, -1)),
      ];
      return {
        verts,
        faces: [
          [0, 1, 2],
          [0, 3, 1],
          [0, 2, 3],
          [1, 3, 2],
        ],
      };
    }
    case "cube": {
      const verts = [
        v3(-1, -1, -1),
        v3(1, -1, -1),
        v3(1, 1, -1),
        v3(-1, 1, -1),
        v3(-1, -1, 1),
        v3(1, -1, 1),
        v3(1, 1, 1),
        v3(-1, 1, 1),
      ].map(norm3);
      return {
        verts,
        faces: [
          [4, 5, 6, 7],
          [1, 0, 3, 2],
          [5, 1, 2, 6],
          [0, 4, 7, 3],
          [7, 6, 2, 3],
          [0, 1, 5, 4],
        ],
      };
    }
    case "octahedron": {
      const verts = [
        v3(1, 0, 0),
        v3(-1, 0, 0),
        v3(0, 1, 0),
        v3(0, -1, 0),
        v3(0, 0, 1),
        v3(0, 0, -1),
      ];
      return {
        verts,
        faces: [
          [0, 2, 4],
          [2, 1, 4],
          [1, 3, 4],
          [3, 0, 4],
          [2, 0, 5],
          [1, 2, 5],
          [3, 1, 5],
          [0, 3, 5],
        ],
      };
    }
    case "dodecahedron": {
      const inv = 1 / phi;
      const raw: Vec3[] = [
        v3(-1, -1, -1), v3(-1, -1, 1), v3(-1, 1, -1), v3(-1, 1, 1),
        v3(1, -1, -1), v3(1, -1, 1), v3(1, 1, -1), v3(1, 1, 1),
        v3(0, -inv, -phi), v3(0, -inv, phi), v3(0, inv, -phi), v3(0, inv, phi),
        v3(-inv, -phi, 0), v3(-inv, phi, 0), v3(inv, -phi, 0), v3(inv, phi, 0),
        v3(-phi, 0, -inv), v3(phi, 0, -inv), v3(-phi, 0, inv), v3(phi, 0, inv),
      ];
      const verts = raw.map(norm3);
      const faces = [
        [3, 11, 9, 1, 18], [7, 19, 5, 9, 11], [7, 11, 3, 13, 15],
        [7, 15, 6, 17, 19], [5, 19, 17, 4, 14], [5, 14, 12, 1, 9],
        [1, 12, 0, 16, 18], [3, 18, 16, 2, 13], [13, 2, 10, 6, 15],
        [6, 10, 8, 4, 17], [4, 8, 0, 12, 14], [0, 8, 10, 2, 16],
      ];
      return { verts, faces };
    }
    default: {
      // Icosahedron
      const raw: Vec3[] = [
        v3(-1, phi, 0), v3(1, phi, 0), v3(-1, -phi, 0), v3(1, -phi, 0),
        v3(0, -1, phi), v3(0, 1, phi), v3(0, -1, -phi), v3(0, 1, -phi),
        v3(phi, 0, -1), v3(phi, 0, 1), v3(-phi, 0, -1), v3(-phi, 0, 1),
      ];
      const verts = raw.map(norm3);
      const faces = [
        [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
        [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
        [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
        [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
      ];
      return { verts, faces };
    }
  }
}

function twistPt(p: Vec3, twistDeg: number): Vec3 {
  if (Math.abs(twistDeg) < 1e-4) return p;
  const a = p.y * twistDeg * DEG;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  return v3(p.x * ca - p.z * sa, p.y, p.x * sa + p.z * ca);
}

const solidTool: GeneratorTool = {
  id: "solid",
  group: "threed",
  label: "Solid",
  description: "Platonic solids you can explode, extrude, twist, and mark with vertices.",
  parametric: true,
  shuffleKeys: ["solid", "explode", "extrude", "twist", "bulge", "yaw", "pitch", "showVertices"],
  presets: [
    {
      id: "exploded-icosa",
      label: "Exploded Icosa",
      values: { solid: "icosahedron", explode: 0.28, extrude: 0.14, twist: 0, bulge: 0, yaw: 28, pitch: 22 },
    },
    {
      id: "twisted-cube",
      label: "Twisted Cube",
      values: { solid: "cube", explode: 0.12, extrude: 0.2, twist: 35, bulge: 0.1, yaw: 36, pitch: 28 },
    },
    {
      id: "spiky-octa",
      label: "Spiky Octa",
      values: { solid: "octahedron", explode: 0.08, extrude: 0.45, twist: 15, bulge: 0.25, showVertices: true },
    },
  ],
  params: [
    {
      id: "solid",
      label: "Solid",
      type: "select",
      default: "icosahedron",
      options: [
        { value: "tetrahedron", label: "Tetrahedron" },
        { value: "cube", label: "Cube" },
        { value: "octahedron", label: "Octahedron" },
        { value: "icosahedron", label: "Icosahedron" },
        { value: "dodecahedron", label: "Dodecahedron" },
      ],
    },
    { id: "explode", label: "Explode", type: "number", default: 0.12, min: 0, max: 1.2, step: 0.04, digits: 2 },
    { id: "extrude", label: "Extrude faces", type: "number", default: 0.1, min: 0, max: 1.2, step: 0.04, digits: 2 },
    { id: "twist", label: "Twist", type: "number", default: 0, min: -180, max: 180, step: 5, suffix: "°" },
    { id: "yaw", label: "Yaw", type: "number", default: 28, min: -180, max: 180, step: 5, suffix: "°" },
    { id: "pitch", label: "Pitch", type: "number", default: 22, min: -90, max: 90, step: 5, suffix: "°" },
    { id: "bulge", label: "Bulge / invert", type: "number", default: 0, min: -0.8, max: 0.8, step: 0.05, digits: 2, advanced: true },
    { id: "roll", label: "Roll", type: "number", default: 0, min: -180, max: 180, step: 5, suffix: "°", advanced: true },
    { id: "hiddenLine", label: "Hide back lines", type: "toggle", default: true, advanced: true },
    { id: "showEdges", label: "Show edges", type: "toggle", default: true, advanced: true },
    { id: "showFaces", label: "Show face insets", type: "toggle", default: false, advanced: true },
    { id: "showVertices", label: "Corner points", type: "toggle", default: false, advanced: true },
  ],
  run: (p) => {
    const data = platonicData(str(p, "solid"));
    const explode = num(p, "explode");
    const extrude = num(p, "extrude");
    const twist = num(p, "twist");
    const bulge = num(p, "bulge");
    const showEdges = bool(p, "showEdges");
    const showFaces = bool(p, "showFaces");
    const showVertices = bool(p, "showVertices");
    const cam: Camera3D = {
      yaw: num(p, "yaw"),
      pitch: num(p, "pitch"),
      roll: num(p, "roll"),
      perspective: 0.16,
    };

    const occluders: Tri3[] = [];
    const curves: Vec3[][] = [];
    const vertexDots: Vec3[] = [];

    for (const face of data.faces) {
      const fVerts = face.map((idx) => data.verts[idx]);
      const center = scale3(
        fVerts.reduce((acc, pt) => add3(acc, pt), v3(0, 0, 0)),
        1 / fVerts.length,
      );
      const normal = norm3(center);
      const shifted = fVerts.map((pt) => {
        const out = add3(pt, scale3(normal, explode));
        const bulged = add3(out, scale3(norm3(out), bulge * 0.45));
        return twistPt(bulged, twist);
      });
      const shiftedCenter = twistPt(
        add3(center, scale3(normal, explode + extrude + bulge * 0.6)),
        twist,
      );

      // Build occluder triangles & edge loops
      if (extrude > 0.005) {
        const insetScale = 0.62;
        const topRing = shifted.map((pt) =>
          add3(lerp3(shiftedCenter, pt, insetScale), scale3(normal, extrude * 0.25)),
        );
        for (let i = 0; i < shifted.length; i++) {
          const j = (i + 1) % shifted.length;
          occluders.push(
            [shifted[i], shifted[j], topRing[j]],
            [shifted[i], topRing[j], topRing[i]],
          );
          if (showEdges) {
            curves.push([shifted[i], shifted[j]], [topRing[i], topRing[j]], [shifted[i], topRing[i]]);
          }
        }
        // Cap top
        for (let i = 1; i < topRing.length - 1; i++) {
          occluders.push([topRing[0], topRing[i], topRing[i + 1]]);
        }
        if (showFaces) {
          const inner = topRing.map((pt) => lerp3(shiftedCenter, pt, 0.5));
          curves.push([...inner, inner[0]]);
        }
        if (showVertices) vertexDots.push(...topRing);
      } else {
        for (let i = 1; i < shifted.length - 1; i++) {
          occluders.push([shifted[0], shifted[i], shifted[i + 1]]);
        }
        if (showEdges) {
          curves.push([...shifted, shifted[0]]);
        }
        if (showFaces) {
          const inner = shifted.map((pt) => lerp3(shiftedCenter, pt, 0.65));
          curves.push([...inner, inner[0]]);
        }
      }
      if (showVertices) vertexDots.push(...shifted);
    }

    const out = projectPolylines3D(curves, cam, {
      occluders,
      hiddenLines: bool(p, "hiddenLine"),
      sampleStep: 0.03,
      eps: 0.02,
    });

    if (showVertices) {
      const seen = new Set<string>();
      const r = 0.03;
      for (const pt of vertexDots) {
        const proj = projectPoint(pt, cam);
        const key = `${Math.round(proj.x * 100)},${Math.round(proj.y * 100)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const ring: Polyline = [];
        for (let i = 0; i <= 8; i++) {
          const a = (i / 8) * TAU;
          ring.push({ x: proj.x + Math.cos(a) * r, y: proj.y + Math.sin(a) * r });
        }
        out.push(ring);
      }
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// 3. Relief — procedural 3D height field drawn as occluded scanlines
// ---------------------------------------------------------------------------

const reliefTool: GeneratorTool = {
  id: "relief",
  group: "threed",
  label: "Relief",
  description: "Lift contour scanlines out of a procedural 3D height field.",
  parametric: true,
  shuffleKeys: ["field", "scanlines", "relief", "frequency", "seed", "invert", "yaw", "pitch"],
  presets: [
    {
      id: "alpine-ridge",
      label: "Alpine Ridge",
      values: { field: "terrain", scanlines: 56, relief: 0.45, frequency: 2.8, invert: false, yaw: 0, pitch: 44 },
    },
    {
      id: "desert-dunes",
      label: "Desert Dunes",
      values: { field: "dunes", scanlines: 64, relief: 0.35, frequency: 3.4, invert: false, yaw: 18, pitch: 40 },
    },
    {
      id: "impact-crater",
      label: "Impact Crater",
      values: { field: "crater", scanlines: 60, relief: 0.5, frequency: 2.2, invert: false, yaw: 0, pitch: 48 },
    },
    {
      id: "ripple-bowl",
      label: "Ripple Bowl",
      values: { field: "waves", scanlines: 54, relief: 0.38, frequency: 4.5, invert: false, yaw: 12, pitch: 42 },
    },
  ],
  params: [
    {
      id: "field",
      label: "Field",
      type: "select",
      default: "terrain",
      options: [
        { value: "terrain", label: "Terrain" },
        { value: "dunes", label: "Dunes" },
        { value: "crater", label: "Crater" },
        { value: "bowl", label: "Bowl" },
        { value: "waves", label: "Waves" },
      ],
    },
    { id: "scanlines", label: "Scanlines", type: "number", default: 56, min: 8, max: 160, step: 2 },
    { id: "relief", label: "Relief height", type: "number", default: 0.42, min: 0.05, max: 1.4, step: 0.05, digits: 2 },
    { id: "frequency", label: "Frequency", type: "number", default: 2.8, min: 0.5, max: 10, step: 0.2, digits: 1 },
    seedParam(),
    { id: "samples", label: "Sample detail", type: "number", default: 120, min: 24, max: 260, step: 8, advanced: true },
    { id: "depthRatio", label: "Depth ratio", type: "number", default: 0.75, min: 0.25, max: 1.5, step: 0.05, digits: 2, advanced: true },
    { id: "yaw", label: "Yaw", type: "number", default: 0, min: -90, max: 90, step: 5, suffix: "°", advanced: true },
    { id: "pitch", label: "Pitch", type: "number", default: 44, min: 10, max: 80, step: 4, suffix: "°", advanced: true },
    { id: "invert", label: "Invert height", type: "toggle", default: false, advanced: true },
    { id: "occlude", label: "Hide occluded lines", type: "toggle", default: true, advanced: true },
  ],
  run: (p) => {
    const field = str(p, "field");
    const rows = Math.max(4, Math.round(num(p, "scanlines")));
    const cols = Math.max(16, Math.round(num(p, "samples")));
    const freq = num(p, "frequency");
    const inv = bool(p, "invert") ? -1 : 1;
    const noise = makeNoise(makeRng(num(p, "seed")));

    const grid: number[][] = [];
    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1) - 0.5;
      const row: number[] = [];
      for (let c = 0; c < cols; c++) {
        const u = c / (cols - 1) - 0.5;
        const dist = Math.hypot(u, v);
        let h = 0;
        switch (field) {
          case "dunes": {
            const warp = noise(u * freq * 0.7, v * freq * 0.7) * 0.4;
            h =
              Math.sin((u * 0.8 + v * 0.6 + warp) * freq * Math.PI * 1.4) * 0.5 +
              0.5 +
              noise(u * freq * 1.8, v * freq * 1.8) * 0.25;
            break;
          }
          case "crater": {
            const rim = Math.exp(-Math.pow((dist - 0.24) / 0.08, 2));
            const pit = -0.65 * Math.exp(-Math.pow(dist / 0.19, 2));
            const rough = noise(u * freq * 2.2, v * freq * 2.2) * 0.18;
            h = rim + pit + rough;
            break;
          }
          case "bowl": {
            const env = Math.max(0, 1 - dist * 2.1);
            h = (1 - Math.cos(env * Math.PI)) * 0.5 * -1 + 0.6 + noise(u * freq, v * freq) * 0.1;
            break;
          }
          case "waves": {
            h =
              Math.cos(dist * freq * Math.PI * 2.4) * Math.exp(-dist * 1.9) +
              0.15 * Math.sin(u * freq * 3) * Math.cos(v * freq * 3);
            break;
          }
          default: {
            // Terrain: multi-octave fBM with soft border fade
            const f1 = noise(u * freq, v * freq);
            const f2 = 0.5 * noise(u * freq * 2.1 + 7.1, v * freq * 2.1 - 3.4);
            const f3 = 0.25 * noise(u * freq * 4.3 - 2.3, v * freq * 4.3 + 5.7);
            const edge = Math.max(0, 1 - Math.pow(dist * 2.15, 2.2));
            h = (f1 + f2 + f3) * (0.35 + 0.65 * edge);
            break;
          }
        }
        row.push(h * inv);
      }
      grid.push(row);
    }

    return renderHeightFieldScanlines(grid, {
      width: 1.6,
      depth: 1.6 * num(p, "depthRatio"),
      heightScale: num(p, "relief"),
      yaw: num(p, "yaw"),
      pitch: num(p, "pitch"),
      occlude: bool(p, "occlude"),
    });
  },
};

// ---------------------------------------------------------------------------
// 4. Extrusion — sweep a 2D profile along a 3D spine
// ---------------------------------------------------------------------------

function evalSpine(spine: string, t: number, turns: number): Vec3 {
  switch (spine) {
    case "ring": {
      const a = t * TAU;
      return v3(0.75 * Math.cos(a), 0, 0.75 * Math.sin(a));
    }
    case "arc": {
      const a = (t - 0.5) * Math.PI * 1.25;
      return v3(0.85 * Math.sin(a), 0.85 * Math.cos(a) - 0.3, 0.15 * Math.sin(t * Math.PI));
    }
    case "wave": {
      const x = (t - 0.5) * 1.8;
      return v3(x, 0.32 * Math.sin(t * TAU * turns), 0.24 * Math.cos(t * TAU * turns));
    }
    default: {
      // Helix
      const a = t * TAU * turns;
      return v3(0.45 * Math.cos(a), (t - 0.5) * 1.5, 0.45 * Math.sin(a));
    }
  }
}

function evalProfile(profile: string, u: number, sides: number, radius: number): { x: number; y: number } {
  if (profile === "star") {
    const pts = Math.max(3, Math.round(sides));
    const idx = u * pts * 2;
    const i0 = Math.floor(idx) % (pts * 2);
    const i1 = (i0 + 1) % (pts * 2);
    const f = idx - Math.floor(idx);
    const r0 = i0 % 2 === 0 ? radius : radius * 0.46;
    const r1 = i1 % 2 === 0 ? radius : radius * 0.46;
    const a0 = (i0 / (pts * 2)) * TAU;
    const a1 = (i1 / (pts * 2)) * TAU;
    return {
      x: r0 * Math.cos(a0) * (1 - f) + r1 * Math.cos(a1) * f,
      y: r0 * Math.sin(a0) * (1 - f) + r1 * Math.sin(a1) * f,
    };
  }
  const a = u * TAU;
  return { x: radius * Math.cos(a), y: radius * Math.sin(a) };
}

const extrusionTool: GeneratorTool = {
  id: "extrusion",
  group: "threed",
  label: "Extrusion",
  description: "Sweep a 2D cross-section profile along a 3D spine to build a tube.",
  parametric: true,
  shuffleKeys: ["profile", "spine", "sides", "instances", "twist", "taper", "turns", "yaw", "pitch"],
  presets: [
    {
      id: "twisted-helix",
      label: "Twisted Helix",
      values: { profile: "polygon", spine: "helix", sides: 6, instances: 42, twist: 180, taper: 0.25, turns: 2 },
    },
    {
      id: "star-ring",
      label: "Star Ring",
      values: { profile: "star", spine: "ring", sides: 5, instances: 48, twist: 144, taper: 0, turns: 1 },
    },
    {
      id: "wave-ribbon",
      label: "Wave Ribbon",
      values: { profile: "circle", spine: "wave", sides: 12, instances: 44, twist: 60, taper: 0.35, turns: 1.5 },
    },
  ],
  params: [
    {
      id: "profile",
      label: "Profile",
      type: "select",
      default: "polygon",
      options: [
        { value: "circle", label: "Circle" },
        { value: "polygon", label: "Polygon" },
        { value: "star", label: "Star" },
        { value: "donut", label: "Donut" },
      ],
    },
    {
      id: "spine",
      label: "Spine",
      type: "select",
      default: "helix",
      options: [
        { value: "helix", label: "Helix" },
        { value: "ring", label: "Ring" },
        { value: "arc", label: "Arc" },
        { value: "wave", label: "Wave" },
      ],
    },
    { id: "instances", label: "Rings", type: "number", default: 40, min: 6, max: 120, step: 2 },
    { id: "twist", label: "Twist", type: "number", default: 120, min: -720, max: 720, step: 15, suffix: "°" },
    { id: "yaw", label: "Yaw", type: "number", default: 28, min: -180, max: 180, step: 5, suffix: "°" },
    { id: "pitch", label: "Pitch", type: "number", default: 24, min: -90, max: 90, step: 5, suffix: "°" },
    { id: "sides", label: "Sides", type: "number", default: 8, min: 3, max: 32, step: 1, advanced: true },
    { id: "width", label: "Profile width", type: "number", default: 0.22, min: 0.05, max: 0.5, step: 0.02, digits: 2, advanced: true },
    { id: "turns", label: "Turns", type: "number", default: 1.8, min: 0.5, max: 5, step: 0.1, digits: 1, advanced: true },
    { id: "taper", label: "Taper", type: "number", default: 0.15, min: -0.7, max: 0.8, step: 0.05, digits: 2, advanced: true },
    { id: "scaleWave", label: "Scale wave", type: "number", default: 0, min: 0, max: 0.6, step: 0.05, digits: 2, advanced: true },
    { id: "showProfiles", label: "Show profile rings", type: "toggle", default: true, advanced: true },
    { id: "continuous", label: "Longitudinal rails", type: "toggle", default: true, advanced: true },
    { id: "hiddenLine", label: "Hide back lines", type: "toggle", default: true, advanced: true },
  ],
  run: (p) => {
    const profile = str(p, "profile");
    const spine = str(p, "spine");
    const ringsCount = Math.max(4, Math.round(num(p, "instances")));
    const rawSides = Math.max(3, Math.round(num(p, "sides")));
    const sides = profile === "circle" ? Math.max(16, rawSides) : profile === "star" ? rawSides * 2 : rawSides;
    const baseR = num(p, "width");
    const twistRad = num(p, "twist") * DEG;
    const taper = num(p, "taper");
    const turns = num(p, "turns");
    const scaleWave = num(p, "scaleWave");
    const closedSpine = spine === "ring";
    const cam: Camera3D = { yaw: num(p, "yaw"), pitch: num(p, "pitch"), perspective: 0.15 };

    const rings: Vec3[][] = [];
    const innerRings: Vec3[][] = [];

    for (let i = 0; i <= ringsCount; i++) {
      const t = closedSpine ? i / ringsCount : i / ringsCount;
      const c = evalSpine(spine, t, turns);
      const cNext = evalSpine(spine, Math.min(1, t + 0.004), turns);
      const cPrev = evalSpine(spine, Math.max(0, t - 0.004), turns);
      const tangent = norm3(sub3(cNext, cPrev));
      const up = Math.abs(tangent.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0);
      const normal = norm3(cross3(up, tangent));
      const binormal = norm3(cross3(tangent, normal));

      const sTaper = Math.max(0.12, 1 - taper * t);
      const sWave = 1 + scaleWave * Math.sin(t * TAU * 3);
      const rNow = baseR * sTaper * sWave;
      const tw = twistRad * t;
      const ct = Math.cos(tw);
      const st = Math.sin(tw);

      const makeRing = (rad: number): Vec3[] => {
        const ring: Vec3[] = [];
        for (let k = 0; k <= sides; k++) {
          const u = k / sides;
          const pt2 = evalProfile(profile === "donut" ? "circle" : profile, u, rawSides, rad);
          const rx = pt2.x * ct - pt2.y * st;
          const ry = pt2.x * st + pt2.y * ct;
          ring.push(add3(c, add3(scale3(normal, rx), scale3(binormal, ry))));
        }
        return ring;
      };

      rings.push(makeRing(rNow));
      if (profile === "donut") innerRings.push(makeRing(rNow * 0.45));
    }

    const occluders: Tri3[] = [];
    for (let i = 0; i < rings.length - 1; i++) {
      for (let k = 0; k < sides; k++) {
        const a = rings[i][k];
        const b = rings[i][k + 1];
        const c = rings[i + 1][k + 1];
        const d = rings[i + 1][k];
        occluders.push([a, b, c], [a, c, d]);
      }
    }

    const curves: Vec3[][] = [];
    if (bool(p, "showProfiles")) {
      for (const r of rings) curves.push(r);
      for (const r of innerRings) curves.push(r);
    }
    if (bool(p, "continuous")) {
      const railStep = sides > 16 ? Math.ceil(sides / 12) : 1;
      for (let k = 0; k < sides; k += railStep) {
        const rail: Vec3[] = [];
        for (let i = 0; i < rings.length; i++) rail.push(rings[i][k]);
        curves.push(rail);
      }
    }

    return projectPolylines3D(curves, cam, {
      occluders,
      hiddenLines: bool(p, "hiddenLine"),
      sampleStep: 0.032,
      eps: 0.022,
    });
  },
};

// ---------------------------------------------------------------------------
// 5. Rendered Solid — lit 3D form drawn as tonal hatching + cast shadow
// ---------------------------------------------------------------------------

const renderedSolidTool: GeneratorTool = {
  id: "rendered-solid",
  group: "threed",
  label: "Rendered Solid",
  description: "Shade a lit 3D form with directional pen hatching and a cast shadow.",
  parametric: true,
  shuffleKeys: ["form", "hatching", "character", "lightAzimuth", "lightElevation", "yaw", "pitch", "seed"],
  presets: [
    {
      id: "studio-sphere",
      label: "Studio Sphere",
      values: { form: "sphere", hatching: "cross", character: "clean", lightAzimuth: 55, lightElevation: 42, castShadow: true },
    },
    {
      id: "pencil-torus",
      label: "Pencil Torus",
      values: { form: "torus", hatching: "single", character: "pencil", lightAzimuth: 115, lightElevation: 35, yaw: 26, pitch: 38 },
    },
    {
      id: "dramatic-cube",
      label: "Dramatic Cube",
      values: { form: "cube", hatching: "cross", character: "clean", lightAzimuth: 35, lightElevation: 28, yaw: 34, pitch: 26 },
    },
  ],
  params: [
    {
      id: "form",
      label: "Form",
      type: "select",
      default: "sphere",
      options: [
        { value: "sphere", label: "Sphere" },
        { value: "cube", label: "Cube" },
        { value: "cylinder", label: "Cylinder" },
        { value: "cone", label: "Cone" },
        { value: "torus", label: "Torus" },
      ],
    },
    {
      id: "hatching",
      label: "Hatching",
      type: "select",
      default: "cross",
      options: [
        { value: "cross", label: "Crosshatch" },
        { value: "single", label: "Single" },
        { value: "none", label: "Outline only" },
      ],
    },
    {
      id: "character",
      label: "Character",
      type: "select",
      default: "clean",
      options: [
        { value: "clean", label: "Clean" },
        { value: "pencil", label: "Pencil" },
      ],
    },
    { id: "lightAzimuth", label: "Light azimuth", type: "number", default: 60, min: -180, max: 180, step: 10, suffix: "°" },
    { id: "lightElevation", label: "Light elevation", type: "number", default: 40, min: 5, max: 85, step: 5, suffix: "°" },
    { id: "detail", label: "Mesh detail", type: "number", default: 18, min: 8, max: 36, step: 2, advanced: true },
    { id: "density", label: "Hatch density", type: "number", default: 1, min: 0.4, max: 2.5, step: 0.1, digits: 1, advanced: true },
    { id: "yaw", label: "Yaw", type: "number", default: 28, min: -180, max: 180, step: 5, suffix: "°", advanced: true },
    { id: "pitch", label: "Pitch", type: "number", default: 26, min: -85, max: 85, step: 5, suffix: "°", advanced: true },
    { id: "castShadow", label: "Cast shadow", type: "toggle", default: true, advanced: true },
    { id: "creases", label: "Outline creases", type: "toggle", default: true, advanced: true },
    { ...seedParam(), advanced: true },
  ],
  run: (p, ctx) => {
    const form = str(p, "form");
    const detail = Math.max(8, Math.round(num(p, "detail")));
    let tris: Tri3[];
    switch (form) {
      case "cube":
        tris = buildCubeMesh(1.3, 1.3, 1.3, 2);
        break;
      case "cylinder":
        tris = buildCylinderMesh(detail, 4, 0.65, 0.65, 1.5);
        break;
      case "cone":
        tris = buildCylinderMesh(detail, 4, 0.002, 0.78, 1.6);
        break;
      case "torus":
        tris = buildTorusMesh(detail + 6, Math.max(10, Math.round(detail * 0.75)), 0.72, 0.28);
        break;
      default:
        tris = buildSphereMesh(detail + 4, Math.max(10, Math.round(detail * 0.75)), 1, 1, 1);
    }

    const cam: Camera3D = {
      yaw: num(p, "yaw"),
      pitch: num(p, "pitch"),
      perspective: 0.14,
    };

    return renderLitMesh(tris, cam, {
      hatching: str(p, "hatching") as "none" | "single" | "cross",
      character: str(p, "character") as "clean" | "pencil",
      lightAzimuth: num(p, "lightAzimuth"),
      lightElevation: num(p, "lightElevation"),
      density: num(p, "density"),
      castShadow: bool(p, "castShadow"),
      creases: bool(p, "creases"),
      rng: ctx.rng,
    });
  },
};

// ---------------------------------------------------------------------------
// 6. 3D Letters — extruded real typeface outlines with opaque or see-through faces
// ---------------------------------------------------------------------------

function applyTextCase(raw: string, mode: string): string {
  switch (mode) {
    case "upper":
      return raw.toUpperCase();
    case "lower":
      return raw.toLowerCase();
    case "title":
      return raw.replace(/\w\S*/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());
    default:
      return raw;
  }
}

/** Simple ear-clipping triangulation of a 2D polygon ring for front-face hidden-line occlusion. */
function triangulateRing(ring: Polyline): Array<[number, number, number]> {
  const n = ring.length;
  if (n < 3) return [];
  // Ensure CCW winding
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    area += a.x * b.y - b.x * a.y;
  }
  const idx = Array.from({ length: n }, (_, i) => (area >= 0 ? i : n - 1 - i));
  const tris: Array<[number, number, number]> = [];
  const cross2 = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) =>
    (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const inTri = (px: number, py: number, ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => {
    const c1 = cross2(ax, ay, bx, by, px, py);
    const c2 = cross2(bx, by, cx, cy, px, py);
    const c3 = cross2(cx, cy, ax, ay, px, py);
    return c1 >= -1e-6 && c2 >= -1e-6 && c3 >= -1e-6;
  };

  let guard = n * 4;
  while (idx.length > 3 && guard-- > 0) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const iPrev = idx[(i - 1 + idx.length) % idx.length];
      const iCur = idx[i];
      const iNext = idx[(i + 1) % idx.length];
      const a = ring[iPrev];
      const b = ring[iCur];
      const c = ring[iNext];
      if (cross2(a.x, a.y, b.x, b.y, c.x, c.y) <= 1e-7) continue;
      let hasInside = false;
      for (let j = 0; j < idx.length; j++) {
        const k = idx[j];
        if (k === iPrev || k === iCur || k === iNext) continue;
        if (inTri(ring[k].x, ring[k].y, a.x, a.y, b.x, b.y, c.x, c.y)) {
          hasInside = true;
          break;
        }
      }
      if (!hasInside) {
        tris.push([iPrev, iCur, iNext]);
        idx.splice(i, 1);
        clipped = true;
        break;
      }
    }
    if (!clipped) break;
  }
  if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
  return tris;
}

const FONT_OPTIONS = BUILTIN_OUTLINE_FONTS.map((f) => ({
  value: f.id,
  label: f.name,
}));

const letters3dTool: GeneratorTool = {
  id: "letters-3d",
  group: "threed",
  label: "3D Letters",
  description: "Extrude real typeface outlines into 3D depth with opaque or see-through faces.",
  parametric: true,
  shuffleKeys: ["font", "depth", "faceOpacity", "faceFill", "sideRibs", "sideBands", "yaw", "pitch"],
  presets: [
    {
      id: "bold-block",
      label: "Bold Block",
      values: { font: "std:bebasneue", depth: 0.45, faceOpacity: "opaque", faceFill: "none", sideRibs: true, sideBands: 2, yaw: -24, pitch: 18 },
    },
    {
      id: "wireframe-retro",
      label: "Wireframe Retro",
      values: { font: "std:montserrat", depth: 0.55, faceOpacity: "seethrough", faceFill: "none", sideRibs: true, sideBands: 0, yaw: 26, pitch: 22 },
    },
    {
      id: "hatched-poster",
      label: "Hatched Poster",
      values: { font: "std:oswald", depth: 0.35, faceOpacity: "opaque", faceFill: "lines", sideRibs: true, sideBands: 3, yaw: -18, pitch: 15 },
    },
  ],
  params: [
    { id: "text", label: "Text", type: "text", default: "A1 PLOT", multiline: true },
    { id: "font", label: "Font", type: "select", default: "std:bebasneue", options: FONT_OPTIONS },
    { id: "depth", label: "Extrusion depth", type: "number", default: 0.4, min: 0.05, max: 1.5, step: 0.05, digits: 2 },
    {
      id: "faceOpacity",
      label: "Face opacity",
      type: "select",
      default: "opaque",
      options: [
        { value: "opaque", label: "Opaque faces" },
        { value: "seethrough", label: "See-through" },
      ],
    },
    { id: "yaw", label: "Yaw", type: "number", default: -22, min: -75, max: 75, step: 4, suffix: "°" },
    { id: "pitch", label: "Pitch", type: "number", default: 18, min: -60, max: 60, step: 4, suffix: "°" },
    {
      id: "align",
      label: "Alignment",
      type: "select",
      default: "center",
      advanced: true,
      options: [
        { value: "left", label: "Left" },
        { value: "center", label: "Center" },
        { value: "right", label: "Right" },
      ],
    },
    {
      id: "textCase",
      label: "Case",
      type: "select",
      default: "original",
      advanced: true,
      options: [
        { value: "original", label: "Original" },
        { value: "upper", label: "Uppercase" },
        { value: "lower", label: "Lowercase" },
        { value: "title", label: "Title case" },
      ],
    },
    { id: "letterSpacing", label: "Letter spacing", type: "number", default: 1, min: -2, max: 12, step: 0.5, digits: 1, advanced: true },
    {
      id: "faceFill",
      label: "Front face fill",
      type: "select",
      default: "none",
      advanced: true,
      options: [
        { value: "none", label: "None" },
        { value: "lines", label: "Parallel lines" },
        { value: "grid", label: "Crosshatch" },
      ],
    },
    { id: "sideRibs", label: "Side edges", type: "toggle", default: true, advanced: true },
    { id: "sideBands", label: "Depth contour bands", type: "number", default: 1, min: 0, max: 8, step: 1, advanced: true },
    { id: "taper", label: "Back taper", type: "number", default: 0, min: -0.4, max: 0.4, step: 0.05, digits: 2, advanced: true },
    { id: "showBack", label: "Show back outline", type: "toggle", default: true, advanced: true },
  ],
  run: async (p) => {
    const rawText = applyTextCase(str(p, "text") || "A1", str(p, "textCase"));
    const fontId = str(p, "font");
    const align = str(p, "align") as TextAlign;
    const letterSpacing = num(p, "letterSpacing");

    let paths2D: Polyline[] = [];
    if (typeof fetch !== "undefined") {
      await ensureFont(fontId);
    }
    const font = getOutlineFont(fontId);
    if (font) {
      paths2D = outlineTextPaths(font, rawText, {
        font: fontId,
        size: 24,
        letterSpacing,
        lineSpacing: 1.15,
        align,
        render: "outline",
      });
    } else {
      paths2D = hersheyTextPaths(rawText, {
        font: "futuram",
        size: 24,
        letterSpacing,
        lineSpacing: 1.15,
        align,
      });
    }

    if (!paths2D.length) return [];

    // Normalize 2D text into centered [-1..1] space so depth & camera angles behave predictably
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const path of paths2D) {
      for (const pt of path) {
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
    }
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const span = Math.max(1e-4, maxX - minX, maxY - minY);
    const inv = 2 / span;
    const normPaths = paths2D.map((path) =>
      path.map((pt) => ({ x: (pt.x - cx) * inv, y: (pt.y - cy) * inv })),
    );

    const depth = num(p, "depth") * 0.65;
    const taper = num(p, "taper");
    const opaque = str(p, "faceOpacity") === "opaque";
    const sideRibs = bool(p, "sideRibs");
    const sideBands = Math.max(0, Math.round(num(p, "sideBands")));
    const showBack = bool(p, "showBack");
    const faceFill = str(p, "faceFill");
    const cam: Camera3D = { yaw: num(p, "yaw"), pitch: num(p, "pitch"), perspective: 0.14 };

    const frontZ = depth * 0.5;
    const backZ = -depth * 0.5;
    const ptAt = (pt: { x: number; y: number }, frac: number): Vec3 => {
      const s = 1 - taper * frac;
      return v3(pt.x * s, pt.y * s, frontZ + (backZ - frontZ) * frac);
    };

    const curves: Vec3[][] = [];
    const occluders: Tri3[] = [];

    for (const path of normPaths) {
      if (path.length < 2) continue;
      // Front face outline
      const front = path.map((pt) => ptAt(pt, 0));
      curves.push(front);
      if (showBack) {
        curves.push(path.map((pt) => ptAt(pt, 1)));
      }
      // Intermediate contour depth bands
      for (let b = 1; b <= sideBands; b++) {
        const frac = b / (sideBands + 1);
        curves.push(path.map((pt) => ptAt(pt, frac)));
      }

      // Build side walls (occluders + corner ribs)
      for (let i = 0; i < path.length - 1; i++) {
        const f0 = ptAt(path[i], 0);
        const f1 = ptAt(path[i + 1], 0);
        const b0 = ptAt(path[i], 1);
        const b1 = ptAt(path[i + 1], 1);
        if (opaque) {
          occluders.push([f0, f1, b1], [f0, b1, b0]);
        }
        if (sideRibs) {
          // Place a rib at sharp corners (angle > 28 deg) or endpoints
          const isEnd = i === 0 || i === path.length - 2;
          let isCorner = isEnd;
          if (!isCorner && i > 0) {
            const prev = path[i - 1];
            const cur = path[i];
            const next = path[i + 1];
            const u = { x: cur.x - prev.x, y: cur.y - prev.y };
            const v = { x: next.x - cur.x, y: next.y - cur.y };
            const lu = Math.hypot(u.x, u.y);
            const lv = Math.hypot(v.x, v.y);
            if (lu > 1e-5 && lv > 1e-5) {
              const cos = (u.x * v.x + u.y * v.y) / (lu * lv);
              if (cos < 0.88) isCorner = true;
            }
          }
          if (isCorner) curves.push([f0, b0]);
        }
      }

      // Front face triangulation for occlusion (only outer closed rings)
      if (opaque && path.length >= 4) {
        const first = path[0];
        const last = path[path.length - 1];
        if (Math.hypot(first.x - last.x, first.y - last.y) < 0.02) {
          const ring = path.slice(0, -1);
          // Subsample very dense rings slightly so ear clipping stays fast
          const reduced = ring.length > 64 ? ring.filter((_, idx) => idx % 2 === 0) : ring;
          const trisIdx = triangulateRing(reduced);
          for (const [ia, ib, ic] of trisIdx) {
            occluders.push([
              ptAt(reduced[ia], 0),
              ptAt(reduced[ib], 0),
              ptAt(reduced[ic], 0),
            ]);
          }
        }
      }
    }

    // Optional front-face hatching
    if (faceFill !== "none") {
      const rings = closedRings(normPaths);
      if (rings.length) {
        const filled = fillRings(rings, {
          kind: faceFill === "grid" ? "grid" : "lines",
          spacing: 0.045,
          angle: 45,
          connect: false,
          autoAngle: false,
        });
        if (filled) {
          for (const stroke of filled) {
            curves.push(stroke.map((pt) => v3(pt.x, pt.y, frontZ + 0.002)));
          }
        }
      }
    }

    // Keep length check reasonable for smooth plotting
    return projectPolylines3D(curves, cam, {
      occluders,
      hiddenLines: opaque,
      sampleStep: 0.035,
      eps: 0.02,
    });
  },
};

export const THREED_CORE_TOOLS: GeneratorTool[] = [
  volumeTool,
  solidTool,
  reliefTool,
  extrusionTool,
  renderedSolidTool,
  letters3dTool,
];
