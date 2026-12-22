import type { GameMap, LineSettings, Sector } from "@/lib/map/types";

import type { MapGraph } from "./types";

import { lineView, roomsView, sectorOfRoom } from "./rooms-view";

const cache = new WeakMap<GameMap, Map<string, Sector[]>>();

// The rooms of each sector on a map that keeps its linedefs and sectors. A
// room drawn but not landed yet stands for a sector of its own.
export function roomsBySector(map: GameMap): Map<string, Sector[]> {
  const cached = cache.get(map);
  if (cached) return cached;
  const rooms = new Map<string, Sector[]>();
  for (const room of map.sectors) {
    const sector = sectorIdOf(map, room.id);
    rooms.set(sector, [...(rooms.get(sector) ?? []), room]);
  }
  cache.set(map, rooms);
  return rooms;
}

// A room and the others that are the same sector, which move and carry sound
// as one.
export function roomsLike(map: GameMap, room: Sector): Sector[] {
  if (!map.graph) return [room];
  return roomsBySector(map).get(sectorIdOf(map, room.id)) ?? [room];
}

export function sectorIdOf({ graph }: GameMap, room: string) {
  return (graph && sectorOfRoom(graph, room)) ?? room;
}

export interface HiddenLine {
  id: string;
  settings: LineSettings;
  frontSector: string;
  // The rooms of the sector on each side.
  front: Sector[];
  back: Sector[];
}

const hiddenCache = new WeakMap<GameMap, HiddenLine[]>();

// The lines with a special that no wall of a room shows, which still work the
// sectors they name.
export function hiddenLines(map: GameMap): HiddenLine[] {
  const { graph } = map;
  if (!graph) return [];
  const cached = hiddenCache.get(map);
  if (cached) return cached;
  const shown = roomsView(graph).lines;
  const roomsOf = (side: string | null) =>
    (side !== null && roomsBySector(map).get(graph.sides[side].sector)) || [];
  const hidden = Object.entries(graph.lines).flatMap(([id, line]) =>
    line.special > 0 && !shown.has(id)
      ? [
          {
            id,
            settings: lineView(line),
            frontSector: graph.sides[line.front].sector,
            front: roomsOf(line.front),
            back: roomsOf(line.back),
          },
        ]
      : [],
  );
  hiddenCache.set(map, hidden);
  return hidden;
}

// The rooms beside a sector, or for a sector no room shows, a stand-in with
// its heights and flats.
export function roomsBeside(map: GameMap, graph: MapGraph, sector: string) {
  const beside = neighborsOf(graph).get(sector);
  if (!beside) return null;
  const rooms = roomsBySector(map);
  return [...beside].map((id) => rooms.get(id)?.[0] ?? hiddenRoom(graph, id));
}

export function hiddenRoom(graph: MapGraph, id: string): Sector {
  const { floor, ceiling, light, floorTexture, ceilingTexture, tag } =
    graph.sectors[id];
  return {
    id,
    name: id,
    vertices: [],
    floor,
    ceiling,
    light,
    floorTexture,
    ceilingTexture,
    wallTexture: "-",
    ...(tag && { tag }),
  };
}

const neighborCache = new WeakMap<MapGraph, Map<string, Set<string>>>();

function neighborsOf(graph: MapGraph) {
  const cached = neighborCache.get(graph);
  if (cached) return cached;
  const neighbors = new Map<string, Set<string>>();
  const add = (sector: string, other: string) => {
    const beside = neighbors.get(sector);
    if (beside) beside.add(other);
    else neighbors.set(sector, new Set([other]));
  };
  for (const { front, back } of Object.values(graph.lines)) {
    const a = graph.sides[front]?.sector;
    const b = back && graph.sides[back]?.sector;
    if (!a || !b || a === b || !graph.sectors[a] || !graph.sectors[b]) continue;
    add(a, b);
    add(b, a);
  }
  neighborCache.set(graph, neighbors);
  return neighbors;
}
