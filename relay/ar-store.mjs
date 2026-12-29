import { randomBytes, timingSafeEqual } from "node:crypto";
import { DEFAULT_TTL_MS } from "./store.mjs";

export const MAX_AR_BYTES = 2 * 1024 * 1024;
export const MAX_AR_TOTAL_BYTES = 32 * 1024 * 1024;
const MAX_AR_ITEMS = 200;
const MAX_AR_SIDE = 4096;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** True for a PNG whose header declares a sane size. */
export function isArPng(bytes) {
  if (!bytes || bytes.length < 33) return false;
  if (!bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return false;
  if (bytes.toString("latin1", 12, 16) !== "IHDR") return false;
  const w = bytes.readUInt32BE(16);
  const h = bytes.readUInt32BE(20);
  return w > 0 && h > 0 && w <= MAX_AR_SIDE && h <= MAX_AR_SIDE;
}

function sameToken(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** One-shot, in-memory mailbox that carries a design from the editor to a phone. */
export function createArStore({
  now = () => Date.now(),
  ttlMs = DEFAULT_TTL_MS,
  maxBytes = MAX_AR_BYTES,
  maxTotalBytes = MAX_AR_TOTAL_BYTES,
} = {}) {
  /** @type {Map<string, { token: string, expiresAt: number, bytes: Buffer }>} */
  const items = new Map();
  let total = 0;

  function drop(id) {
    const item = items.get(id);
    if (!item) return;
    total -= item.bytes.length;
    items.delete(id);
  }

  function sweep() {
    const t = now();
    for (const [id, item] of items) if (item.expiresAt <= t) drop(id);
  }

  return {
    put(bytes) {
      if (bytes.length > maxBytes) return { ok: false, error: "too_large" };
      if (!isArPng(bytes)) return { ok: false, error: "unsupported_type" };
      sweep();
      if (items.size >= MAX_AR_ITEMS || total + bytes.length > maxTotalBytes) {
        return { ok: false, error: "busy" };
      }
      const id = randomBytes(18).toString("base64url");
      const token = randomBytes(24).toString("base64url");
      const expiresAt = now() + ttlMs;
      items.set(id, { token, expiresAt, bytes });
      total += bytes.length;
      return { ok: true, id, token, expiresAt };
    },

    take(id, token) {
      const item = items.get(id);
      if (!item) return { ok: false, error: "expired" };
      if (item.expiresAt <= now()) {
        drop(id);
        return { ok: false, error: "expired" };
      }
      if (!sameToken(item.token, token || "")) return { ok: false, error: "unauthorized" };
      drop(id);
      return { ok: true, bytes: item.bytes };
    },

    sweep,
  };
}
