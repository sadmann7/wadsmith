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

// Until the worker first answers, or without one, the map is checked on the
// page once an edit has painted.
export function useMapChecks(map: GameMap, context: CheckContext): MapChecks {
  const [found, setFound] = React.useState<MapChecks | null>(null);
  const [hasFailed, setHasFailed] = React.useState(false);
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
      started.stop();
      job.current = null;
    };
  }, []);
  React.useEffect(() => {
    job.current?.send(map, context);
  }, [map, context]);
  const fromWorker = hasFailed ? null : found;
  const deferred = React.useDeferredValue(fromWorker ? null : map);
  const onPage = React.useMemo(
    () =>
      fromWorker || !deferred
        ? null
        : { map: deferred, issues: checkOnPage(deferred, context) },
    [fromWorker, deferred, context],
  );
  // The worker's last result stands in until the page has checked the map,
  // so a failed worker never reports an unchecked map as clean.
  return fromWorker ?? onPage ?? found ?? { map, issues: noIssues };
}

const noIssues: CheckedIssue[] = [];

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
): CheckJob {
  const worker = new Worker(
    new URL("../lib/map/check-worker.ts", import.meta.url),
    { type: "module" },
  );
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
    worker.postMessage(request);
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
  worker.addEventListener("error", () => {
    worker.terminate();
    onFail();
  });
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
