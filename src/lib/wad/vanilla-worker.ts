import type { CheckedIssue } from "@/lib/map/checks";
import type { GameMap } from "@/lib/map/types";

import { compileLumps, type Lump } from "./compile";
import { vanillaLimits } from "./limits";
import { buildFailure } from "./vanilla-check";
import { checkViews } from "./view-check";

export interface VanillaCheckRequest {
  map: GameMap;
  vanilla: boolean;
}
// The limits arrive first, with the map's build so a game can start from it,
// and the views once every spot has been looked from.
export interface VanillaCheckResult {
  stage: "limits" | "views";
  issues: CheckedIssue[];
  build?: { lumps: Lump[] | null; problem: string | null };
}

const scope = self as unknown as Worker;

scope.addEventListener(
  "message",
  ({ data }: MessageEvent<VanillaCheckRequest>) => {
    let lumps;
    try {
      lumps = compileLumps(data.map);
    } catch (error) {
      const problem = (error as Error).message;
      const failed: VanillaCheckResult = {
        stage: "limits",
        issues: [buildFailure(problem)],
        build: { lumps: null, problem },
      };
      scope.postMessage(failed);
      scope.postMessage({ stage: "views", issues: [] });
      return;
    }
    const limits: VanillaCheckResult = {
      stage: "limits",
      issues: data.vanilla ? vanillaLimits(lumps) : [],
      build: { lumps, problem: null },
    };
    scope.postMessage(limits);
    if (!data.vanilla) {
      scope.postMessage({ stage: "views", issues: [] });
      return;
    }
    let issues: CheckedIssue[] = [];
    try {
      issues = checkViews(data.map, lumps);
    } catch {
      // A view that can't be counted leaves the rest of the checks standing.
    }
    const views: VanillaCheckResult = { stage: "views", issues };
    scope.postMessage(views);
  },
);
