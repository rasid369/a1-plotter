import { id } from "./strings-id";

const en = {
  title: "AR preview",
  loading: "Loading the design…",
  ready: "Point your camera at the bed. Keep at least 3 corner markers in view.",
  start: "Start camera",
  starting: "Starting camera…",
  stop: "Stop",
  opacity: "Opacity",
  thickness: "Thickness",
  noThickness: "Thickness correction is not available from this angle.",
  search: "Point at the bed and keep at least 3 corner markers in view.",
  tracking: "Tracking {n} markers",
  holding: "Keep at least 3 corner markers in view.",
  missing: "This link is incomplete. Scan the QR code from the editor again.",
  expired: "This QR code has expired or was already used. Create a new one in the editor.",
  network: "Could not reach the relay. Check your connection and try again.",
  retry: "Try again",
  insecure: "The camera needs a secure (HTTPS) connection.",
  denied: "Camera access was denied. Allow it in your browser settings and try again.",
  noCamera: "No camera is available on this device.",
  cameraFailed: "Could not start the camera. Close other apps using it and try again.",
};

export type Strings = typeof en;

export function pickStrings(language: string): { lang: string; t: Strings } {
  return language.toLowerCase().startsWith("id") ? { lang: "id", t: id } : { lang: "en", t: en };
}
