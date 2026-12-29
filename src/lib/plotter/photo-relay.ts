import { LOCAL_RELAY_ORIGIN, RELAY_ORIGIN } from "@/lib/links";

export type RelayStatus = "waiting" | "ready" | "expired";

export type RelaySession = {
  sessionId: string;
  pollToken: string;
  uploadToken: string;
  expiresAt: number;
  captureUrl: string;
  relayOrigin: string;
};

export class RelayError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RelayError";
  }
}

/** Public relay origin, overridable for local runs. */
export function relayOrigin(): string {
  const override = process.env.NEXT_PUBLIC_RELAY_ORIGIN?.trim();
  return (override || RELAY_ORIGIN).replace(/\/$/, "");
}

export function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

async function probeRelayHealth(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Hosted GitHub Pages keeps the public relay. A loopback editor (dev, start,
 * or the desktop app) uses the local relay when `npm run relay` is up.
 */
export async function resolveRelayOrigin({
  hostname = typeof window !== "undefined" ? window.location.hostname : "",
  probe = probeRelayHealth,
}: {
  hostname?: string;
  probe?: (url: string) => Promise<boolean>;
} = {}): Promise<string> {
  const override = process.env.NEXT_PUBLIC_RELAY_ORIGIN?.trim();
  if (override) return override.replace(/\/$/, "");
  if (isLoopbackHostname(hostname) && (await probe(`${LOCAL_RELAY_ORIGIN}/health`))) {
    return LOCAL_RELAY_ORIGIN;
  }
  return RELAY_ORIGIN;
}

export function captureUrl(origin: string, sessionId: string, uploadToken: string): string {
  return `${origin.replace(/\/$/, "")}/c/${encodeURIComponent(sessionId)}#u=${encodeURIComponent(uploadToken)}`;
}

export function parseRelayStatus(payload: unknown): RelayStatus | null {
  if (!payload || typeof payload !== "object") return null;
  const status = (payload as { status?: unknown }).status;
  if (status === "waiting" || status === "ready" || status === "expired") return status;
  return null;
}

function extensionForType(contentType: string): string {
  const type = contentType.split(";")[0].trim().toLowerCase();
  if (type === "image/png") return "png";
  if (type === "image/webp") return "webp";
  if (type === "image/gif") return "gif";
  if (type === "image/bmp") return "bmp";
  if (type === "image/heic") return "heic";
  if (type === "image/heif") return "heif";
  return "jpg";
}

export function photoFileFromBlob(blob: Blob, contentType: string): File {
  const type = (contentType || blob.type || "image/jpeg").split(";")[0].trim() || "image/jpeg";
  return new File([blob], `phone-photo.${extensionForType(type)}`, { type });
}

async function relayFetch(origin: string, path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`${origin}${path}`, init);
  } catch {
    throw new RelayError("The photo relay could not be reached.");
  }
}

export async function createRelaySession(): Promise<RelaySession> {
  const origin = await resolveRelayOrigin();
  const res = await relayFetch(origin, "/v1/sessions", { method: "POST" });
  if (!res.ok) throw new RelayError("The photo relay could not be reached.");
  const data = (await res.json()) as Partial<RelaySession>;
  if (!data.sessionId || !data.pollToken || !data.uploadToken || !data.expiresAt) {
    throw new RelayError("The photo relay could not be reached.");
  }
  return {
    sessionId: data.sessionId,
    pollToken: data.pollToken,
    uploadToken: data.uploadToken,
    expiresAt: data.expiresAt,
    captureUrl: data.captureUrl || captureUrl(origin, data.sessionId, data.uploadToken),
    relayOrigin: origin,
  };
}

export async function pollRelaySession(session: RelaySession): Promise<RelayStatus> {
  const res = await relayFetch(
    session.relayOrigin,
    `/v1/sessions/${encodeURIComponent(session.sessionId)}`,
    {
      headers: { Authorization: `Bearer ${session.pollToken}` },
    },
  );
  if (res.status === 401) throw new RelayError("The photo relay could not be reached.");
  if (!res.ok) throw new RelayError("The photo relay could not be reached.");
  const status = parseRelayStatus(await res.json());
  if (!status) throw new RelayError("The photo relay could not be reached.");
  return status;
}

export async function downloadRelayPhoto(session: RelaySession): Promise<File> {
  const res = await relayFetch(
    session.relayOrigin,
    `/v1/sessions/${encodeURIComponent(session.sessionId)}/photo`,
    {
      headers: { Authorization: `Bearer ${session.pollToken}` },
    },
  );
  if (!res.ok) throw new RelayError("The photo could not be downloaded.");
  const blob = await res.blob();
  return photoFileFromBlob(blob, res.headers.get("content-type") || blob.type);
}
