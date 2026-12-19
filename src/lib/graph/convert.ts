import type { GameMap } from "@/lib/map/types";

import { compileLumps, type Lump } from "@/lib/wad/compile";
import { packWad } from "@/lib/wad/pack";
import { readMaps } from "@/lib/wad/read-map";

import type { MapGraph } from "./types";

import { graphFromDoom } from "./from-doom";

export { graphFromDoom };

// Reads a room map through the compiler, so doors, lifts, switches and lift
// control sectors arrive as the linedefs and sectors the game would see.
export function graphFromRooms(
  map: GameMap,
  lumps: Lump[] = compileLumps(map),
): MapGraph {
  const [level] = readMaps([{ name: "rooms.wad", data: packWad(lumps) }]);
  const graph = graphFromDoom(level, {
    name: map.name,
    complevel: map.complevel,
  });
  map.sectors.forEach((sector, index) => {
    const id = `s${index + 1}`;
    if (graph.sectors[id]) graph.sectors[id].name = sector.name;
  });
  return graph;
}
