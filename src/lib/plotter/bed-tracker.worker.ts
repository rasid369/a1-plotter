import { BedTracker } from "./bed-tracker";
import type { RgbaImage } from "./homography";

export type TrackRequest = { image: RgbaImage; time: number };

const tracker = new BedTracker();

self.onmessage = (event: MessageEvent<TrackRequest>) => {
  const { image, time } = event.data;
  try {
    self.postMessage(tracker.update(image, time));
  } catch {
    tracker.reset();
    self.postMessage({ quad: null, markers: 0, state: "searching" });
  }
};
