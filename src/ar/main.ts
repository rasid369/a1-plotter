import type { CameraPosition } from "../lib/plotter/bed-alignment";
import { BedTracker, type TrackResult } from "../lib/plotter/bed-tracker";
import type { TrackRequest } from "../lib/plotter/bed-tracker.worker";
import type { Quad, RgbaImage } from "../lib/plotter/homography";
import { MAX_SURFACE_HEIGHT, parseSurfaceHeight, raiseBedQuad } from "../lib/plotter/surface-height";
import { createOverlay, type Overlay } from "./overlay";
import { pickStrings } from "./strings";

/** Replaced at build time with the bundled worker source. */
const WORKER_SOURCE: string = "__AR_WORKER_SOURCE__";

const TRACK_MAX_DIM = 800;
const DRAW_MAX_DIM = 1280;
const CACHE_KEY = "a1-ar-design";

const { lang, t } = pickStrings(navigator.language || "en");
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const lead = el("lead");
const status = el("status");
const previewWrap = el("previewWrap");
const preview = el<HTMLImageElement>("preview");
const startBtn = el<HTMLButtonElement>("start");
const retryBtn = el<HTMLButtonElement>("retry");
const stage = el("stage");
const frame = el("frame");
const video = el<HTMLVideoElement>("video");
const backdrop = document.createElement("canvas");
backdrop.id = "backdrop";
backdrop.hidden = true;
backdrop.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
video.after(backdrop);
const backdropCtx = backdrop.getContext("2d", { alpha: false })!;
const hint = el("hint");
const opacity = el<HTMLInputElement>("opacity");
const stopBtn = el<HTMLButtonElement>("stop");

document.documentElement.lang = lang;
document.title = `${t.title} - A1 Plotter`;
el("brandSub").textContent = t.title;
el("title").textContent = t.title;
el("opacityLabel").textContent = t.opacity;
preview.alt = t.title;
startBtn.textContent = t.start;
retryBtn.textContent = t.retry;
stopBtn.textContent = t.stop;

const id = location.pathname.split("/").pop() || "";
const params = new URLSearchParams(location.hash.slice(1));
const token = params.get("t") || "";

// Built here so that updating this script alone adds the control.
const sliders = document.createElement("div");
sliders.style.cssText = "flex:1;min-width:0;display:grid;grid-template-columns:auto 1fr auto;align-items:center;column-gap:0.6rem";
opacity.before(sliders);
const thicknessLabel = document.createElement("label");
thicknessLabel.htmlFor = "thickness";
thicknessLabel.textContent = t.thickness;
const thickness = document.createElement("input");
thickness.id = "thickness";
thickness.type = "range";
thickness.min = "0";
thickness.max = String(MAX_SURFACE_HEIGHT);
thickness.step = "0.5";
thickness.value = String(parseSurfaceHeight(Number(params.get("h"))));
const thicknessValue = document.createElement("output");
thicknessValue.htmlFor.add("thickness");
thicknessValue.style.cssText = "min-width:3.6em;text-align:right;font-variant-numeric:tabular-nums";
for (const input of [opacity, thickness]) {
  input.style.cssText = "width:100%;min-width:0;height:2.4rem;margin:0;accent-color:var(--accent)";
}
opacity.style.gridColumn = "span 2";
sliders.append(thicknessLabel, thickness, thicknessValue, el("opacityLabel"), opacity);
const showThickness = () => {
  thicknessValue.textContent = `${thickness.value} mm`;
  thickness.setAttribute("aria-valuetext", thicknessValue.textContent);
};
showThickness();

function setStatus(text: string, error = false) {
  status.textContent = text;
  status.dataset.tone = error ? "error" : "";
}

function readCache(): string | null {
  try {
    const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null");
    return cached?.id === id && typeof cached.src === "string" ? cached.src : null;
  } catch {
    return null;
  }
}

function writeCache(src: string) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ id, src }));
  } catch {
    // Storage may be full or blocked; the design still works until reload.
  }
}

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Picks a backdrop that contrasts with the opaque ink of the design. */
function backdropFor(image: HTMLImageElement): string {
  const c = document.createElement("canvas");
  c.width = image.naturalWidth;
  c.height = image.naturalHeight;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return "#f4f1ea";
  ctx.drawImage(image, 0, 0);
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  c.width = c.height = 0;
  let sum = 0;
  let n = 0;
  for (let i = 0; i < data.length; i += 12) {
    if (data[i + 3] < 240) continue;
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    n++;
  }
  return n && sum / n > 150 ? "#131a1e" : "#f4f1ea";
}

function fail(message: string, retry = false) {
  lead.textContent = message;
  lead.setAttribute("role", "alert");
  retryBtn.hidden = !retry;
}

async function load() {
  retryBtn.hidden = true;
  lead.removeAttribute("role");
  lead.textContent = t.loading;
  try {
    let src = readCache();
    if (!src) {
      if (!id || !token) return fail(t.missing);
      const res = await fetch(`/v1/ar/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (res.status === 401 || res.status === 404 || res.status === 410) return fail(t.expired);
      if (!res.ok) return fail(t.network, true);
      src = await toDataUrl(await res.blob());
      writeCache(src);
    }
    preview.src = src;
    await preview.decode();
  } catch {
    return fail(t.network, true);
  }
  previewWrap.style.background = backdropFor(preview);
  previewWrap.hidden = false;
  lead.textContent = t.ready;
  if (!window.isSecureContext) return setStatus(t.insecure, true);
  if (!navigator.mediaDevices?.getUserMedia) return setStatus(t.noCamera, true);
  startBtn.hidden = false;
}

type Session = {
  stream: MediaStream;
  overlay: Overlay;
  canvas: HTMLCanvasElement;
  worker: Worker | null;
  workerUrl: string;
  fallback: BedTracker | null;
  busy: boolean;
  raf: number;
  lastTime: number;
  fresh: boolean;
  quad: Quad | null;
  camera: CameraPosition | undefined;
  last: TrackResult | null;
  wake: WakeLockSentinel | null;
};

let session: Session | null = null;
let starting = false;
const grab = document.createElement("canvas");
const grabCtx = grab.getContext("2d", { willReadFrequently: true })!;
/** The camera frame being tracked; shown together with its result so both stay in sync. */
const shot = document.createElement("canvas");
const shotCtx = shot.getContext("2d", { alpha: false })!;

function fit() {
  if (!session || !video.videoWidth) return;
  const s = Math.min(stage.clientWidth / video.videoWidth, stage.clientHeight / video.videoHeight);
  frame.style.width = `${video.videoWidth * s}px`;
  frame.style.height = `${video.videoHeight * s}px`;
}

function redraw() {
  if (!session) return;
  const { quad, camera, last } = session;
  const height = Number(thickness.value);
  session.overlay.draw(quad && raiseBedQuad(quad, camera, height), Number(opacity.value) / 100);
  if (last) setHint(last.state, last.markers, !!quad && !camera && height > 0);
}

function setHint(state: TrackResult["state"], markers: number, noCamera = false) {
  const text = noCamera
    ? t.noThickness
    : state === "tracking" ? t.tracking.replace("{n}", String(markers)) : state === "holding" ? t.holding : t.search;
  if (hint.textContent !== text) hint.textContent = text;
  if (hint.dataset.state !== state) hint.dataset.state = state;
}

function onResult(s: Session, result: TrackResult) {
  if (session !== s) return;
  s.busy = false;
  if (s.canvas.width !== shot.width || s.canvas.height !== shot.height) {
    s.canvas.width = backdrop.width = shot.width;
    s.canvas.height = backdrop.height = shot.height;
    fit();
  }
  const sx = shot.width / grab.width;
  const sy = shot.height / grab.height;
  s.quad = result.quad && (result.quad.map((p) => ({ x: (p.x + 0.5) * sx, y: (p.y + 0.5) * sy })) as Quad);
  s.camera = result.camera;
  s.last = result;
  if (s.quad) backdropCtx.drawImage(shot, 0, 0);
  if (backdrop.hidden !== !s.quad) backdrop.hidden = !s.quad;
  redraw();
  // Start on the newest frame right away instead of waiting for the next repaint.
  if (s.worker) capture(s);
}

function watchFrames(s: Session) {
  if (typeof video.requestVideoFrameCallback !== "function") return;
  video.requestVideoFrameCallback(() => {
    if (session !== s) return;
    s.fresh = true;
    capture(s);
    watchFrames(s);
  });
}

function resizeCanvas(c: HTMLCanvasElement, max: number) {
  const k = Math.min(1, max / Math.max(video.videoWidth, video.videoHeight));
  const w = Math.round(video.videoWidth * k);
  const h = Math.round(video.videoHeight * k);
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
    return true;
  }
  return false;
}

function tick(s: Session) {
  if (session !== s) return;
  s.raf = requestAnimationFrame(() => tick(s));
  // Fallback for browsers without frame callbacks, or when those stall.
  if (typeof video.requestVideoFrameCallback !== "function" || performance.now() - s.lastTime > 150) s.fresh = true;
  capture(s);
}

function capture(s: Session) {
  if (s.busy || !s.fresh || video.readyState < 2 || !video.videoWidth) return;
  const time = performance.now();
  // Searching is costlier, so it runs less often to save battery.
  const gap = typeof video.requestVideoFrameCallback === "function" ? 14 : 28;
  if (time - s.lastTime < (s.quad ? gap : 100)) return;
  s.fresh = false;
  s.lastTime = time;
  resizeCanvas(shot, DRAW_MAX_DIM);
  resizeCanvas(grab, TRACK_MAX_DIM);
  shotCtx.drawImage(video, 0, 0, shot.width, shot.height);
  grabCtx.drawImage(shot, 0, 0, grab.width, grab.height);
  const { data, width, height } = grabCtx.getImageData(0, 0, grab.width, grab.height);
  const image: RgbaImage = { data, width, height };
  s.busy = true;
  if (s.worker) {
    const req: TrackRequest = { image, time };
    s.worker.postMessage(req, [data.buffer as ArrayBuffer]);
  } else if (s.fallback) {
    onResult(s, s.fallback.update(image, time));
  }
}

function startWorker(s: Session) {
  const fallBack = () => {
    s.worker?.terminate();
    s.worker = null;
    s.fallback = new BedTracker();
    s.busy = false;
  };
  try {
    s.workerUrl = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: "text/javascript" }));
    s.worker = new Worker(s.workerUrl);
    s.worker.onmessage = (e: MessageEvent<TrackResult>) => onResult(s, e.data);
    s.worker.onerror = fallBack;
  } catch {
    fallBack();
  }
}

function stop() {
  const s = session;
  if (!s) return;
  session = null;
  cancelAnimationFrame(s.raf);
  s.stream.getTracks().forEach((track) => track.stop());
  video.srcObject = null;
  s.worker?.terminate();
  if (s.workerUrl) URL.revokeObjectURL(s.workerUrl);
  s.overlay.dispose();
  backdrop.hidden = true;
  const fresh = document.createElement("canvas");
  fresh.id = "overlay";
  el("overlay").replaceWith(fresh);
  void s.wake?.release().catch(() => {});
  stage.hidden = true;
  hint.textContent = "";
  delete hint.dataset.state;
  document.body.classList.remove("live");
}

function cameraError(err: unknown): string {
  const name = (err as { name?: string })?.name;
  if (name === "NotAllowedError" || name === "SecurityError") return t.denied;
  if (name === "NotFoundError" || name === "OverconstrainedError") return t.noCamera;
  return t.cameraFailed;
}

async function start() {
  if (session || starting) return;
  starting = true;
  startBtn.disabled = true;
  setStatus(t.starting);
  let stream: MediaStream | null = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30 },
      },
    });
    video.muted = true;
    video.srcObject = stream;
    setHint("searching", 0);
    stage.hidden = false;
    await video.play();
    const canvas = el<HTMLCanvasElement>("overlay");
    const s: Session = {
      stream,
      canvas,
      overlay: createOverlay(canvas, preview),
      worker: null,
      workerUrl: "",
      fallback: null,
      busy: false,
      raf: 0,
      lastTime: -Infinity,
      fresh: true,
      quad: null,
      camera: undefined,
      last: null,
      wake: null,
    };
    s.canvas = el<HTMLCanvasElement>("overlay");
    session = s;
    document.body.classList.add("live");
    setStatus("");
    setHint("searching", 0);
    fit();
    stream.getVideoTracks().forEach((track) => track.addEventListener("ended", () => session === s && stop()));
    startWorker(s);
    watchFrames(s);
    tick(s);
    navigator.wakeLock
      ?.request("screen")
      .then((lock) => {
        if (session === s) s.wake = lock;
        else void lock.release();
      })
      .catch(() => {});
  } catch (err) {
    stop();
    stream?.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
    stage.hidden = true;
    setStatus(cameraError(err), true);
  } finally {
    starting = false;
    startBtn.disabled = false;
  }
}

startBtn.addEventListener("click", () => void start());
retryBtn.addEventListener("click", () => void load());
stopBtn.addEventListener("click", stop);
opacity.addEventListener("input", redraw);
thickness.addEventListener("input", () => {
  showThickness();
  redraw();
});
thickness.addEventListener("change", () => {
  // Keeps the adjusted value across a reload.
  params.set("h", thickness.value);
  history.replaceState(null, "", `#${params}`);
});
video.addEventListener("resize", fit);
window.addEventListener("resize", fit);
window.addEventListener("pagehide", stop);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stop();
});

void load();
