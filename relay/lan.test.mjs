import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { detectLanIPv4, localCaptureOrigin } from "./lan.mjs";

describe("detectLanIPv4", () => {
  it("prefers a home Wi-Fi address over virtual adapters", () => {
    const ip = detectLanIPv4({
      "vEthernet (WSL)": [
        { address: "172.17.32.1", family: "IPv4", internal: false },
      ],
      Ethernet: [{ address: "192.168.100.103", family: "IPv4", internal: false }],
      "Loopback Pseudo-Interface 1": [
        { address: "127.0.0.1", family: "IPv4", internal: true },
      ],
    });
    assert.equal(ip, "192.168.100.103");
  });

  it("skips link-local and IPv6 addresses", () => {
    const ip = detectLanIPv4({
      WiFi: [
        { address: "fe80::1", family: "IPv6", internal: false },
        { address: "169.254.10.2", family: "IPv4", internal: false },
        { address: "10.0.0.8", family: "IPv4", internal: false },
      ],
    });
    assert.equal(ip, "10.0.0.8");
  });

  it("returns null when no LAN IPv4 exists", () => {
    assert.equal(
      detectLanIPv4({
        lo: [{ address: "127.0.0.1", family: "IPv4", internal: true }],
      }),
      null,
    );
  });
});

describe("localCaptureOrigin", () => {
  it("uses the detected LAN IP so a phone can open the QR URL", () => {
    assert.equal(localCaptureOrigin(3470, "192.168.100.103"), "http://192.168.100.103:3470");
  });

  it("falls back to loopback when no LAN IP is available", () => {
    assert.equal(localCaptureOrigin(3470, null), "http://127.0.0.1:3470");
  });
});
