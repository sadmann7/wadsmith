import type { CustomThings } from "@/lib/wad/custom-things";

import { defined } from "@/lib/defined";

import type {
  DoorSettings,
  GameMap,
  KeyColor,
  LiftSettings,
  LineSettings,
  LineSide,
  MapSwitch,
  NoteMoment,
  Point,
  Sector,
  Thing,
  ThingKind,
} from "./types";

import { decodeSectorSpecial, sectorSpecialOf } from "./boom";
import {
  defaultDoorTexture,
  exitSwitchTexture,
  getIsPlayerStart,
  switchTextures,
} from "./catalog";
import {
  clearView,
  containerOf,
  cross,
  loopEdges,
  roomPoint,
  sectorAt,
  sectorEdges,
  sectorLoops,
  sectorPolygon,
  sectorVertices,
  signedArea,
  wallKey,
  wallOwners,
  wallRooms,
  wallStart,
} from "./geometry";
import { facingOf, getIsInLineOfFire } from "./line-of-fire";
import { endsLevel, getIsTeleport, lineUsesTag } from "./lines";
import { startBlocker } from "./stuck";

export const gridSize = 8;
export const gridSizes = [1, 2, 4, 8, 16, 32, 64] as const;
export const thingKeyPrefix = "thing:";
export const switchKeyPrefix = "switch:";
export const doorKeyPrefix = "door:";
export const wallKeyPrefix = "wall:";
export const roomKeyPrefix = "room:";
const switchWidth = 64;
const exitSwitchWidth = 32;

const skyFlat = "F_SKY1";

export const defaultDoor: DoorSettings = {
  opensBy: "use",
  closes: true,
  texture: "BIGDOOR2",
};

export type DoorOpener = "use" | "switch" | KeyColor;

export function withDoorOpener(
  door: DoorSettings,
  opener: DoorOpener,
): DoorSettings {
  const next: Pick<DoorSettings, "opensBy" | "key"> =
    opener === "use" || opener === "switch"
      ? { opensBy: opener, key: undefined }
      : { opensBy: "use", key: opener };
  const oldKey = door.opensBy === "use" ? door.key : undefined;
  const nextKey = next.opensBy === "use" ? next.key : undefined;
  const texture =
    door.texture === defaultDoorTexture(oldKey)
      ? defaultDoorTexture(nextKey)
      : door.texture;
  return { ...door, ...next, texture };
}

export function sectorTouchesSecret(map: GameMap, sector: Sector) {
  const owners = wallOwners(map);
  for (const { from, to } of sectorEdges(sector)) {
    for (const other of owners.get(wallKey(from, to)) ?? []) {
      if (
        other !== sector &&
        decodeSectorSpecial(sectorSpecialOf(other)).secret
      ) {
        return true;
      }
    }
  }
  return false;
}

export function isDoorSecret(map: GameMap, sector: Sector) {
  if (!sector.door) return false;
  if (sector.door.secret !== undefined) return sector.door.secret;
  return sectorTouchesSecret(map, sector);
}

export const defaultLift: LiftSettings = {
  trigger: "use",
  repeat: true,
};

export function liftLowestNeighbor(map: GameMap, sector: Sector) {
  const owners = wallOwners(map);
  let lowest: number | null = null;
  for (const { from, to } of sectorEdges(sector)) {
    for (const other of owners.get(wallKey(from, to)) ?? []) {
      if (other !== sector) {
        lowest = lowest === null ? other.floor : Math.min(lowest, other.floor);
      }
    }
  }
  return lowest;
}

export function snap(value: number, grid = gridSize) {
  return Math.round(value / grid) * grid;
}

export function snapPoint(point: Point, grid = gridSize): Point {
  return { x: snap(point.x, grid), y: snap(point.y, grid) };
}

const positionCache = new WeakMap<GameMap, Record<string, Point>>();
const thingPoints = new WeakMap<Thing, Point>();

// The editor reads positions from its map on every render, and a fresh object
// would count as a change that wakes every part on the canvas.
export function positionsOf(map: GameMap): Record<string, Point> {
  const cached = positionCache.get(map);
  if (cached) return cached;
  const positions: Record<string, Point> = { ...map.vertices };
  for (const thing of map.things) {
    let point = thingPoints.get(thing);
    if (!point) {
      point = { x: thing.x, y: thing.y };
      thingPoints.set(thing, point);
    }
    positions[`${thingKeyPrefix}${thing.id}`] = point;
  }
  positionCache.set(map, positions);
  return positions;
}

export function applyPositions(
  map: GameMap,
  positions: Record<string, Point>,
): GameMap {
  const vertices: Record<string, Point> = {};
  for (const id of Object.keys(map.vertices)) {
    vertices[id] = positions[id] ?? map.vertices[id];
  }
  return {
    ...map,
    vertices,
    things: map.things.map((thing) => {
      const at = positions[`${thingKeyPrefix}${thing.id}`];
      return !at || (at.x === thing.x && at.y === thing.y)
        ? thing
        : { ...thing, x: at.x, y: at.y };
    }),
  };
}

export function updateSector(
  map: GameMap,
  id: string,
  patch: Partial<Omit<Sector, "id" | "vertices">>,
): GameMap {
  return {
    ...map,
    sectors: map.sectors.map((sector) =>
      sector.id === id ? { ...sector, ...patch } : sector,
    ),
  };
}

export function updateThing(
  map: GameMap,
  id: string,
  patch: Partial<Omit<Thing, "id">>,
): GameMap {
  return {
    ...map,
    things: map.things.map((thing) =>
      thing.id === id ? keptType({ ...thing, ...patch }) : thing,
    ),
  };
}

// Only a custom thing carries an editor number of its own.
function keptType(thing: Thing): Thing {
  if (thing.kind === "custom" || thing.type === undefined) return thing;
  const named = { ...thing };
  delete named.type;
  return named;
}

// Spots around player 1 go nearest first, a step ahead or behind weighing
// `along` steps to the side's `across`. The tight search fits a hallway four
// abreast: lanes a player's width apart, staggered and touching the walls.
const startSearches = [
  { step: 16, margin: 20, along: 3, across: 1 },
  { step: 8, margin: 16, along: 1, across: 3 },
];

type StartSearch = (typeof startSearches)[number];

// Places any missing co-op starts beside player 1's start, facing its way and
// out of every other start's line of fire.
export function addPlayerStarts(
  map: GameMap,
  players: number,
  custom: CustomThings = new Map(),
) {
  const first = map.things.find((thing) => thing.kind === "player");
  const room = first ? sectorAt(map, first) : null;
  if (!first || !room) return map;
  const missing = (map: GameMap) =>
    Array.from(
      { length: players - 1 },
      (_, index) => `player-${index + 2}`,
    ).filter((kind) => !map.things.some((thing) => thing.kind === kind)).length;
  let best = map;
  for (const search of startSearches) {
    if (missing(best) === 0) break;
    const next = placeStarts(map, first, room, players, search, custom);
    if (missing(next) < missing(best)) best = next;
  }
  return best;
}

// A player start looks down its room's longest clear view, so the game and
// the 3D view don't open facing a wall.
export function startFacing(map: GameMap, kind: ThingKind, at: Point) {
  const room = getIsPlayerStart(kind) ? sectorAt(map, at) : undefined;
  return room ? clearView(map, room, at) : 0;
}

export function addThing(
  map: GameMap,
  kind: ThingKind,
  point: Point,
  angle = 0,
  grid = gridSize,
  type?: number,
): { map: GameMap; id: string } {
  const at = snapPoint(point, grid);
  const things = getIsPlayerStart(kind)
    ? map.things.filter((thing) => thing.kind !== kind)
    : map.things;
  const id = nextId(
    `${kind}-`,
    map.things.map((thing) => thing.id),
  );
  return {
    id,
    map: {
      ...map,
      things: [
        ...things,
        { id, kind, ...(type === undefined ? {} : { type }), angle, ...at },
      ],
    },
  };
}

export function removeThing(map: GameMap, id: string): GameMap {
  return { ...map, things: map.things.filter((thing) => thing.id !== id) };
}

type Defined<T> = { [K in keyof T]: Exclude<T[K], undefined> };

export function setLine(
  map: GameMap,
  wall: string,
  line: LineSettings | undefined,
) {
  return {
    ...map,
    lines: withoutUnset({ ...map.lines, [wall]: line && withoutUnset(line) }),
  };
}

export function updateLine(
  map: GameMap,
  wall: string,
  patch: Partial<Omit<LineSettings, "sides">>,
): GameMap {
  return setLine(map, wall, { ...map.lines?.[wall], ...patch });
}

export function updateLineSide(
  map: GameMap,
  wall: string,
  sector: string,
  patch: LineSide,
): GameMap {
  const line = map.lines?.[wall];
  const side = withoutUnset({ ...line?.sides?.[sector], ...patch });
  return setLine(map, wall, {
    ...line,
    sides: withoutUnset({ ...line?.sides, [sector]: side }),
  });
}

export function setLineTarget(
  map: GameMap,
  wall: string,
  sectorId: string | null,
): GameMap {
  return setLinesTarget(map, [wall], sectorId);
}

// Every wall gets the same tag, so aiming several lines at a room tags it once.
export function setLinesTarget(
  map: GameMap,
  walls: string[],
  sectorId: string | null,
): GameMap {
  const aiming = walls.filter((wall) => {
    const { action, raw } = map.lines?.[wall] ?? {};
    return action ? lineUsesTag(action) : Boolean(raw);
  });
  if (aiming.length === 0) return map;
  const sector = map.sectors.find((item) => item.id === sectorId);
  const tag = sector ? sector.tag || strayTag(map, aiming) || freeTag(map) : 0;
  const tagged = sector ? updateSector(map, sector.id, { tag }) : map;
  return aiming.reduce((next, wall) => {
    const { action, raw } = next.lines?.[wall] ?? {};
    const aimed = updateLine(
      next,
      wall,
      action
        ? { action: { ...action, tag } }
        : { raw: { ...defined(raw), tag } },
    );
    return landTeleport(aimed, wall);
  }, tagged);
}

// A teleporter lands on a destination thing in its room, so aiming one places
// a destination there, facing its furthest view, unless a room with its tag
// already has one. A door room is shut, so it gets none.
export function landTeleport(map: GameMap, wall: string): GameMap {
  const action = map.lines?.[wall]?.action;
  if (!action?.tag || !getIsTeleport(action.kind)) return map;
  const rooms = map.sectors.filter((sector) => sector.tag === action.tag);
  const landed = map.things.some(
    (thing) =>
      thing.kind === "teleport-destination" &&
      rooms.includes(sectorAt(map, thing) as Sector),
  );
  if (landed) return map;
  for (const room of rooms) {
    const at = room.door ? null : landingSpot(map, room);
    if (!at) continue;
    const spot = snapPoint(at);
    return addThing(
      map,
      "teleport-destination",
      spot,
      clearView(map, room, spot),
    ).map;
  }
  return map;
}

interface CompiledTags {
  sectors: Map<string, number>;
  free: number;
}

export function compiledSectorTags(map: GameMap): Map<string, number> {
  return compiledTags(map).sectors;
}

// The lowest tag no room, line action or automatic room tag uses yet.
export function freeTag(map: GameMap) {
  return compiledTags(map).free;
}

export const roomLimits = {
  floor: { min: -1024, max: 1024 },
  ceiling: { min: -1024, max: 2048 },
  light: { min: 0, max: 255 },
};

export type RoomNumber = keyof typeof roomLimits;

// Moves each room's floor, ceiling or light by the same amount from where it
// is. A room already past a limit stays, and never moves against the step,
// and a door has no ceiling height of its own.
export function shiftRooms(
  map: GameMap,
  ids: string[],
  key: RoomNumber,
  delta: number,
): GameMap {
  const { min, max } = roomLimits[key];
  return ids.reduce((next, id) => {
    const room = next.sectors.find((sector) => sector.id === id);
    if (!room || (room.door && key === "ceiling")) return next;
    const value =
      delta > 0
        ? Math.max(room[key], Math.min(max, room[key] + delta))
        : Math.min(room[key], Math.max(min, room[key] + delta));
    return value === room[key]
      ? next
      : updateSector(next, id, { [key]: value });
  }, map);
}

// A door's texture covers every face of it, so faces that chose their own
// give that up.
export function setDoorTexture(
  map: GameMap,
  id: string,
  texture: string,
): GameMap {
  const sector = map.sectors.find((item) => item.id === id);
  if (!sector?.door) return map;
  const walls = new Set(
    sectorEdges(sector).map(({ from, to }) => wallKey(from, to)),
  );
  const painted = updateSector(map, id, {
    door: { ...sector.door, texture },
  });
  return Object.entries(map.lines ?? {}).reduce(
    (next, [wall, line]) =>
      walls.has(wall) && line.sides
        ? Object.keys(line.sides).reduce(
            (inner, side) =>
              updateLineSide(inner, wall, side, { upper: undefined }),
            next,
          )
        : next,
    painted,
  );
}

export function setRoomWalls(
  map: GameMap,
  id: string,
  wallTexture: string,
): GameMap {
  const painted = updateSector(map, id, {
    wallTexture,
    wallOverrides: undefined,
  });
  return Object.entries(map.lines ?? {}).reduce(
    (next, [wall, line]) =>
      line.sides?.[id]
        ? updateLineSide(next, wall, id, { upper: undefined, lower: undefined })
        : next,
    painted,
  );
}

// The map with player one starting somewhere else, for a playtest from
// there. The engine turns a start to the nearest eighth of a circle.
export function withPlayerStart(
  map: GameMap,
  point: Point,
  angle: number,
): GameMap {
  const spot = {
    x: Math.round(point.x),
    y: Math.round(point.y),
    angle: (((Math.round(angle / 45) * 45) % 360) + 360) % 360,
  };
  const start = map.things.find((thing) => thing.kind === "player");
  if (start) return updateThing(map, start.id, spot);
  const id = nextId(
    "player-",
    map.things.map((thing) => thing.id),
  );
  return { ...map, things: [...map.things, { id, kind: "player", ...spot }] };
}

export function addNote(
  map: GameMap,
  point: Point,
  text: string,
  moment?: NoteMoment,
): GameMap {
  const notes = map.notes ?? [];
  const id = nextId(
    "note-",
    notes.map((note) => note.id),
  );
  return {
    ...map,
    notes: [
      ...notes,
      {
        id,
        x: Math.round(point.x),
        y: Math.round(point.y),
        text,
        ...(moment && { run: moment.run, tic: moment.tic }),
      },
    ],
  };
}

export function removeNote(map: GameMap, id: string): GameMap {
  const notes = map.notes?.filter((note) => note.id !== id);
  return { ...map, notes: notes?.length ? notes : undefined };
}

export function removeThings(map: GameMap, ids: string[]) {
  return ids.reduce(removeThing, map);
}

export function changeThings(map: GameMap, ids: string[], kind: ThingKind) {
  return ids.reduce((next, id) => updateThing(next, id, { kind }), map);
}

export function updateThings(
  map: GameMap,
  ids: string[],
  patch: (thing: Thing) => Partial<Omit<Thing, "id">>,
) {
  return ids.reduce((next, id) => {
    const thing = next.things.find((item) => item.id === id);
    return thing ? updateThing(next, id, patch(thing)) : next;
  }, map);
}

export function faceThings(map: GameMap, ids: string[], angle: number) {
  return ids.reduce((next, id) => updateThing(next, id, { angle }), map);
}

// A second player start would replace the first, so it is never copied.
export function duplicateThings(map: GameMap, ids: string[]) {
  let next = map;
  const copies: string[] = [];
  for (const id of ids) {
    const thing = map.things.find((item) => item.id === id);
    if (!thing || getIsPlayerStart(thing.kind)) continue;
    const added = addThing(
      next,
      thing.kind,
      copySpot(map, thing),
      thing.angle,
      1,
      thing.type,
    );
    next = updateThing(added.map, added.id, {
      skills: thing.skills,
      ambush: thing.ambush,
      multiplayer: thing.multiplayer,
      notDeathmatch: thing.notDeathmatch,
      notCoop: thing.notCoop,
      friendly: thing.friendly,
    });
    copies.push(added.id);
  }
  return { map: next, ids: copies };
}

export function snapCorners(
  map: GameMap,
  ids: string[],
  grid = gridSize,
): GameMap {
  const vertices = { ...map.vertices };
  for (const id of ids) {
    if (vertices[id]) vertices[id] = snapPoint(vertices[id], grid);
  }
  return { ...map, vertices };
}

export function connectedCorners(map: GameMap, ids: string[]) {
  const rooms = map.sectors.filter((sector) =>
    sectorVertices(sector).some((vertex) => ids.includes(vertex)),
  );
  return [...new Set(rooms.flatMap(sectorVertices))];
}

export function removeSector(map: GameMap, id: string): GameMap {
  const sectors = map.sectors.filter((sector) => sector.id !== id);
  const used = new Set(sectors.flatMap(sectorVertices));
  return pruneLines(
    {
      ...map,
      sectors,
      vertices: Object.fromEntries(
        Object.entries(map.vertices).filter(([vertex]) => used.has(vertex)),
      ),
      switches: map.switches
        .filter((item) => item.sector !== id)
        .map((item) => (item.door === id ? { ...item, door: null } : item)),
    },
    id,
  );
}

const compiledTagsCache = new WeakMap<GameMap, CompiledTags>();

// The tag each room compiles to: its own tag, or the lowest free number when it
// is a lift or a switch is wired to it.
function compiledTags(map: GameMap): CompiledTags {
  const cached = compiledTagsCache.get(map);
  if (cached) return cached;
  const used = new Set<number>();
  for (const sector of map.sectors) {
    if (sector.tag) used.add(sector.tag);
  }
  if (map.lines) {
    for (const key in map.lines) {
      if (!Object.hasOwn(map.lines, key)) continue;
      const line = map.lines[key];
      const tag = line.action?.tag ?? line.raw?.tag;
      if (tag) used.add(tag);
    }
  }
  // A map that keeps its graph holds tags its rooms don't show.
  if (map.graph) {
    for (const sector of Object.values(map.graph.sectors)) used.add(sector.tag);
    for (const line of Object.values(map.graph.lines)) used.add(line.tag);
  }
  const wired = new Set<string>();
  for (const item of map.switches) {
    if (item.door) wired.add(item.door);
  }
  const sectors = new Map<string, number>();
  let next = 1;
  for (const sector of map.sectors) {
    if (sector.tag) {
      sectors.set(sector.id, sector.tag);
      continue;
    }
    if (!sector.lift && !wired.has(sector.id)) {
      sectors.set(sector.id, 0);
      continue;
    }
    while (used.has(next)) next += 1;
    used.add(next);
    sectors.set(sector.id, next);
    next += 1;
  }
  while (used.has(next)) next += 1;
  const result = { sectors, free: next };
  compiledTagsCache.set(map, result);
  return result;
}

const defaultRoomName = /^Room \d+$/;
const defaultDoorName = /^Door \d+$/;

export function nextSectorNumber(
  sectors: readonly Sector[],
  prefix: "Room" | "Door" = "Room",
) {
  const taken = new Set(sectors.map((sector) => sector.name));
  let number = 1;
  while (taken.has(`${prefix} ${number}`)) number += 1;
  return number;
}

export function setRoomDoor(
  map: GameMap,
  id: string,
  door: DoorSettings | undefined,
  options?: { rename?: boolean },
): GameMap {
  const sector = map.sectors.find((item) => item.id === id);
  const name =
    options?.rename &&
    sector &&
    door &&
    !sector.door &&
    defaultRoomName.test(sector.name)
      ? `Door ${nextSectorNumber(map.sectors, "Door")}`
      : options?.rename &&
          sector &&
          !door &&
          sector.door &&
          defaultDoorName.test(sector.name)
        ? `Room ${nextSectorNumber(map.sectors, "Room")}`
        : undefined;
  const updated = updateSector(map, id, {
    door,
    ...(door ? { lift: undefined } : {}),
    ...(name ? { name } : {}),
  });
  if (door) return updated;
  return {
    ...updated,
    switches: map.switches.map((item) =>
      item.door === id ? { ...item, door: null } : item,
    ),
  };
}

export function setRoomLift(
  map: GameMap,
  id: string,
  lift: LiftSettings | undefined,
): GameMap {
  const sector = map.sectors.find((item) => item.id === id);
  if (!sector) return map;
  if (!lift) {
    return {
      ...updateSector(map, id, { lift: undefined }),
      switches: map.switches.map((item) =>
        item.door === id ? { ...item, door: null } : item,
      ),
    };
  }
  const patch: Partial<Omit<Sector, "id" | "vertices">> = {
    lift,
    door: undefined,
  };
  if (!sector.lift) {
    const owners = wallOwners(map);
    const neighbors: Sector[] = [];
    for (const { from, to } of sectorEdges(sector)) {
      for (const other of owners.get(wallKey(from, to)) ?? []) {
        if (other !== sector && !neighbors.includes(other)) {
          neighbors.push(other);
        }
      }
    }
    if (neighbors.length > 0) {
      const lowest = Math.min(...neighbors.map((other) => other.floor));
      const highest = Math.max(...neighbors.map((other) => other.floor));
      if (sector.floor <= lowest && highest > sector.floor) {
        patch.floor = highest;
        if (sector.ceiling <= highest) {
          patch.ceiling = Math.max(
            ...neighbors.map((other) => other.ceiling),
            highest + 128,
          );
        }
      }
    }
  }
  return updateSector(map, id, patch);
}

export interface SwitchChange {
  door?: string | null;
  exit?: "exit" | "exit-secret";
  once?: boolean;
  texture?: string;
}

export function updateSwitch(
  map: GameMap,
  id: string,
  { exit, ...patch }: SwitchChange,
): GameMap {
  const item = map.switches.find((entry) => entry.id === id);
  if (!item) return map;
  const wall = wallKey(item.from, item.to);
  const action = map.lines?.[wall]?.action;
  if (exit) {
    patch.door = null;
    map = updateLine(map, wall, {
      action: { kind: exit, trigger: "switch", repeat: false, tag: 0 },
      raw: undefined,
      scrolls: undefined,
      shut: undefined,
    });
  } else if (
    patch.door !== undefined &&
    action &&
    ((!item.door && patch.door === null) ||
      (action.trigger === "switch" && endsLevel(action.kind)))
  ) {
    map = updateLine(map, wall, { action: undefined });
  }
  return {
    ...map,
    switches: map.switches.map((entry) =>
      entry === item
        ? { ...item, ...patch, ...(exit && !item.split ? { split: {} } : {}) }
        : entry,
    ),
  };
}

interface FreeWall {
  sector: string;
  from: string;
  to: string;
}

export function freeWallAt(map: GameMap, wall: string) {
  return (
    freeWalls(map).find((item) => wallKey(item.from, item.to) === wall) ?? null
  );
}

export function freeWallNear(map: GameMap, point: Point, reach: number) {
  let best: FreeWall | null = null;
  let bestDistance = reach;
  for (const wall of freeWalls(map)) {
    const distance = distanceToWall(map, wall, point);
    if (distance <= bestDistance) {
      best = wall;
      bestDistance = distance;
    }
  }
  return best;
}

// A shared wall belongs to two rooms, so the room under the pointer wins the tie.
export function wallNear(map: GameMap, point: Point, reach: number) {
  let best: { sector: string; wall: string } | null = null;
  let bestDistance = reach;
  const under = sectorAt(map, point);
  for (const [wall, owners] of wallOwners(map)) {
    const [from, to] = wall.split("|");
    const distance = distanceToWall(map, { from, to }, point);
    if (distance > bestDistance + 0.001) continue;
    for (const sector of owners) {
      const inside = sector === under;
      const isTie = Math.abs(distance - bestDistance) < 0.001;
      if (isTie ? inside || !best : distance < bestDistance) {
        best = { sector: sector.id, wall };
        bestDistance = distance;
      }
    }
  }
  return best;
}

// Switch art is one tile wide, so a long wall gets a short section cut out of
// it for the switch instead of repeating the art along its whole length. On a
// wall that ends the level, that section is an exit switch.
export function addSwitch(
  map: GameMap,
  wall: FreeWall,
  point: Point,
  door: string | null = null,
  grid = gridSize,
  texture?: string,
): { map: GameMap; id: string } {
  const a = map.vertices[wall.from];
  const b = map.vertices[wall.to];
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const id = nextId(
    "switch-",
    map.switches.map((item) => item.id),
  );
  const key = wallKey(wall.from, wall.to);
  const line = map.lines?.[key];
  const exits = !door && line?.action && endsLevel(line.action.kind);
  const art = texture ?? (exits ? exitSwitchTexture : switchTextures[0]);
  const width = art === exitSwitchTexture ? exitSwitchWidth : switchWidth;
  const cut = (corner: string) => {
    for (const other of map.switches) {
      if (other.from === corner) return other.split?.from;
      if (other.to === corner) return other.split?.to;
    }
  };
  const item: MapSwitch = {
    id,
    door,
    sector: wall.sector,
    from: wall.from,
    to: wall.to,
    texture: art,
    split: {
      from: cut(wall.from),
      to: cut(wall.to),
      action: line?.action,
    },
  };
  if (length < width + gridSize) {
    return { id, map: { ...map, switches: [...map.switches, item] } };
  }

  const unit = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
  const rawAlong = (point.x - a.x) * unit.x + (point.y - a.y) * unit.y;
  const along = Math.max(width / 2, Math.min(length - width / 2, rawAlong));
  let startDist = along - width / 2;
  let endDist = along + width / 2;
  if (startDist < gridSize) {
    startDist = 0;
    endDist = width;
  } else if (length - endDist < gridSize) {
    endDist = length;
    startDist = length - width;
  }
  const step = Math.min(grid, gridSize);
  const snapOnWall = (distance: number) => {
    if (distance <= 0 || distance >= length) return null;
    const snapped = snapPoint(
      { x: a.x + unit.x * distance, y: a.y + unit.y * distance },
      step,
    );
    const proj = (snapped.x - a.x) * unit.x + (snapped.y - a.y) * unit.y;
    if (proj < gridSize / 2 || length - proj < gridSize / 2) return null;
    if (
      (snapped.x === a.x && snapped.y === a.y) ||
      (snapped.x === b.x && snapped.y === b.y)
    ) {
      return null;
    }
    return snapped;
  };
  const firstPos = snapOnWall(startDist);
  const secondPos = snapOnWall(endDist);
  if (
    (!firstPos && !secondPos) ||
    (firstPos &&
      secondPos &&
      firstPos.x === secondPos.x &&
      firstPos.y === secondPos.y)
  ) {
    return { id, map: { ...map, switches: [...map.switches, item] } };
  }
  const vertices = { ...map.vertices };
  let first = wall.from;
  if (firstPos) {
    first = nextId("v", Object.keys(vertices));
    vertices[first] = firstPos;
  }
  let second = wall.to;
  if (secondPos) {
    second = nextId("v", Object.keys(vertices));
    vertices[second] = secondPos;
  }
  const remainder = line && withoutUnset({ ...line, action: undefined });
  const hasBefore = first !== wall.from;
  const hasAfter = second !== wall.to;

  return {
    id,
    map: {
      ...map,
      vertices,
      lines: line
        ? withoutUnset({
            ...map.lines,
            [key]: undefined,
            ...(hasBefore ? { [wallKey(wall.from, first)]: remainder } : {}),
            [wallKey(first, second)]: line.action && { action: line.action },
            ...(hasAfter ? { [wallKey(second, wall.to)]: remainder } : {}),
          })
        : map.lines,
      // Every outline along the wall splits with it, so a pillar a room was
      // drawn against keeps the same corners.
      sectors: map.sectors.map((sector) => {
        if (
          !sectorEdges(sector).some(
            (edge) => wallKey(edge.from, edge.to) === key,
          )
        ) {
          return sector;
        }
        const split = (loop: string[]) =>
          loop.flatMap((vertex, index) => {
            const next = loop[(index + 1) % loop.length];
            if (vertex === wall.from && next === wall.to) {
              return [
                vertex,
                ...(hasBefore ? [first] : []),
                ...(hasAfter ? [second] : []),
              ];
            }
            if (vertex === wall.to && next === wall.from) {
              return [
                vertex,
                ...(hasAfter ? [second] : []),
                ...(hasBefore ? [first] : []),
              ];
            }
            return [vertex];
          });
        const painted = sector.wallOverrides?.[key];
        return {
          ...sector,
          vertices: split(sector.vertices),
          ...(sector.holes ? { holes: sector.holes.map(split) } : {}),
          wallOverrides: painted
            ? {
                ...sector.wallOverrides,
                ...(hasBefore ? { [wallKey(wall.from, first)]: painted } : {}),
                ...(hasAfter ? { [wallKey(second, wall.to)]: painted } : {}),
              }
            : sector.wallOverrides,
        };
      }),
      switches: [
        ...map.switches,
        {
          ...item,
          from: first,
          to: second,
          split: {
            ...item.split,
            from: firstPos ? cross(a, b, firstPos) + 0 : item.split?.from,
            to: secondPos ? cross(a, b, secondPos) + 0 : item.split?.to,
          },
        },
      ],
    },
  };
}

// Puts a switch on a plain wall just set to end the level, so the player can
// see where the exit is. Removing the switch takes the exit with it.
export function addExitSwitch(
  map: GameMap,
  wall: string,
  point?: Point | null,
  grid?: number,
  texture?: string,
) {
  const action = map.lines?.[wall]?.action;
  if (action?.kind !== "exit" || action.trigger !== "switch") return null;
  const free = freeWallAt(map, wall);
  if (!free) return null;
  const a = map.vertices[free.from];
  const b = map.vertices[free.to];
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const added = addSwitch(map, free, point ?? middle, null, grid, texture);
  return {
    id: added.id,
    map: {
      ...added.map,
      switches: added.map.switches.map((item) =>
        item.id === added.id
          ? { ...item, split: { ...item.split, action: undefined } }
          : item,
      ),
    },
  };
}

export function addSwitchInRoom(
  map: GameMap,
  room: string,
  door: string | null,
) {
  const walls = freeWalls(map).filter(
    (wall) =>
      wall.sector === room && !map.lines?.[wallKey(wall.from, wall.to)]?.action,
  );
  const lengthOf = (wall: FreeWall) => {
    const a = map.vertices[wall.from];
    const b = map.vertices[wall.to];
    return Math.hypot(b.x - a.x, b.y - a.y);
  };
  const wall = walls.toSorted((a, b) => lengthOf(b) - lengthOf(a))[0];
  if (!wall) return null;
  const a = map.vertices[wall.from];
  const b = map.vertices[wall.to];
  return addSwitch(map, wall, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, door);
}

export function findVertexAt(map: GameMap, point: Point) {
  return Object.entries(map.vertices).find(
    ([, vertex]) => vertex.x === point.x && vertex.y === point.y,
  )?.[0];
}

export function roomDefaults(index: number) {
  return {
    name: `Room ${index}`,
    floor: 0,
    ceiling: 128,
    light: 160,
    floorTexture: "FLOOR4_8",
    ceilingTexture: "CEIL3_5",
    wallTexture: "STARTAN3",
  };
}

// A room takes its heights, light and textures from the room it shares the
// most wall with. A room drawn inside another touching none of its walls
// takes only that room's heights. A sky ceiling stays behind, since a door
// under one between two sky rooms shows sky, not its face.
export function newRoomLooks(map: GameMap, corners: Point[]) {
  const starter = roomDefaults(nextSectorNumber(map.sectors, "Room"));
  const neighbour = widestNeighbour(map, corners);
  if (!neighbour) {
    const around = roomAround(map, corners);
    return around
      ? { ...starter, floor: around.floor, ceiling: around.ceiling }
      : starter;
  }
  const looks = looksOf(neighbour);
  return {
    ...starter,
    ...looks,
    ceilingTexture:
      looks.ceilingTexture === skyFlat
        ? starter.ceilingTexture
        : looks.ceilingTexture,
  };
}

// A wall drawn along an existing one must use that wall's corners, or the two
// rooms overlap without being connected, so new rooms reuse matching corners.
export function addRoom(
  map: GameMap,
  corners: Point[],
  patch: Partial<Omit<Sector, "id" | "vertices">> = {},
  grid = gridSize,
): { map: GameMap; id: string } {
  const vertices = { ...map.vertices };
  const loop = corners.map((corner) => {
    const point = snapPoint(corner, grid);
    const existing = findVertexAt({ ...map, vertices }, point);
    if (existing) return existing;
    const id = nextId("v", Object.keys(vertices));
    vertices[id] = point;
    return id;
  });
  const id = nextId(
    "sector-",
    map.sectors.map((sector) => sector.id),
  );
  return {
    id,
    map: {
      ...map,
      vertices,
      sectors: [
        ...map.sectors,
        {
          id,
          vertices: loop,
          ...newRoomLooks(
            map,
            loop.map((vertex) => vertices[vertex]),
          ),
          ...patch,
        },
      ],
    },
  };
}

export type RoomSide = "north" | "east" | "south" | "west";

const startReach = 208;

function placeStarts(
  map: GameMap,
  first: Thing,
  room: Sector,
  players: number,
  { step, margin, along, across }: StartSearch,
  custom: CustomThings,
) {
  const facing = facingOf(first.angle);
  const steps = Array.from(
    { length: (startReach / step) * 2 + 1 },
    (_, index) => index * step - startReach,
  );
  const spots = steps
    .flatMap((x) => steps.map((y) => ({ x, y })))
    .filter(({ x, y }) => (x || y) && Math.hypot(x, y) <= startReach)
    .map((offset) => ({
      offset,
      rank: Math.hypot(
        along * (offset.x * facing.x + offset.y * facing.y),
        across * (offset.x * facing.y - offset.y * facing.x),
      ),
    }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ offset }) =>
      snapPoint({ x: first.x + offset.x, y: first.y + offset.y }),
    );
  const fits = (map: GameMap, point: Point) => {
    const coop = map.things.filter((thing) => getIsPlayerStart(thing.kind));
    return (
      [-margin, margin].every((dx) =>
        [-margin, margin].every(
          (dy) => sectorAt(map, { x: point.x + dx, y: point.y + dy }) === room,
        ),
      ) &&
      map.things.every(
        (thing) => Math.hypot(thing.x - point.x, thing.y - point.y) >= 40,
      ) &&
      coop.every(
        (start) =>
          !getIsInLineOfFire(start, point) &&
          !getIsInLineOfFire({ ...point, angle: first.angle }, start),
      )
    );
  };
  let next = map;
  for (let player = 2; player <= players; player += 1) {
    const kind = `player-${player}` as ThingKind;
    if (next.things.some((thing) => thing.kind === kind)) continue;
    const blocked = startBlocker(next, first, startReach + gridSize, custom);
    const spot = spots.find((point) => fits(next, point) && !blocked(point));
    if (!spot) break;
    next = addThing(next, kind, spot, first.angle).map;
  }
  return next;
}

// A tag the walls share that no room has, and that only lines doing the same
// thing carry, so aiming one of them at an untagged room keeps the others with
// it.
function strayTag(map: GameMap, walls: string[]) {
  const aim = (wall: string) => {
    const { action, raw } = map.lines?.[wall] ?? {};
    return {
      tag: action?.tag ?? raw?.tag ?? 0,
      does: action?.kind ?? raw?.special,
    };
  };
  const [first, ...rest] = walls.map(aim);
  if (!first?.tag || rest.some((item) => item.tag !== first.tag)) return 0;
  const sharing = Object.keys(map.lines ?? {})
    .map(aim)
    .filter((item) => item.tag === first.tag);
  return sharing.every((item) => item.does === first.does) &&
    !map.sectors.some((sector) => sector.tag === first.tag)
    ? first.tag
    : 0;
}

// The grid point nearest the room's middle with a player's width of the room
// around it, so a room nested inside it or a wall doesn't take the landing.
function landingSpot(map: GameMap, room: Sector): Point | null {
  const radius = 15;
  const fits = (point: Point) =>
    [
      point,
      { x: point.x - radius, y: point.y - radius },
      { x: point.x + radius, y: point.y - radius },
      { x: point.x - radius, y: point.y + radius },
      { x: point.x + radius, y: point.y + radius },
    ].every((corner) => sectorAt(map, corner) === room);
  const middle = roomCenter(map, room);
  if (fits(middle)) return middle;
  const polygon = sectorPolygon(map, room);
  const xs = polygon.map((point) => point.x);
  const ys = polygon.map((point) => point.y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [right, bottom] = [Math.max(...xs), Math.max(...ys)];
  const [stepX, stepY] = [landingStep(right - left), landingStep(bottom - top)];
  const spots: Point[] = [];
  for (let x = Math.ceil(left / stepX) * stepX; x <= right; x += stepX) {
    for (let y = Math.ceil(top / stepY) * stepY; y <= bottom; y += stepY) {
      spots.push({ x, y });
    }
  }
  const away = (point: Point) =>
    Math.hypot(point.x - middle.x, point.y - middle.y);
  return spots.sort((a, b) => away(a) - away(b)).find(fits) ?? null;
}

function landingStep(size: number) {
  return gridSize * Math.max(1, Math.ceil(size / gridSize / 64));
}

const copyOffsets = [
  { x: 1, y: 1 },
  { x: -1, y: 1 },
  { x: 1, y: -1 },
  { x: -1, y: -1 },
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
  { x: 0, y: 0 },
];

function copySpot(map: GameMap, thing: Thing) {
  const room = sectorAt(map, thing);
  const spots = copyOffsets.map(({ x, y }) => ({
    x: thing.x + x * gridSize * 2,
    y: thing.y + y * gridSize * 2,
  }));
  return spots.find((spot) => sectorAt(map, spot) === room) ?? spots[0];
}

function freeWalls(map: GameMap): FreeWall[] {
  const owners = wallOwners(map);
  const taken = new Set(
    map.switches.map((item) => wallKey(item.from, item.to)),
  );
  return map.sectors
    .filter((sector) => !sector.door)
    .flatMap((sector) =>
      sectorEdges(sector)
        .filter(({ from, to }) => {
          const key = wallKey(from, to);
          const owning = owners.get(key);
          return (
            owning?.length === 1 && owning[0] === sector && !taken.has(key)
          );
        })
        .map(({ from, to }) => ({ sector: sector.id, from, to })),
    );
}

function distanceToWall(
  map: GameMap,
  wall: { from: string; to: string },
  point: Point,
) {
  const a = map.vertices[wall.from];
  const b = map.vertices[wall.to];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(
    0,
    Math.min(
      1,
      ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1),
    ),
  );
  return Math.hypot(point.x - (a.x + dx * t), point.y - (a.y + dy * t));
}

const sideNormals: Record<RoomSide, Point> = {
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 },
};

// Builds on the wall facing `side` so the new room is connected through it.
export function addRoomOnSide(
  map: GameMap,
  sectorId: string,
  side: RoomSide,
  depth: number,
  patch: Partial<Omit<Sector, "id" | "vertices">> = {},
): { map: GameMap; id: string } | null {
  const sector = map.sectors.find((item) => item.id === sectorId);
  if (!sector) return null;
  const clockwise = signedArea(sectorPolygon(map, sector)) > 0;
  const normal = sideNormals[side];
  const taken = new Map<string, number>();
  for (const other of map.sectors) {
    const edges =
      other.id === sector.id
        ? (other.holes ?? []).flatMap(loopEdges)
        : sectorEdges(other);
    for (const edge of edges) {
      taken.set([edge.from, edge.to].toSorted().join("|"), 1);
    }
  }
  for (const item of map.switches) {
    taken.set([item.from, item.to].toSorted().join("|"), 1);
  }

  let best: { from: string; to: string; score: number } | null = null;
  for (const edge of loopEdges(sector.vertices)) {
    if (taken.has([edge.from, edge.to].toSorted().join("|"))) continue;
    const a = map.vertices[edge.from];
    const b = map.vertices[edge.to];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (length === 0) continue;
    const outward = clockwise
      ? { x: dy / length, y: -dx / length }
      : { x: -dy / length, y: dx / length };
    const facing = outward.x * normal.x + outward.y * normal.y;
    if (facing < 0.7) continue;
    const score = facing * length;
    if (!best || score > best.score) {
      best = { from: edge.from, to: edge.to, score };
    }
  }
  if (!best) return null;

  const a = map.vertices[best.from];
  const b = map.vertices[best.to];
  const offset = { x: normal.x * depth, y: normal.y * depth };
  return addRoom(
    map,
    [
      a,
      { x: a.x + offset.x, y: a.y + offset.y },
      { x: b.x + offset.x, y: b.y + offset.y },
      b,
    ],
    { ...looksOf(sector), ...patch },
  );
}

// The room sharing the most wall length with the outline, the earlier room
// on a tie. Walls count where they run along each other, whether or not
// they share corners yet.
function widestNeighbour(map: GameMap, corners: Point[]) {
  let best: { sector: Sector; length: number } | null = null;
  for (const sector of map.sectors) {
    let length = 0;
    for (const [index, corner] of corners.entries()) {
      const next = corners[(index + 1) % corners.length];
      for (const other of sectorLoops(sector).flatMap(loopEdges)) {
        length += overlapLength(
          corner,
          next,
          map.vertices[other.from],
          map.vertices[other.to],
        );
      }
    }
    if (length > (best?.length ?? 0)) best = { sector, length };
  }
  return best?.sector;
}

function roomAround(map: GameMap, corners: Point[]) {
  const [first, ...rest] = corners.map((corner) => sectorAt(map, corner));
  return first && rest.every((sector) => sector === first) ? first : undefined;
}

function overlapLength(a: Point, b: Point, c: Point, d: Point) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return 0;
  const offset = (point: Point) =>
    Math.abs(dx * (point.y - a.y) - dy * (point.x - a.x)) / length;
  if (offset(c) > 0.5 || offset(d) > 0.5) return 0;
  const along = (point: Point) =>
    (dx * (point.x - a.x) + dy * (point.y - a.y)) / length;
  const [start, end] = [along(c), along(d)].toSorted((p, q) => p - q);
  return Math.max(0, Math.min(length, end) - Math.max(0, start));
}

export function roomCenter(map: GameMap, sector: Sector): Point {
  const point = roomPoint(map, sector);
  const snapped = snapPoint(point);
  return sectorAt(map, snapped)?.id === sector.id ? snapped : point;
}

// A new corner on a wall splits it in every outline along it, and both halves
// keep the wall's settings and textures. It lands on the grid where the point
// falls on the wall, which can bend a slanted wall slightly, or with `exact`
// at the point itself, so the wall meets a corner another wall already has.
export function splitWall(
  map: GameMap,
  wall: string,
  point: Point,
  grid = gridSize,
  exact = false,
): { map: GameMap; id: string } | null {
  const [from, to] = wall.split("|");
  const a = map.vertices[from];
  const b = map.vertices[to];
  if (!a || !b) return null;
  if (map.switches.some((item) => wallKey(item.from, item.to) === wall)) {
    return null;
  }
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  if (length === 0) return null;
  const along = Math.max(
    0,
    Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length),
  );
  const at = exact
    ? { x: Math.round(point.x), y: Math.round(point.y) }
    : snapPoint({ x: a.x + dx * along, y: a.y + dy * along }, grid);
  if ((at.x === a.x && at.y === a.y) || (at.x === b.x && at.y === b.y)) {
    return null;
  }
  const vertices = { ...map.vertices };
  const id = findVertexAt(map, at) ?? nextId("v", Object.keys(vertices));
  vertices[id] = at;
  const rooms = new Set(wallRooms(map, wall));
  const split = (chain: string[], closed: boolean) =>
    chain.flatMap((vertex, index) => {
      if (!closed && index === chain.length - 1) return [vertex];
      const next = chain[(index + 1) % chain.length];
      return (vertex === from && next === to) ||
        (vertex === to && next === from)
        ? [vertex, id]
        : [vertex];
    });
  const halves = [wallKey(from, id), wallKey(id, to)];
  const line = map.lines?.[wall];
  // A texture runs on along a room's second half from where its first half
  // ends, so the picture stays whole across the new corner.
  const firstLength = (start: string) =>
    Math.round(
      Math.hypot(at.x - map.vertices[start].x, at.y - map.vertices[start].y),
    );
  // The room around a nested room has no edge of its own on their shared
  // wall, and reads it from the other end.
  const owners = line?.sides ? (wallOwners(map).get(wall) ?? []) : [];
  const startFor = (sectorId: string) => {
    const sector = owners.find((item) => item.id === sectorId);
    const own = sector && wallStart(map, sector, wall);
    if (own) return own;
    const other = owners.find((item) => item.id !== sectorId);
    const theirs = other && wallStart(map, other, wall);
    return theirs ? (theirs === from ? to : from) : from;
  };
  const sidesFor = (half: number) =>
    line?.sides &&
    Object.fromEntries(
      Object.entries(line.sides).map(([sectorId, side]) => {
        const start = startFor(sectorId);
        const first = start === from ? 0 : 1;
        return [
          sectorId,
          half === first
            ? side
            : { ...side, offsetX: (side.offsetX ?? 0) + firstLength(start) },
        ];
      }),
    );
  const halfLine = (half: number) =>
    line && withoutUnset({ ...line, sides: sidesFor(half) });
  return {
    id,
    map: {
      ...map,
      vertices,
      sectors: map.sectors.map((sector) => {
        if (!rooms.has(sector)) return sector;
        const painted = sector.wallOverrides?.[wall];
        return {
          ...sector,
          vertices: split(sector.vertices, true),
          ...(sector.holes
            ? { holes: sector.holes.map((hole) => split(hole, true)) }
            : {}),
          ...(sector.details
            ? { details: sector.details.map((chain) => split(chain, false)) }
            : {}),
          ...(painted
            ? {
                wallOverrides: withoutUnset({
                  ...sector.wallOverrides,
                  [wall]: undefined,
                  [halves[0]]: painted,
                  [halves[1]]: painted,
                }),
              }
            : {}),
        };
      }),
      lines: line
        ? replaceLine(map.lines ?? {}, wall, [
            [halves[0], halfLine(0)],
            [halves[1], halfLine(1)],
          ])
        : map.lines,
    },
  };
}

// Joins each of these corners to a corner it sits on. The corners that stay
// put are filed by their spot once, so a big selection costs a lookup a corner
// and not a pass over the map.
export function mergeCorners(map: GameMap, ids: string[]): GameMap {
  const moved = new Set(ids);
  const spots = new Map<string, string[]>();
  for (const [id, point] of Object.entries(map.vertices)) {
    if (moved.has(id)) continue;
    const spot = `${point.x},${point.y}`;
    const held = spots.get(spot);
    if (held) held.push(id);
    else spots.set(spot, [id]);
  }
  let next = map;
  for (const id of ids) {
    const point = next.vertices[id];
    if (!point) continue;
    const target = spots
      .get(`${point.x},${point.y}`)
      ?.find((other) => next.vertices[other]);
    if (target && getCanJoin(next, id, target)) {
      next = replaceCorner(next, id, target);
    }
  }
  return next;
}

// Takes a room out of the one around it and leaves its shape as solid wall.
export function makePillar(map: GameMap, id: string): GameMap | null {
  const sector = map.sectors.find((item) => item.id === id);
  const container = sector && containerOf(map, sector);
  if (!sector || !container || sector.door) return null;
  if (sector.holes?.length || sector.details?.length) return null;
  const sectors = map.sectors
    .filter((item) => item.id !== id)
    .map((item) =>
      item.id === container.id
        ? withHoles(item, [...(item.holes ?? []), sector.vertices])
        : item,
    );
  return pruneUnused(
    pruneLines(
      {
        ...map,
        sectors,
        switches: map.switches
          .filter((item) => item.sector !== id)
          .map((item) => (item.door === id ? { ...item, door: null } : item)),
      },
      id,
    ),
  );
}

// Turns a pillar back into a room that matches the one around it.
export function fillHole(
  map: GameMap,
  id: string,
  index: number,
): { map: GameMap; id: string } | null {
  const sector = map.sectors.find((item) => item.id === id);
  const hole = sector?.holes?.[index];
  if (!sector || !hole) return null;
  const roomId = nextId(
    "sector-",
    map.sectors.map((item) => item.id),
  );
  return {
    id: roomId,
    map: {
      ...map,
      sectors: [
        ...map.sectors.map((item) =>
          item.id === id
            ? withHoles(
                item,
                defined(sector.holes).filter((_, at) => at !== index),
              )
            : item,
        ),
        {
          id: roomId,
          vertices: hole,
          ...roomDefaults(nextSectorNumber(map.sectors, "Room")),
          floor: sector.floor,
          ceiling: sector.ceiling,
          light: sector.light,
          floorTexture: sector.floorTexture,
          ceilingTexture: sector.ceilingTexture,
          wallTexture: sector.wallTexture,
        },
      ],
    },
  };
}

// A line drawn inside a room, with the room on both of its sides, for a
// middle texture or a walk-over action. Every stretch of it must cross that
// room's floor.
export function addDetail(
  map: GameMap,
  points: Point[],
  grid = gridSize,
): { map: GameMap; id: string } | null {
  const chain = points
    .map((point) => snapPoint(point, grid))
    .filter(
      (point, index, list) =>
        index === 0 ||
        point.x !== list[index - 1].x ||
        point.y !== list[index - 1].y,
    );
  if (chain.length < 2) return null;
  const owner = sectorAt(map, middle(chain[0], chain[1]));
  if (!owner || owner.door) return null;
  const strays = chain
    .slice(1)
    .some(
      (point, index) => sectorAt(map, middle(chain[index], point)) !== owner,
    );
  if (strays) return null;
  const vertices = { ...map.vertices };
  const corners = chain.map((point) => {
    const existing = findVertexAt({ ...map, vertices }, point);
    if (existing) return existing;
    const id = nextId("v", Object.keys(vertices));
    vertices[id] = point;
    return id;
  });
  const walls = wallOwners(map);
  if (
    corners.slice(1).some((to, index) => walls.has(wallKey(corners[index], to)))
  ) {
    return null;
  }
  return {
    id: owner.id,
    map: {
      ...map,
      vertices,
      sectors: map.sectors.map((sector) =>
        sector.id === owner.id
          ? { ...sector, details: [...(sector.details ?? []), corners] }
          : sector,
      ),
    },
  };
}

// Takes one line out of a chain and keeps what is left on either side of it.
export function removeDetailLine(
  map: GameMap,
  id: string,
  wall: string,
): GameMap {
  return pruneUnused({
    ...map,
    sectors: map.sectors.map((sector) => {
      if (sector.id !== id || !sector.details) return sector;
      const details = sector.details.flatMap((chain) => {
        const at = chain.findIndex(
          (vertex, index) =>
            index > 0 && wallKey(chain[index - 1], vertex) === wall,
        );
        if (at < 0) return [chain];
        return [chain.slice(0, at), chain.slice(at)].filter(
          (part) => part.length >= 2,
        );
      });
      return withDetails(sector, details);
    }),
  });
}

// The engine works a switch or a teleporter on a line from its front, the
// right-hand side of the direction it was drawn in. The rest of its chain
// keeps facing the way it was.
export function flipDetailLine(
  map: GameMap,
  id: string,
  wall: string,
): GameMap {
  return {
    ...map,
    sectors: map.sectors.map((sector) =>
      sector.id === id && sector.details
        ? {
            ...sector,
            details: sector.details.flatMap((chain) => {
              const at = chain.findIndex(
                (vertex, index) =>
                  index > 0 && wallKey(chain[index - 1], vertex) === wall,
              );
              if (at < 0) return [chain];
              return [
                chain.slice(0, at),
                [chain[at], chain[at - 1]],
                chain.slice(at),
              ].filter((part) => part.length >= 2);
            }),
          }
        : sector,
    ),
  };
}

export function removeHole(map: GameMap, id: string, index: number): GameMap {
  return pruneUnused({
    ...map,
    sectors: map.sectors.map((sector) =>
      sector.id === id && sector.holes
        ? withHoles(
            sector,
            sector.holes.filter((_, at) => at !== index),
          )
        : sector,
    ),
  });
}

// Corners no outline uses any more go, and so do the switches and settings
// on the walls that went with them.
export function pruneUnused(map: GameMap): GameMap {
  const used = new Set(map.sectors.flatMap(sectorVertices));
  const pruned = {
    ...map,
    vertices: Object.fromEntries(
      Object.entries(map.vertices).filter(([vertex]) => used.has(vertex)),
    ),
  };
  const owners = wallOwners(pruned);
  return pruneLines({
    ...pruned,
    switches: map.switches.filter((item) =>
      owners.has(wallKey(item.from, item.to)),
    ),
  });
}

let idSuffix = "";
let isCounted = false;

// Ids made from now on end with these letters. Each browser editing an
// online map has its own, so two of them adding at once never pick one id.
// Counted ids also never come back after a delete, which an online map that
// keeps its linedefs and sectors needs, since others' undo goes by id.
export function setIdSuffix(suffix: string, { isCounting = false } = {}) {
  idSuffix = suffix;
  isCounted = isCounting;
}

// An id for a new linedef, sidedef, sector, vertex or thing. Offline it is
// the one the caller makes.
export function graphId(prefix: string, taken: object, local: () => string) {
  return isCounted && idSuffix
    ? countedIds(prefix, Object.keys(taken), 1)[0]
    : local();
}

export function nextId(prefix: string, used: Iterable<string>) {
  return nextIds(prefix, used, 1)[0];
}

// The same id for a caller that already knows the highest number in use.
export function idAfter(
  prefix: string,
  highest: number,
  isTaken: (id: string) => boolean,
) {
  if (!isCounted || !idSuffix) return `${prefix}${highest + 1}${idSuffix}`;
  return freshId(prefix, isTaken);
}

export function nextIds(prefix: string, used: Iterable<string>, count: number) {
  if (isCounted && idSuffix) return countedIds(prefix, used, count);
  let highest = 0;
  for (const id of used) {
    if (!id.startsWith(prefix)) continue;
    const number = /^(\d+)[a-z]*$/.exec(id.slice(prefix.length))?.[1];
    if (number) highest = Math.max(highest, Number(number));
  }
  return Array.from(
    { length: count },
    (_, index) => `${prefix}${highest + 1 + index}${idSuffix}`,
  );
}

function countedIds(prefix: string, used: Iterable<string>, count: number) {
  const taken = new Set(used);
  return Array.from({ length: count }, () =>
    freshId(prefix, (id) => taken.has(id)),
  );
}

let counted = 0;

function freshId(prefix: string, isTaken: (id: string) => boolean) {
  let id: string;
  do {
    counted += 1;
    id = `${prefix}${counted}${idSuffix}`;
  } while (isTaken(id));
  return id;
}

function looksOf(sector: Sector) {
  return {
    floor: sector.floor,
    ceiling: sector.ceiling,
    light: sector.light,
    floorTexture: sector.floorTexture,
    ceilingTexture: sector.ceilingTexture,
    wallTexture: sector.wallTexture,
  };
}

// The same as spreading the lines with the wall unset and the halves set,
// then dropping what's unset, in one pass over a big map's lines.
function replaceLine(
  lines: Record<string, LineSettings | undefined>,
  wall: string,
  halves: [string, LineSettings | undefined][],
) {
  const next: Record<string, LineSettings> = {};
  const given = new Map(halves);
  for (const key of Object.keys(lines)) {
    const value = given.has(key)
      ? given.get(key)
      : key === wall
        ? undefined
        : lines[key];
    if (value !== undefined) next[key] = value;
  }
  for (const [key, value] of halves) {
    if (!(key in lines) && value !== undefined) next[key] = value;
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

function withoutUnset<T extends object>(value: T) {
  const entries = Object.entries(value).filter(
    ([, item]) => item !== undefined,
  );
  return entries.length > 0
    ? (Object.fromEntries(entries) as Defined<T>)
    : undefined;
}

function pruneLines(map: GameMap, removed?: string): GameMap {
  const owners = wallOwners(map);
  const lines: Record<string, LineSettings | undefined> = {};
  for (const [wall, line] of Object.entries(map.lines ?? {})) {
    if (!owners.has(wall)) continue;
    const sides = {
      ...line.sides,
      ...(removed ? { [removed]: undefined } : {}),
    };
    lines[wall] = withoutUnset({
      ...line,
      sides: withoutUnset(sides),
      front: line.front === removed ? undefined : line.front,
    });
  }
  return { ...map, lines: withoutUnset(lines) };
}

function middle(a: Point, b: Point) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

// Two corners of one outline can only join when they sit side by side, or
// the outline would run through a corner twice.
function getCanJoin(map: GameMap, from: string, to: string) {
  return map.sectors.every((sector) =>
    [
      ...sectorLoops(sector).map((loop) => ({ loop, closed: true })),
      ...(sector.details ?? []).map((loop) => ({ loop, closed: false })),
    ].every(({ loop, closed }) => {
      const a = loop.indexOf(from);
      const b = loop.indexOf(to);
      if (a < 0 || b < 0) return true;
      const apart = Math.abs(a - b);
      return apart === 1 || (closed && apart === loop.length - 1);
    }),
  );
}

// Every use of one corner moves to another, so walls join up and a wall that
// ran between the two goes away.
function replaceCorner(map: GameMap, from: string, to: string): GameMap {
  const rename = (id: string) => (id === from ? to : id);
  const holds = (key: string) => key.split("|").includes(from);
  const rekey = <T>(record: Record<string, T> | undefined) => {
    if (!record) return undefined;
    const out: Record<string, T> = {};
    const entries = Object.entries(record).toSorted(
      ([a], [b]) => Number(holds(a)) - Number(holds(b)),
    );
    for (const [key, value] of entries) {
      const [first, second] = key.split("|").map(rename);
      const renamed = wallKey(first, second);
      if (first !== second && !(renamed in out)) out[renamed] = value;
    }
    return withoutUnset(out);
  };
  const vertices = { ...map.vertices };
  delete vertices[from];
  return pruneUnused({
    ...map,
    vertices,
    sectors: map.sectors.map((sector) => {
      const next: Sector = {
        ...sector,
        vertices: closedChain(sector.vertices.map(rename)),
      };
      if (sector.holes) {
        next.holes = sector.holes.map((hole) => closedChain(hole.map(rename)));
      }
      if (sector.details) {
        const details = sector.details
          .map((chain) => openChain(chain.map(rename)))
          .filter((chain) => chain.length >= 2);
        if (details.length > 0) next.details = details;
        else delete next.details;
      }
      const overrides = rekey(sector.wallOverrides);
      if (overrides) next.wallOverrides = overrides;
      else delete next.wallOverrides;
      return next;
    }),
    lines: rekey(map.lines),
    switches: map.switches
      .map((item) => ({
        ...item,
        from: rename(item.from),
        to: rename(item.to),
      }))
      .filter((item) => item.from !== item.to),
  });
}

function closedChain(chain: string[]) {
  return chain.filter((id, index) => id !== chain[(index + 1) % chain.length]);
}

function openChain(chain: string[]) {
  return chain.filter((id, index) => index === 0 || id !== chain[index - 1]);
}

function withHoles(sector: Sector, holes: string[][]): Sector {
  const next: Sector = { ...sector, holes };
  if (holes.length === 0) delete next.holes;
  return next;
}

function withDetails(sector: Sector, details: string[][]): Sector {
  const next: Sector = { ...sector, details };
  if (details.length === 0) delete next.details;
  return next;
}
