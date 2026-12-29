import { detectBedAlignment, type BedAlignment } from "./bed-alignment";
import type { RgbaImage } from "./homography";

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<RgbaImage>) => void) | null;
  postMessage: (m: { result?: BedAlignment }) => void;
};

scope.onmessage = (e) => {
  try {
    scope.postMessage({ result: detectBedAlignment(e.data) });
  } catch {
    scope.postMessage({});
  }
};
