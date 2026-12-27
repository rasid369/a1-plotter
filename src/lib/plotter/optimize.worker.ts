import { nearestOrder, twoOptOrder, type FlatPaths } from "./optimize";

type InMessage = { id: number; groups: FlatPaths[]; twoOpt?: boolean };
type OutMessage = { id: number; orders?: Int32Array[]; error?: string };

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<InMessage>) => void) | null;
  postMessage: (m: OutMessage, transfer?: Transferable[]) => void;
};

scope.onmessage = (e) => {
  const { id, groups, twoOpt } = e.data;
  try {
    const orders = groups.map((g) => {
      const greedy = nearestOrder(g);
      return twoOpt ? twoOptOrder(g, greedy) : greedy;
    });
    scope.postMessage({ id, orders }, orders.map((o) => o.buffer));
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
