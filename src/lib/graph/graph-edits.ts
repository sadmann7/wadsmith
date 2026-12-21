import type { GameMap, Point } from "@/lib/map/types";

import { thingKeyPrefix } from "@/lib/map/edit";

import type { MapGraph } from "./types";

import {
  drawStroke,
  dropVertices,
  joinSectors,
  mergeSectors,
  placeVertices,
  type StrokeEffect,
  strokeEffect,
  updateSector,
} from "./commands";
import { graphIndex } from "./graph-index";
import { graphMap, roomIdOf, roomsView, sectorOfRoom } from "./rooms-view";

export interface GraphEdit {
  map: GameMap;
  // The rooms to show as selected after it.
  rooms: string[];
}

// Edits a person or an agent makes to a map that keeps its linedefs and
// sectors, straight on its records. Each gives back the whole map, with the
// rooms shown read from the graph again.
export function drawOnMap(
  map: GameMap,
  points: Point[],
): (GraphEdit & { effect: StrokeEffect; lines: string[] }) | null {
  if (!map.graph || points.length < 2) return null;
  const { graph, effect, added, sectors } = drawStroke(map.graph, points);
  if (effect === "none") return null;
  return { ...landed(map, graph, sectors), effect, lines: added };
}

export function strokeOnMap(map: GameMap, points: Point[]) {
  return map.graph && points.length >= 2
    ? strokeEffect(map.graph, points)
    : null;
}

// Moves corners to where they were dropped, joining them to the corners and
// walls they land on unless told not to. Null when the rooms have to land the
// move instead: when it carries a whole room or a thing, or when it would
// leave a sector with no floor.
export function dropOnMap(
  map: GameMap,
  positions: Record<string, Point>,
  { join = true } = {},
): GameMap | null {
  const { graph } = map;
  if (!graph) return null;
  const isMoved = (key: string, at: Point) =>
    key in positions &&
    (positions[key].x !== at.x || positions[key].y !== at.y);
  if (
    map.things.some((thing) => isMoved(`${thingKeyPrefix}${thing.id}`, thing))
  ) {
    return null;
  }
  const moves: Record<string, Point> = {};
  for (const [id, vertex] of Object.entries(map.vertices)) {
    if (isMoved(id, vertex)) moves[id] = positions[id];
  }
  if (
    map.sectors.some((room) => room.vertices.every((id) => id in moves)) ||
    Object.keys(moves).length === 0
  ) {
    return null;
  }
  const next = (join ? dropVertices : placeVertices)(graph, moves);
  const { regions } = graphIndex(next);
  const isLost = [...graphIndex(graph).regions].some(
    ([sector, floors]) => floors.length > 0 && !regions.get(sector)?.length,
  );
  return isLost ? null : graphMap(next, map);
}

type Combined = GraphEdit | { problem: string };

// Makes the rooms' sectors one and keeps the lines between them.
export function joinOnMap(map: GameMap, rooms: string[]): Combined {
  return combined(map, rooms, joinSectors);
}

// Makes the rooms' sectors one and takes out the lines between them.
export function mergeOnMap(map: GameMap, rooms: string[]): Combined {
  return combined(map, rooms, mergeSectors);
}

function combined(
  map: GameMap,
  rooms: string[],
  combine: (graph: MapGraph, ids: string[]) => MapGraph | null,
): Combined {
  const { graph } = map;
  if (!graph) return { problem: "This map is kept as rooms." };
  const sectors = [
    ...new Set(rooms.flatMap((room) => sectorOfRoom(graph, room) ?? [])),
  ];
  if (sectors.length < 2) {
    return { problem: "Those rooms already move and light as one." };
  }
  // A tag is how actions find a sector, so two of them can't become one.
  const tags = new Set(sectors.flatMap((id) => graph.sectors[id].tag || []));
  if (tags.size > 1) {
    return { problem: "Those rooms have different tags, so they can't join." };
  }
  const joined = combine(graph, sectors);
  if (!joined) return { problem: "Only rooms side by side can join." };
  const [tag = 0] = tags;
  return landed(
    map,
    updateSector(joined, sectors[0], { tag }),
    sectors.slice(0, 1),
  );
}

function landed(map: GameMap, graph: MapGraph, sectors: string[]): GraphEdit {
  const next = graphMap(graph, map);
  const shown = new Set(roomsView(graph).map.sectors.map((room) => room.id));
  return {
    map: next,
    rooms: sectors
      .map((sector) => roomIdOf(sector, 0))
      .filter((room) => shown.has(room)),
  };
}
