import {
  type CustomThings,
  thingKindKey,
  thingLabel,
} from "@/lib/wad/custom-things";

import type { GameMap, LineActionKind, ThingKind } from "./types";

import { thingCatalog } from "./catalog";
import { roomKeyPrefix, thingKeyPrefix, wallKeyPrefix } from "./edit";
import { wallOwners, wallPartTexture } from "./geometry";
import {
  describeLine,
  getIsLineActionKind,
  lineActions,
  triggersFor,
} from "./lines";
import { setWallsAction, switchWalls, wallSlots } from "./many-lines";
import { replaceTexture } from "./texture-tools";

export type RoomLikeness = "floorTexture" | "floor" | "light" | "tag";
export type WallLikeness = "texture" | "action";

export function similarRooms(
  map: GameMap,
  id: string,
  by: RoomLikeness,
): string[] {
  const room = map.sectors.find((sector) => sector.id === id);
  if (!room) return [];
  if (by === "tag" && !room.tag) return [id];
  return map.sectors
    .filter(
      (sector) => sector === room || (!sector.door && sector[by] === room[by]),
    )
    .map((sector) => sector.id);
}

// Walls whose side facing a room shows the same middle texture as this one,
// or that carry the same kind of action.
export function similarWalls(
  map: GameMap,
  wall: string,
  sector: string,
  by: WallLikeness,
): string[] {
  const owners = wallOwners(map);
  const switches = switchWalls(map);
  if (by === "action") {
    const kind = actionOf(map, wall, switches);
    if (kind === null) return [wall];
    return [...owners.keys()].filter(
      (key) => actionOf(map, key, switches) === kind,
    );
  }
  const room = owners.get(wall)?.find((item) => item.id === sector);
  if (!room) return [wall];
  const texture = wallPartTexture(map, room, wall, "middle");
  return [...owners]
    .filter(([key, rooms]) =>
      rooms.some(
        (item) => wallPartTexture(map, item, key, "middle") === texture,
      ),
    )
    .map(([key]) => key);
}

export function similarThings(map: GameMap, ids: string[]): string[] {
  const kinds = new Set(
    map.things.filter((thing) => ids.includes(thing.id)).map(thingKindKey),
  );
  return map.things
    .filter((thing) => kinds.has(thingKindKey(thing)))
    .map((thing) => thing.id);
}

export type FindKind =
  | "wall"
  | "floor"
  | "ceiling"
  | "tag"
  | "action"
  | "thing";

export type ReplaceKind = Exclude<FindKind, "tag">;

export interface FindChoice {
  value: string;
  label: string;
  count: number;
}

export interface ReplaceCount {
  surfaces: number;
  items: number;
}

export interface ReplaceResult extends ReplaceCount {
  map: GameMap;
}

export function canReplaceFound(kind: FindKind, value: string): boolean {
  if (kind === "tag") return false;
  if (kind === "action") return value !== "switch";
  if (kind === "thing") return !isStartKey(value);
  return true;
}

// What a search can look for, as the map uses it, with how many places each
// one turns up in.
export function findChoices(
  map: GameMap,
  kind: FindKind,
  custom: CustomThings = new Map(),
): FindChoice[] {
  const counts = new Map<string, number>();
  const labels = new Map<string, string>();
  const count = (value: string) =>
    counts.set(value, (counts.get(value) ?? 0) + 1);
  if (kind === "wall") {
    const owners = wallOwners(map);
    const switches = switchWalls(map);
    for (const wall of owners.keys()) {
      const seen = new Set<string>();
      for (const slot of wallSlots(map, wall, owners, switches)) {
        seen.add(slot.texture);
      }
      for (const texture of seen) count(texture);
    }
  } else if (kind === "floor") {
    for (const sector of map.sectors) count(sector.floorTexture);
  } else if (kind === "ceiling") {
    for (const sector of map.sectors) count(sector.ceilingTexture);
  } else if (kind === "tag") {
    for (const sector of map.sectors) if (sector.tag) count(String(sector.tag));
  } else if (kind === "action") {
    const switches = switchWalls(map);
    for (const wall of wallOwners(map).keys()) {
      const action = actionOf(map, wall, switches);
      if (action) count(action);
    }
  } else {
    for (const thing of map.things) {
      const value = thingKindKey(thing);
      count(value);
      labels.set(value, thingLabel(thing, custom));
    }
  }
  return [...counts]
    .map(([value, total]) => ({
      value,
      label: labels.get(value) ?? findLabel(kind, value),
      count: total,
    }))
    .toSorted((a, b) =>
      a.label.localeCompare(b.label, undefined, { numeric: true }),
    );
}

// The selection keys of everything a search turns up: walls, rooms or things.
export function findKeys(map: GameMap, kind: FindKind, value: string) {
  if (kind === "wall") {
    const owners = wallOwners(map);
    const switches = switchWalls(map);
    return [...owners.keys()]
      .filter((wall) =>
        wallSlots(map, wall, owners, switches).some(
          (slot) => slot.texture === value,
        ),
      )
      .map((wall) => `${wallKeyPrefix}${wall}`);
  }
  if (kind === "action") {
    const switches = switchWalls(map);
    return [...wallOwners(map).keys()]
      .filter((wall) => actionOf(map, wall, switches) === value)
      .map((wall) => `${wallKeyPrefix}${wall}`);
  }
  if (kind === "thing") {
    return map.things
      .filter((thing) => thingKindKey(thing) === value)
      .map((thing) => `${thingKeyPrefix}${thing.id}`);
  }
  return map.sectors
    .filter((sector) => {
      if (kind === "floor") return sector.floorTexture === value;
      if (kind === "ceiling") return sector.ceilingTexture === value;
      return String(sector.tag ?? "") === value;
    })
    .map((sector) => `${roomKeyPrefix}${sector.id}`);
}

export function findWallSurfaces(map: GameMap, texture: string): string[] {
  const owners = wallOwners(map);
  const switches = switchWalls(map);
  const keys: string[] = [];
  for (const wall of owners.keys()) {
    for (const slot of wallSlots(map, wall, owners, switches)) {
      if (slot.texture === texture) keys.push(slot.key);
    }
  }
  return keys;
}

export function countReplace(
  map: GameMap,
  kind: ReplaceKind,
  from: string,
  to?: string,
): ReplaceCount {
  if (!canReplaceFound(kind, from)) return { surfaces: 0, items: 0 };
  if (to !== undefined && (!to || to === from)) {
    return { surfaces: 0, items: 0 };
  }
  if (kind === "wall") {
    const owners = wallOwners(map);
    const switches = switchWalls(map);
    let surfaces = 0;
    let items = 0;
    for (const wall of owners.keys()) {
      let matched = 0;
      for (const slot of wallSlots(map, wall, owners, switches)) {
        if (slot.texture === from) matched += 1;
      }
      if (matched > 0) {
        surfaces += matched;
        items += 1;
      }
    }
    return { surfaces, items };
  }
  if (kind === "floor") {
    const count = map.sectors.filter(
      (sector) => sector.floorTexture === from,
    ).length;
    return { surfaces: count, items: count };
  }
  if (kind === "ceiling") {
    const count = map.sectors.filter(
      (sector) => sector.ceilingTexture === from,
    ).length;
    return { surfaces: count, items: count };
  }
  if (kind === "thing") {
    if (to !== undefined && isStartKey(to)) return { surfaces: 0, items: 0 };
    const count = map.things.filter(
      (thing) => thingKindKey(thing) === from,
    ).length;
    return { surfaces: count, items: count };
  }
  const walls = matchingActionWalls(map, from, to);
  return { surfaces: walls.length, items: walls.length };
}

export function replaceFound(
  map: GameMap,
  kind: ReplaceKind,
  from: string,
  to: string,
): ReplaceResult {
  if (!to || from === to || !canReplaceFound(kind, from)) {
    return { map, surfaces: 0, items: 0 };
  }
  if (kind === "wall") {
    const visible = countReplace(map, "wall", from, to);
    const replaced = replaceTexture(map, from, to, "wall");
    if (replaced.map === map) return { map, surfaces: 0, items: 0 };
    return {
      map: replaced.map,
      surfaces: visible.surfaces || replaced.count,
      items: visible.items || replaced.count,
    };
  }
  if (kind === "floor" || kind === "ceiling") {
    const field = kind === "floor" ? "floorTexture" : "ceilingTexture";
    let count = 0;
    const sectors = map.sectors.map((sector) => {
      if (sector[field] !== from) return sector;
      count += 1;
      return { ...sector, [field]: to };
    });
    return count > 0
      ? { map: { ...map, sectors }, surfaces: count, items: count }
      : { map, surfaces: 0, items: 0 };
  }
  if (kind === "thing") {
    if (isStartKey(to)) return { map, surfaces: 0, items: 0 };
    const nextPatch = to.startsWith("custom:")
      ? { kind: "custom" as const, type: Number(to.slice("custom:".length)) }
      : { kind: to as ThingKind, type: undefined };
    let count = 0;
    const things = map.things.map((thing) => {
      if (thingKindKey(thing) !== from) return thing;
      count += 1;
      if (nextPatch.type !== undefined) {
        return { ...thing, kind: nextPatch.kind, type: nextPatch.type };
      }
      const nextThing = { ...thing, kind: nextPatch.kind };
      delete nextThing.type;
      return nextThing;
    });
    return count > 0
      ? { map: { ...map, things }, surfaces: count, items: count }
      : { map, surfaces: 0, items: 0 };
  }
  const walls = matchingActionWalls(map, from, to);
  if (walls.length === 0) return { map, surfaces: 0, items: 0 };
  const nextKind = to === "none" ? null : getIsLineActionKind(to) ? to : null;
  if (to !== "none" && !nextKind) return { map, surfaces: 0, items: 0 };
  return {
    map: setWallsAction(map, walls, nextKind),
    surfaces: walls.length,
    items: walls.length,
  };
}

function matchingActionWalls(map: GameMap, from: string, to?: string) {
  const owners = wallOwners(map);
  const switches = switchWalls(map);
  const matched = [...owners.keys()].filter(
    (wall) => actionOf(map, wall, switches) === from,
  );
  if (to === undefined) return matched;
  const nextKind = to === "none" ? null : getIsLineActionKind(to) ? to : null;
  if (to !== "none" && !nextKind) return [];
  return matched.filter((wall) => {
    const owner = owners.get(wall)?.[0];
    if (!owner) return false;
    const line = describeLine(map, wall, owner.id);
    if (line.wiredSwitch) return false;
    return !nextKind || triggersFor(nextKind, line).length > 0;
  });
}

function isStartKey(value: string) {
  return (
    !value.startsWith("custom:") &&
    thingCatalog[value as ThingKind]?.category === "start"
  );
}

function findLabel(kind: FindKind, value: string) {
  if (kind === "tag") return `Tag ${value}`;
  if (kind === "action") {
    if (value === "switch") return "Door switch";
    if (value.startsWith("raw:")) return `Special ${value.slice(4)}`;
    return lineActions[value as LineActionKind]?.label ?? value;
  }
  return value;
}

function actionOf(map: GameMap, wall: string, switches: Set<string>) {
  const line = map.lines?.[wall];
  if (line?.action) return line.action.kind;
  if (line?.raw?.special) return `raw:${line.raw.special}`;
  return switches.has(wall) ? "switch" : null;
}
