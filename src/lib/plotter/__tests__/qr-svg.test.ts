import { describe, expect, it } from "vitest";
import { qrSvg } from "../qr-svg";

describe("qrSvg", () => {
  it("returns an SVG with dark modules for a capture URL", () => {
    const svg = qrSvg("https://relay.a1-plotter.r45id.net/c/demo#u=token");
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain("viewBox=");
    expect(svg).toContain("<rect");
  });
});
