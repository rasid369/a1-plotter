import {
  traceLayeredCore,
  tracePathsCore,
  type ColorImage,
  type GrayImage,
  type TraceLayer,
  type TracePalettePen,
} from "./trace-core";
import type { Polyline, TraceSettings } from "./types";

type InMessage =
  | { type: "image"; imageId: string; image: GrayImage }
  | { type: "colorImage"; imageId: string; image: ColorImage }
  | {
      type: "trace";
      id: number;
      imageId: string;
      settings: Partial<TraceSettings>;
      palette?: TracePalettePen[];
    }
  | {
      type: "traceLayers";
      id: number;
      imageId: string;
      settings: Partial<TraceSettings>;
      palette?: TracePalettePen[];
    };

type OutMessage = {
  id: number;
  paths?: Polyline[];
  layers?: TraceLayer[];
  error?: string;
};

const images = new Map<string, GrayImage>();
const colorImages = new Map<string, ColorImage>();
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
  if (msg.type === "colorImage") {
    colorImages.set(msg.imageId, msg.image);
    return;
  }
  try {
    const image = images.get(msg.imageId);
    if (!image) throw new Error("The image is missing in the worker.");
    const extra = {
      colorImage: colorImages.get(msg.imageId),
      palette: msg.palette,
    };
    if (msg.type === "traceLayers") {
      scope.postMessage({
        id: msg.id,
        layers: traceLayeredCore(image, msg.settings, extra),
      });
    } else {
      scope.postMessage({
        id: msg.id,
        paths: tracePathsCore(image, msg.settings, extra),
      });
    }
  } catch (err) {
    scope.postMessage({
      id: msg.id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
