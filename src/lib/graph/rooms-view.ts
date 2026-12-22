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

import type { Loop, Region } from "./regions";
import type {
  GraphLine,
  GraphSector,
  GraphSide,
  GraphThing,
  MapGraph,
} from "./types";

import { graphIndex, type GraphIndex } from "./graph-index";
import { signedArea } from "./regions";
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
  sector: string;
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

// What a sector, a line and a thing show is kept from the last view and used
// again until the records behind it change.
function buildView(graph: MapGraph): RoomsView {
  const index = graphIndex(graph);
  let shown = shownRooms(graph, index);
  const order = new Map(
    Object.keys(graph.sectors).map((id, index) => [id, index]),
  );
  const shape = (items: Shown[]): GameMap => ({
    vertices: graph.vertices,
    sectors: items.map((item) => bareRoom(graph, item, order)),
    things: [],
    switches: [],
  });
  let walls = roomWalls(shape(shown));
  for (let round = 0; round < 8; round += 1) {
    const clashing = new Set<string>();
    for (const wall of walls.values()) {
      if ("conflict" in wall) {
        for (const room of wall.conflict) clashing.add(room);
      }
    }
    if (clashing.size === 0) break;
    shown = shown.filter((item) => !clashing.has(item.room));
    walls = roomWalls(shape(shown));
  }

  const sectorOf = new Map(shown.map((item) => [item.room, item.sector]));
  const keyed = Object.keys(graph.lines).map(
    (id) => [id, graph.lines[id], shownLine(graph.lines[id])] as const,
  );
  const keys = new Set<string>();
  const doubled = new Set<string>();
  for (const [, , { key }] of keyed) {
    if (keys.has(key)) doubled.add(key);
    keys.add(key);
  }
  const used = new Set<string>();
  const sideRooms = new Map<string, string>();
  const represented = new Set<string>();
  const lines: Record<string, LineSettings> = {};
  const oneSided = new Map<string, [string, string][]>();
  for (const [id, line, shownAs] of keyed) {
    const { key } = shownAs;
    const wall = walls.get(key);
    if (!wall || "conflict" in wall || doubled.has(key)) continue;
    const front = graph.sides[line.front];
    const back = line.back ? graph.sides[line.back] : null;
    const sectors = [
      sectorOf.get(wall.front) ?? null,
      wall.back === null ? null : (sectorOf.get(wall.back) ?? null),
    ];
    const want = [front.sector, back?.sector ?? null];
    const isSame = sectors[0] === want[0] && sectors[1] === want[1];
    if (!isSame && (sectors[0] !== want[1] || sectors[1] !== want[0])) continue;
    const roomOf = (sector: string) =>
      sectors[0] === sector ? wall.front : defined(wall.back);
    const rooms = [roomOf(front.sector), back && roomOf(back.sector)] as const;
    represented.add(id);
    used.add(line.from);
    used.add(line.to);
    sideRooms.set(line.front, rooms[0]);
    if (line.back && rooms[1]) sideRooms.set(line.back, rooms[1]);
    const settings = settingsOf(shownAs, line, front, back, rooms);
    if (settings) lines[key] = settings;
    if (line.back === null) {
      const wallsOf = oneSided.get(rooms[0]);
      const entry: [string, string] = [key, viewTexture(front.middle)];
      if (wallsOf) wallsOf.push(entry);
      else oneSided.set(rooms[0], [entry]);
    }
  }

  const sectors = shown.map((item) => {
    for (const loop of [item.outline, ...item.holes]) {
      for (const vertex of loop.vertices) used.add(vertex);
    }
    for (const vertex of item.details.flat()) used.add(vertex);
    return texturedRoom(
      bareRoom(graph, item, order),
      oneSided.get(item.room) ?? [],
    );
  });

  const things: Thing[] = [];
  for (const [id, thing] of Object.entries(graph.things)) {
    const item = shownThing(id, thing);
    if (item) things.push(item);
  }

  return {
    map: {
      vertices: usedVertices(graph, used),
      sectors,
      things,
      switches: [],
      ...(Object.keys(lines).length > 0 ? { lines } : {}),
    },
    sideRooms,
    lines: represented,
  };
}

function usedVertices({ vertices }: MapGraph, used: Set<string>) {
  const ids = Object.keys(vertices);
  if (ids.every((id) => used.has(id))) return vertices;
  const kept: MapGraph["vertices"] = {};
  for (const id of ids) if (used.has(id)) kept[id] = vertices[id];
  return kept;
}

interface ShownLine {
  key: string;
  sides?: {
    front: GraphSide;
    back: GraphSide | null;
    rooms: readonly [string, string | null];
    settings: LineSettings | null;
  };
}

const lineCache = new WeakMap<GraphLine, ShownLine>();

function shownLine(line: GraphLine) {
  let shown = lineCache.get(line);
  if (!shown) {
    shown = { key: wallKey(line.from, line.to) };
    lineCache.set(line, shown);
  }
  return shown;
}

const thingCache = new WeakMap<
  GraphThing,
  { id: string; shown: Thing | null }
>();

function shownThing(id: string, thing: GraphThing) {
  const cached = thingCache.get(thing);
  if (cached?.id === id) return cached.shown;
  const shown = viewThing(id, thing);
  thingCache.set(thing, { id, shown });
  return shown;
}

function settingsOf(
  shownAs: ShownLine,
  line: GraphLine,
  front: GraphSide,
  back: GraphSide | null,
  rooms: readonly [string, string | null],
) {
  const cached = shownAs.sides;
  if (
    cached &&
    cached.front === front &&
    cached.back === back &&
    cached.rooms[0] === rooms[0] &&
    cached.rooms[1] === rooms[1]
  ) {
    return cached.settings;
  }
  const isDetailLine = back !== null && back.sector === front.sector;
  const shown = lineView(line);
  const sides: Record<string, LineSide> = {};
  if (back === null) {
    const offsets: LineSide = sideView(front, line);
    delete offsets.middle;
    if (Object.keys(offsets).length > 0) sides[rooms[0]] = offsets;
  } else {
    sides[rooms[0]] = withoutNone(sideView(front, line));
    if (!isDetailLine) {
      sides[defined(rooms[1])] = withoutNone(sideView(back, line));
      shown.front = rooms[0];
    }
  }
  if (Object.keys(sides).length > 0) shown.sides = sides;
  const settings = Object.keys(shown).length > 0 ? shown : null;
  shownAs.sides = { front, back, rooms, settings };
  return settings;
}

const bareCache = new WeakMap<
  Shown,
  { record: GraphSector; at: number; room: Sector }
>();

function bareRoom(graph: MapGraph, item: Shown, order: Map<string, number>) {
  const record = graph.sectors[item.sector];
  const at = order.get(item.sector) ?? 0;
  const cached = bareCache.get(item);
  if (cached && cached.record === record && cached.at === at) {
    return cached.room;
  }
  const room = { ...roomFields(record, item, at), wallTexture: noTexture };
  bareCache.set(item, { record, at, room });
  return room;
}

const texturedCache = new WeakMap<
  Sector,
  { walls: [string, string][]; room: Sector }
>();

function texturedRoom(bare: Sector, walls: [string, string][]): Sector {
  const cached = texturedCache.get(bare);
  if (
    cached &&
    cached.walls.length === walls.length &&
    cached.walls.every(
      ([key, name], index) =>
        key === walls[index][0] && name === walls[index][1],
    )
  ) {
    return cached.room;
  }
  const wallTexture = mostCommon(walls.map(([, name]) => name)) ?? noTexture;
  const overrides = walls.filter(([, name]) => name !== wallTexture);
  const room = {
    ...bare,
    wallTexture,
    ...(overrides.length > 0
      ? { wallOverrides: Object.fromEntries(overrides) }
      : {}),
  };
  texturedCache.set(bare, { walls, room });
  return room;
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
  sector: GraphSector,
  item: Shown,
  at: number,
): Omit<Sector, "wallTexture"> {
  const effect = sectorSpecialPatch(sector.special);
  return {
    id: item.room,
    name: sector.name ?? `Sector ${at + 1}`,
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

const shownCache = new WeakMap<Region[], Shown[]>();

function shownRooms(graph: MapGraph, { regions, sideLines }: GraphIndex) {
  const otherSector = (sideId: string) => {
    const line = graph.lines[sideLines.get(sideId) ?? ""];
    if (!line) return null;
    const other = line.front === sideId ? line.back : line.front;
    return other ? (graph.sides[other]?.sector ?? null) : null;
  };
  return Object.keys(graph.sectors).flatMap((sector) => {
    const list = regions.get(sector);
    if (!list) return [];
    let shown = shownCache.get(list);
    if (!shown) {
      shown = roomsOfSector(sector, list, otherSector, graph.vertices);
      shownCache.set(list, shown);
    }
    return shown;
  });
}

function roomsOfSector(
  sector: string,
  regions: Region[],
  otherSector: (side: string) => string | null,
  vertices: MapGraph["vertices"],
) {
  const areaOf = (part: LoopPart) =>
    signedArea(part.vertices.map((id) => vertices[id]));
  const shown: Shown[] = [];
  const list = regions
    .filter((region) => region.outline.closed)
    .toSorted((a, b) => b.outline.area - a.outline.area);
  for (const region of list) {
    const outline = simpleLoops(region.outline);
    const details: [string, string][] = [...outline.spurs];
    // A hole that touches the outline at a corner is traced as part of it.
    const floors = outline.loops.filter((loop) => areaOf(loop) > 0);
    const cut = outline.loops.filter((loop) => areaOf(loop) <= 0);
    for (const hole of region.holes) {
      if (!hole.closed) continue;
      const parts = simpleLoops(hole);
      details.push(...parts.spurs);
      cut.push(...parts.loops);
    }
    const holes = cut.filter(
      (part) =>
        !part.sides.every((side) => {
          const other = otherSector(side);
          return other !== null && other !== sector;
        }),
    );
    for (const loose of region.loose) {
      details.push(...simpleLoops(loose).spurs);
    }
    for (const [index, loop] of floors.entries()) {
      shown.push({
        room: roomIdOf(sector, shown.length),
        sector,
        outline: loop,
        holes: index === 0 ? holes : [],
        details: index === 0 ? uniqueDetails(details) : [],
      });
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
    // The way along a line to a loop and back.
    else if (part.vertices.length === 2) {
      spurs.push([part.vertices[0], part.vertices[1]]);
    }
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
