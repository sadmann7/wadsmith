import type { GameMap, Point, Sector } from "@/lib/map/types";

import {
  engineOrder,
  loopEdges,
  sectorContainers,
  sectorDetails,
  sectorLoops,
  sectorVertices,
  wallKey,
} from "@/lib/map/geometry";

// One wall as the room compiler would build it, with the room in front and
// the room behind, or the rooms that make it impossible to build.
export type RoomWall =
  | { from: string; to: string; front: string; back: string | null }
  | { conflict: string[] };

interface Listed {
  room: Sector;
  from: string;
  to: string;
  pillar: boolean;
  detail: boolean;
}

interface Walls {
  lists: Map<Sector, [string, Listed][]>;
  listed: Map<string, Listed[]>;
  // The room each room is drawn inside.
  containers: Map<string, Sector | null>;
  solid: Set<string>;
  walls: Map<string, RoomWall>;
}

const wallsCache = new WeakMap<GameMap, Walls>();
let last: Walls | null = null;

// The same sides the room compiler gives each wall, before doors and lifts
// choose which way a line faces, without stopping at the first wall it
// can't build. Walls no changed room reaches are the last map's.
export function roomWalls(map: GameMap): ReadonlyMap<string, RoomWall> {
  const cached = wallsCache.get(map);
  if (cached) return cached.walls;
  const containers = sectorContainers(map);
  const lists = new Map(map.sectors.map((room) => [room, listedOf(map, room)]));
  const solid = new Set<string>();
  for (const [key, line] of Object.entries(map.lines ?? {})) {
    if (line.solid) solid.add(key);
  }

  const from = last;
  const listed = new Map(from?.listed);
  const walls = new Map(from?.walls);
  const reached = new Set<string>();
  const gone = new Set<Listed>();
  for (const [room, items] of from?.lists ?? []) {
    if (lists.get(room) === items) continue;
    for (const [key, item] of items) {
      gone.add(item);
      reached.add(key);
    }
  }
  for (const key of reached) {
    const items = listed.get(key)?.filter((item) => !gone.has(item)) ?? [];
    if (items.length > 0) listed.set(key, items);
    else listed.delete(key);
  }
  for (const [room, items] of lists) {
    const isNew = from?.lists.get(room) !== items;
    if (isNew) {
      for (const [key, item] of items) {
        listed.set(key, [...(listed.get(key) ?? []), item]);
      }
    }
    if (isNew || from?.containers.get(room.id) !== containers.get(room.id)) {
      for (const [key] of items) reached.add(key);
    }
  }
  for (const key of from?.solid ?? []) if (!solid.has(key)) reached.add(key);
  for (const key of solid) if (!from?.solid.has(key)) reached.add(key);

  const order = new Map(map.sectors.map((room, index) => [room, index]));
  const orderOf = ({ room }: Listed) => order.get(room) ?? 0;
  for (const key of reached) {
    const items = listed.get(key)?.toSorted((a, b) => orderOf(a) - orderOf(b));
    if (items) walls.set(key, wallOf(items, containers, solid.has(key)));
    else walls.delete(key);
  }
  last = { lists, listed, containers, solid, walls };
  wallsCache.set(map, last);
  return walls;
}

function wallOf(
  items: Listed[],
  containers: Map<string, Sector | null>,
  isSolid: boolean,
): RoomWall {
  const rooms = items.map((item) => item.room.id);
  if (items.some((item) => item.detail)) {
    const [side] = items;
    return items.length > 1
      ? { conflict: rooms }
      : {
          from: side.from,
          to: side.to,
          front: side.room.id,
          back: side.room.id,
        };
  }
  const covers = (room: Listed, pillar: Listed) =>
    pillar.pillar && containers.get(room.room.id) === pillar.room;
  let sides = items;
  let isCovered = false;
  if (items.length === 2) {
    const [a, b] = items;
    if (covers(a, b)) {
      sides = [a];
      isCovered = true;
    } else if (covers(b, a)) {
      sides = [b];
      isCovered = true;
    }
  }
  const [side, other] = sides;
  if (sides.length > 2 || (other && other.from === side.from)) {
    return { conflict: rooms };
  }
  const container =
    side.pillar || isCovered || isSolid
      ? null
      : (containers.get(side.room.id) ?? null);
  return {
    from: side.from,
    to: side.to,
    front: side.room.id,
    back: other?.room.id ?? container?.id ?? null,
  };
}

interface RoomList {
  points: (Point | undefined)[];
  items: [string, Listed][];
}

const listCache = new WeakMap<Sector, RoomList>();

// A room lists the same walls until one of its corners moves.
function listedOf(map: GameMap, room: Sector) {
  const cached = listCache.get(room);
  const corners = sectorVertices(room);
  if (
    cached &&
    corners.every((id, index) => map.vertices[id] === cached.points[index])
  ) {
    return cached.items;
  }
  const items: [string, Listed][] = [];
  sectorLoops(room).forEach((loop, at) => {
    if (loop.some((id) => !map.vertices[id])) return;
    for (const { from, to } of loopEdges(engineOrder(map, loop, at > 0))) {
      items.push([
        wallKey(from, to),
        { room, from, to, pillar: at > 0, detail: false },
      ]);
    }
  });
  for (const { from, to } of sectorDetails(room)) {
    items.push([
      wallKey(from, to),
      { room, from, to, pillar: false, detail: true },
    ]);
  }
  listCache.set(room, { points: corners.map((id) => map.vertices[id]), items });
  return items;
}
