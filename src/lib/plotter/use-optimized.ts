import { tr } from "@/lib/i18n";
import { useEffect, useMemo, useState } from "react";
import {
  applyOrder,
  flattenPaths,
  nearestOrder,
  reloopPaths,
  twoOptOrder,
  type FlatPaths,
  type OptimizeOptions,
} from "./optimize";
import type { Pen, Polyline } from "./types";

/** Paths of one pen. `passes` is carried through untouched for the repeat feature. */
export type PenPaths = { pen: Pen; paths: Polyline[]; passes?: number };

/** Jobs up to this many paths are ordered synchronously; larger ones go to a worker. */
const SYNC_LIMIT = 400;
const DEBOUNCE_MS = 120;

type Pending = { resolve: (o: Int32Array[] | null) => void; reject: (e: Error) => void };

let worker: Worker | null = null;
let workerFailed = false;
let nextId = 1;
let latestRequestId = 0;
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
      if (e.data.id !== latestRequestId) {
        p.resolve(null);
      } else if (e.data.orders) {
        p.resolve(e.data.orders);
      } else {
        p.reject(new Error(tr(e.data.error ?? "Optimization worker failed.")));
      }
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

function orderInWorker(
  groups: FlatPaths[],
  twoOpt: boolean,
): Promise<Int32Array[] | null> {
  const id = nextId++;
  latestRequestId = id;
  const w = getWorker();
  if (!w) {
    return Promise.resolve(
      groups.map((g) => {
        const greedy = nearestOrder(g);
        return twoOpt ? twoOptOrder(g, greedy) : greedy;
      }),
    );
  }
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    const transfers: ArrayBuffer[] = [];
    for (const g of groups) {
      transfers.push(g.coords.buffer as ArrayBuffer, g.offsets.buffer as ArrayBuffer);
    }
    w.postMessage({ id, groups, twoOpt }, transfers);
  });
}

/**
 * Orders every pen group with the nearest-neighbour optimizer (and optional 2-Opt refinement
 * + Reloop closed-seam staggering). Small jobs run synchronously; large jobs offload to a worker.
 */
export function useOptimizedGroups(
  groups: PenPaths[],
  enabled: boolean,
  opts?: OptimizeOptions,
): { groups: PenPaths[]; original: PenPaths[]; busy: boolean } {
  const twoOpt = Boolean(opts?.twoOpt);
  const reloop = Boolean(opts?.reloop);

  const filtered = useMemo(
    () =>
      groups.map((g, gi) => {
        const clean = g.paths.filter((p) => p.length >= 2);
        return {
          ...g,
          paths: reloop ? reloopPaths(clean, 1337 + gi * 97) : clean,
        };
      }),
    [groups, reloop],
  );
  const total = useMemo(() => filtered.reduce((n, g) => n + g.paths.length, 0), [filtered]);
  const syncLimit = twoOpt ? 220 : SYNC_LIMIT;
  const useWorker = enabled && total > syncLimit;

  const syncResult = useMemo(
    () =>
      enabled && !useWorker
        ? filtered.map((g) => {
            if (g.paths.length < 2) return g;
            const flat = flattenPaths(g.paths);
            const greedy = nearestOrder(flat);
            const order = twoOpt ? twoOptOrder(flat, greedy) : greedy;
            return { ...g, paths: applyOrder(g.paths, order) };
          })
        : null,
    [enabled, useWorker, filtered, twoOpt],
  );

  const [async, setAsync] = useState<{
    source: PenPaths[];
    twoOpt: boolean;
    result: PenPaths[];
  } | null>(null);

  useEffect(() => {
    if (!useWorker) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      const flats = filtered.map((g) => flattenPaths(g.paths));
      orderInWorker(flats, twoOpt)
        .then((orders) => {
          if (cancelled || !orders) return;
          setAsync({
            source: filtered,
            twoOpt,
            result: filtered.map((g, i) => ({
              ...g,
              paths: g.paths.length < 2 ? g.paths : applyOrder(g.paths, orders[i]),
            })),
          });
        })
        .catch(() => {
          if (!cancelled) setAsync({ source: filtered, twoOpt, result: filtered });
        });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [useWorker, filtered, twoOpt]);

  if (!enabled) return { groups: filtered, original: filtered, busy: false };
  if (syncResult) return { groups: syncResult, original: filtered, busy: false };
  if (async && async.source === filtered && async.twoOpt === twoOpt) {
    return { groups: async.result, original: filtered, busy: false };
  }
  return { groups: filtered, original: filtered, busy: true };
}
