import type { GameMap } from "./types";
import type { MapIssue } from "./validate";

import {
  loopEdges,
  sectorDetails,
  sectorLoops,
  sectorVertices,
  wallKey,
} from "./geometry";

// Engines from Boom on read these indices as unsigned 16-bit numbers, except
// a side's sector, and a node's child gives up its top bit to mark a subsector.
export const formatLimits = [
  { lump: "VERTEXES", size: 4, what: "corners", limit: 65535 },
  { lump: "LINEDEFS", size: 14, what: "lines", limit: 65535 },
  { lump: "SIDEDEFS", size: 30, what: "wall sides", limit: 65535 },
  { lump: "SECTORS", size: 26, what: "sectors", limit: 32767 },
  { lump: "SEGS", size: 12, what: "segs", limit: 65535 },
  { lump: "SSECTORS", size: 4, what: "subsectors", limit: 32767 },
  { lump: "NODES", size: 28, what: "nodes", limit: 32767 },
] as const;

type FormatLump = (typeof formatLimits)[number]["lump"];

export function formatLimitMessage(what: string, count: number, limit: number) {
  return `The map needs ${count.toLocaleString("en-US")} ${what}, more than the ${limit.toLocaleString("en-US")} a Doom map can hold. Split it into smaller maps.`;
}

// Counts what the compiler will write without building the map. Corners and
// wall sides are a floor, since the node builder adds corners where it splits
// a wall and a room inside another gains back sides, so a map is never refused
// that would build.
export function formatCounts(
  map: GameMap,
): Partial<Record<FormatLump, number>> {
  const walls = new Map<string, { sides: number; pillar: boolean }>();
  const used = new Set<string>();
  for (const sector of map.sectors) {
    for (const id of sectorVertices(sector)) used.add(id);
    sectorLoops(sector).forEach((loop, at) => {
      for (const { from, to } of loopEdges(loop)) {
        const key = wallKey(from, to);
        const wall = walls.get(key);
        if (wall) {
          wall.sides += 1;
          wall.pillar ||= at > 0;
        } else {
          walls.set(key, { sides: 1, pillar: at > 0 });
        }
      }
    });
    for (const { from, to } of sectorDetails(sector)) {
      walls.set(wallKey(from, to), { sides: 2, pillar: false });
    }
  }
  let sides = 0;
  for (const wall of walls.values()) {
    sides += wall.sides >= 2 && !wall.pillar ? 2 : 1;
  }
  return {
    VERTEXES: used.size,
    LINEDEFS: walls.size,
    SIDEDEFS: sides,
    SECTORS: map.sectors.length,
  };
}

export function formatLimitIssues(map: GameMap): MapIssue[] {
  const counts = formatCounts(map);
  return formatLimits.flatMap(({ lump, what, limit }) => {
    const count = counts[lump] ?? 0;
    return count > limit
      ? [
          {
            id: `format-limit:${lump.toLowerCase()}`,
            message: formatLimitMessage(what, count, limit),
            detail:
              "Building the WAD fails, so it can't be downloaded or played.",
          },
        ]
      : [];
  });
}
