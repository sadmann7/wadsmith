import * as React from "react";

import type { CheckedIssue } from "@/lib/map/checks";
import type { GameMap } from "@/lib/map/types";
import type {
  VanillaCheckRequest,
  VanillaCheckResult,
} from "@/lib/wad/vanilla-worker";

import { compileLumps, type Lump } from "@/lib/wad/compile";
import { vanillaLimits } from "@/lib/wad/limits";
import { buildFailure } from "@/lib/wad/vanilla-check";

const settleMs = 1200;
const none: CheckedIssue[] = [];

export interface MapBuild {
  map: GameMap;
  lumps: Lump[] | null;
  problem: string | null;
}

export interface VanillaLimits {
  issues: CheckedIssue[];
  pending: boolean;
  build: MapBuild | null;
}

interface Found {
  vanilla: boolean;
  limits: { map: GameMap; issues: CheckedIssue[] } | null;
  views: { map: GameMap; issues: CheckedIssue[] } | null;
  build?: MapBuild | null;
}

// Each check gets a fresh worker, so an edit stops a scan that is still
// looking from every spot of the map before it.
export function useVanillaLimits(map: GameMap): VanillaLimits {
  const [found, setFound] = React.useState<Found | null>(null);
  const vanilla = (map.complevel ?? "vanilla") === "vanilla";
  if (found && found.vanilla !== vanilla) setFound(null);
  React.useEffect(() => {
    if (typeof Worker === "undefined") return;
    let worker: Worker | null = null;
    const timer = setTimeout(() => {
      worker = new Worker(
        new URL("../lib/wad/vanilla-worker.ts", import.meta.url),
        {
          type: "module",
        },
      );
      worker.addEventListener(
        "message",
        ({ data }: MessageEvent<VanillaCheckResult>) => {
          setFound((current) => {
            const prevIssues =
              data.stage === "limits"
                ? current?.limits?.issues
                : current?.views?.issues;
            const issues =
              prevIssues &&
              prevIssues.length === data.issues.length &&
              JSON.stringify(prevIssues) === JSON.stringify(data.issues)
                ? prevIssues
                : data.issues;
            const result = { map, issues };
            return {
              vanilla,
              limits:
                data.stage === "limits" ? result : (current?.limits ?? null),
              views: data.stage === "views" ? result : (current?.views ?? null),
              build: data.build ? { map, ...data.build } : current?.build,
            };
          });
          if (data.stage === "views") worker?.terminate();
        },
      );
      // Without the worker, the limits are checked on the page instead, and
      // the views go unchecked.
      worker.addEventListener("error", () => {
        worker?.terminate();
        let limits = none;
        try {
          const lumps = compileLumps(map);
          limits = vanilla ? vanillaLimits(lumps) : none;
        } catch (error) {
          limits = [buildFailure((error as Error).message)];
        }
        setFound({
          vanilla,
          limits: { map, issues: limits },
          views: { map, issues: none },
        });
      });
      const request: VanillaCheckRequest = { map, vanilla };
      worker.postMessage(request);
    }, settleMs);
    return () => {
      clearTimeout(timer);
      worker?.terminate();
    };
  }, [map, vanilla]);
  // The last result holds until the next one lands, so warnings don't
  // flicker away on every edit.
  const limitIssues = found?.limits?.issues ?? none;
  const viewIssues = found?.views?.issues ?? none;
  const issues = React.useMemo(
    () =>
      limitIssues.length === 0 && viewIssues.length === 0
        ? none
        : [...limitIssues, ...viewIssues],
    [limitIssues, viewIssues],
  );
  return {
    build: found?.build ?? null,
    issues,
    pending:
      found?.limits?.map !== map || (vanilla && found.views?.map !== map),
  };
}
