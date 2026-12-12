import type { Polyline, ShapeKind } from "./types";

export const SHAPE_BASE = 50;

export const SHAPE_LABELS: Record<ShapeKind, string> = {
  rect: "Rectangle",
  ellipse: "Ellipse",
  line: "Line",
  polygon: "Polygon",
  star: "Star",
  spiral: "Spiral",
};

export function defaultShapeCount(shape: ShapeKind): number {
  switch (shape) {
    case "polygon":
      return 6;
    case "star":
      return 5;
    case "spiral":
      return 4;
    default:
      return 0;
  }
}

/** Shapes are generated inside a SHAPE_BASE square and scaled by the object transform. */
export function shapePaths(shape: ShapeKind, count: number): Polyline[] {
  const S = SHAPE_BASE;
  const c = S / 2;
  switch (shape) {
    case "rect":
      return [
        [
          { x: 0, y: 0 },
          { x: S, y: 0 },
          { x: S, y: S },
          { x: 0, y: S },
          { x: 0, y: 0 },
        ],
      ];
    case "ellipse": {
      const steps = 96;
      const poly: Polyline = [];
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        poly.push({ x: c + Math.cos(a) * c, y: c + Math.sin(a) * c });
      }
      return [poly];
    }
    case "line":
      return [
        [
          { x: 0, y: 0 },
          { x: S, y: 0 },
        ],
      ];
    case "polygon": {
      const n = Math.max(3, Math.min(24, Math.round(count)));
      const poly: Polyline = [];
      for (let i = 0; i <= n; i++) {
        const a = Math.PI / 2 + (i / n) * Math.PI * 2;
        poly.push({ x: c + Math.cos(a) * c, y: c + Math.sin(a) * c });
      }
      return [poly];
    }
    case "star": {
      const n = Math.max(3, Math.min(16, Math.round(count)));
      const poly: Polyline = [];
      for (let i = 0; i <= n * 2; i++) {
        const a = Math.PI / 2 + (i / (n * 2)) * Math.PI * 2;
        const r = i % 2 === 0 ? c : c * 0.4;
        poly.push({ x: c + Math.cos(a) * r, y: c + Math.sin(a) * r });
      }
      return [poly];
    }
    case "spiral": {
      const turns = Math.max(1, Math.min(20, count));
      const steps = Math.round(turns * 64);
      const poly: Polyline = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const a = t * turns * Math.PI * 2;
        const r = t * c;
        poly.push({ x: c + Math.cos(a) * r, y: c + Math.sin(a) * r });
      }
      return [poly];
    }
  }
}
