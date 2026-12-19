import type { GameMap } from "@/lib/map/types";

import { compileLumps, type Lump } from "@/lib/wad/compile";

import { graphFromRooms } from "./convert";
import { graphMap } from "./rooms-view";

export type ConvertResult = { map: GameMap } | { problem: string };

// Converting keeps the rooms beside the graph, and only goes ahead when the
// graph builds the same game map the rooms did.
export function convertToGraph(map: GameMap): ConvertResult {
  if (map.graph) {
    return { problem: "This map already keeps its linedefs and sectors." };
  }
  let lumps: Lump[];
  try {
    lumps = compileLumps(map);
  } catch (error) {
    return {
      problem: `It doesn't build yet, so it stays as rooms. ${(error as Error).message}`,
    };
  }
  const { name: _, complevel: __, ...graph } = graphFromRooms(map, lumps);
  const converted = graphMap({ ...graph, rooms: map }, map);
  let again: Lump[];
  try {
    again = compileLumps(converted);
  } catch (error) {
    return {
      problem: `Its linedefs and sectors don't build, so it stays as rooms. ${(error as Error).message}`,
    };
  }
  if (!sameLumps(lumps, again)) {
    return {
      problem:
        "Its linedefs and sectors would build a different map, so it stays as rooms.",
    };
  }
  return { map: converted };
}

// The rooms the map was converted from, as they were.
export function roomsBeforeConversion(map: GameMap): GameMap | null {
  return map.graph?.rooms ?? null;
}

export function sameLumps(a: Lump[], b: Lump[]) {
  return (
    a.length === b.length &&
    a.every(
      (lump, index) =>
        lump.name === b[index].name &&
        lump.data.length === b[index].data.length &&
        lump.data.every((byte, at) => byte === b[index].data[at]),
    )
  );
}
