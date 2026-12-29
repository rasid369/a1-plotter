import qrcode from "qrcode-generator";

/** Builds a compact SVG QR code for on-screen pairing, not for plotting. */
export function qrSvg(text: string, cell = 4, margin = 2): string {
  const qr = qrcode(0, "M");
  qr.addData(text || " ");
  qr.make();
  const n = qr.getModuleCount();
  const dim = (n + margin * 2) * cell;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" width="${dim}" height="${dim}" role="img">`,
    `<rect width="${dim}" height="${dim}" fill="#ffffff"/>`,
  ];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!qr.isDark(r, c)) continue;
      parts.push(
        `<rect x="${(c + margin) * cell}" y="${(r + margin) * cell}" width="${cell}" height="${cell}" fill="#111111"/>`,
      );
    }
  }
  parts.push("</svg>");
  return parts.join("");
}
