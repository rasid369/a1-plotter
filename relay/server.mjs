import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createArStore, MAX_AR_BYTES } from "./ar-store.mjs";
import { detectLanIPv4, isLoopbackHostHeader } from "./lan.mjs";
import { createPhotoStore, DEFAULT_TTL_MS, MAX_PHOTO_BYTES } from "./store.mjs";

const ROOT = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(ROOT, "public");

const DEFAULT_ORIGINS = [
  "https://a1-plotter.r45id.net",
  "http://127.0.0.1:3467",
  "http://localhost:3467",
];

const STATIC_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const STATIC_FILES = new Set([
  "capture.html",
  "capture.js",
  "capture.css",
  "ar.html",
  "ar.js",
  "ar.css",
  "favicon.svg",
  "favicon.ico",
  "favicon-96x96.png",
  "apple-touch-icon.png",
]);

function allowedOrigins() {
  const extra = process.env.RELAY_CORS_ORIGINS;
  if (!extra) return DEFAULT_ORIGINS;
  return [...DEFAULT_ORIGINS, ...extra.split(",").map((s) => s.trim()).filter(Boolean)];
}

function clientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length) return forwarded.split(",")[0].trim();
  return req.socket.remoteAddress || "unknown";
}

function bearer(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return "";
  return header.slice(7).trim();
}

function makeLimiter(windowMs, max) {
  /** @type {Map<string, number[]>} */
  const hits = new Map();
  return (key) => {
    const now = Date.now();
    const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (list.length >= max) {
      hits.set(key, list);
      return true;
    }
    list.push(now);
    hits.set(key, list);
    return false;
  };
}

function send(res, status, body, headers = {}) {
  const payload = body == null ? "" : typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  const out = {
    "Cache-Control": "no-store",
    ...headers,
  };
  if (body != null && typeof body === "object" && !Buffer.isBuffer(body) && typeof body !== "string") {
    out["Content-Type"] = "application/json; charset=utf-8";
  }
  res.writeHead(status, out);
  res.end(payload);
}

function corsHeaders(origin) {
  if (!origin) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
    Vary: "Origin",
  };
}

function originAllowed(origin, req, origins) {
  if (!origin) return true;
  if (origins.includes(origin)) return true;
  try {
    const host = req.headers.host;
    if (host && new URL(origin).host === host) return true;
  } catch {
    return false;
  }
  return false;
}

async function readBody(req, maxBytes) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      const err = new Error("too_large");
      err.code = "too_large";
      throw err;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function photoTypeOk(type) {
  if (!type) return true;
  const lower = type.split(";")[0].trim().toLowerCase();
  return lower.startsWith("image/") || lower === "application/octet-stream";
}

async function servePublic(res, name) {
  if (!STATIC_FILES.has(name)) {
    send(res, 404, { error: "not_found" });
    return;
  }
  const file = join(PUBLIC_DIR, name);
  const ext = name.slice(name.lastIndexOf("."));
  const body = await readFile(file);
  send(res, 200, body, { "Content-Type": STATIC_TYPES[ext] || "application/octet-stream" });
}

export async function startRelayServer({
  host = process.env.RELAY_HOST || "127.0.0.1",
  port = Number(process.env.RELAY_PORT || 3470),
  dataDir = process.env.RELAY_DATA_DIR || join(ROOT, "data"),
  publicOrigin = process.env.RELAY_PUBLIC_ORIGIN || "",
  ttlMs = DEFAULT_TTL_MS,
  lanAddress = detectLanIPv4(),
  advertiseLan = false,
} = {}) {
  const store = createPhotoStore({ dir: dataDir, ttlMs });
  const arStore = createArStore({ ttlMs });
  const arLimited = makeLimiter(60_000, 10);
  let boundPort = port;
  const origins = allowedOrigins();
  const createLimited = makeLimiter(60_000, 20);
  const uploadLimited = makeLimiter(60_000, 12);
  const sweepTimer = setInterval(() => {
    void store.sweep();
    arStore.sweep();
  }, 30_000);
  sweepTimer.unref?.();

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", "http://relay.local");
      const origin = typeof req.headers.origin === "string" ? req.headers.origin : "";
      const cors = corsHeaders(originAllowed(origin, req, origins) ? origin : "");

      if (req.method === "OPTIONS") {
        if (origin && !originAllowed(origin, req, origins)) {
          send(res, 403, { error: "origin_rejected" });
          return;
        }
        send(res, 204, null, cors);
        return;
      }

      if (req.method === "GET" && url.pathname === "/health") {
        send(res, 200, { ok: true }, cors);
        return;
      }

      if (req.method === "GET" && STATIC_FILES.has(url.pathname.slice(1))) {
        await servePublic(res, url.pathname.slice(1));
        return;
      }

      const captureMatch = url.pathname.match(/^\/c\/([A-Za-z0-9_-]+)$/);
      if (req.method === "GET" && captureMatch) {
        await servePublic(res, "capture.html");
        return;
      }

      if (req.method === "GET" && /^\/ar\/[A-Za-z0-9_-]+$/.test(url.pathname)) {
        await servePublic(res, "ar.html");
        return;
      }

      if (url.pathname.startsWith("/v1/")) {
        if (origin && !originAllowed(origin, req, origins)) {
          send(res, 403, { error: "origin_rejected" });
          return;
        }
      }

      if (req.method === "POST" && url.pathname === "/v1/sessions") {
        if (createLimited(clientIp(req))) {
          send(res, 429, { error: "rate_limited" }, cors);
          return;
        }
        const session = store.createSession();
        const requestHost = typeof req.headers.host === "string" ? req.headers.host : "";
        let base = publicOrigin || `http://${requestHost || `${host}:${boundPort}`}`;
        if (
          !publicOrigin &&
          advertiseLan &&
          lanAddress &&
          isLoopbackHostHeader(requestHost)
        ) {
          base = `http://${lanAddress}:${boundPort}`;
        }
        send(
          res,
          201,
          {
            sessionId: session.sessionId,
            pollToken: session.pollToken,
            uploadToken: session.uploadToken,
            expiresAt: session.expiresAt,
            captureUrl: `${base.replace(/\/$/, "")}/c/${session.sessionId}#u=${session.uploadToken}`,
          },
          cors,
        );
        return;
      }

      if (req.method === "POST" && url.pathname === "/v1/ar") {
        if (arLimited(clientIp(req))) {
          send(res, 429, { error: "rate_limited" }, cors);
          return;
        }
        let bytes;
        try {
          bytes = await readBody(req, MAX_AR_BYTES);
        } catch (err) {
          if (err && err.code === "too_large") {
            send(res, 413, { error: "too_large" }, cors);
            return;
          }
          throw err;
        }
        const put = arStore.put(bytes);
        if (!put.ok) {
          const status = put.error === "busy" ? 503 : put.error === "too_large" ? 413 : 415;
          send(res, status, { error: put.error }, cors);
          return;
        }
        const requestHost = typeof req.headers.host === "string" ? req.headers.host : "";
        // Live camera needs a secure context, so a loopback relay keeps its loopback address.
        const keepLoopback = advertiseLan && publicOrigin.startsWith("http://") && isLoopbackHostHeader(requestHost);
        const base = ((keepLoopback ? "" : publicOrigin) || `http://${requestHost || `${host}:${boundPort}`}`).replace(/\/$/, "");
        send(
          res,
          201,
          { id: put.id, expiresAt: put.expiresAt, viewUrl: `${base}/ar/${put.id}#t=${put.token}` },
          cors,
        );
        return;
      }

      const arMatch = url.pathname.match(/^\/v1\/ar\/([A-Za-z0-9_-]+)$/);
      if (req.method === "GET" && arMatch) {
        const taken = arStore.take(arMatch[1], bearer(req));
        if (!taken.ok) {
          send(res, taken.error === "unauthorized" ? 401 : 410, { error: taken.error }, cors);
          return;
        }
        send(res, 200, taken.bytes, {
          ...cors,
          "Content-Type": "image/png",
          "X-Content-Type-Options": "nosniff",
        });
        return;
      }

      const sessionMatch = url.pathname.match(/^\/v1\/sessions\/([A-Za-z0-9_-]+)(\/photo)?$/);
      if (sessionMatch) {
        const id = sessionMatch[1];
        const isPhoto = Boolean(sessionMatch[2]);
        const token = bearer(req);

        if (req.method === "GET" && !isPhoto) {
          const status = store.getStatus(id, token);
          if (status === "unauthorized") {
            send(res, 401, { error: "unauthorized" }, cors);
            return;
          }
          send(res, 200, { status }, cors);
          return;
        }

        if (req.method === "PUT" && isPhoto) {
          if (uploadLimited(clientIp(req))) {
            send(res, 429, { error: "rate_limited" }, cors);
            return;
          }
          const type = typeof req.headers["content-type"] === "string" ? req.headers["content-type"] : "";
          if (!photoTypeOk(type)) {
            send(res, 415, { error: "unsupported_type" }, cors);
            return;
          }
          let bytes;
          try {
            bytes = await readBody(req, MAX_PHOTO_BYTES);
          } catch (err) {
            if (err && err.code === "too_large") {
              send(res, 413, { error: "too_large" }, cors);
              return;
            }
            throw err;
          }
          const put = await store.putPhoto(id, token, bytes, type.split(";")[0].trim() || "application/octet-stream");
          if (!put.ok) {
            const status = put.error === "unauthorized" ? 401 : put.error === "too_large" ? 413 : 410;
            send(res, status, { error: put.error }, cors);
            return;
          }
          send(res, 204, null, cors);
          return;
        }

        if (req.method === "GET" && isPhoto) {
          const taken = await store.takePhoto(id, token);
          if (!taken.ok) {
            const status =
              taken.error === "unauthorized" ? 401 : taken.error === "waiting" ? 409 : 410;
            send(res, status, { error: taken.error }, cors);
            return;
          }
          send(res, 200, taken.bytes, {
            ...cors,
            "Content-Type": taken.contentType || "application/octet-stream",
          });
          return;
        }
      }

      send(res, 404, { error: "not_found" }, cors);
    } catch {
      send(res, 500, { error: "server_error" });
    }
  });

  await new Promise((resolve, reject) => {
    server.listen(port, host, (err) => (err ? reject(err) : resolve()));
  });

  const address = server.address();
  const actualPort = typeof address === "object" && address ? address.port : port;
  boundPort = actualPort;
  const url = `http://${host}:${actualPort}`;

  return {
    url,
    port: actualPort,
    close: () =>
      new Promise((resolve, reject) => {
        clearInterval(sweepTimer);
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

const isMain = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isMain) {
  const started = await startRelayServer();
  console.error(`Photo relay listening on ${started.url}`);
}
