import { defined } from "@/lib/defined";

import type {
  GameMap,
  LineActionKind,
  LineSettings,
  LineSide,
  Sector,
} from "./types";

import { addExitSwitch, landTeleport } from "./edit";
import { wallKey, wallOwners, wallPartTexture } from "./geometry";
import {
  describeLine,
  fitLineAction,
  getIsTeleport,
  lineUsesTag,
  newLineAction,
  triggersFor,
  usedFromFront,
} from "./lines";
import { surfaceKey, type WallPart } from "./surfaces";

const skyFlat = "F_SKY1";

export type LineFlag =
  | "blocksAll"
  | "blocksEnemies"
  | "blocksPlayers"
  | "blocksWalkers"
  | "soundBlock"
  | "upperFixed"
  | "lowerFixed"
  | "hidden"
  | "secret"
  | "mapped"
  | "passUse";

export type WallPaintPart = "wall" | "upper" | "lower" | "middle";

export interface WallSlot {
  key: string;
  sector: string;
  wall: string;
  part: WallPart;
  texture: string;
  twoSided: boolean;
  seeThrough: boolean;
}

export interface WallPartLook {
  texture: string | null;
  textures: string[];
  count: number;
}

export interface WallsLook {
  // Null where the walls differ, or where none shows a wall texture.
  texture: string | null;
  textures: string[];
  surfaceCount: number;
  parts: Record<WallPaintPart, WallPartLook>;
  showing: boolean;
  offsetX: number | null;
  offsetY: number | null;
  // An action kind, "none", "raw" for a special set by number, or null where
  // the walls differ.
  action: LineActionKind | "none" | "raw" | null;
  // The tag the walls' actions share, or null where they differ or none use
  // one.
  tag: number | null;
  tagged: boolean;
  // The two rooms every wall lies between, where all of them act only from
  // their front and none borders a door.
  sides: [Sector, Sector] | null;
  // The room the walls act from, or null where they differ.
  front: string | null;
  twoSided: boolean;
  flags: Record<LineFlag, boolean>;
}

const lineFlags: LineFlag[] = [
  "blocksAll",
  "blocksEnemies",
  "blocksPlayers",
  "blocksWalkers",
  "soundBlock",
  "upperFixed",
  "lowerFixed",
  "hidden",
  "secret",
  "mapped",
  "passUse",
];

const switchCache = new WeakMap<GameMap, Set<string>>();

export function switchWalls(map: GameMap): Set<string> {
  const cached = switchCache.get(map);
  if (cached) return cached;
  const set = new Set(map.switches.map((item) => wallKey(item.from, item.to)));
  switchCache.set(map, set);
  return set;
}

// Every paintable texture slot a wall shows, including see-through middles.
export function wallSlots(
  map: GameMap,
  wall: string,
  owners = wallOwners(map),
  switches = switchWalls(map),
): WallSlot[] {
  const list = owners.get(wall);
  if (!list || list.length === 0 || switches.has(wall)) return [];
  const rooms = list.length === 1 ? list : [...new Set(list)];
  if (list.length > 1 && rooms.length === 1) {
    const [room] = rooms;
    const middle = map.lines?.[wall]?.sides?.[room.id]?.middle;
    return middle
      ? [
          {
            key: surfaceKey({
              kind: "wall",
              sector: room.id,
              wall,
              part: "middle",
            }),
            sector: room.id,
            wall,
            part: "middle",
            texture: middle,
            twoSided: true,
            seeThrough: true,
          },
        ]
      : [];
  }
  const slots: WallSlot[] = [];
  for (const room of rooms) {
    if (room.door) continue;
    const beyond = rooms.find((item) => item !== room) ?? null;
    if (!beyond) {
      slots.push({
        key: surfaceKey({
          kind: "wall",
          sector: room.id,
          wall,
          part: "middle",
        }),
        sector: room.id,
        wall,
        part: "middle",
        texture: wallPartTexture(map, room, wall, "middle"),
        twoSided: false,
        seeThrough: false,
      });
      continue;
    }
    const skies =
      beyond.ceilingTexture === skyFlat && room.ceilingTexture === skyFlat;
    if (!beyond.door && beyond.ceiling < room.ceiling && !skies) {
      slots.push({
        key: surfaceKey({
          kind: "wall",
          sector: room.id,
          wall,
          part: "upper",
        }),
        sector: room.id,
        wall,
        part: "upper",
        texture: wallPartTexture(map, room, wall, "upper"),
        twoSided: true,
        seeThrough: false,
      });
    }
    if (beyond.floor > room.floor) {
      slots.push({
        key: surfaceKey({
          kind: "wall",
          sector: room.id,
          wall,
          part: "lower",
        }),
        sector: room.id,
        wall,
        part: "lower",
        texture: wallPartTexture(map, room, wall, "lower"),
        twoSided: true,
        seeThrough: false,
      });
    }
    const middle = beyond.door
      ? undefined
      : map.lines?.[wall]?.sides?.[room.id]?.middle;
    if (middle) {
      slots.push({
        key: surfaceKey({
          kind: "wall",
          sector: room.id,
          wall,
          part: "middle",
        }),
        sector: room.id,
        wall,
        part: "middle",
        texture: middle,
        twoSided: true,
        seeThrough: true,
      });
    }
  }
  return slots;
}

// The parts of every side of a wall that show a room's wall texture: the
// middle of a wall with nothing behind it, and the upper and lower parts of
// one between two rooms where the heights leave them showing. A door's or a
// switch's own face isn't one.
export function wallSurfaces(map: GameMap, wall: string): string[] {
  return wallSlots(map, wall)
    .filter((slot) => !slot.seeThrough)
    .map((slot) => slot.key);
}

export function describeWalls(
  map: GameMap,
  walls: string[],
  options?: { only?: readonly string[] },
): WallsLook {
  const owners = wallOwners(map);
  const switches = switchWalls(map);
  const allowed = options?.only ? new Set(options.only) : null;
  const allSlots = walls.flatMap((wall) =>
    wallSlots(map, wall, owners, switches),
  );
  const scoped = allowed
    ? allSlots.filter((slot) => allowed.has(slot.key))
    : allSlots;
  const shown = allowed ? scoped : scoped.filter((slot) => !slot.seeThrough);
  const parts: Record<WallPaintPart, WallPartLook> = {
    wall: summarizeSlots(scoped.filter((slot) => !slot.twoSided)),
    upper: summarizeSlots(
      scoped.filter((slot) => slot.twoSided && slot.part === "upper"),
    ),
    lower: summarizeSlots(
      scoped.filter((slot) => slot.twoSided && slot.part === "lower"),
    ),
    middle: summarizeSlots(scoped.filter((slot) => slot.seeThrough)),
  };
  const textures = [...new Set(shown.map((slot) => slot.texture))];
  const sides = walls.flatMap((wall) =>
    [...new Set(owners.get(wall) ?? [])].map(
      (room) => map.lines?.[wall]?.sides?.[room.id] ?? {},
    ),
  );
  const lines = walls.map((wall) => map.lines?.[wall] ?? {});
  const tags = lines.flatMap((line) =>
    line.action && lineUsesTag(line.action) ? [line.action.tag] : [],
  );
  return {
    texture: agreed(shown.map((slot) => slot.texture)),
    textures,
    surfaceCount: shown.length,
    parts,
    showing: shown.length > 0 || parts.middle.count > 0,
    offsetX: agreed(sides.map((side) => side.offsetX ?? 0)),
    offsetY: agreed(sides.map((side) => side.offsetY ?? 0)),
    action: agreed(
      lines.map(
        (line) => line.action?.kind ?? (line.raw ? ("raw" as const) : "none"),
      ),
    ),
    tag: agreed(tags),
    tagged: tags.length > 0,
    ...sharedSides(map, walls),
    twoSided: walls.some((wall) => (owners.get(wall)?.length ?? 0) > 1),
    flags: Object.fromEntries(
      lineFlags.map((flag) => [
        flag,
        lines.length > 0 && lines.every((line) => Boolean(line[flag])),
      ]),
    ) as Record<LineFlag, boolean>,
  };
}

export function paintWallSlots(
  map: GameMap,
  slots: readonly Pick<WallSlot, "sector" | "wall" | "part" | "twoSided">[],
  texture: string,
): GameMap {
  if (slots.length === 0) return map;
  const overrides = new Map<string, Map<string, string>>();
  const sidePatches = new Map<string, Map<string, Partial<LineSide>>>();
  for (const slot of slots) {
    if (slot.twoSided) {
      let wallSides = sidePatches.get(slot.wall);
      if (!wallSides) {
        wallSides = new Map();
        sidePatches.set(slot.wall, wallSides);
      }
      wallSides.set(slot.sector, {
        ...wallSides.get(slot.sector),
        [slot.part]: texture,
      });
    } else {
      let roomOverrides = overrides.get(slot.sector);
      if (!roomOverrides) {
        roomOverrides = new Map();
        overrides.set(slot.sector, roomOverrides);
      }
      roomOverrides.set(slot.wall, texture);
    }
  }

  let sectorsChanged = false;
  const sectors =
    overrides.size > 0
      ? map.sectors.map((sector) => {
          const patch = overrides.get(sector.id);
          if (!patch) return sector;
          const nextOverrides = { ...sector.wallOverrides };
          let changed = false;
          for (const [wall, value] of patch) {
            const current = nextOverrides[wall] ?? sector.wallTexture;
            if (current === value) continue;
            changed = true;
            if (value === sector.wallTexture) delete nextOverrides[wall];
            else nextOverrides[wall] = value;
          }
          if (!changed) return sector;
          sectorsChanged = true;
          if (Object.keys(nextOverrides).length > 0) {
            return { ...sector, wallOverrides: nextOverrides };
          }
          const cleaned = { ...sector };
          delete cleaned.wallOverrides;
          return cleaned;
        })
      : map.sectors;

  let linesChanged = false;
  let lines = map.lines;
  if (sidePatches.size > 0) {
    const nextLines: Record<string, LineSettings> = { ...map.lines };
    for (const [wall, wallSides] of sidePatches) {
      const existing = nextLines[wall];
      const nextSides: Record<string, LineSide> = { ...existing?.sides };
      let wallChanged = false;
      for (const [sectorId, patch] of wallSides) {
        const merged: LineSide = { ...nextSides[sectorId] };
        let sideChanged = false;
        for (const [part, value] of Object.entries(patch) as [
          WallPart,
          string,
        ][]) {
          if (merged[part] !== value) {
            merged[part] = value;
            sideChanged = true;
          }
        }
        if (sideChanged) {
          nextSides[sectorId] = merged;
          wallChanged = true;
        }
      }
      if (wallChanged) {
        nextLines[wall] = { ...existing, sides: nextSides };
        linesChanged = true;
      }
    }
    if (linesChanged) lines = nextLines;
  }

  if (!sectorsChanged && !linesChanged) return map;
  return {
    ...map,
    ...(sectorsChanged ? { sectors } : {}),
    ...(linesChanged ? { lines } : {}),
  };
}

export function paintWalls(
  map: GameMap,
  walls: string[],
  texture: string,
  options?: { part?: WallPaintPart; only?: readonly string[] },
): GameMap {
  const owners = wallOwners(map);
  const switches = switchWalls(map);
  const allowed = options?.only ? new Set(options.only) : null;
  const slots = walls.flatMap((wall) =>
    wallSlots(map, wall, owners, switches).filter((slot) => {
      if (allowed) return allowed.has(slot.key);
      if (options?.part === "wall") return !slot.twoSided;
      if (options?.part === "upper") {
        return slot.twoSided && slot.part === "upper";
      }
      if (options?.part === "lower") {
        return slot.twoSided && slot.part === "lower";
      }
      if (options?.part === "middle") return slot.seeThrough;
      return !slot.seeThrough;
    }),
  );
  return paintWallSlots(map, slots, texture);
}

// Changes every side of each wall, whichever room it faces.
export function updateWallSides(
  map: GameMap,
  walls: string[],
  patch: (side: LineSide) => LineSide,
): GameMap {
  if (walls.length === 0) return map;
  const owners = wallOwners(map);
  const nextLines: Record<string, LineSettings> = { ...map.lines };
  let changed = false;
  for (const wall of walls) {
    const rooms = [...new Set(owners.get(wall) ?? [])];
    if (rooms.length === 0) continue;
    const existing = nextLines[wall];
    const nextSides: Record<string, LineSide> = { ...existing?.sides };
    for (const room of rooms) {
      const current = nextSides[room.id] ?? {};
      const side = cleanObject({ ...current, ...patch(current) });
      if (side) nextSides[room.id] = side;
      else delete nextSides[room.id];
    }
    const cleanedSides = cleanObject(nextSides);
    const cleanedLine = cleanObject({ ...existing, sides: cleanedSides });
    if (cleanedLine) nextLines[wall] = cleanedLine;
    else delete nextLines[wall];
    changed = true;
  }
  if (!changed) return map;
  return { ...map, lines: cleanObject(nextLines) };
}

export function updateWalls(
  map: GameMap,
  walls: string[],
  patch: Partial<Omit<LineSettings, "sides">>,
): GameMap {
  if (walls.length === 0) return map;
  const nextLines: Record<string, LineSettings> = { ...map.lines };
  for (const wall of walls) {
    const cleaned = cleanObject({ ...nextLines[wall], ...patch });
    if (cleaned) nextLines[wall] = cleaned;
    else delete nextLines[wall];
  }
  return { ...map, lines: cleanObject(nextLines) };
}

// Gives each wall the action, where it can take it, or takes every wall's
// action away.
export function setWallsAction(
  map: GameMap,
  walls: string[],
  kind: LineActionKind | null,
): GameMap {
  if (walls.length === 0) return map;
  const owners = wallOwners(map);
  const nextLines: Record<string, LineSettings> = { ...map.lines };
  const newTeleports: string[] = [];
  let changed = false;
  for (const wall of walls) {
    if (!kind) {
      const existing = nextLines[wall];
      if (!existing?.action && !existing?.raw) continue;
      const cleaned = cleanObject({
        ...existing,
        action: undefined,
        raw: undefined,
      });
      if (cleaned) nextLines[wall] = cleaned;
      else delete nextLines[wall];
      changed = true;
      continue;
    }
    const owner = owners.get(wall)?.[0];
    if (!owner) continue;
    const line = describeLine(map, wall, owner.id);
    if (line.wiredSwitch || triggersFor(kind, line).length === 0) continue;
    // A wall that already acts keeps its trigger, key, repeat and tag where
    // the new action allows them.
    const current = nextLines[wall]?.action;
    const action = current
      ? fitLineAction(
          { ...current, kind },
          line,
          kind === current.kind ? current.trigger : undefined,
        )
      : newLineAction(line, kind);
    const cleaned = cleanObject({
      ...nextLines[wall],
      action,
      scrolls: undefined,
      shut: undefined,
      raw: undefined,
    });
    if (cleaned) nextLines[wall] = cleaned;
    else delete nextLines[wall];
    changed = true;
    if (!getIsTeleport(current?.kind) && getIsTeleport(kind)) {
      newTeleports.push(wall);
    }
  }
  if (!changed) return map;
  const next: GameMap = { ...map, lines: cleanObject(nextLines) };
  if (kind === "exit") {
    return walls.reduce(
      (exits, wall) => addExitSwitch(exits, wall)?.map ?? exits,
      next,
    );
  }
  return newTeleports.reduce(
    (landed, wall) => landTeleport(landed, wall),
    next,
  );
}

export function setWallsTag(map: GameMap, walls: string[], tag: number) {
  if (walls.length === 0) return map;
  const nextLines: Record<string, LineSettings> = { ...map.lines };
  let changed = false;
  for (const wall of walls) {
    const existing = nextLines[wall];
    const action = existing?.action;
    if (!action || !lineUsesTag(action)) continue;
    nextLines[wall] = { ...existing, action: { ...action, tag } };
    changed = true;
  }
  return changed ? { ...map, lines: nextLines } : map;
}

function summarizeSlots(slots: WallSlot[]): WallPartLook {
  const textures = slots.map((slot) => slot.texture);
  return {
    texture: agreed(textures),
    textures: [...new Set(textures)],
    count: slots.length,
  };
}

function cleanObject<T extends object>(value: T): T | undefined {
  const entries = Object.entries(value).filter(
    ([, item]) => item !== undefined,
  );
  return entries.length > 0 ? (Object.fromEntries(entries) as T) : undefined;
}

function sharedSides(map: GameMap, walls: string[]) {
  const described = walls.map((wall) => {
    const line = describeLine(map, wall, "");
    const { action } = line.settings;
    return action &&
      usedFromFront(action) &&
      line.back &&
      line.back !== line.front &&
      !line.front.door &&
      !line.back.door
      ? { front: line.front, back: line.back }
      : null;
  });
  const first = described[0];
  const shared =
    first &&
    described.every(
      (line) =>
        line &&
        [line.front, line.back].includes(first.front) &&
        [line.front, line.back].includes(first.back),
    );
  return shared
    ? {
        sides: [first.front, first.back] as [Sector, Sector],
        front: agreed(described.map((line) => defined(line).front.id)),
      }
    : { sides: null, front: null };
}

function agreed<T>(values: T[]) {
  return values.length > 0 && values.every((value) => value === values[0])
    ? values[0]
    : null;
}
