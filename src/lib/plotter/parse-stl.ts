import { tr } from "@/lib/i18n";
import { chainSegments, roundCoord, simplifyPath } from "./geometry";
import type { Point, Polyline } from "./types";

type Vec3 = { x: number; y: number; z: number };

function edgeKey(a: Point, b: Point): string {
  const aR = `${roundCoord(a.x, 3)},${roundCoord(a.y, 3)}`;
  const bR = `${roundCoord(b.x, 3)},${roundCoord(b.y, 3)}`;
  return aR < bR ? `${aR}|${bR}` : `${bR}|${aR}`;
}

function parseAsciiStl(text: string): Vec3[][] {
  const faces: Vec3[][] = [];
  const vertexRe = /vertex\s+([-+eE\d.]+)\s+([-+eE\d.]+)\s+([-+eE\d.]+)/g;
  const facetBlocks = text.split(/facet\s+normal/i).slice(1);
  for (const block of facetBlocks) {
    const verts: Vec3[] = [];
    let m: RegExpExecArray | null;
    vertexRe.lastIndex = 0;
    while ((m = vertexRe.exec(block)) && verts.length < 3) {
      verts.push({ x: Number(m[1]), y: Number(m[2]), z: Number(m[3]) });
    }
    if (verts.length === 3) faces.push(verts);
  }
  return faces;
}

function parseBinaryStl(buffer: ArrayBuffer): Vec3[][] {
  const view = new DataView(buffer);
  if (buffer.byteLength < 84) throw new Error(tr("Binary STL is too short."));
  const triCount = view.getUint32(80, true);
  const expected = 84 + triCount * 50;
  if (buffer.byteLength < expected) {
    throw new Error(tr("Binary STL is incomplete."));
  }
  const faces: Vec3[][] = [];
  let offset = 84;
  for (let i = 0; i < triCount; i++) {
    // skip normal (3 floats)
    offset += 12;
    const v: Vec3[] = [];
    for (let j = 0; j < 3; j++) {
      const x = view.getFloat32(offset, true);
      const y = view.getFloat32(offset + 4, true);
      const z = view.getFloat32(offset + 8, true);
      v.push({ x, y, z });
      offset += 12;
    }
    offset += 2; // attribute
    faces.push(v);
  }
  return faces;
}

function isAsciiStl(buffer: ArrayBuffer): boolean {
  const head = new TextDecoder().decode(buffer.slice(0, 80)).toLowerCase();
  if (!head.includes("solid")) return false;
  // Binary STL can also start with "solid"; check for "facet" early in file.
  const probe = new TextDecoder().decode(buffer.slice(0, Math.min(buffer.byteLength, 1024)));
  return /facet\s+normal/i.test(probe) || /vertex\s+/i.test(probe);
}

/**
 * Extract 2D outline from a (typically 1-layer) STL by taking edges of
 * near-horizontal faces that appear only once among those faces.
 */
export function parseStlBuffer(buffer: ArrayBuffer): Polyline[] {
  const faces = isAsciiStl(buffer)
    ? parseAsciiStl(new TextDecoder().decode(buffer))
    : parseBinaryStl(buffer);

  if (!faces.length) throw new Error(tr("STL is empty or has no triangles."));

  const horizontal: Vec3[][] = [];
  for (const f of faces) {
    const [a, b, c] = f;
    const ux = b.x - a.x;
    const uy = b.y - a.y;
    const uz = b.z - a.z;
    const vx = c.x - a.x;
    const vy = c.y - a.y;
    const vz = c.z - a.z;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const mag = Math.hypot(nx, ny, nz) || 1;
    if (Math.abs(nz / mag) >= 0.5) horizontal.push(f);
  }

  const source = horizontal.length ? horizontal : faces;
  const counts = new Map<string, { a: Point; b: Point; n: number }>();

  for (const f of source) {
    const pts: Point[] = f.map((v) => ({ x: v.x, y: v.y }));
    const edges: Array<[Point, Point]> = [
      [pts[0], pts[1]],
      [pts[1], pts[2]],
      [pts[2], pts[0]],
    ];
    for (const [a, b] of edges) {
      const key = edgeKey(a, b);
      const prev = counts.get(key);
      if (prev) prev.n += 1;
      else counts.set(key, { a, b, n: 1 });
    }
  }

  const boundary = [...counts.values()]
    .filter((e) => e.n === 1)
    .map((e) => [e.a, e.b] as [Point, Point]);

  let paths = chainSegments(boundary);

  // Fallback for closed solids without clear horizontal boundary: all unique edges
  if (!paths.length) {
    const all = [...counts.values()].map((e) => [e.a, e.b] as [Point, Point]);
    paths = chainSegments(all);
  }

  if (!paths.length) {
    throw new Error(tr("Could not extract an outline from the STL."));
  }

  return paths.map((p) => simplifyPath(p, 0.03));
}
