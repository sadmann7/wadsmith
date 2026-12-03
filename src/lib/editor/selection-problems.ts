import type { GameMap } from "@/lib/map/types";
import type { MapIssue } from "@/lib/map/validate";

import { sectorAt, wallOwners } from "@/lib/map/geometry";

// Rooms take in what stands in them, while walls, things and switches are
// matched by their own keys.
export interface ProblemScope {
  kind: "rooms" | "targets";
  ids: string[];
}

export interface SelectionProblem<Issue extends MapIssue = MapIssue> {
  issue: Issue;
  // The selected room the problem sits in, when several rooms are selected.
  room: string | null;
}

// The map's problems that sit in what's selected: a room's own, its walls'
// and its things', a wall's, a thing's or a switch's.
export function selectionProblems<Issue extends MapIssue>(
  map: GameMap,
  issues: readonly Issue[],
  scope: ProblemScope,
): SelectionProblem<Issue>[] {
  if (scope.kind === "targets") {
    const ids = new Set(scope.ids);
    return issues
      .filter((issue) => issue.target && ids.has(issue.target))
      .map((issue) => ({ issue, room: null }));
  }
  const rooms = new Set(scope.ids);
  const names = new Map(map.sectors.map((room) => [room.id, room.name]));
  let owners: ReturnType<typeof wallOwners> | null = null;
  const roomOf = (target: string) => {
    if (rooms.has(target)) return target;
    if (target.includes("|")) {
      owners ??= wallOwners(map);
      return (
        owners.get(target)?.find((owner) => rooms.has(owner.id))?.id ?? null
      );
    }
    const thing = map.things.find((item) => item.id === target);
    const at = thing ? sectorAt(map, thing) : null;
    if (at && rooms.has(at.id)) return at.id;
    const switched = map.switches.find((item) => item.id === target);
    return switched && rooms.has(switched.sector) ? switched.sector : null;
  };
  return issues.flatMap((issue) => {
    const room = issue.target ? roomOf(issue.target) : null;
    if (!room) return [];
    return [
      { issue, room: scope.ids.length > 1 ? (names.get(room) ?? null) : null },
    ];
  });
}
