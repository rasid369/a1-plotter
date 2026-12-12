import { tracePathsCore, type GrayImage } from "./trace-core";
import type { Polyline, TraceSettings } from "./types";

type InMessage =
  | { type: "image"; imageId: string; image: GrayImage }
  | { type: "trace"; id: number; imageId: string; settings: Partial<TraceSettings> };

type OutMessage = { id: number; paths?: Polyline[]; error?: string };

const images = new Map<string, GrayImage>();
const scope = self as unknown as {
  onmessage: ((e: MessageEvent<InMessage>) => void) | null;
  postMessage: (m: OutMessage) => void;
};

scope.onmessage = (e) => {
  const msg = e.data;
  if (msg.type === "image") {
    images.set(msg.imageId, msg.image);
    return;
  }
  try {
    const image = images.get(msg.imageId);
    if (!image) throw new Error("The image is missing in the worker.");
    scope.postMessage({ id: msg.id, paths: tracePathsCore(image, msg.settings) });
  } catch (err) {
    scope.postMessage({ id: msg.id, error: err instanceof Error ? err.message : String(err) });
  }
};
