import * as React from "react";

import type { CheckRequest, CheckResult } from "@/lib/map/check-worker";
import type { GameMap } from "@/lib/map/types";
import type { CheckContext } from "@/lib/map/validate";

import { type CheckedIssue, checkMap } from "@/lib/map/checks";
import { customThingWarnings } from "@/lib/wad/custom-things";

export interface MapChecks {
  map: GameMap;
  issues: CheckedIssue[];
}

interface CheckJob {
  send: (map: GameMap, context: CheckContext) => void;
  stop: () => void;
}

// The worker checks the map, and null means it hasn't answered yet. Without a
// worker, or once it fails, the map is checked on the page after an edit has
// painted.
export function useMapChecks(
  map: GameMap,
  context: CheckContext,
): MapChecks | null {
  const [found, setFound] = React.useState<MapChecks | null>(null);
  const [hasFailed, setHasFailed] = React.useState(
    () => typeof Worker === "undefined",
  );
  const job = React.useRef<CheckJob | null>(null);
  React.useEffect(() => {
    if (typeof Worker === "undefined") return;
    const started = startChecks(
      (next) =>
        setFound((current) =>
          current && sameIssues(current.issues, next.issues)
            ? { map: next.map, issues: current.issues }
            : next,
        ),
      () => {
        job.current = null;
        setHasFailed(true);
      },
    );
    job.current = started;
    return () => {
      started?.stop();
      job.current = null;
    };
  }, []);
  React.useEffect(() => {
    job.current?.send(map, context);
  }, [map, context]);
  const deferred = React.useDeferredValue(hasFailed ? map : null);
  const onPage = React.useMemo(
    () =>
      deferred
        ? { map: deferred, issues: checkOnPage(deferred, context) }
        : null,
    [deferred, context],
  );
  // The worker's last result stands in until the page has checked the map,
  // so a failed worker never reports an unchecked map as clean.
  return hasFailed ? (onPage ?? found) : found;
}

function sameIssues(left: CheckedIssue[], right: CheckedIssue[]) {
  if (left === right) return true;
  if (left.length !== right.length) return false;
  return JSON.stringify(left) === JSON.stringify(right);
}

// One check runs at a time, and the edits made meanwhile are checked once,
// as the latest map.
function startChecks(
  onResult: (found: MapChecks) => void,
  onFail: () => void,
): CheckJob | null {
  let worker: Worker;
  try {
    worker = new Worker(
      new URL("../lib/map/check-worker.ts", import.meta.url),
      { type: "module" },
    );
  } catch {
    onFail();
    return null;
  }
  const fail = () => {
    worker.terminate();
    onFail();
  };
  let id = 0;
  let running: GameMap | null = null;
  let waiting: { map: GameMap; context: CheckContext } | null = null;
  let sentContext: CheckContext | null = null;
  const post = (map: GameMap, context: CheckContext) => {
    id += 1;
    running = map;
    const request: CheckRequest = { id, map };
    if (context !== sentContext) request.context = context;
    sentContext = context;
    try {
      worker.postMessage(request);
    } catch {
      fail();
    }
  };
  worker.addEventListener("message", ({ data }: MessageEvent<CheckResult>) => {
    if (data.id !== id || !running) return;
    const map = running;
    running = null;
    if (waiting) {
      post(waiting.map, waiting.context);
      waiting = null;
    }
    onResult({ map, issues: data.issues });
  });
  worker.addEventListener("error", fail);
  worker.addEventListener("messageerror", fail);
  return {
    send(map, context) {
      if (running) waiting = { map, context };
      else post(map, context);
    },
    stop: () => worker.terminate(),
  };
}

function checkOnPage(map: GameMap, context: CheckContext): CheckedIssue[] {
  return [
    ...checkMap(map, context),
    ...customThingWarnings(map, context.custom ?? new Map()),
  ];
}
