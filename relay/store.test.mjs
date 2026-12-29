import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createPhotoStore, MAX_PHOTO_BYTES } from "./store.mjs";

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xd9, 0x00, 0x01, 0x02]);

describe("createPhotoStore", () => {
  /** @type {string[]} */
  const dirs = [];

  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function makeStore(opts = {}) {
    const dir = await mkdtemp(join(tmpdir(), "a1-relay-"));
    dirs.push(dir);
    let now = 1_000_000;
    const store = createPhotoStore({
      dir,
      now: () => now,
      ttlMs: 10_000,
      ...opts,
    });
    return {
      store,
      advance(ms) {
        now += ms;
      },
    };
  }

  it("creates a waiting session with distinct tokens", async () => {
    const { store } = await makeStore();
    const session = store.createSession();
    assert.equal(typeof session.sessionId, "string");
    assert.ok(session.sessionId.length >= 16);
    assert.notEqual(session.pollToken, session.uploadToken);
    assert.equal(store.getStatus(session.sessionId, session.pollToken), "waiting");
  });

  it("rejects status checks with the wrong poll token", async () => {
    const { store } = await makeStore();
    const session = store.createSession();
    assert.equal(store.getStatus(session.sessionId, session.uploadToken), "unauthorized");
    assert.equal(store.getStatus("missing", session.pollToken), "expired");
  });

  it("accepts a photo with the upload token and reports ready", async () => {
    const { store } = await makeStore();
    const session = store.createSession();
    const put = await store.putPhoto(session.sessionId, session.uploadToken, JPEG, "image/jpeg");
    assert.equal(put.ok, true);
    assert.equal(store.getStatus(session.sessionId, session.pollToken), "ready");
  });

  it("rejects an upload with the poll token", async () => {
    const { store } = await makeStore();
    const session = store.createSession();
    const put = await store.putPhoto(session.sessionId, session.pollToken, JPEG, "image/jpeg");
    assert.equal(put.ok, false);
    assert.equal(put.error, "unauthorized");
  });

  it("rejects a photo larger than the size limit", async () => {
    const { store } = await makeStore({ maxBytes: 8 });
    const session = store.createSession();
    const put = await store.putPhoto(
      session.sessionId,
      session.uploadToken,
      Buffer.alloc(9),
      "image/jpeg",
    );
    assert.equal(put.ok, false);
    assert.equal(put.error, "too_large");
    assert.equal(MAX_PHOTO_BYTES, 15 * 1024 * 1024);
  });

  it("returns the photo once, then deletes the session", async () => {
    const { store } = await makeStore();
    const session = store.createSession();
    await store.putPhoto(session.sessionId, session.uploadToken, JPEG, "image/jpeg");
    const taken = await store.takePhoto(session.sessionId, session.pollToken);
    assert.equal(taken.ok, true);
    assert.equal(taken.contentType, "image/jpeg");
    assert.deepEqual(taken.bytes, JPEG);
    assert.equal(store.getStatus(session.sessionId, session.pollToken), "expired");
    const again = await store.takePhoto(session.sessionId, session.pollToken);
    assert.equal(again.ok, false);
  });

  it("expires a session after the TTL", async () => {
    const { store, advance } = await makeStore();
    const session = store.createSession();
    advance(10_001);
    await store.sweep();
    assert.equal(store.getStatus(session.sessionId, session.pollToken), "expired");
    const put = await store.putPhoto(session.sessionId, session.uploadToken, JPEG, "image/jpeg");
    assert.equal(put.ok, false);
    assert.equal(put.error, "expired");
  });
});
