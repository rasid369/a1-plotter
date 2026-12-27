import { makeNoise, makeRng } from "../rng";
import {
  add3,
  buildCapsuleMesh,
  buildCubeMesh,
  buildCylinderMesh,
  buildParametricMesh,
  buildSphereMesh,
  buildTorusMesh,
  cross3,
  extractMeshEdges,
  marchingSquares,
  norm3,
  projectPolylines3D,
  scale3,
  scaleMesh,
  sliceMeshWithPlanes,
  sub3,
  v3,
  type Camera3D,
  type Tri3,
  type Vec3,
} from "../threed";
import { bool, num, str, type GeneratorTool } from "./types";
import { seedParam } from "./util";

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

const STUDIO_FORMS: Array<{ value: string; label: string }> = [
  // Sized Primitives
  { value: "cube", label: "Cube" },
  { value: "ellipsoid", label: "Ellipsoid" },
  { value: "cone", label: "Cone" },
  { value: "cylinder", label: "Cylinder" },
  { value: "torus", label: "Torus" },
  // Geometric
  { value: "pyramid", label: "Pyramid" },
  { value: "prism", label: "Twisted Prism" },
  { value: "octahedron", label: "Octahedron" },
  { value: "icosahedron", label: "Icosahedron" },
  { value: "star-prism", label: "Star Prism" },
  // Organic
  { value: "capsule", label: "Capsule" },
  { value: "egg", label: "Egg" },
  { value: "teardrop", label: "Teardrop" },
  { value: "pebble", label: "Pebble" },
  { value: "lobed-blob", label: "Lobed Blob" },
  // Sculptural
  { value: "pillow", label: "Pillow" },
  { value: "barrel", label: "Barrel" },
  { value: "hourglass", label: "Hourglass" },
  { value: "vase", label: "Vase" },
  { value: "rippled-orb", label: "Rippled Orb" },
  { value: "spindle", label: "Spindle" },
  // Knots & Surfaces
  { value: "trefoil", label: "Trefoil Knot" },
  { value: "figure8", label: "Figure-8 Knot" },
  { value: "hopf", label: "Hopf Link" },
  { value: "mobius", label: "Mobius Band" },
  { value: "klein", label: "Klein Bottle" },
  { value: "enneper", label: "Enneper Flower" },
  { value: "superformula", label: "Superformula Bloom" },
  { value: "shell", label: "Logarithmic Shell" },
  { value: "supertoroid", label: "Supertoroid" },
  // Portals & Labyrinths
  { value: "gyroid", label: "Gyroid Labyrinth" },
  { value: "schwarz-p", label: "Schwarz P" },
  { value: "tanglecube", label: "Tanglecube" },
];

/** Builds a tube mesh around a closed 3D parametric curve (knots, links). */
function buildCurveTube(
  stepsU: number,
  stepsV: number,
  radius: number,
  curveFn: (t: number) => Vec3,
): Tri3[] {
  const frames: Array<{ c: Vec3; n: Vec3; b: Vec3 }> = [];
  for (let i = 0; i <= stepsU; i++) {
    const t = i / stepsU;
    const c = curveFn(t);
    const prev = curveFn((t - 0.003 + 1) % 1);
    const next = curveFn((t + 0.003) % 1);
    const tan = norm3(sub3(next, prev));
    const up = Math.abs(tan.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0);
    const n = norm3(cross3(up, tan));
    const b = norm3(cross3(tan, n));
    frames.push({ c, n, b });
  }
  return buildParametricMesh(
    stepsU,
    stepsV,
    (u, v) => {
      const idx = Math.min(stepsU, Math.round(u * stepsU));
      const f = frames[idx];
      const a = v * TAU;
      return add3(
        f.c,
        add3(scale3(f.n, radius * Math.cos(a)), scale3(f.b, radius * Math.sin(a))),
      );
    },
    true,
    true,
  );
}

/** Builds a mesh of a twisted prism or star prism. */
function buildPrismMesh(sides: number, twistDeg: number, star: boolean, vSteps: number): Tri3[] {
  const uSteps = star ? sides * 2 : sides;
  const sideTris = buildParametricMesh(
    uSteps,
    vSteps,
    (u, v) => {
      const idx = Math.round(u * uSteps) % uSteps;
      const r = star && idx % 2 === 1 ? 0.42 : 0.8;
      const a = (idx / uSteps) * TAU + (v - 0.5) * twistDeg * DEG;
      return v3(r * Math.cos(a), (v - 0.5) * 1.6, r * Math.sin(a));
    },
    true,
    false,
  );
  // Caps
  const topC = v3(0, 0.8, 0);
  const botC = v3(0, -0.8, 0);
  for (let i = 0; i < uSteps; i++) {
    const j = (i + 1) % uSteps;
    const r0 = star && i % 2 === 1 ? 0.42 : 0.8;
    const r1 = star && j % 2 === 1 ? 0.42 : 0.8;
    const a0T = (i / uSteps) * TAU + 0.5 * twistDeg * DEG;
    const a1T = (j / uSteps) * TAU + 0.5 * twistDeg * DEG;
    const a0B = (i / uSteps) * TAU - 0.5 * twistDeg * DEG;
    const a1B = (j / uSteps) * TAU - 0.5 * twistDeg * DEG;
    sideTris.push(
      [topC, v3(r1 * Math.cos(a1T), 0.8, r1 * Math.sin(a1T)), v3(r0 * Math.cos(a0T), 0.8, r0 * Math.sin(a0T))],
      [botC, v3(r0 * Math.cos(a0B), -0.8, r0 * Math.sin(a0B)), v3(r1 * Math.cos(a1B), -0.8, r1 * Math.sin(a1B))],
    );
  }
  return sideTris;
}

function superRadius(a: number, m: number, n1: number, n2: number, n3: number): number {
  const t1 = Math.pow(Math.abs(Math.cos((m * a) / 4)), n2);
  const t2 = Math.pow(Math.abs(Math.sin((m * a) / 4)), n3);
  const sum = t1 + t2;
  return sum > 1e-9 ? Math.pow(sum, -1 / n1) : 1;
}

function buildStudioMesh(
  form: string,
  detail: number,
  amount: number,
  softening: number,
  seed: number,
): Tri3[] {
  const uN = Math.max(12, Math.round(detail));
  const vN = Math.max(10, Math.round(detail * 0.75));
  const noise = makeNoise(makeRng(seed));

  switch (form) {
    case "cube":
      return buildCubeMesh(1.4, 1.4, 1.4, Math.max(2, Math.round(detail / 8)));
    case "ellipsoid":
      return buildSphereMesh(uN, vN, 1, 0.85, 1);
    case "cone":
      return buildCylinderMesh(uN, 6, 0.004, 0.82, 1.65);
    case "cylinder":
      return buildCylinderMesh(uN, 6, 0.7, 0.7, 1.65);
    case "torus":
      return buildTorusMesh(uN + 4, vN, 0.7, 0.22 + amount * 0.14);
    case "pyramid":
      return buildCylinderMesh(4, 4, 0.004, 0.95, 1.5);
    case "prism":
      return buildPrismMesh(Math.max(3, Math.round(3 + amount * 5)), amount * 140, false, 8);
    case "star-prism":
      return buildPrismMesh(Math.max(4, Math.round(4 + amount * 4)), amount * 90, true, 8);
    case "octahedron":
      return buildSphereMesh(4, 2, 1, 1, 1);
    case "icosahedron": {
      const phi = (1 + Math.sqrt(5)) / 2;
      const verts = [
        v3(-1, phi, 0), v3(1, phi, 0), v3(-1, -phi, 0), v3(1, -phi, 0),
        v3(0, -1, phi), v3(0, 1, phi), v3(0, -1, -phi), v3(0, 1, -phi),
        v3(phi, 0, -1), v3(phi, 0, 1), v3(-phi, 0, -1), v3(-phi, 0, 1),
      ].map(norm3);
      const faces = [
        [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
        [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
        [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
        [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
      ];
      return faces.map(([a, b, c]) => [verts[a], verts[b], verts[c]]);
    }
    case "capsule":
      return buildCapsuleMesh(uN, vN, 0.5, 0.9);
    case "egg":
      return buildParametricMesh(uN, vN, (u, v) => {
        const a = u * TAU;
        const phi = (v - 0.5) * Math.PI;
        const y = Math.sin(phi);
        const r = Math.cos(phi) * (0.78 - 0.22 * y);
        return v3(r * Math.cos(a), y * 1.05, r * Math.sin(a));
      });
    case "teardrop":
      return buildParametricMesh(uN, vN, (u, v) => {
        const a = u * TAU;
        const t = v * Math.PI;
        const r = 0.72 * Math.sin(t) * Math.pow(Math.sin(t * 0.5), 0.7 + amount * 0.8);
        return v3(r * Math.cos(a), (0.5 - v) * 1.7, r * Math.sin(a));
      });
    case "pebble":
      return buildParametricMesh(uN, vN, (u, v) => {
        const a = u * TAU;
        const phi = (v - 0.5) * Math.PI;
        const dx = Math.cos(phi) * Math.cos(a);
        const dy = Math.sin(phi);
        const dz = Math.cos(phi) * Math.sin(a);
        const n = 1 + (0.18 + amount * 0.25) * noise(dx * 1.6 + 2.1, dy * 1.6 - 1.3 + dz * 0.9);
        return v3(dx * n * 1.05, dy * n * 0.65, dz * n * 0.9);
      });
    case "lobed-blob":
      return buildParametricMesh(uN, vN, (u, v) => {
        const a = u * TAU;
        const phi = (v - 0.5) * Math.PI;
        const lobes = Math.max(2, Math.round(2 + amount * 4));
        const r =
          0.78 +
          0.22 * Math.cos(lobes * a) * Math.cos(phi * 2) +
          0.16 * noise(Math.cos(a) * 1.8, Math.sin(phi) * 1.8);
        return v3(r * Math.cos(phi) * Math.cos(a), r * Math.sin(phi), r * Math.cos(phi) * Math.sin(a));
      });
    case "pillow":
      return buildParametricMesh(uN, vN, (u, v) => {
        const a = u * TAU;
        const phi = (v - 0.5) * Math.PI;
        const sp = Math.sign(Math.sin(phi)) * Math.pow(Math.abs(Math.sin(phi)), 0.45 + softening * 0.4);
        const cp = Math.pow(Math.abs(Math.cos(phi)), 0.45 + softening * 0.4);
        const ca = Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.5);
        const sa = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.5);
        return v3(cp * ca, sp * 0.72, cp * sa);
      });
    case "barrel":
      return buildParametricMesh(uN, vN, (u, v) => {
        const a = u * TAU;
        const y = (v - 0.5) * 1.6;
        const r = 0.58 + (0.2 + amount * 0.25) * Math.cos((v - 0.5) * Math.PI);
        return v3(r * Math.cos(a), y, r * Math.sin(a));
      });
    case "hourglass":
      return buildParametricMesh(uN, vN, (u, v) => {
        const a = u * TAU;
        const y = (v - 0.5) * 1.65;
        const pinch = 0.14 + (1 - amount) * 0.35;
        const r = pinch + (0.8 - pinch) * Math.pow((v - 0.5) * 2, 2);
        return v3(r * Math.cos(a), y, r * Math.sin(a));
      });
    case "vase":
      return buildParametricMesh(uN, vN, (u, v) => {
        const a = u * TAU;
        const y = (v - 0.5) * 1.7;
        const r =
          0.38 +
          0.32 * Math.sin(v * Math.PI * 1.25) +
          0.14 * Math.sin(v * Math.PI * 3.1) * (0.4 + amount);
        return v3(Math.max(0.12, r) * Math.cos(a), y, Math.max(0.12, r) * Math.sin(a));
      });
    case "rippled-orb":
      return buildParametricMesh(uN, vN, (u, v) => {
        const a = u * TAU;
        const phi = (v - 0.5) * Math.PI;
        const freq = 4 + Math.round(amount * 8);
        const r = 0.85 + 0.16 * Math.sin(phi * freq);
        return v3(r * Math.cos(phi) * Math.cos(a), r * Math.sin(phi), r * Math.cos(phi) * Math.sin(a));
      });
    case "spindle":
      return buildParametricMesh(uN, vN, (u, v) => {
        const a = u * TAU;
        const s = Math.sin(v * Math.PI);
        const r = 0.72 * Math.pow(s, 1.4 + amount);
        return v3(r * Math.cos(a), (v - 0.5) * 1.85, r * Math.sin(a));
      });
    case "trefoil":
      return buildCurveTube(Math.max(36, uN * 2), 10, 0.14 + amount * 0.14, (t) => {
        const a = t * TAU;
        return scale3(
          v3(
            Math.sin(a) + 2 * Math.sin(2 * a),
            Math.cos(a) - 2 * Math.cos(2 * a),
            -Math.sin(3 * a),
          ),
          0.34,
        );
      });
    case "figure8":
      return buildCurveTube(Math.max(40, uN * 2), 10, 0.13 + amount * 0.12, (t) => {
        const a = t * TAU;
        const r = 2 + Math.cos(2 * a);
        return scale3(v3(r * Math.cos(3 * a), r * Math.sin(3 * a), Math.sin(4 * a) * 1.4), 0.34);
      });
    case "hopf": {
      const rTube = 0.16 + amount * 0.12;
      const ringA = buildCurveTube(32, 10, rTube, (t) => {
        const a = t * TAU;
        return v3(0.55 * Math.cos(a) - 0.25, 0.55 * Math.sin(a), 0);
      });
      const ringB = buildCurveTube(32, 10, rTube, (t) => {
        const a = t * TAU;
        return v3(0.55 * Math.cos(a) + 0.25, 0, 0.55 * Math.sin(a));
      });
      return [...ringA, ...ringB];
    }
    case "mobius":
      return buildParametricMesh(
        uN + 8,
        8,
        (u, v) => {
          const a = u * TAU;
          const w = (v - 0.5) * (0.45 + amount * 0.35);
          const r = 0.72 + w * Math.cos(a * 0.5);
          return v3(r * Math.cos(a), w * Math.sin(a * 0.5), r * Math.sin(a));
        },
        false,
        false,
      );
    case "klein":
      return buildParametricMesh(
        uN + 6,
        vN,
        (u, v) => {
          const a = u * TAU;
          const b = v * TAU;
          const r = 0.8 + 0.32 * (Math.cos(a * 0.5) * Math.sin(b) - Math.sin(a * 0.5) * Math.sin(2 * b));
          const x = r * Math.cos(a);
          const z = r * Math.sin(a);
          const y = 0.35 * (Math.sin(a * 0.5) * Math.sin(b) + Math.cos(a * 0.5) * Math.sin(2 * b));
          return v3(x * 0.85, y * 1.4, z * 0.85);
        },
        true,
        true,
      );
    case "enneper": {
      const petals = Math.max(2, Math.round(2 + amount * 4));
      return buildParametricMesh(
        uN,
        vN,
        (u, v) => {
          const r = 0.15 + v * 0.82;
          const a = u * TAU;
          const x = r * Math.cos(a) - (Math.pow(r, 2 * petals - 1) / (2 * petals - 1)) * Math.cos((2 * petals - 1) * a) * 0.4;
          const z = -r * Math.sin(a) - (Math.pow(r, 2 * petals - 1) / (2 * petals - 1)) * Math.sin((2 * petals - 1) * a) * 0.4;
          const y = (2 / petals) * Math.pow(r, petals) * Math.cos(petals * a) * 0.55;
          return v3(x, y, z);
        },
        true,
        false,
      );
    }
    case "superformula": {
      const m = Math.max(2, Math.round(3 + amount * 5));
      return buildParametricMesh(uN, vN, (u, v) => {
        const theta = (u - 0.5) * TAU;
        const phi = (v - 0.5) * Math.PI;
        const r1 = superRadius(theta, m, 0.8 + softening, 1.2, 1.2);
        const r2 = superRadius(phi, m, 0.8 + softening, 1.2, 1.2);
        const cp = Math.cos(phi);
        return scale3(v3(r1 * Math.cos(theta) * r2 * cp, r2 * Math.sin(phi), r1 * Math.sin(theta) * r2 * cp), 0.72);
      });
    }
    case "shell":
      return buildParametricMesh(
        uN + 12,
        vN,
        (u, v) => {
          const turns = 2 + amount * 2;
          const a = u * TAU * turns;
          const b = v * TAU;
          const growth = Math.exp(0.18 * a) * 0.18;
          const rad = growth * (0.45 + 0.45 * Math.cos(b));
          return v3(
            rad * Math.cos(a),
            growth * 0.55 * Math.sin(b) + (u - 0.5) * 1.1,
            rad * Math.sin(a),
          );
        },
        false,
        true,
      );
    case "supertoroid": {
      const e1 = 0.25 + (1 - amount) * 1.4;
      const e2 = 0.25 + softening * 1.4;
      const spow = (x: number, e: number) => Math.sign(x) * Math.pow(Math.abs(x), e);
      return buildParametricMesh(
        uN,
        vN,
        (u, v) => {
          const a = u * TAU;
          const b = v * TAU;
          const cr = 0.72 + 0.3 * spow(Math.cos(b), e1);
          return v3(cr * spow(Math.cos(a), e2), 0.3 * spow(Math.sin(b), e1), cr * spow(Math.sin(a), e2));
        },
        true,
        true,
      );
    }
    default:
      return buildSphereMesh(uN, vN, 1, 1, 1);
  }
}

function isLabyrinthForm(form: string): boolean {
  return form === "gyroid" || form === "schwarz-p" || form === "tanglecube";
}

/** Slices an implicit 3D labyrinth field (Gyroid, Schwarz P, Tanglecube) into clean 3D contours. */
function sliceImplicitLabyrinth(
  form: string,
  sliceCount: number,
  gridRes: number,
  amount: number,
  sx: number,
  sy: number,
  sz: number,
): Vec3[][] {
  const cells = 1.4 + amount * 1.8;
  const evalField = (x: number, y: number, z: number): number => {
    const px = x * Math.PI * cells;
    const py = y * Math.PI * cells;
    const pz = z * Math.PI * cells;
    switch (form) {
      case "schwarz-p":
        return Math.cos(px) + Math.cos(py) + Math.cos(pz);
      case "tanglecube": {
        const tx = x * 2.1;
        const ty = y * 2.1;
        const tz = z * 2.1;
        return tx ** 4 - 5 * tx ** 2 + ty ** 4 - 5 * ty ** 2 + tz ** 4 - 5 * tz ** 2 + 11.8;
      }
      default: // gyroid
        return (
          Math.sin(px) * Math.cos(py) +
          Math.sin(py) * Math.cos(pz) +
          Math.sin(pz) * Math.cos(px)
        );
    }
  };

  const curves: Vec3[][] = [];
  const res = Math.max(16, Math.min(36, Math.round(gridRes)));
  for (let s = 0; s < sliceCount; s++) {
    const yNorm = ((s + 0.5) / sliceCount) * 2 - 1;
    const grid: number[][] = [];
    for (let r = 0; r < res; r++) {
      const zNorm = (r / (res - 1)) * 2 - 1;
      const row: number[] = [];
      for (let c = 0; c < res; c++) {
        const xNorm = (c / (res - 1)) * 2 - 1;
        // Soft spherical/box bounding mask so contours close cleanly inside the volume
        const edge = Math.max(Math.abs(xNorm), Math.abs(yNorm), Math.abs(zNorm));
        const val = edge > 0.94 ? 2 : evalField(xNorm, yNorm, zNorm);
        row.push(val);
      }
      grid.push(row);
    }
    const iso = form === "tanglecube" ? 0 : 0.05;
    const rings2D = marchingSquares(grid, [iso], 1.6, 1.6);
    for (const ring of rings2D) {
      curves.push(ring.map((pt) => v3(pt.x * sx, yNorm * 0.8 * sy, pt.y * sz)));
    }
  }
  return curves;
}

function unwrapAngle(angle: number, ref: number): number {
  let d = angle - ref;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return ref + d;
}

function chain3DSegments(segs: Array<[Vec3, Vec3]>, tol = 0.012): Vec3[][] {
  if (!segs.length) return [];
  const used = new Uint8Array(segs.length);
  const out: Vec3[][] = [];
  const keyOf = (p: Vec3) =>
    `${Math.round(p.x / tol)},${Math.round(p.y / tol)},${Math.round(p.z / tol)}`;
  const buckets = new Map<string, number[]>();
  const addIdx = (p: Vec3, idx: number) => {
    const k = keyOf(p);
    let list = buckets.get(k);
    if (!list) {
      list = [];
      buckets.set(k, list);
    }
    list.push(idx);
  };
  for (let i = 0; i < segs.length; i++) {
    addIdx(segs[i][0], i);
    addIdx(segs[i][1], i);
  }
  const distSq = (a: Vec3, b: Vec3) => {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = a.z - b.z;
    return dx * dx + dy * dy + dz * dz;
  };
  const tolSq = tol * tol * 4;
  const findNext = (end: Vec3): { idx: number; flip: boolean } | null => {
    const list = buckets.get(keyOf(end));
    if (!list) return null;
    for (const idx of list) {
      if (used[idx]) continue;
      if (distSq(end, segs[idx][0]) <= tolSq) return { idx, flip: false };
      if (distSq(end, segs[idx][1]) <= tolSq) return { idx, flip: true };
    }
    return null;
  };

  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const chain: Vec3[] = [segs[i][0], segs[i][1]];
    let hit = findNext(chain[chain.length - 1]);
    while (hit) {
      used[hit.idx] = 1;
      chain.push(hit.flip ? segs[hit.idx][0] : segs[hit.idx][1]);
      hit = findNext(chain[chain.length - 1]);
    }
    hit = findNext(chain[0]);
    while (hit) {
      used[hit.idx] = 1;
      chain.unshift(hit.flip ? segs[hit.idx][0] : segs[hit.idx][1]);
      hit = findNext(chain[0]);
    }
    out.push(chain);
  }
  return out;
}

/**
 * Traces exact helical (`spiral`) or twisted meridian (`twisted`) iso-contours
 * directly on the selected 3D triangle mesh so every form keeps its true surface.
 */
function buildMeshWrapCurves(mesh: Tri3[], style: "spiral" | "twisted", count: number): Vec3[][] {
  if (!mesh.length) return [];
  let minY = Infinity;
  let maxY = -Infinity;
  for (const tri of mesh) {
    for (const p of tri) {
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  }
  const spanY = Math.max(1e-5, maxY - minY);
  const turns = Math.max(4, Math.round(count * 0.65));
  const lines = Math.max(6, Math.round(count));
  const twistTurns = 0.65;
  const segs: Array<[Vec3, Vec3]> = [];

  for (const [a, b, c] of mesh) {
    const ra = Math.hypot(a.x, a.z);
    const rb = Math.hypot(b.x, b.z);
    const rc = Math.hypot(c.x, c.z);
    // Skip degenerate polar caps that sit right on the Y axis
    if (ra < 1e-4 && rb < 1e-4 && rc < 1e-4) continue;
    const thA = Math.atan2(a.z, a.x);
    const thB = unwrapAngle(Math.atan2(b.z, b.x), thA);
    const thC = unwrapAngle(Math.atan2(c.z, c.x), thA);
    // Skip triangles straddling the axis where unwrapped angle jump exceeds pi/2
    if (Math.abs(thB - thC) > Math.PI * 0.9) continue;

    const val = (p: Vec3, th: number) => {
      const ny = (p.y - minY) / spanY;
      return style === "spiral"
        ? ny * turns - th / TAU
        : (th / TAU) * lines - ny * twistTurns * lines * 0.25;
    };
    const va = val(a, thA);
    const vb = val(b, thB);
    const vc = val(c, thC);
    const lo = Math.ceil(Math.min(va, vb, vc));
    const hi = Math.floor(Math.max(va, vb, vc));
    const verts: Array<[Vec3, number]> = [
      [a, va],
      [b, vb],
      [c, vc],
    ];
    for (let k = lo; k <= hi; k++) {
      const hits: Vec3[] = [];
      for (let e = 0; e < 3; e++) {
        const [p0, v0] = verts[e];
        const [p1, v1] = verts[(e + 1) % 3];
        if ((v0 <= k && v1 > k) || (v1 <= k && v0 > k)) {
          const t = (k - v0) / (v1 - v0);
          hits.push(
            v3(
              p0.x + (p1.x - p0.x) * t,
              p0.y + (p1.y - p0.y) * t,
              p0.z + (p1.z - p0.z) * t,
            ),
          );
        }
      }
      if (hits.length === 2) segs.push([hits[0], hits[1]]);
    }
  }
  return chain3DSegments(segs, 0.014);
}

export const shapeStudio3dTool: GeneratorTool = {
  id: "shape-studio-3d",
  group: "threed",
  label: "3D Shape Studio",
  description: "Slice 33 parametric 3D forms into topographic planes, mesh wireframes, or spiral wraps.",
  parametric: true,
  shuffleKeys: ["form", "style", "slices", "shapeAmount", "yaw", "pitch", "sliceTilt", "seed"],
  presets: [
    {
      id: "topo-trefoil",
      label: "Topo Trefoil",
      values: { form: "trefoil", style: "planes", slices: 34, shapeAmount: 0.55, yaw: 24, pitch: 28 },
    },
    {
      id: "sliced-vase",
      label: "Sliced Vase",
      values: { form: "vase", style: "planes", slices: 36, shapeAmount: 0.6, yaw: 18, pitch: 24 },
    },
    {
      id: "gyroid-cube",
      label: "Gyroid Cube",
      values: { form: "gyroid", style: "planes", slices: 22, shapeAmount: 0.45, yaw: 35, pitch: 30 },
    },
    {
      id: "mobius-mesh",
      label: "Mobius Mesh",
      values: { form: "mobius", style: "mesh", slices: 24, shapeAmount: 0.6, yaw: 28, pitch: 34 },
    },
  ],
  params: [
    {
      id: "form",
      label: "Form",
      type: "select",
      default: "trefoil",
      options: STUDIO_FORMS,
    },
    {
      id: "style",
      label: "Style",
      type: "select",
      default: "planes",
      when: (p) => !isLabyrinthForm(str(p, "form")),
      options: [
        { value: "planes", label: "Topographic planes" },
        { value: "mesh", label: "Triangle mesh" },
        { value: "spiral", label: "Spiral wrap" },
        { value: "twisted", label: "Twisted lines" },
      ],
    },
    { id: "slices", label: "Slice / line count", type: "number", default: 30, min: 4, max: 90, step: 2 },
    { id: "yaw", label: "Yaw", type: "number", default: 26, min: -180, max: 180, step: 5, suffix: "°" },
    { id: "pitch", label: "Pitch", type: "number", default: 26, min: -85, max: 85, step: 5, suffix: "°" },
    {
      id: "shapeAmount",
      label: "Shape amount",
      hint: "Morphs the selected form (twist, tube thickness, petals, or labyrinth cells).",
      type: "number",
      default: 0.5,
      min: 0.05,
      max: 1,
      step: 0.05,
      digits: 2,
      advanced: true,
    },
    { id: "softening", label: "Softening", type: "number", default: 0.35, min: 0, max: 1, step: 0.05, digits: 2, advanced: true },
    { id: "widthScale", label: "Width ratio", type: "number", default: 1, min: 0.3, max: 2, step: 0.05, digits: 2, advanced: true },
    { id: "heightScale", label: "Height ratio", type: "number", default: 1, min: 0.3, max: 2, step: 0.05, digits: 2, advanced: true },
    { id: "depthScale", label: "Depth ratio", type: "number", default: 1, min: 0.3, max: 2, step: 0.05, digits: 2, advanced: true },
    {
      id: "sliceTilt",
      label: "Slice tilt",
      type: "number",
      default: 0,
      min: -75,
      max: 75,
      step: 5,
      suffix: "°",
      advanced: true,
      when: (p) => !isLabyrinthForm(str(p, "form")) && str(p, "style") === "planes",
    },
    {
      id: "sliceRotate",
      label: "Slice rotate",
      type: "number",
      default: 0,
      min: -180,
      max: 180,
      step: 10,
      suffix: "°",
      advanced: true,
      when: (p) => !isLabyrinthForm(str(p, "form")) && str(p, "style") === "planes",
    },
    { id: "detail", label: "Mesh detail", type: "number", default: 22, min: 10, max: 40, step: 2, advanced: true },
    {
      id: "hiddenLines",
      label: "Hidden lines",
      type: "select",
      default: "hide",
      advanced: true,
      when: (p) => !isLabyrinthForm(str(p, "form")),
      options: [
        { value: "hide", label: "Hide back" },
        { value: "show", label: "Show all" },
      ],
    },
    {
      id: "lineStyle",
      label: "Line style",
      type: "select",
      default: "lines",
      advanced: true,
      options: [
        { value: "lines", label: "Lines" },
        { value: "dots", label: "Dots" },
      ],
    },
    { ...seedParam(), advanced: true },
  ],
  run: (p) => {
    const form = str(p, "form");
    const style = str(p, "style");
    const slices = Math.max(4, Math.round(num(p, "slices")));
    const amount = num(p, "shapeAmount");
    const softening = num(p, "softening");
    const sx = num(p, "widthScale");
    const sy = num(p, "heightScale");
    const sz = num(p, "depthScale");
    const detail = num(p, "detail");
    const seed = num(p, "seed");
    const hideBack = str(p, "hiddenLines") === "hide";
    const dots = str(p, "lineStyle") === "dots";
    const cam: Camera3D = { yaw: num(p, "yaw"), pitch: num(p, "pitch"), perspective: 0.15 };

    if (isLabyrinthForm(form)) {
      const curves = sliceImplicitLabyrinth(form, Math.min(slices, 40), detail, amount, sx, sy, sz);
      return projectPolylines3D(curves, cam, {
        hiddenLines: false,
        dots,
        dotSize: 0.03,
      });
    }

    const baseMesh = buildStudioMesh(form, detail, amount, softening, seed);
    const mesh = scaleMesh(baseMesh, sx, sy, sz);

    let curves: Vec3[][];
    if (style === "mesh") {
      curves = extractMeshEdges(mesh, cam, { onlyCreases: false });
    } else if (style === "spiral" || style === "twisted") {
      curves = buildMeshWrapCurves(mesh, style, slices);
    } else {
      curves = sliceMeshWithPlanes(mesh, slices, num(p, "sliceTilt"), num(p, "sliceRotate"));
    }

    return projectPolylines3D(curves, cam, {
      occluders: mesh,
      hiddenLines: hideBack,
      sampleStep: 0.032,
      eps: 0.022,
      dots,
      dotSize: 0.03,
    });
  },
};
