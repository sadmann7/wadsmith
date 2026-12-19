import type { StoredLump } from "@/lib/graph/types";

import {
  getIsKeptLumpName,
  getIsMapPart,
  umapinfoValue,
} from "@/lib/graph/lump-data";
import { graphMap } from "@/lib/graph/rooms-view";
import { parseGraph } from "@/lib/graph/storage";

import type {
  Complevel,
  DoorSettings,
  GameMap,
  KeyColor,
  LiftSettings,
  LiftTrigger,
  LineAction,
  LineSettings,
  LineSide,
  LineTrigger,
  MapNote,
  MapSwitch,
  Point,
  RawSpecial,
  Sector,
  SectorEffect,
  Thing,
  ThingKind,
  ThingSkill,
} from "./types";

import { sectorEffects, thingKinds } from "./catalog";
import { complevels } from "./complevel";
import { MapFileError } from "./file-error";
import {
  getIsLineActionKind,
  keyColors,
  lineSpecial,
  lineTriggers,
} from "./lines";

export { MapFileError };

const fileFormat = "wadsmith-map";
const roomsVersion = 1;
// Version 2 adds the map's model. A map that keeps its linedefs and sectors
// is saved only as version 2, so older readers refuse it instead of keeping
// just its rooms.
const graphVersion = 2;
type MapModel = "rooms" | "graph";
const storageKey = "wadsmith:map";
const backupKey = "wadsmith:map:unreadable";

const maxNameLength = 80;

export const wordLimit = 32767;

const maxItems = 20000;
export const maxFileBytes = 64 * 1024 * 1024;

// Why a map is too big to keep, or null when it fits. Saved maps past these
// counts can't be read back.
export function storageProblem(map: GameMap) {
  const over = itemCounts(map).find(([, count]) => count > maxItems);
  return over ? tooMany(over[0], over[1]) : null;
}

// Why an edit can't land, or null when it can. Past what a map can keep, an
// edit has to remove some before anything else, or it would be lost on reload.
export function unsavedEdit(before: GameMap, after: GameMap) {
  if (before === after) return null;
  const was = new Map(itemCounts(before));
  const now = itemCounts(after);
  const grown = now.find(
    ([items, count]) => count > maxItems && count > (was.get(items) ?? 0),
  );
  if (grown) {
    return `That would make the map too big to save, so nothing changed. ${tooMany(grown[0], grown[1], "would have")}`;
  }
  const left = new Map(now);
  const isRemoving = [...was].some(
    ([items, count]) => count > maxItems && (left.get(items) ?? 0) < count,
  );
  const stuck = now.find(([, count]) => count > maxItems);
  if (!stuck || isRemoving) return null;
  return `The map is too big to save, so nothing changed. ${tooMany(stuck[0], stuck[1])} Remove some first.`;
}

// A map that keeps its graph is stored without the rooms shown for it, which
// are read from the graph again. A reader from before graphs then refuses it
// instead of keeping only the rooms.
export function storedMap(map: GameMap): GameMap {
  if (!map.graph) return map;
  const { name, complevel, notes, graph } = map;
  return {
    ...(name !== undefined ? { name } : {}),
    ...(complevel ? { complevel } : {}),
    ...(notes ? { notes } : {}),
    graph,
  } as GameMap;
}

export function parseMap(value: unknown): GameMap {
  const map = record(value, "The map");
  if (map.graph !== undefined) return parseGraphMap(map);
  return parseRooms(map);
}

export function serializeMap(map: GameMap) {
  const model: MapModel = map.graph ? "graph" : "rooms";
  return JSON.stringify(
    map.graph
      ? {
          format: fileFormat,
          version: graphVersion,
          model,
          map: storedMap(map),
        }
      : { format: fileFormat, version: roomsVersion, map },
    null,
    2,
  );
}

export function parseMapFile(text: string): GameMap {
  if (text.length > maxFileBytes) fail("The file is too large.");
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    fail("The file isn't valid JSON.");
  }
  const file = record(data, "The file");
  if (file.format !== fileFormat) fail("This isn't a Wadsmith map.");
  if (file.version === roomsVersion) return parseRooms(file.map);
  if (file.version !== graphVersion) {
    fail("This map was saved by a different version.");
  }
  if (file.model === "rooms") return parseRooms(file.map);
  if (file.model !== "graph") fail("This map names an unknown model.");
  const map = parseMap(file.map);
  if (!map.graph) fail("This map is missing its linedefs and sectors.");
  return map;
}

export function loadSavedMap() {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(storageKey);
    return saved ? parseMapFile(saved) : null;
  } catch {
    // The next edit overwrites the main key, so keep what couldn't be read.
    try {
      if (saved) localStorage.setItem(backupKey, saved);
    } catch {
      return null;
    }
    return null;
  }
}

export function watchSavedMap(listener: (map: GameMap) => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== storageKey || !event.newValue) return;
    try {
      listener(parseMapFile(event.newValue));
    } catch {
      return;
    }
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

export function saveMap(map: GameMap) {
  try {
    localStorage.setItem(storageKey, serializeMap(map));
    return true;
  } catch {
    return false;
  }
}

// The rooms shown for a graph are read from it again, so what a file says
// about them never outweighs its linedefs and sectors.
function parseGraphMap(map: Record<string, unknown>): GameMap {
  const { rooms, source, kept, info, ...records } = record(
    map.graph,
    "The map's linedefs and sectors",
  );
  if (rooms !== undefined && record(rooms, "The rooms").graph !== undefined) {
    fail("The rooms kept with the map are not valid.");
  }
  const graph = parseGraph(records);
  delete graph.name;
  delete graph.complevel;
  if (rooms !== undefined) graph.rooms = parseRooms(rooms);
  if (source !== undefined) graph.source = storedLumps(source, getIsMapPart);
  if (kept !== undefined) graph.kept = storedLumps(kept, getIsKeptLumpName);
  if (info !== undefined) graph.info = levelInfo(info);
  const details = parseRooms({
    ...map,
    vertices: {},
    sectors: [],
    things: [],
    switches: [],
    lines: undefined,
  });
  return graphMap(graph, details);
}

function parseRooms(value: unknown): GameMap {
  const map = record(value, "The map");
  const entries = Object.entries(record(map.vertices, "The corners"));
  if (entries.length > maxItems) fail(tooMany("corners", entries.length));
  const vertices = Object.fromEntries(
    entries.map(([vertex, point]) => [
      id(vertex, "A corner"),
      parsePoint(point, "A corner"),
    ]),
  );
  const sectors = list(map.sectors, "The rooms", "rooms").map((sector) =>
    parseSector(sector, vertices),
  );
  const rooms = new Set(sectors.map((sector) => sector.id));
  const things = list(map.things, "The things", "things").map(parseThing);
  const switches = list(map.switches, "The switches", "switches").map((item) =>
    parseSwitch(item, vertices, rooms),
  );
  const lines =
    map.lines === undefined
      ? undefined
      : Object.fromEntries(
          Object.entries(record(map.lines, "The lines")).map(([wall, line]) => [
            wallId(wall, "A line"),
            parseLine(line, rooms),
          ]),
        );
  const notes =
    map.notes === undefined
      ? undefined
      : list(map.notes, "The notes", "notes").map(parseNote);
  uniqueIds(notes ?? [], "Note");
  uniqueIds(sectors, "Room");
  uniqueIds(things, "Thing");
  uniqueIds(switches, "Switch");
  if (
    map.complevel !== undefined &&
    !complevels.includes(map.complevel as Complevel)
  ) {
    fail("The map names an unknown compatibility level.");
  }
  return {
    ...(map.complevel === undefined
      ? {}
      : { complevel: map.complevel as Complevel }),
    ...(typeof map.name === "string"
      ? { name: map.name.slice(0, maxNameLength) }
      : {}),
    vertices,
    sectors,
    things,
    switches,
    ...(lines ? { lines } : {}),
    ...(notes ? { notes } : {}),
  };
}

function itemCounts(map: GameMap): [string, number][] {
  return [
    ["corners", Object.keys(map.vertices ?? {}).length],
    ["rooms", map.sectors?.length ?? 0],
    ["things", map.things?.length ?? 0],
    ["switches", map.switches?.length ?? 0],
    ["notes", map.notes?.length ?? 0],
    ["lines", Object.keys(map.graph?.lines ?? {}).length],
    ["sides", Object.keys(map.graph?.sides ?? {}).length],
    ["sectors", Object.keys(map.graph?.sectors ?? {}).length],
  ];
}

function tooMany(items: string, count: number, has = "has") {
  return `The map ${has} ${count.toLocaleString("en-US")} ${items}, more than the ${maxItems.toLocaleString("en-US")} Wadsmith can keep.`;
}

function fail(message: string): never {
  throw new MapFileError(message);
}

function record(value: unknown, label: string) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail(`${label} is not valid.`);
  }
  return value as Record<string, unknown>;
}

const heightLimit = 32767;

function parseSector(value: unknown, vertices: Record<string, Point>): Sector {
  const sector = record(value, "A room");
  const sectorId = id(sector.id, "A room");
  const label = `Room ${sectorId}`;
  const corners = (value: unknown, least: number) => {
    const ids = list(value, label).map((vertex) => {
      const vertexId = id(vertex, label);
      if (!Object.hasOwn(vertices, vertexId)) {
        fail(`${label} uses a missing corner.`);
      }
      return vertexId;
    });
    if (ids.length < least) fail(`${label} needs at least ${least} corners.`);
    return ids;
  };
  const loop = corners(sector.vertices, 3);
  const holes =
    sector.holes === undefined
      ? undefined
      : list(sector.holes, label).map((hole) => corners(hole, 3));
  const details =
    sector.details === undefined
      ? undefined
      : list(sector.details, label).map((chain) => corners(chain, 2));
  if (typeof sector.name !== "string") fail(`${label} has an invalid name.`);
  const light = integer(sector.light, 255, label);
  if (light < 0) fail(`${label} has invalid light.`);

  const overrides =
    sector.wallOverrides === undefined
      ? undefined
      : Object.fromEntries(
          Object.entries(record(sector.wallOverrides, label)).map(
            ([wall, name]) => {
              return [wallId(wall, label), texture(name, null, label)];
            },
          ),
        );

  if (
    sector.effect !== undefined &&
    !Object.hasOwn(sectorEffects, sector.effect as string)
  ) {
    fail(`${label} has an unknown effect.`);
  }

  return {
    id: sectorId,
    name: sector.name.slice(0, maxNameLength),
    vertices: loop,
    ...(holes && holes.length > 0 ? { holes } : {}),
    ...(details && details.length > 0 ? { details } : {}),
    floor: integer(sector.floor, heightLimit, label),
    ceiling: integer(sector.ceiling, heightLimit, label),
    light,
    floorTexture: texture(sector.floorTexture, null, label),
    ceilingTexture: texture(sector.ceilingTexture, null, label),
    wallTexture: texture(sector.wallTexture, null, label),
    ...(overrides ? { wallOverrides: overrides } : {}),
    ...(sector.door === undefined
      ? {}
      : { door: parseDoor(sector.door, label) }),
    ...(sector.lift === undefined || sector.door !== undefined
      ? {}
      : { lift: parseLift(sector.lift, label) }),
    ...(sector.effect === undefined
      ? {}
      : { effect: sector.effect as SectorEffect }),
    ...(sector.rawEffect === undefined
      ? {}
      : { rawEffect: integer(sector.rawEffect, wordLimit, label) }),
    ...(sector.tag === undefined ? {} : { tag: tagNumber(sector.tag, label) }),
  };
}

function list(value: unknown, label: string, items?: string) {
  if (!Array.isArray(value)) fail(`${label} is not a valid list.`);
  if (value.length > maxItems) {
    fail(
      items ? tooMany(items, value.length) : `${label} is not a valid list.`,
    );
  }
  return value as unknown[];
}

function wallId(value: string, label: string) {
  const corners = value.split("|");
  if (corners.length !== 2) fail(`${label} has an invalid wall.`);
  corners.forEach((corner) => id(corner, label));
  return value;
}

const idPattern = /^[A-Za-z0-9_-]{1,40}$/;

function id(value: unknown, label: string) {
  if (
    typeof value !== "string" ||
    !idPattern.test(value) ||
    value === "__proto__"
  ) {
    fail(`${label} has an invalid id.`);
  }
  return value;
}

function parseDoor(value: unknown, label: string): DoorSettings {
  const door = record(value, label);
  if (door.opensBy !== "use" && door.opensBy !== "switch") {
    fail(`${label} has an unknown opener.`);
  }
  if (
    typeof door.closes !== "boolean" ||
    (door.fast !== undefined && typeof door.fast !== "boolean") ||
    (door.secret !== undefined && typeof door.secret !== "boolean") ||
    (door.key !== undefined && !keyColors.includes(door.key as KeyColor))
  ) {
    fail(`${label} is not valid.`);
  }
  return {
    opensBy: door.opensBy,
    ...(door.key === undefined ? {} : { key: door.key as KeyColor }),
    closes: door.closes,
    ...(door.fast ? { fast: true } : {}),
    ...(door.secret === undefined ? {} : { secret: door.secret }),
    texture: texture(door.texture, null, label),
  };
}

const liftTriggers: readonly LiftTrigger[] = ["use", "walk", "switch"];

function parseLift(value: unknown, label: string): LiftSettings {
  const lift = record(value, label);
  if (!liftTriggers.includes(lift.trigger as LiftTrigger)) {
    fail(`${label} has an unknown lift trigger.`);
  }
  if (
    typeof lift.repeat !== "boolean" ||
    (lift.fast !== undefined && typeof lift.fast !== "boolean")
  ) {
    fail(`${label} is not valid.`);
  }
  return {
    trigger: lift.trigger as LiftTrigger,
    repeat: lift.repeat,
    ...(lift.fast ? { fast: true } : {}),
    ...(lift.low === undefined
      ? {}
      : { low: integer(lift.low, heightLimit, label) }),
  };
}

// A texture is any lump name; whether the game has it is for the map's checks,
// since the game can change after the map is saved.
const lumpName = /^[A-Z0-9_\-\\[\]]{1,8}$/;

function texture(
  value: unknown,
  allowed: readonly string[] | null,
  label: string,
) {
  if (
    typeof value !== "string" ||
    !lumpName.test(value) ||
    (allowed && !allowed.includes(value))
  ) {
    fail(`${label} uses an unknown texture.`);
  }
  return value;
}

function tagNumber(value: unknown, label: string) {
  const tag = integer(value, wordLimit, label);
  if (tag < 0) fail(`${label} has an invalid tag.`);
  return tag;
}

function integer(value: unknown, limit: number, label: string) {
  if (!Number.isInteger(value) || Math.abs(value as number) > limit) {
    fail(`${label} is out of range.`);
  }
  return value as number;
}

const thingSkills: ThingSkill[] = ["easy", "medium", "hard"];

function parseThing(value: unknown): Thing {
  const thing = record(value, "A thing");
  const thingId = id(thing.id, "A thing");
  const isCustom = thing.kind === "custom";
  if (!isCustom && !thingKinds.includes(thing.kind as ThingKind)) {
    fail(`Thing ${thingId} has an unknown kind.`);
  }
  if (isCustom && thing.type === undefined) {
    fail(`Thing ${thingId} is custom but has no type.`);
  }
  const type = isCustom
    ? integer(thing.type, 32767, `Thing ${thingId}`)
    : undefined;
  if (type !== undefined && type <= 0) {
    fail(`Thing ${thingId} has an invalid type.`);
  }
  const angle = integer(thing.angle, 359, `Thing ${thingId}`);
  if (angle < 0) fail(`Thing ${thingId} has an invalid angle.`);
  const skills =
    thing.skills === undefined
      ? undefined
      : list(thing.skills, `Thing ${thingId}`).map((skill) => {
          if (!thingSkills.includes(skill as ThingSkill)) {
            fail(`Thing ${thingId} has an unknown difficulty.`);
          }
          return skill as ThingSkill;
        });
  const thingFlags = (
    ["ambush", "multiplayer", "notDeathmatch", "notCoop", "friendly"] as const
  ).flatMap((flag) => {
    if (thing[flag] === undefined) return [];
    if (typeof thing[flag] !== "boolean")
      fail(`Thing ${thingId} is not valid.`);
    return [[flag, thing[flag]]];
  });
  return {
    id: thingId,
    kind: thing.kind as ThingKind,
    ...(type === undefined ? {} : { type }),
    angle,
    ...parsePoint(thing, `Thing ${thingId}`),
    ...(skills ? { skills } : {}),
    ...Object.fromEntries(thingFlags),
  };
}

// Wider than the engine's range, so a map validateMap flags can still be reopened and fixed.
const coordinateLimit = 1_000_000;

function parsePoint(value: unknown, label: string): Point {
  const point = record(value, label);
  return {
    x: integer(point.x, coordinateLimit, label),
    y: integer(point.y, coordinateLimit, label),
  };
}

function parseSwitch(
  value: unknown,
  vertices: Record<string, Point>,
  rooms: Set<string>,
): MapSwitch {
  const item = record(value, "A switch");
  const switchId = id(item.id, "A switch");
  const label = `Switch ${switchId}`;
  const sector = id(item.sector, label);
  const from = id(item.from, label);
  const to = id(item.to, label);
  const door = item.door === null ? null : id(item.door, label);
  if (
    !rooms.has(sector) ||
    (door && !rooms.has(door)) ||
    !Object.hasOwn(vertices, from) ||
    !Object.hasOwn(vertices, to)
  ) {
    fail(`${label} points at something missing.`);
  }
  const split =
    item.split === undefined ? undefined : record(item.split, label);
  if (item.once !== undefined && typeof item.once !== "boolean") {
    fail(`${label}'s once setting is not valid.`);
  }
  return {
    id: switchId,
    sector,
    from,
    to,
    door,
    texture: texture(item.texture, null, label),
    ...(item.once ? { once: true } : {}),
    ...(split
      ? {
          split: {
            ...(split.from === undefined
              ? {}
              : { from: integer(split.from, Number.MAX_SAFE_INTEGER, label) }),
            ...(split.to === undefined
              ? {}
              : { to: integer(split.to, Number.MAX_SAFE_INTEGER, label) }),
            ...(split.action === undefined
              ? {}
              : { action: parseLineAction(split.action, label) }),
          },
        }
      : {}),
  };
}

function parseLine(value: unknown, rooms: Set<string>): LineSettings {
  const label = "A line";
  const line = record(value, label);
  const flags = (
    [
      "blocksAll",
      "blocksEnemies",
      "blocksPlayers",
      "blocksWalkers",
      "upperFixed",
      "lowerFixed",
      "hidden",
      "secret",
      "soundBlock",
      "mapped",
      "passUse",
      "solid",
      "shut",
      "scrolls",
    ] as const
  ).flatMap((flag) => {
    if (line[flag] === undefined) return [];
    if (typeof line[flag] !== "boolean") fail(`${label} is not valid.`);
    return [[flag, line[flag]]];
  });
  return {
    ...Object.fromEntries(flags),
    ...(line.action === undefined
      ? {}
      : { action: parseLineAction(line.action, label) }),
    ...(line.raw === undefined
      ? {}
      : { raw: parseRawSpecial(line.raw, label) }),
    ...(line.sides === undefined
      ? {}
      : {
          sides: Object.fromEntries(
            Object.entries(record(line.sides, label)).map(([sector, side]) => {
              if (!rooms.has(id(sector, label))) {
                fail(`${label} points at something missing.`);
              }
              return [sector, parseLineSide(side, label)];
            }),
          ),
        }),
    ...(line.front === undefined
      ? {}
      : {
          front: (() => {
            const front = id(line.front, label);
            if (!rooms.has(front)) {
              fail(`${label} points at something missing.`);
            }
            return front;
          })(),
        }),
  };
}

function parseLineAction(value: unknown, label: string): LineAction {
  const action = record(value, label);
  if (
    !getIsLineActionKind(action.kind) ||
    !lineTriggers.includes(action.trigger as LineTrigger) ||
    typeof action.repeat !== "boolean" ||
    (action.key !== undefined && !keyColors.includes(action.key as KeyColor))
  ) {
    fail(`${label} has an unknown action.`);
  }
  const parsed: LineAction = {
    kind: action.kind,
    trigger: action.trigger as LineTrigger,
    repeat: action.repeat,
    ...(action.key === undefined ? {} : { key: action.key as KeyColor }),
    tag: tagNumber(action.tag, label),
  };
  if (lineSpecial(parsed) === null) fail(`${label} has an unknown action.`);
  return parsed;
}

function parseRawSpecial(value: unknown, label: string): RawSpecial {
  const raw = record(value, label);
  const special = integer(raw.special, wordLimit, label);
  const tag = tagNumber(raw.tag, label);
  if (special < 0 || (special === 0 && tag === 0)) {
    fail(`${label} has an invalid special.`);
  }
  return { special, tag };
}

function parseLineSide(value: unknown, label: string): LineSide {
  const side = record(value, label);
  return {
    ...(side.offsetX === undefined
      ? {}
      : { offsetX: integer(side.offsetX, wordLimit, label) }),
    ...(side.offsetY === undefined
      ? {}
      : { offsetY: integer(side.offsetY, wordLimit, label) }),
    ...(side.upper === undefined
      ? {}
      : { upper: texture(side.upper, null, label) }),
    ...(side.lower === undefined
      ? {}
      : { lower: texture(side.lower, null, label) }),
    ...(side.middle === undefined
      ? {}
      : { middle: texture(side.middle, null, label) }),
  };
}

const maxNoteLength = 280;

const maxRunIdLength = 40;

function parseNote(value: unknown): MapNote {
  const note = record(value, "A note");
  const noteId = id(note.id, "A note");
  if (typeof note.text !== "string") fail(`Note ${noteId} is not valid.`);
  // A note left in a playtest also holds the run and the moment in it.
  const timed =
    typeof note.run === "string" &&
    note.run.length <= maxRunIdLength &&
    Number.isInteger(note.tic) &&
    (note.tic as number) >= 0;
  return {
    id: noteId,
    ...parsePoint(note, `Note ${noteId}`),
    text: note.text.slice(0, maxNoteLength),
    ...(timed && { run: note.run as string, tic: note.tic as number }),
  };
}

function uniqueIds(items: { id: string }[], label: string) {
  if (new Set(items.map((item) => item.id)).size !== items.length) {
    fail(`${label} ids must be unique.`);
  }
}

const maxStoredLumps = 4096;
const base64 = /^[A-Za-z0-9+/]*={0,2}$/;

function storedLumps(
  value: unknown,
  getIsAllowed: (name: string) => boolean,
): StoredLump[] {
  const lumps = list(value, "The map's lumps");
  if (lumps.length > maxStoredLumps) fail("The map keeps too many lumps.");
  return lumps.map((item) => {
    const lump = record(item, "A lump");
    if (
      typeof lump.name !== "string" ||
      !getIsAllowed(lump.name) ||
      typeof lump.data !== "string" ||
      lump.data.length % 4 !== 0 ||
      !base64.test(lump.data)
    ) {
      fail("A lump kept with the map is not valid.");
    }
    return { name: lump.name, data: lump.data };
  });
}

function levelInfo(value: unknown): [string, string][] {
  return list(value, "The map's level info").map((item) => {
    if (
      !Array.isArray(item) ||
      item.length !== 2 ||
      typeof item[0] !== "string" ||
      typeof item[1] !== "string" ||
      !/^[A-Za-z_]\w{0,31}$/.test(item[0]) ||
      item[1].length > maxNoteLength * 8 ||
      !umapinfoValue.test(item[1])
    ) {
      fail("The map's level info is not valid.");
    }
    return [item[0], item[1]];
  });
}
