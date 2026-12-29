import { describe, expect, it } from "vitest";
import {
  captureUrl,
  isLoopbackHostname,
  parseRelayStatus,
  photoFileFromBlob,
  relayOrigin,
  resolveRelayOrigin,
} from "../photo-relay";
import { RELAY_ORIGIN } from "../../links";
import { LOCAL_RELAY_ORIGIN } from "../../links";

describe("relayOrigin", () => {
  it("defaults to the public relay host", () => {
    expect(relayOrigin()).toBe(RELAY_ORIGIN);
    expect(RELAY_ORIGIN).toBe("https://relay.a1-plotter.r45id.net");
  });
});

describe("isLoopbackHostname", () => {
  it("treats localhost editor hosts as loopback", () => {
    expect(isLoopbackHostname("127.0.0.1")).toBe(true);
    expect(isLoopbackHostname("localhost")).toBe(true);
    expect(isLoopbackHostname("a1-plotter.r45id.net")).toBe(false);
  });
});

describe("resolveRelayOrigin", () => {
  it("uses the local relay when the editor is on loopback and the relay is healthy", async () => {
    await expect(
      resolveRelayOrigin({
        hostname: "127.0.0.1",
        probe: async (url) => url === `${LOCAL_RELAY_ORIGIN}/health`,
      }),
    ).resolves.toBe(LOCAL_RELAY_ORIGIN);
  });

  it("falls back to the public relay when the local relay is down", async () => {
    await expect(
      resolveRelayOrigin({
        hostname: "localhost",
        probe: async () => false,
      }),
    ).resolves.toBe(RELAY_ORIGIN);
  });

  it("keeps the public relay on the hosted site", async () => {
    await expect(
      resolveRelayOrigin({
        hostname: "a1-plotter.r45id.net",
        probe: async () => true,
      }),
    ).resolves.toBe(RELAY_ORIGIN);
  });
});

describe("captureUrl", () => {
  it("puts the upload token in the hash so it is not sent on GET", () => {
    expect(captureUrl("https://relay.example", "abc123", "tok+1")).toBe(
      "https://relay.example/c/abc123#u=tok%2B1",
    );
  });
});

describe("parseRelayStatus", () => {
  it("accepts waiting, ready, and expired", () => {
    expect(parseRelayStatus({ status: "waiting" })).toBe("waiting");
    expect(parseRelayStatus({ status: "ready" })).toBe("ready");
    expect(parseRelayStatus({ status: "expired" })).toBe("expired");
  });

  it("rejects unknown payloads", () => {
    expect(parseRelayStatus({ status: "done" })).toBeNull();
    expect(parseRelayStatus(null)).toBeNull();
  });
});

describe("photoFileFromBlob", () => {
  it("names a JPEG download phone-photo.jpg", () => {
    const file = photoFileFromBlob(new Blob(["x"], { type: "image/jpeg" }), "image/jpeg");
    expect(file.name).toBe("phone-photo.jpg");
    expect(file.type).toBe("image/jpeg");
  });

  it("keeps HEIC when the relay reports that type", () => {
    const file = photoFileFromBlob(new Blob(["x"], { type: "image/heic" }), "image/heic");
    expect(file.name).toBe("phone-photo.heic");
  });
});
