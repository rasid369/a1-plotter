import { networkInterfaces } from "node:os";

const VIRTUAL_IFACE =
  /vethernet|virtual|vmware|vbox|hyper-v|wsl|docker|br-|veth|tun|tap|bluetooth|loopback|pseudo/i;

function ipv4Score(address) {
  if (address.startsWith("192.168.")) return 3;
  if (address.startsWith("10.")) return 2;
  const second = Number(address.split(".")[1]);
  if (address.startsWith("172.") && second >= 16 && second <= 31) return 1;
  return 0;
}

function isUsableLanIPv4(address) {
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(address)) return false;
  if (address.startsWith("127.") || address.startsWith("169.254.")) return false;
  return ipv4Score(address) > 0 || !address.startsWith("0.");
}

/**
 * Picks a LAN IPv4 the phone can reach on the same Wi-Fi or Ethernet.
 * Virtual adapters such as WSL, Docker, and Hyper-V are skipped.
 */
export function detectLanIPv4(interfaces = networkInterfaces()) {
  /** @type {{ address: string, score: number }[]} */
  const found = [];
  for (const [name, addrs] of Object.entries(interfaces ?? {})) {
    if (VIRTUAL_IFACE.test(name)) continue;
    for (const net of addrs ?? []) {
      const family = net.family === 4 || net.family === "IPv4" ? "IPv4" : net.family;
      if (family !== "IPv4" || net.internal) continue;
      if (!isUsableLanIPv4(net.address)) continue;
      found.push({ address: net.address, score: ipv4Score(net.address) });
    }
  }
  found.sort((a, b) => b.score - a.score);
  return found[0]?.address ?? null;
}

export function localCaptureOrigin(port, lanAddress = detectLanIPv4()) {
  return lanAddress ? `http://${lanAddress}:${port}` : `http://127.0.0.1:${port}`;
}

export function isLoopbackHostHeader(hostHeader) {
  const host = String(hostHeader || "")
    .split(":")[0]
    .replace(/^\[|\]$/g, "")
    .toLowerCase();
  return host === "127.0.0.1" || host === "localhost" || host === "::1";
}
