import { tr } from "@/lib/i18n";
import { useEffect, useMemo, useState } from "react";
import {
  applyOrder,
  flattenPaths,
  nearestOrder,
  type FlatPaths,
} from "./optimize";
import type { Pen, Polyline } from "./types";

/** Paths of one pen. `passes` is carried through untouched for the repeat feature. */
export type PenPaths = { pen: Pen; paths: Polyline[]; passes?: number };

/** Jobs up to this many paths are ordered synchronously; larger ones go to a worker. */
const SYNC_LIMIT = 4000;
const DEBOUNCE_MS = 120;

type Pending = { resolve: (o: Int32Array[]) => void; reject: (e: Error) => void };

let worker: Worker | null = null;
let workerFailed = false;
let nextId = 1;
const pending = new Map<number, Pending>();

function getWorker(): Worker | null {
  if (workerFailed || typeof Worker === "undefined") return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL("./optimize.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; orders?: Int32Array[]; error?: string }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.orders) p.resolve(e.data.orders);
      else p.reject(new Error(tr(e.data.error ?? "Optimization worker failed.")));
    };
    worker.onerror = () => {
      workerFailed = true;
      worker = null;
      for (const p of pending.values()) p.reject(new Error(tr("Optimization worker failed.")));
      pending.clear();
    };
    return worker;
  } catch {
    workerFailed = true;
    return null;
  }
}

function orderInWorker(groups: FlatPaths[]): Promise<Int32Array[]> {
  const w = getWorker();
  if (!w) return Promise.resolve(groups.map((g) => nearestOrder(g)));
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    w.postMessage({ id, groups });
  });
}

/**
 * Orders every pen group with the nearest-neighbour optimizer. Small jobs are ordered
 * immediately; large jobs are ordered in a worker while the unordered paths are shown.
 */
export function useOptimizedGroups(
  groups: PenPaths[],
  enabled: boolean,
): { groups: PenPaths[]; original: PenPaths[]; busy: boolean } {
  const filtered = useMemo(
    () => groups.map((g) => ({ ...g, paths: g.paths.filter((p) => p.length >= 2) })),
    [groups],
  );
  const total = useMemo(() => filtered.reduce((n, g) => n + g.paths.length, 0), [filtered]);
  const useWorker = enabled && total > SYNC_LIMIT;

  const syncResult = useMemo(
    () =>
      enabled && !useWorker
        ? filtered.map((g) =>
            g.paths.length < 2
              ? g
              : { ...g, paths: applyOrder(g.paths, nearestOrder(flattenPaths(g.paths))) },
          )
        : null,
    [enabled, useWorker, filtered],
  );

  const [async, setAsync] = useState<{ source: PenPaths[]; result: PenPaths[] } | null>(null);

  useEffect(() => {
    if (!useWorker) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      const flats = filtered.map((g) => flattenPaths(g.paths));
      orderInWorker(flats)
        .then((orders) => {
          if (cancelled) return;
          setAsync({
            source: filtered,
            result: filtered.map((g, i) => ({
              ...g,
              paths: g.paths.length < 2 ? g.paths : applyOrder(g.paths, orders[i]),
            })),
          });
        })
        .catch(() => {
          if (!cancelled) setAsync({ source: filtered, result: filtered });
        });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [useWorker, filtered]);

  if (!enabled) return { groups: filtered, original: filtered, busy: false };
  if (syncResult) return { groups: syncResult, original: filtered, busy: false };
  if (async && async.source === filtered) return { groups: async.result, original: filtered, busy: false };
  return { groups: filtered, original: filtered, busy: true };
}
