import type { GameMap } from "@/lib/map/types";

import { customThingWarnings } from "@/lib/wad/custom-things";

import type { CheckContext } from "./validate";

import { type CheckedIssue, checkMap } from "./checks";

export interface CheckRequest {
  id: number;
  map: GameMap;
  context?: CheckContext;
}

export interface CheckResult {
  id: number;
  issues: CheckedIssue[];
}

const scope = self as unknown as Worker;
let context: CheckContext = {};

scope.addEventListener("message", ({ data }: MessageEvent<CheckRequest>) => {
  if (data.context) context = data.context;
  const result: CheckResult = {
    id: data.id,
    issues: [
      ...checkMap(data.map, context),
      ...customThingWarnings(data.map, context.custom ?? new Map()),
    ],
  };
  scope.postMessage(result);
});
