import type { GameMap } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import { pointInPolygon, wallKey, wallOwners } from "@/lib/map/geometry";

import type { DoomGame } from "./runtime";

import { playerAt } from "./test-engine";

export interface Press {
  label: string;
  map: GameMap;
  height: (game: DoomGame) => number;
  done: (game: DoomGame, before: number) => boolean;
}

// Each switch and press-to-use line of a map, with the player stood at it.
export function pressesOf(map: GameMap): Press[] {
  const presses: Press[] = [];
  const owners = wallOwners(map);
  const switchWalls = new Set(
    map.switches.map((item) => wallKey(item.from, item.to)),
  );
  for (const item of map.switches) {
    if (!item.door) continue;
    const door = map.sectors.findIndex((sector) => sector.id === item.door);
    presses.push({
      label: `switch opens ${map.sectors[door].name}`,
      map: facingWall(map, item.from, item.to, item.sector),
      height: (game) => game.sectorCeiling(door),
      done: (game, before) => game.sectorCeiling(door) > before + 56,
    });
  }
  for (const [wall, line] of Object.entries(map.lines ?? {})) {
    const action = line.action;
    if (action?.trigger !== "switch") continue;
    const [from, to] = wall.split("|");
    const target = map.sectors.findIndex((sector) => sector.tag === action.tag);
    const room = switchWalls.has(wall)
      ? defined(
          map.switches.find((item) => wallKey(item.from, item.to) === wall),
        ).sector
      : defined(
          defined(owners.get(wall)).find((sector) => sector.tag !== action.tag),
        ).id;
    const placed = facingWall(map, from, to, room);
    if (action.kind === "exit" || action.kind === "exit-secret") {
      presses.push({
        label: "exit switch ends the level",
        map: placed,
        height: () => 0,
        done: (game) => !game.status().inLevel,
      });
    } else if (action.kind === "floor-raise-next") {
      presses.push({
        label: `switch raises ${map.sectors[target].name}`,
        map: placed,
        height: (game) => game.sectorFloor(target),
        done: (game, before) => game.sectorFloor(target) > before,
      });
    } else if (action.kind === "lift" || action.kind === "lift-fast") {
      presses.push({
        label: `pressing ${wall} lowers ${map.sectors[target].name}`,
        map: placed,
        height: (game) => game.sectorFloor(target),
        done: (game, before) => game.sectorFloor(target) < before - 32,
      });
    } else if (action.kind === "floor-lower") {
      presses.push({
        label: `pressing lowers ${map.sectors[target].name}`,
        map: placed,
        height: (game) => game.sectorFloor(target),
        done: (game, before) => game.sectorFloor(target) < before - 56,
      });
    } else if (
      action.kind.startsWith("ceiling-lower") ||
      action.kind === "crusher"
    ) {
      presses.push({
        label: `pressing lowers the ceiling of ${map.sectors[target].name}`,
        map: placed,
        height: (game) => game.sectorCeiling(target),
        done: (game, before) => game.sectorCeiling(target) < before - 32,
      });
    } else if (action.kind.startsWith("stairs")) {
      presses.push({
        label: `pressing builds stairs from ${map.sectors[target].name}`,
        map: placed,
        height: (game) => game.sectorFloor(target),
        done: (game, before) => game.sectorFloor(target) > before,
      });
    } else if (
      action.kind.startsWith("floor-raise") ||
      action.kind === "floor-crush"
    ) {
      presses.push({
        label: `pressing raises ${map.sectors[target].name}`,
        map: placed,
        height: (game) => game.sectorFloor(target),
        done: (game, before) => game.sectorFloor(target) > before + 32,
      });
    }
  }
  return presses;
}

// Stands the player just in front of a wall, inside the given room, facing it.
function facingWall(map: GameMap, from: string, to: string, roomId: string) {
  const a = map.vertices[from];
  const b = map.vertices[to];
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const normal = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
  const room = defined(map.sectors.find((sector) => sector.id === roomId));
  const polygon = room.vertices.map((id) => map.vertices[id]);
  const inward = pointInPolygon(
    { x: middle.x + normal.x * 8, y: middle.y + normal.y * 8 },
    polygon,
  )
    ? 1
    : -1;
  const x = Math.round(middle.x + normal.x * inward * 36);
  const y = Math.round(middle.y + normal.y * inward * 36);
  // Doom angles turn counter-clockwise with y up, and editor y points down.
  const angle =
    Math.round((Math.atan2(y - middle.y, middle.x - x) * 180) / Math.PI + 360) %
    360;
  return playerAt(map, x, y, angle);
}
