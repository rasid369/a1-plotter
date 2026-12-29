import { applyHomography, homographyFromQuads, type Quad } from "../lib/plotter/homography";
import type { Point } from "../lib/plotter/types";

export type Overlay = {
  draw(quad: Quad | null, opacity: number): void;
  dispose(): void;
};

/** Image corners (top-left origin) matching the quad order; the image top is the back of the bed. */
const UNIT: Quad = [
  { x: 0, y: 1 },
  { x: 1, y: 1 },
  { x: 1, y: 0 },
  { x: 0, y: 0 },
];

const VERTEX = `
attribute vec2 aPos;
uniform mat3 uH;
uniform vec2 uSize;
varying vec2 vUv;
void main() {
  vec3 p = uH * vec3(aPos, 1.0);
  vec2 ndc = vec2(p.x / uSize.x * 2.0 - p.z, p.z - p.y / uSize.y * 2.0);
  gl_Position = vec4(ndc, 0.0, p.z);
  vUv = aPos;
}`;

const FRAGMENT = `
precision mediump float;
uniform sampler2D uTex;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  gl_FragColor = texture2D(uTex, vUv) * uOpacity;
}`;

function webglOverlay(canvas: HTMLCanvasElement, image: HTMLImageElement): Overlay | null {
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true, antialias: true });
  if (!gl) return null;
  const program = gl.createProgram();
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  };
  const vs = compile(gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT);
  if (!program || !vs || !fs) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, "aPos");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  const pot = (n: number) => (n & (n - 1)) === 0;
  if (pot(image.naturalWidth) && pot(image.naturalHeight)) {
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  } else {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.clearColor(0, 0, 0, 0);

  const uH = gl.getUniformLocation(program, "uH");
  const uSize = gl.getUniformLocation(program, "uSize");
  const uOpacity = gl.getUniformLocation(program, "uOpacity");

  return {
    draw(quad, opacity) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const h = quad && homographyFromQuads(UNIT, quad);
      if (!h) return;
      gl.uniformMatrix3fv(uH, false, [h[0], h[3], h[6], h[1], h[4], h[7], h[2], h[5], h[8]]);
      gl.uniform2f(uSize, canvas.width, canvas.height);
      gl.uniform1f(uOpacity, opacity);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    dispose() {
      gl.deleteTexture(texture);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

function triangle(ctx: CanvasRenderingContext2D, image: HTMLImageElement, s: Point[], d: Point[]) {
  const [a, b, c] = s;
  const [p, q, r] = d;
  const den = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
  if (!den) return;
  const m11 = ((q.x - p.x) * (c.y - a.y) - (r.x - p.x) * (b.y - a.y)) / den;
  const m21 = ((r.x - p.x) * (b.x - a.x) - (q.x - p.x) * (c.x - a.x)) / den;
  const m12 = ((q.y - p.y) * (c.y - a.y) - (r.y - p.y) * (b.y - a.y)) / den;
  const m22 = ((r.y - p.y) * (b.x - a.x) - (q.y - p.y) * (c.x - a.x)) / den;
  const cx = (p.x + q.x + r.x) / 3;
  const cy = (p.y + q.y + r.y) / 3;
  ctx.save();
  ctx.beginPath();
  d.forEach((v, i) => {
    // Grow slightly to hide seams between triangles.
    const len = Math.hypot(v.x - cx, v.y - cy) || 1;
    const x = v.x + ((v.x - cx) / len) * 0.8;
    const y = v.y + ((v.y - cy) / len) * 0.8;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.clip();
  ctx.setTransform(m11, m12, m21, m22, p.x - m11 * a.x - m21 * a.y, p.y - m12 * a.x - m22 * a.y);
  const sx = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)) - 8);
  const sy = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y)) - 8);
  const sw = Math.min(image.naturalWidth, Math.max(a.x, b.x, c.x) + 8) - sx;
  const sh = Math.min(image.naturalHeight, Math.max(a.y, b.y, c.y) + 8) - sy;
  ctx.drawImage(image, sx, sy, sw, sh, sx, sy, sw, sh);
  ctx.restore();
}

function canvasOverlay(canvas: HTMLCanvasElement, image: HTMLImageElement): Overlay {
  const ctx = canvas.getContext("2d")!;
  const N = 6;
  return {
    draw(quad, opacity) {
      canvas.style.opacity = String(opacity);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const h = quad && homographyFromQuads(UNIT, quad);
      if (!h) return;
      const src: Point[] = [];
      const dst: Point[] = [];
      for (let j = 0; j <= N; j++) {
        for (let i = 0; i <= N; i++) {
          const u = { x: i / N, y: j / N };
          const d = applyHomography(h, u);
          if (!d) return;
          src.push({ x: u.x * image.naturalWidth, y: u.y * image.naturalHeight });
          dst.push(d);
        }
      }
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const a = j * (N + 1) + i;
          const b = a + 1;
          const c = a + N + 1;
          const d = c + 1;
          for (const t of [
            [a, b, c],
            [b, d, c],
          ]) {
            triangle(ctx, image, t.map((k) => src[k]), t.map((k) => dst[k]));
          }
        }
      }
    },
    dispose() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}

export function createOverlay(canvas: HTMLCanvasElement, image: HTMLImageElement): Overlay {
  try {
    const gl = webglOverlay(canvas, image);
    if (gl) return gl;
  } catch {
    // Fall through to Canvas 2D.
  }
  let target = canvas;
  if (!canvas.getContext("2d")) {
    target = canvas.cloneNode() as HTMLCanvasElement;
    canvas.replaceWith(target);
  }
  return canvasOverlay(target, image);
}
