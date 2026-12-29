import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createArStore, isArPng } from "./ar-store.mjs";
import { startRelayServer } from "./server.mjs";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

describe("AR store", () => {
  it("hands out a design once", () => {
    const store = createArStore();
    const { id, token } = store.put(PNG);
    assert.equal(store.take(id, "wrong").error, "unauthorized");
    assert.deepEqual(store.take(id, token).bytes, PNG);
    assert.equal(store.take(id, token).error, "expired");
  });

  it("expires designs and frees their space", () => {
    let t = 0;
    const store = createArStore({ now: () => t, ttlMs: 100, maxTotalBytes: PNG.length });
    const { id, token } = store.put(PNG);
    assert.equal(store.put(PNG).error, "busy");
    t = 100;
    assert.equal(store.put(PNG).ok, true);
    assert.equal(store.take(id, token).error, "expired");
  });

  it("rejects other data and oversized designs", () => {
    const store = createArStore({ maxBytes: PNG.length });
    assert.equal(store.put(Buffer.alloc(40)).error, "unsupported_type");
    assert.equal(store.put(Buffer.concat([PNG, PNG])).error, "too_large");
    const huge = Buffer.from(PNG);
    huge.writeUInt32BE(100000, 16);
    assert.equal(isArPng(huge), false);
  });
});

describe("AR HTTP API", () => {
  let relay;
  let dir;
  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "a1-relay-ar-"));
    relay = await startRelayServer({
      host: "127.0.0.1",
      port: 0,
      dataDir: dir,
      publicOrigin: "http://192.168.1.2:3470",
      lanAddress: "192.168.1.2",
      advertiseLan: true,
    });
  });
  after(async () => {
    await relay.close();
    await rm(dir, { recursive: true, force: true });
  });

  const post = (body) =>
    fetch(`${relay.url}/v1/ar`, {
      method: "POST",
      headers: { Origin: "http://127.0.0.1:3467", "Content-Type": "image/png" },
      body,
    });

  it("carries one design to the phone", async () => {
    const res = await post(PNG);
    assert.equal(res.status, 201);
    const { id, viewUrl, expiresAt } = await res.json();
    assert.ok(viewUrl.startsWith(`${relay.url}/ar/${id}#t=`));
    assert.ok(expiresAt > Date.now());
    const token = new URL(viewUrl).hash.slice(3);
    const get = (t) => fetch(`${relay.url}/v1/ar/${id}`, { headers: { Authorization: `Bearer ${t}` } });
    assert.equal((await get("nope")).status, 401);
    const got = await get(token);
    assert.equal(got.headers.get("content-type"), "image/png");
    assert.deepEqual(Buffer.from(await got.arrayBuffer()), PNG);
    assert.equal((await get(token)).status, 410);
  });

  it("rejects invalid uploads", async () => {
    assert.equal((await post(Buffer.from("not a png"))).status, 415);
  });

  it("serves the AR page and its assets", async () => {
    const page = await fetch(`${relay.url}/ar/example`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /\/ar\.js/);
    assert.equal((await fetch(`${relay.url}/ar.js`)).status, 200);
    assert.equal((await fetch(`${relay.url}/ar.css`)).status, 200);
  });
});
