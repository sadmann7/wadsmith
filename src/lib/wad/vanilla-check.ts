import type { CheckedIssue } from "@/lib/map/checks";
import type { GameMap } from "@/lib/map/types";

import { formatLimitIssues } from "@/lib/map/format-limits";

import { compileLumps, type Lump } from "./compile";
import { vanillaLimits } from "./limits";
import { checkViews } from "./view-check";

export function vanillaWarnings(map: GameMap, lumps: Lump[]): CheckedIssue[] {
  if ((map.complevel ?? "vanilla") !== "vanilla") return [];
  return [...vanillaLimits(lumps), ...checkViews(map, lumps)];
}

// A map the compiler refuses, as an error the map check and Build WAD show.
export function buildFailure(problem: string): CheckedIssue {
  return {
    id: "build",
    severity: "error",
    message: problem,
    detail: "Building the WAD fails, so it can't be downloaded or played.",
  };
}

// A map past the format's counts is already an error in the map check, so the
// build isn't tried and its failure isn't listed twice.
export function buildForChecks(map: GameMap): {
  lumps: Lump[] | null;
  problem: string | null;
  issues: CheckedIssue[];
} {
  const [tooBig] = formatLimitIssues(map);
  if (tooBig) return { lumps: null, problem: tooBig.message, issues: [] };
  try {
    return { lumps: compileLumps(map), problem: null, issues: [] };
  } catch (error) {
    const problem = (error as Error).message;
    return { lumps: null, problem, issues: [buildFailure(problem)] };
  }
}
