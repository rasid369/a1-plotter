import { detectLanIPv4, localCaptureOrigin } from "./lan.mjs";
import { startRelayServer } from "./server.mjs";

const port = Number(process.env.RELAY_PORT || 3470);
const lanAddress = detectLanIPv4();
const publicOrigin = process.env.RELAY_PUBLIC_ORIGIN || localCaptureOrigin(port, lanAddress);

const started = await startRelayServer({
  host: process.env.RELAY_HOST || "0.0.0.0",
  port,
  publicOrigin,
  lanAddress,
  advertiseLan: true,
});

console.error(`Photo relay listening on http://127.0.0.1:${started.port}`);
console.error(`Phone capture origin ${publicOrigin.replace(/\/$/, "")}`);
if (!lanAddress) {
  console.error("No LAN IPv4 was detected. A phone on Wi-Fi will not reach this relay.");
}
