import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { startRelayServer } from "./server.mjs";

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xd9, 0xaa, 0xbb]);
const ORIGIN = "https://a1-plotter.r45id.net";

describe("relay HTTP API", () => {
  /** @type {Array<() => Promise<void>>} */
  const closers = [];
  /** @type {string[]} */
  const dirs = [];

  afterEach(async () => {
    await Promise.all(closers.splice(0).map((close) => close()));
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function boot() {
    const dir = await mkdtemp(join(tmpdir(), "a1-relay-http-"));
    dirs.push(dir);
    const started = await startRelayServer({
      host: "127.0.0.1",
      port: 0,
      dataDir: dir,
      publicOrigin: "http://127.0.0.1",
    });
    closers.push(started.close);
    return started;
  }

  it("reports health", async () => {
    const { url } = await boot();
    const res = await fetch(`${url}/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
  });

  it("creates a session, accepts a phone upload, and lets the desktop download once", async () => {
    const { url } = await boot();
    const created = await fetch(`${url}/v1/sessions`, {
      method: "POST",
      headers: { Origin: ORIGIN },
    });
    assert.equal(created.status, 201);
    assert.equal(created.headers.get("access-control-allow-origin"), ORIGIN);
    const session = await created.json();
    assert.match(session.captureUrl, /\/c\//);
    assert.ok(!session.captureUrl.includes(session.pollToken));
    assert.ok(session.captureUrl.includes("#u="));

    const waiting = await fetch(`${url}/v1/sessions/${session.sessionId}`, {
      headers: { Authorization: `Bearer ${session.pollToken}`, Origin: ORIGIN },
    });
    assert.deepEqual(await waiting.json(), { status: "waiting" });

    const uploaded = await fetch(`${url}/v1/sessions/${session.sessionId}/photo`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${session.uploadToken}`,
        "Content-Type": "image/jpeg",
      },
      body: JPEG,
    });
    assert.equal(uploaded.status, 204);

    const ready = await fetch(`${url}/v1/sessions/${session.sessionId}`, {
      headers: { Authorization: `Bearer ${session.pollToken}`, Origin: ORIGIN },
    });
    assert.deepEqual(await ready.json(), { status: "ready" });

    const photo = await fetch(`${url}/v1/sessions/${session.sessionId}/photo`, {
      headers: { Authorization: `Bearer ${session.pollToken}`, Origin: ORIGIN },
    });
    assert.equal(photo.status, 200);
    assert.equal(photo.headers.get("content-type"), "image/jpeg");
    assert.deepEqual(Buffer.from(await photo.arrayBuffer()), JPEG);

    const gone = await fetch(`${url}/v1/sessions/${session.sessionId}`, {
      headers: { Authorization: `Bearer ${session.pollToken}`, Origin: ORIGIN },
    });
    assert.deepEqual(await gone.json(), { status: "expired" });
  });

  it("serves the capture page for a session path", async () => {
    const { url } = await boot();
    const res = await fetch(`${url}/c/example-session`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") ?? "", /text\/html/);
    const html = await res.text();
    assert.match(html, /capture="environment"/);
    assert.match(html, /id="gallery"/);
    assert.match(html, /Select photo/);
    assert.match(html, /A1 Plotter/);
    assert.match(html, /favicon\.svg/);
    const icon = await fetch(`${url}/favicon.svg`);
    assert.equal(icon.status, 200);
    assert.match(icon.headers.get("content-type") ?? "", /image\/svg\+xml/);
  });

  it("puts the LAN IP in the capture URL when the editor talks over loopback", async () => {
    const dir = await mkdtemp(join(tmpdir(), "a1-relay-http-"));
    dirs.push(dir);
    const started = await startRelayServer({
      host: "127.0.0.1",
      port: 0,
      dataDir: dir,
      publicOrigin: "",
      lanAddress: "192.168.100.103",
      advertiseLan: true,
    });
    closers.push(started.close);
    const created = await fetch(`${started.url}/v1/sessions`, {
      method: "POST",
      headers: { Origin: ORIGIN },
    });
    const session = await created.json();
    assert.equal(
      session.captureUrl.startsWith(`http://192.168.100.103:${started.port}/c/`),
      true,
    );
    assert.ok(session.captureUrl.includes("#u="));
    assert.ok(!session.captureUrl.includes(session.pollToken));
  });

  it("rejects a disallowed CORS origin", async () => {
    const { url } = await boot();
    const res = await fetch(`${url}/v1/sessions`, {
      method: "POST",
      headers: { Origin: "https://evil.example" },
    });
    assert.equal(res.status, 403);
  });
});
