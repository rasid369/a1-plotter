import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { detectLanIPv4, localCaptureOrigin } from "../relay/lan.mjs";
import { startRelayServer } from "../relay/server.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const nextBin = require.resolve("next/dist/bin/next");
const mode = process.argv[2] === "start" ? "start" : "dev";
const relayPort = Number(process.env.RELAY_PORT || 3470);

async function relayHealthy() {
  try {
    const res = await fetch(`http://127.0.0.1:${relayPort}/health`);
    return res.ok;
  } catch {
    return false;
  }
}

async function ensureRelay() {
  if (await relayHealthy()) return null;
  const lanAddress = detectLanIPv4();
  const publicOrigin = process.env.RELAY_PUBLIC_ORIGIN || localCaptureOrigin(relayPort, lanAddress);
  try {
    const started = await startRelayServer({
      host: process.env.RELAY_HOST || "0.0.0.0",
      port: relayPort,
      publicOrigin,
      lanAddress,
      advertiseLan: true,
    });
    console.error(`Photo relay listening on http://127.0.0.1:${started.port}`);
    console.error(`Phone capture origin ${publicOrigin.replace(/\/$/, "")}`);
    return started;
  } catch (err) {
    if (await relayHealthy()) return null;
    throw err;
  }
}

const relay = await ensureRelay();
const child = spawn(
  process.execPath,
  [nextBin, mode, "-H", "127.0.0.1", "-p", "3467"],
  { cwd: ROOT, stdio: "inherit", env: process.env },
);

function shutdown(code = 0) {
  child.kill();
  if (relay) void relay.close().finally(() => process.exit(code));
  else process.exit(code);
}

child.on("exit", (code, signal) => {
  if (relay) void relay.close().finally(() => process.exit(code ?? (signal ? 1 : 0)));
  else process.exit(code ?? (signal ? 1 : 0));
});

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
