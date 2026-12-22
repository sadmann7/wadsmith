import type { MapGraph } from "@/lib/graph/types";

import {
  hiddenRoom,
  roomsBySector,
  sectorIdOf,
} from "@/lib/graph/sector-rooms";
import { lineTwoSided } from "@/lib/graph/types";
import { getOpensAsDoor, withMovers } from "@/lib/preview/movers";
import { gameTexturesOf, type SceneAssets } from "@/lib/wad/assets";
import { type CustomThings, thingCategory } from "@/lib/wad/custom-things";

import type { GameMap, Sector } from "./types";

import { sectorAt, wallOwners } from "./geometry";

// How a room hears a noise: straight through open lines, or past one line
// that blocks sound, which is as far as Doom lets it go.
export type Hearing = "heard" | "muffled";

export interface SoundReach {
  rooms: Map<string, Hearing>;
  woken: string[];
  deaf: string[];
}

// Where a noise made in one room carries, the way P_RecursiveSound floods it
// in Doom: through every two-sided line with a gap between the rooms' floors
// and ceilings, and past a sound-blocking line only once. Doors start shut,
// and lifts and moving floors and ceilings where the map holds them.
export function soundReach(
  source: GameMap,
  from: string,
  assets: SceneAssets,
  {
    doorsOpen = false,
    floorsMoved = false,
    custom = new Map(),
  }: {
    doorsOpen?: boolean;
    floorsMoved?: boolean;
    custom?: CustomThings;
  } = {},
): SoundReach {
  const map = withMovers(
    source,
    source.sectors
      .filter((sector) =>
        getOpensAsDoor(source, sector.id) ? doorsOpen : floorsMoved,
      )
      .map((sector) => sector.id),
    gameTexturesOf(assets),
  );
  const rooms = new Map<string, Hearing>();
  const { neighbors, roomsOf, nodeOf } = map.graph
    ? sectorLinks(map, map.graph)
    : roomLinks(map);
  const start = map.sectors.find((sector) => sector.id === from);
  if (start) {
    const seen = new Set<string>();
    const flood = (seeds: string[], hearing: Hearing, past: string[]) => {
      const queue = [...seeds];
      for (const id of queue) {
        if (seen.has(id)) continue;
        seen.add(id);
        for (const room of roomsOf(id)) rooms.set(room, hearing);
        for (const { to, blocks } of neighbors.get(id) ?? []) {
          if (blocks) past.push(to);
          else queue.push(to);
        }
      }
    };
    const blocked: string[] = [];
    flood([nodeOf(start.id)], "heard", blocked);
    flood(blocked, "muffled", []);
  }
  const woken: string[] = [];
  const deaf: string[] = [];
  for (const thing of map.things) {
    if (thingCategory(thing, custom) !== "enemy") continue;
    const room = sectorAt(map, thing);
    if (!room || !rooms.has(room.id)) continue;
    (thing.ambush ? deaf : woken).push(thing.id);
  }
  return { rooms, woken, deaf };
}

interface Links {
  neighbors: Map<string, { to: string; blocks: boolean }[]>;
  roomsOf: (node: string) => string[];
  nodeOf: (room: string) => string;
}

function roomLinks(map: GameMap): Links {
  const neighbors: Links["neighbors"] = new Map();
  for (const [wall, owners] of wallOwners(map)) {
    const [a, b] = owners;
    if (!a || !b || a === b || !hasGap(a, b)) continue;
    link(neighbors, a.id, b.id, !!map.lines?.[wall]?.soundBlock);
  }
  return { neighbors, roomsOf: (id) => [id], nodeOf: (id) => id };
}

const lineSoundBlock = 0x0040;

// Doom floods sectors, so a noise reaches every floor of one, and passes the
// sectors no room shows.
function sectorLinks(map: GameMap, graph: MapGraph): Links {
  const neighbors: Links["neighbors"] = new Map();
  const shown = roomsBySector(map);
  const heights = (id: string) => shown.get(id)?.[0] ?? hiddenRoom(graph, id);
  for (const { front, back, flags } of Object.values(graph.lines)) {
    if (!back || !(flags & lineTwoSided)) continue;
    const a = graph.sides[front].sector;
    const b = graph.sides[back].sector;
    if (a === b || !hasGap(heights(a), heights(b))) continue;
    link(neighbors, a, b, Boolean(flags & lineSoundBlock));
  }
  return {
    neighbors,
    roomsOf: (id) => (shown.get(id) ?? []).map((room) => room.id),
    nodeOf: (id) => sectorIdOf(map, id),
  };
}

function link(
  neighbors: Links["neighbors"],
  a: string,
  b: string,
  blocks: boolean,
) {
  neighbors.set(a, [...(neighbors.get(a) ?? []), { to: b, blocks }]);
  neighbors.set(b, [...(neighbors.get(b) ?? []), { to: a, blocks }]);
}

function hasGap(a: Sector, b: Sector) {
  return Math.min(a.ceiling, b.ceiling) > Math.max(a.floor, b.floor);
}
