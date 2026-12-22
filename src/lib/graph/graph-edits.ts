import type { GameMap, Point } from "@/lib/map/types";

import { generalizedKind, generalizedTrigger } from "@/lib/map/boom";
import { thingKeyPrefix } from "@/lib/map/edit";
import { actionForSpecial } from "@/lib/map/lines";

import type { MapGraph } from "./types";

import {
  drawStroke,
  dropVertices,
  joinSectors,
  mergeSectors,
  moveVertices,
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

// Moves corners to where they were dropped, joining them to the corners they
// land on, and to the walls too, unless told not to. Null when the rooms have to
// land the move instead: when it carries a whole room or a thing, or when it
// would leave a floor open or gone.
export function dropOnMap(
  map: GameMap,
  positions: Record<string, Point>,
  { join = "walls" }: { join?: "walls" | "corners" | "nothing" } = {},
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
  const next = moversOf[join](graph, moves);
  const { regions: before } = graphIndex(graph);
  const { regions: after } = graphIndex(next);
  const isBroken = [...before.keys()].some(
    (sector) =>
      after.get(sector) !== before.get(sector) &&
      getIsWhole(graph, sector) &&
      !getIsWhole(next, sector),
  );
  return isBroken ? null : graphMap(next, map);
}

const moversOf = {
  walls: dropVertices,
  corners: moveVertices,
  nothing: placeVertices,
};

// Whether every wall of the sector is part of a floor that closes. A line
// that sticks out into empty space is part of none.
function getIsWhole(graph: MapGraph, sector: string) {
  const { regions, sectorLines } = graphIndex(graph);
  const floors = regions.get(sector) ?? [];
  const loops = floors.flatMap(({ outline, holes, loose }) => [
    outline,
    ...holes,
    ...loose,
  ]);
  const walls = new Set(loops.flatMap((loop) => loop.sides));
  return (
    floors.length > 0 &&
    loops.every((loop) => loop.closed) &&
    (sectorLines.get(sector) ?? []).every((id) => {
      const { front, back } = graph.lines[id];
      return [front, back].every(
        (side) =>
          !side || graph.sides[side].sector !== sector || walls.has(side),
      );
    })
  );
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
  // A door works the whole sector behind its line, so a room joined to one
  // would shut with it.
  const doors = doorSectors(graph);
  if (new Set(sectors.map((id) => doors.has(id))).size > 1) {
    return { problem: "One of those rooms is a door, so they can't join." };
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

// The sectors that open as doors, for a line that's pressed or by their tag.
function doorSectors(graph: MapGraph) {
  const doors = new Set<string>();
  const tags = new Set<number>();
  for (const { special, tag, back } of Object.values(graph.lines)) {
    if (!special) continue;
    const isPressed = doorTrigger(special);
    if (isPressed === null) continue;
    if (!isPressed) tags.add(tag);
    else if (back) doors.add(graph.sides[back].sector);
  }
  for (const [id, { tag }] of Object.entries(graph.sectors)) {
    if (tag > 0 && tags.has(tag)) doors.add(id);
  }
  return doors;
}

// Whether a door special opens the sector behind its line, or null when it's
// no door.
function doorTrigger(special: number) {
  const action = actionForSpecial(special);
  if (action) {
    return action.kind.startsWith("door-") ? action.trigger === "door" : null;
  }
  const kind = generalizedKind(special)?.class;
  return kind === "door" || kind === "locked"
    ? generalizedTrigger(special).trigger === "door"
    : null;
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
