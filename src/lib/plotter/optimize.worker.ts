import { nearestOrder, type FlatPaths } from "./optimize";

type InMessage = { id: number; groups: FlatPaths[] };
type OutMessage = { id: number; orders?: Int32Array[]; error?: string };

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<InMessage>) => void) | null;
  postMessage: (m: OutMessage, transfer?: Transferable[]) => void;
};

scope.onmessage = (e) => {
  const { id, groups } = e.data;
  try {
    const orders = groups.map((g) => nearestOrder(g));
    scope.postMessage({ id, orders }, orders.map((o) => o.buffer));
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
