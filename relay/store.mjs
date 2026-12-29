import { randomBytes } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const DEFAULT_TTL_MS = 10 * 60 * 1000;
export const MAX_PHOTO_BYTES = 15 * 1024 * 1024;

function token() {
  return randomBytes(24).toString("base64url");
}

function sessionId() {
  return randomBytes(18).toString("base64url");
}

/**
 * In-memory photo sessions with bytes stored on disk until the desktop
 * downloads them or the TTL expires.
 */
export function createPhotoStore({
  dir,
  now = () => Date.now(),
  ttlMs = DEFAULT_TTL_MS,
  maxBytes = MAX_PHOTO_BYTES,
} = {}) {
  if (!dir) throw new Error("Photo store requires a directory.");
  /** @type {Map<string, {
   *   pollToken: string,
   *   uploadToken: string,
   *   expiresAt: number,
   *   photo: null | { path: string, contentType: string }
   * }>} */
  const sessions = new Map();

  async function ensureDir() {
    await mkdir(dir, { recursive: true });
  }

  async function removePhoto(session) {
    if (!session.photo) return;
    try {
      await unlink(session.photo.path);
    } catch {
      /* already gone */
    }
    session.photo = null;
  }

  function live(id) {
    const session = sessions.get(id);
    if (!session) return null;
    if (session.expiresAt <= now()) {
      sessions.delete(id);
      void removePhoto(session);
      return null;
    }
    return session;
  }

  return {
    createSession() {
      const id = sessionId();
      const session = {
        pollToken: token(),
        uploadToken: token(),
        expiresAt: now() + ttlMs,
        photo: null,
      };
      sessions.set(id, session);
      return {
        sessionId: id,
        pollToken: session.pollToken,
        uploadToken: session.uploadToken,
        expiresAt: session.expiresAt,
      };
    },

    getStatus(id, pollToken) {
      const session = live(id);
      if (!session) return "expired";
      if (session.pollToken !== pollToken) return "unauthorized";
      return session.photo ? "ready" : "waiting";
    },

    async putPhoto(id, uploadToken, bytes, contentType) {
      const session = live(id);
      if (!session) return { ok: false, error: "expired" };
      if (session.uploadToken !== uploadToken) return { ok: false, error: "unauthorized" };
      if (!bytes || bytes.length === 0) return { ok: false, error: "empty" };
      if (bytes.length > maxBytes) return { ok: false, error: "too_large" };
      await ensureDir();
      const path = join(dir, `${id}.bin`);
      await writeFile(path, bytes);
      if (session.photo && session.photo.path !== path) await removePhoto(session);
      session.photo = {
        path,
        contentType: contentType || "application/octet-stream",
      };
      return { ok: true };
    },

    async takePhoto(id, pollToken) {
      const session = live(id);
      if (!session) return { ok: false, error: "expired" };
      if (session.pollToken !== pollToken) return { ok: false, error: "unauthorized" };
      if (!session.photo) return { ok: false, error: "waiting" };
      const bytes = await readFile(session.photo.path);
      const contentType = session.photo.contentType;
      await removePhoto(session);
      sessions.delete(id);
      return { ok: true, bytes, contentType };
    },

    async sweep() {
      const t = now();
      for (const [id, session] of sessions) {
        if (session.expiresAt <= t) {
          sessions.delete(id);
          await removePhoto(session);
        }
      }
    },
  };
}
