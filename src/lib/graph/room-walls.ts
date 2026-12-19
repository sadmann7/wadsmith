import type { GameMap, Sector } from "@/lib/map/types";

import {
  engineOrder,
  loopEdges,
  sectorContainers,
  sectorDetails,
  sectorLoops,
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

// The same sides the room compiler gives each wall, before doors and lifts
// choose which way a line faces, without stopping at the first wall it
// can't build.
export function roomWalls(map: GameMap) {
  const containers = sectorContainers(map);
  const listed = new Map<string, Listed[]>();
  const list = (key: string, item: Listed) => {
    const items = listed.get(key);
    if (items) items.push(item);
    else listed.set(key, [item]);
  };
  for (const room of map.sectors) {
    sectorLoops(room).forEach((loop, at) => {
      if (loop.some((id) => !map.vertices[id])) return;
      for (const { from, to } of loopEdges(engineOrder(map, loop, at > 0))) {
        list(wallKey(from, to), {
          room,
          from,
          to,
          pillar: at > 0,
          detail: false,
        });
      }
    });
    for (const { from, to } of sectorDetails(room)) {
      list(wallKey(from, to), { room, from, to, pillar: false, detail: true });
    }
  }
  const covers = (room: Listed, pillar: Listed) =>
    pillar.pillar && containers.get(room.room.id) === pillar.room;
  const walls = new Map<string, RoomWall>();
  for (const [key, items] of listed) {
    const rooms = items.map((item) => item.room.id);
    if (items.some((item) => item.detail)) {
      const [side] = items;
      walls.set(
        key,
        items.length > 1
          ? { conflict: rooms }
          : {
              from: side.from,
              to: side.to,
              front: side.room.id,
              back: side.room.id,
            },
      );
      continue;
    }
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
      walls.set(key, { conflict: rooms });
      continue;
    }
    const container =
      side.pillar || isCovered || map.lines?.[key]?.solid
        ? null
        : (containers.get(side.room.id) ?? null);
    walls.set(key, {
      from: side.from,
      to: side.to,
      front: side.room.id,
      back: other?.room.id ?? container?.id ?? null,
    });
  }
  return walls;
}
