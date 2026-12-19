import type {
  GameMap,
  LineSettings,
  LineSide,
  Sector,
  Thing,
  ThingKind,
  ThingSkill,
} from "@/lib/map/types";

import { sectorSpecialPatch } from "@/lib/map/boom";
import { thingCatalog, thingKinds } from "@/lib/map/catalog";
import { wallKey } from "@/lib/map/geometry";
import { actionForSpecial, lineSpecial } from "@/lib/map/lines";

import type { GraphLine, GraphSide, GraphThing, MapGraph } from "./types";

import { type Loop, sectorRegions } from "./regions";
import { roomWalls } from "./room-walls";

// A sector's first region is shown as a room named after it, and each other
// region as a room with its number after this.
const regionMark = "_";

export function roomIdOf(sector: string, region: number) {
  return region === 0 ? sector : `${sector}${regionMark}${region + 1}`;
}

export function sectorOfRoom(graph: MapGraph, room: string) {
  if (Object.hasOwn(graph.sectors, room)) return room;
  const at = room.lastIndexOf(regionMark);
  const sector = at > 0 ? room.slice(0, at) : null;
  return sector &&
    /^\d+$/.test(room.slice(at + 1)) &&
    Object.hasOwn(graph.sectors, sector)
    ? sector
    : null;
}

const lumpName = /^[A-Z0-9_\-\\[\]]{1,8}$/;
export const noTexture = "-";
const wordLimit = 32767;

export function viewTexture(name: string) {
  return lumpName.test(name) ? name : noTexture;
}

export const lineBlocks = 0x0001;
export const lineTwoSidedFlag = 0x0004;
// The flags a room's line settings show, and the setting for each.
export const lineSettingFlags = [
  ["blocksEnemies", 0x0002],
  ["upperFixed", 0x0008],
  ["lowerFixed", 0x0010],
  ["secret", 0x0020],
  ["soundBlock", 0x0040],
  ["hidden", 0x0080],
  ["mapped", 0x0100],
  ["passUse", 0x0200],
  ["blocksWalkers", 0x1000],
  ["blocksPlayers", 0x2000],
] as const;

export const thingSkillFlags: [ThingSkill, number][] = [
  ["easy", 0x0001],
  ["medium", 0x0002],
  ["hard", 0x0004],
];
export const thingSettingFlags = [
  ["ambush", 0x0008],
  ["multiplayer", 0x0010],
  ["notDeathmatch", 0x0020],
  ["notCoop", 0x0040],
  ["friendly", 0x0080],
] as const;

const kindOfType = new Map<number, ThingKind>(
  thingKinds.map((kind) => [thingCatalog[kind].doomType, kind]),
);

export function viewThing(id: string, thing: GraphThing): Thing | null {
  const kind = kindOfType.get(thing.type);
  if (!kind && (thing.type <= 0 || thing.type > wordLimit)) return null;
  const skills = thingSkillFlags.flatMap(([skill, bit]) =>
    thing.flags & bit ? [skill] : [],
  );
  return {
    id,
    kind: kind ?? "custom",
    ...(kind ? {} : { type: thing.type }),
    angle: ((thing.angle % 360) + 360) % 360,
    x: thing.x,
    y: thing.y,
    ...(skills.length === thingSkillFlags.length ? {} : { skills }),
    ...Object.fromEntries(
      thingSettingFlags.flatMap(([flag, bit]) =>
        thing.flags & bit ? [[flag, true]] : [],
      ),
    ),
  };
}

interface LoopPart {
  vertices: string[];
  sides: string[];
}

interface Shown {
  room: string;
  outline: LoopPart;
  holes: LoopPart[];
  details: [string, string][];
}

export interface RoomsView {
  map: GameMap;
  // The room each side of a shown line belongs to.
  sideRooms: Map<string, string>;
  // The lines whose rooms match their sides, which edits to rooms can change.
  lines: Set<string>;
}

// Rooms for the editor to show and edit: each region of a sector is a room,
// holes no other sector fills are pillars, and lines with one sector on both
// sides are lines inside its room. Rooms the room compiler couldn't build
// together are left out, and what rooms can't show stays only in the graph.
export function roomsView(graph: MapGraph): RoomsView {
  const cached = views.get(graph);
  if (cached) return cached;
  const view = buildView(graph);
  views.set(graph, view);
  return view;
}

const views = new WeakMap<MapGraph, RoomsView>();

function buildView(graph: MapGraph): RoomsView {
  const lineOfSide = new Map<string, GraphLine>();
  for (const line of Object.values(graph.lines)) {
    lineOfSide.set(line.front, line);
    if (line.back) lineOfSide.set(line.back, line);
  }
  const otherSector = (sideId: string) => {
    const line = lineOfSide.get(sideId);
    if (!line) return null;
    const other = line.front === sideId ? line.back : line.front;
    return other ? (graph.sides[other]?.sector ?? null) : null;
  };
  let shown = shownRooms(graph, otherSector);
  const sectorIndex = new Map(
    Object.keys(graph.sectors).map((id, index) => [id, index]),
  );
  const shape = (items: Shown[]): GameMap => ({
    vertices: graph.vertices,
    sectors: items.map((item) => ({
      ...roomFields(graph, item, sectorIndex),
      wallTexture: noTexture,
    })),
    things: [],
    switches: [],
  });
  let walls = roomWalls(shape(shown));
  for (let round = 0; round < 8; round += 1) {
    const clashing = new Set(
      [...walls.values()].flatMap((wall) =>
        "conflict" in wall ? wall.conflict : [],
      ),
    );
    if (clashing.size === 0) break;
    shown = shown.filter((item) => !clashing.has(item.room));
    walls = roomWalls(shape(shown));
  }

  const lineCount = new Map<string, number>();
  for (const line of Object.values(graph.lines)) {
    const key = wallKey(line.from, line.to);
    lineCount.set(key, (lineCount.get(key) ?? 0) + 1);
  }
  const sideRooms = new Map<string, string>();
  const represented = new Set<string>();
  for (const [id, line] of Object.entries(graph.lines)) {
    const key = wallKey(line.from, line.to);
    const wall = walls.get(key);
    if (!wall || "conflict" in wall || lineCount.get(key) !== 1) continue;
    const front = graph.sides[line.front];
    const back = line.back ? graph.sides[line.back] : null;
    const rooms = [wall.front, wall.back];
    const sectors = rooms.map((room) =>
      room === null ? null : sectorOfRoom(graph, room),
    );
    const want = sortedJoin([front.sector, back?.sector ?? null]);
    if (sortedJoin(sectors) !== want) continue;
    const roomOf = (sector: string) => defined(rooms[sectors.indexOf(sector)]);
    represented.add(id);
    sideRooms.set(line.front, roomOf(front.sector));
    if (line.back && back) sideRooms.set(line.back, roomOf(back.sector));
  }

  const used = new Set<string>();
  const lines: Record<string, LineSettings> = {};
  const wallOverrides = new Map<string, Record<string, string>>();
  const middles = new Map<string, string[]>();
  for (const id of represented) {
    const line = graph.lines[id];
    const key = wallKey(line.from, line.to);
    used.add(line.from);
    used.add(line.to);
    const settings = lineView(line);
    const sides: Record<string, LineSide> = {};
    for (const [sideId, side] of sidesOf(graph, line)) {
      const room = defined(sideRooms.get(sideId));
      const shown = sideView(side, line);
      if (line.back === null) {
        middles.set(room, [...(middles.get(room) ?? []), shown.middle]);
        const overrides = wallOverrides.get(room) ?? {};
        overrides[key] = shown.middle;
        wallOverrides.set(room, overrides);
        const offsets: Partial<typeof shown> = { ...shown };
        delete offsets.middle;
        if (Object.keys(offsets).length > 0) sides[room] = offsets;
      } else {
        sides[room] = withoutNone(shown);
      }
      if (
        sideId === line.front &&
        line.back !== null &&
        !isDetail(graph, line)
      ) {
        settings.front = room;
      }
    }
    if (Object.keys(sides).length > 0) settings.sides = sides;
    if (Object.keys(settings).length > 0) lines[key] = settings;
  }

  const sectors: Sector[] = shown.map((item) => {
    const wallTexture = mostCommon(middles.get(item.room) ?? []) ?? noTexture;
    const overrides = Object.fromEntries(
      Object.entries(wallOverrides.get(item.room) ?? {}).filter(
        ([, name]) => name !== wallTexture,
      ),
    );
    for (const vertex of [
      ...item.outline.vertices,
      ...item.holes.flatMap((loop) => loop.vertices),
      ...item.details.flat(),
    ]) {
      used.add(vertex);
    }
    return {
      ...roomFields(graph, item, sectorIndex),
      wallTexture,
      ...(Object.keys(overrides).length > 0
        ? { wallOverrides: overrides }
        : {}),
    };
  });

  const things = Object.entries(graph.things).flatMap(([id, thing]) => {
    const shownThing = viewThing(id, thing);
    return shownThing ? [shownThing] : [];
  });

  return {
    map: {
      vertices: Object.fromEntries(
        Object.entries(graph.vertices).filter(([id]) => used.has(id)),
      ),
      sectors,
      things,
      switches: [],
      ...(Object.keys(lines).length > 0 ? { lines } : {}),
    },
    sideRooms,
    lines: represented,
  };
}

// A map that keeps its graph, with the rooms the editor shows for it.
export function graphMap(
  graph: MapGraph,
  details: Pick<GameMap, "name" | "complevel" | "notes"> = {},
): GameMap {
  const records = { ...graph };
  delete records.name;
  delete records.complevel;
  return {
    ...(details.complevel ? { complevel: details.complevel } : {}),
    ...(details.name !== undefined ? { name: details.name } : {}),
    ...roomsView(records).map,
    ...(details.notes ? { notes: details.notes } : {}),
    graph: records,
  };
}

export function isDetail(graph: MapGraph, line: GraphLine) {
  return (
    line.back !== null &&
    graph.sides[line.front]?.sector === graph.sides[line.back]?.sector
  );
}

// The settings a line shows in the room view: its flags, and its special as
// an action when the action gives the same special back.
export function lineView(line: GraphLine): LineSettings {
  const action =
    line.special > 0 ? actionForSpecial(line.special, line.tag) : undefined;
  if (
    action &&
    lineSpecial(action) === line.special &&
    action.tag === line.tag
  ) {
    const settings = flagsView(line);
    delete settings.raw;
    return { ...settings, action };
  }
  return flagsView(line);
}

// The parts of a side the room view shows: a one-sided wall's middle, both
// sides' offsets, and a two-sided wall's upper, lower and middle. Both sides
// of a line inside a room show the front side's middle.
export function sideView(side: GraphSide, line: GraphLine) {
  return {
    ...(side.offsetX ? { offsetX: side.offsetX } : {}),
    ...(side.offsetY ? { offsetY: side.offsetY } : {}),
    ...(line.back === null
      ? { middle: viewTexture(side.middle) }
      : {
          upper: viewTexture(side.upper),
          lower: viewTexture(side.lower),
          middle: viewTexture(side.middle),
        }),
  };
}

function sidesOf(graph: MapGraph, line: GraphLine): [string, GraphSide][] {
  const sides: [string, GraphSide][] = [[line.front, graph.sides[line.front]]];
  if (line.back && !isDetail(graph, line)) {
    sides.push([line.back, graph.sides[line.back]]);
  }
  return sides;
}

function flagsView(line: GraphLine): LineSettings {
  return {
    ...Object.fromEntries(
      lineSettingFlags.flatMap(([flag, bit]) =>
        line.flags & bit ? [[flag, true]] : [],
      ),
    ),
    ...(line.back !== null && line.flags & lineBlocks
      ? { blocksAll: true }
      : {}),
    ...((line.special > 0 || line.tag > 0) &&
    line.special <= wordLimit &&
    line.tag <= wordLimit
      ? { raw: { special: line.special, tag: line.tag } }
      : {}),
  };
}

function withoutNone(side: LineSide): LineSide {
  const { middle, ...rest } = side;
  return middle === undefined || middle === noTexture
    ? rest
    : { ...rest, middle };
}

function roomFields(
  graph: MapGraph,
  item: Shown,
  sectorIndex: Map<string, number>,
): Omit<Sector, "wallTexture"> {
  const sectorId = defined(sectorOfRoom(graph, item.room));
  const sector = graph.sectors[sectorId];
  const effect = sectorSpecialPatch(sector.special);
  return {
    id: item.room,
    name: sector.name ?? `Sector ${(sectorIndex.get(sectorId) ?? 0) + 1}`,
    vertices: item.outline.vertices,
    ...(item.holes.length > 0
      ? { holes: item.holes.map((hole) => hole.vertices) }
      : {}),
    ...(item.details.length > 0 ? { details: item.details } : {}),
    floor: clampWord(sector.floor),
    ceiling: clampWord(sector.ceiling),
    light: Math.max(0, Math.min(255, sector.light)),
    floorTexture: viewTexture(sector.floorTexture),
    ceilingTexture: viewTexture(sector.ceilingTexture),
    ...(effect.effect ? { effect: effect.effect } : {}),
    ...(effect.rawEffect && effect.rawEffect <= wordLimit
      ? { rawEffect: effect.rawEffect }
      : {}),
    ...(sector.tag > 0 && sector.tag <= wordLimit ? { tag: sector.tag } : {}),
  };
}

function clampWord(value: number) {
  return Math.max(-wordLimit, Math.min(wordLimit, value));
}

function shownRooms(
  graph: MapGraph,
  otherSector: (side: string) => string | null,
): Shown[] {
  const regions = sectorRegions(graph);
  const shown: Shown[] = [];
  for (const sector of Object.keys(graph.sectors)) {
    const list = (regions.get(sector) ?? [])
      .filter((region) => region.outline.closed)
      .toSorted((a, b) => b.outline.area - a.outline.area);
    let count = 0;
    for (const region of list) {
      const outline = simpleLoops(region.outline);
      const details: [string, string][] = [...outline.spurs];
      const holes: LoopPart[] = [];
      for (const hole of region.holes) {
        if (!hole.closed) continue;
        const parts = simpleLoops(hole);
        details.push(...parts.spurs);
        for (const part of parts.loops) {
          const isFilled = part.sides.every((side) => {
            const other = otherSector(side);
            return other !== null && other !== sector;
          });
          if (!isFilled) holes.push(part);
        }
      }
      for (const loose of region.loose) {
        details.push(...simpleLoops(loose).spurs);
      }
      for (const [index, loop] of outline.loops.entries()) {
        shown.push({
          room: roomIdOf(sector, count),
          outline: loop,
          holes: index === 0 ? holes : [],
          details: index === 0 ? uniqueDetails(details) : [],
        });
        count += 1;
      }
    }
  }
  return shown;
}

// A loop that doubles back on itself holds lines with the sector on both
// sides, and one that meets itself at a corner is two loops.
function simpleLoops(loop: Loop) {
  const vertices = [...loop.vertices];
  const sides = [...loop.sides];
  const spurs: [string, string][] = [];
  let isChanged = true;
  while (isChanged && vertices.length > 2) {
    isChanged = false;
    for (let at = 0; at < vertices.length; at += 1) {
      const count = vertices.length;
      const before = (at - 1 + count) % count;
      const after = (at + 1) % count;
      if (vertices[before] !== vertices[after]) continue;
      spurs.push([vertices[before], vertices[at]]);
      for (const index of [at, after].toSorted((a, b) => b - a)) {
        vertices.splice(index, 1);
        sides.splice(index, 1);
      }
      isChanged = true;
      break;
    }
  }
  if (vertices.length === 2) {
    spurs.push([vertices[0], vertices[1]]);
    return { loops: [], spurs };
  }
  const loops: LoopPart[] = [];
  const split = (part: LoopPart) => {
    const seen = new Map<string, number>();
    for (const [index, vertex] of part.vertices.entries()) {
      const first = seen.get(vertex);
      if (first === undefined) {
        seen.set(vertex, index);
        continue;
      }
      split({
        vertices: part.vertices.slice(first, index),
        sides: part.sides.slice(first, index),
      });
      split({
        vertices: [
          ...part.vertices.slice(index),
          ...part.vertices.slice(0, first),
        ],
        sides: [...part.sides.slice(index), ...part.sides.slice(0, first)],
      });
      return;
    }
    if (part.vertices.length >= 3) loops.push(part);
  };
  split({ vertices, sides });
  return { loops, spurs };
}

function uniqueDetails(details: [string, string][]) {
  const seen = new Set<string>();
  return details.filter(([a, b]) => {
    const key = wallKey(a, b);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function defined<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) {
    throw new Error("A room has no sector.");
  }
  return value;
}

function mostCommon(names: string[]) {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  let best: string | undefined;
  let most = 0;
  for (const [name, count] of counts) {
    if (count > most) {
      best = name;
      most = count;
    }
  }
  return best;
}

function sortedJoin(items: (string | null)[]) {
  return items
    .map((item) => item ?? "")
    .toSorted((a, b) => a.localeCompare(b))
    .join("|");
}
