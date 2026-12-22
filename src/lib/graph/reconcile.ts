import type { GameMap, LineSettings, Sector, Thing } from "@/lib/map/types";
import type { DoomMap } from "@/lib/wad/read-map";

import { sectorSpecialOf } from "@/lib/map/boom";
import { thingCatalog } from "@/lib/map/catalog";
import { graphId } from "@/lib/map/edit";
import { wallKey, wallPartTexture, wallTextureOf } from "@/lib/map/geometry";
import { lineSpecial } from "@/lib/map/lines";
import { compileLumps } from "@/lib/wad/compile";
import { packWad } from "@/lib/wad/pack";
import { readMaps } from "@/lib/wad/read-map";

import type {
  GraphLine,
  GraphSector,
  GraphSide,
  GraphThing,
  MapGraph,
} from "./types";

import { type RoomWall, roomWalls } from "./room-walls";
import {
  lineBlocks,
  lineSettingFlags,
  lineTwoSidedFlag,
  noTexture,
  type RoomsView,
  roomsView,
  sectorOfRoom,
  thingSettingFlags,
  thingSkillFlags,
} from "./rooms-view";

export type Reconciled =
  // Each edited room's id beside the sector it landed on.
  | { graph: MapGraph; view: RoomsView; rooms: Map<string, string> }
  | { problem: string };

type Wall = Extract<RoomWall, { from: string }>;

const unsupported =
  "Doors, lifts and switches can't be added to a map that keeps its linedefs and sectors yet, so nothing changed.";
const unverified =
  "That edit can't be kept in the map's linedefs and sectors yet, so nothing changed.";

const roomFields = [
  "name",
  "floor",
  "ceiling",
  "light",
  "floorTexture",
  "ceilingTexture",
  "effect",
  "rawEffect",
  "tag",
] as const;

interface Built {
  faces: (key: string) => Map<string, Omit<GraphSide, "sector">> | null;
  line: (key: string) => { flags: number; special: number; tag: number } | null;
}

interface Piece {
  id: string;
  // The wall the piece was cut from.
  key: string;
  sides: { id: string; room: string | null; parent: string }[];
}

// Writes a room edit back into the graph, changing only the records it reaches,
// or refuses it when the graph can't show it exactly. A change to one floor of
// a sector reaches its others too with isSectorWide, and parts it without.
export function reconcileRooms(
  graph: MapGraph,
  view: RoomsView,
  edited: GameMap,
  { isSectorWide = false } = {},
): Reconciled {
  const was = view.map;
  const after = withFreeVertexIds(
    graph,
    was,
    isSectorWide ? withWholeSectors(graph, was, edited) : edited,
  );
  if (
    after.switches.length > 0 ||
    after.sectors.some((room) => room.door || room.lift) ||
    Object.values(after.lines ?? {}).some((line) => line.shut || line.scrolls)
  ) {
    return { problem: unsupported };
  }
  const wallsAfter = roomWalls(after);
  for (const wall of wallsAfter.values()) {
    if ("conflict" in wall) {
      return { problem: "Those rooms overlap, so nothing changed." };
    }
  }
  const wallsBefore = roomWalls(was);

  const next: MapGraph = {
    ...graph,
    vertices: { ...graph.vertices },
    lines: { ...graph.lines },
    sides: { ...graph.sides },
    sectors: { ...graph.sectors },
    things: reconcileThings(graph, was, after),
  };

  for (const [id, point] of Object.entries(after.vertices)) {
    const old = graph.vertices[id];
    if (!old || old.x !== point.x || old.y !== point.y) {
      next.vertices[id] = { x: point.x, y: point.y };
    }
  }

  const roomSector = reconcileSectors(graph, view, after, next, isSectorWide);

  let built: Built | null | undefined;
  const build = () => {
    if (built === undefined) built = buildRooms(after);
    return built;
  };

  const lineByKey = new Map<string, string>();
  for (const [id, line] of Object.entries(graph.lines)) {
    lineByKey.set(wallKey(line.from, line.to), id);
  }
  const removed: string[] = [];
  // Sides that keep their own textures where the room tools moved a wall to
  // another room or cut it, and know only the room's defaults for it.
  const kept = new Set<string>();
  const counter = { side: 0, line: 0 };
  const newId = (prefix: "d" | "l", records: Record<string, unknown>) =>
    graphId(prefix, records, () => {
      const kind = prefix === "d" ? "side" : "line";
      let id: string;
      do {
        counter[kind] += 1;
        id = `${prefix}n${counter[kind]}`;
      } while (Object.hasOwn(records, id));
      return id;
    });
  const sectorFor = (room: string | null) =>
    room === null ? null : (roomSector.get(room) ?? null);
  const pieces: Piece[] = [];

  for (const id of view.lines) {
    const line = graph.lines[id];
    const key = wallKey(line.from, line.to);
    const now = wallsAfter.get(key) as Wall | undefined;
    if (!now) {
      removed.push(id);
      continue;
    }
    const then = wallsBefore.get(key) as Wall;
    const frontRoom = view.sideRooms.get(line.front) ?? null;
    const atFront =
      then.front === then.back
        ? then.from === line.from
        : frontRoom === then.front;
    const turned = now.from !== then.from;
    const onFront = atFront !== turned ? now.front : now.back;
    const onBack = atFront !== turned ? now.back : now.front;
    const shown = { front: onFront, back: onBack };
    if (shown.front === null && shown.back !== null) {
      next.lines[id] = {
        ...line,
        from: line.to,
        to: line.from,
        front: line.back ?? line.front,
        back: line.back ? line.front : null,
      };
      [shown.front, shown.back] = [shown.back, null];
      if (!line.back) {
        const result = rebuildSides(id, shown, key);
        if (result) return result;
        continue;
      }
    }
    const current = next.lines[id];
    const isTwoSided = shown.back !== null;
    if (isTwoSided !== (current.back !== null)) {
      const result = rebuildSides(id, shown, key);
      if (result) return result;
      continue;
    }
    for (const [sideId, room] of [
      [current.front, shown.front],
      [current.back, shown.back],
    ] as const) {
      if (!sideId) continue;
      const sector = sectorFor(room);
      if (!sector) return { problem: unverified };
      if (room !== view.sideRooms.get(sideId)) kept.add(`${key}|${room}`);
      if (next.sides[sideId].sector !== sector) {
        next.sides[sideId] = { ...next.sides[sideId], sector };
      }
    }
  }

  function rebuildSides(
    id: string,
    shown: { front: string | null; back: string | null },
    key: string,
  ): { problem: string } | null {
    const source = build()?.faces(key);
    const front = sectorFor(shown.front);
    const back = sectorFor(shown.back);
    if (!source || !front) return { problem: unverified };
    const frontSide = source.get(shown.front ?? "");
    if (!frontSide) return { problem: unverified };
    const line = next.lines[id];
    next.sides[line.front] = {
      ...next.sides[line.front],
      ...frontSide,
      sector: front,
    };
    let backId = line.back;
    if (back && shown.back) {
      const backSide = source.get(shown.back);
      if (!backSide) return { problem: unverified };
      backId ??= newId("d", next.sides);
      next.sides[backId] = {
        ...(next.sides[backId] ?? backSide),
        ...backSide,
        sector: back,
      };
    } else if (backId) {
      delete next.sides[backId];
      backId = null;
    }
    next.lines[id] = {
      ...line,
      back: backId,
      flags: backId
        ? (line.flags | lineTwoSidedFlag) & ~lineBlocks
        : (line.flags & ~lineTwoSidedFlag) | lineBlocks,
    };
    return null;
  }

  for (const [key, wall] of wallsAfter as Map<string, Wall>) {
    const existing = lineByKey.get(key);
    if (existing && !removed.includes(existing)) {
      if (!view.lines.has(existing) && wallChanged(key, wall)) {
        return { problem: unverified };
      }
      continue;
    }
    // A piece that gains or loses its far side is a new wall, not its parent.
    const parent = removed
      .map((id) => graph.lines[id])
      .find(
        (line) =>
          (line.back !== null) === (wall.back !== null) &&
          contains(graph, line, after, wall),
      );
    const front = sectorFor(wall.front);
    const back = wall.back === wall.front ? front : sectorFor(wall.back);
    if (!front || (wall.back !== null && !back)) return { problem: unverified };
    const id = newId("l", next.lines);
    if (parent) {
      const sameWay =
        parent.back === null ||
        distance(graph, after, parent.from, wall.from) <=
          distance(graph, after, parent.from, wall.to);
      const [from, to] = sameWay ? [wall.from, wall.to] : [wall.to, wall.from];
      const piece = (
        sideId: string,
        room: string | null,
        start: [string, string],
      ): GraphSide => {
        kept.add(`${key}|${room}`);
        const shift = Math.round(distance(graph, after, ...start));
        return {
          ...graph.sides[sideId],
          offsetX: graph.sides[sideId].offsetX + shift,
          sector: defined(sectorFor(room)),
        };
      };
      const frontRoom = sameWay ? wall.front : (wall.back ?? wall.front);
      const backRoom = sameWay ? wall.back : wall.front;
      const frontId = newId("d", next.sides);
      next.sides[frontId] = piece(parent.front, frontRoom, [parent.from, from]);
      const sides: Piece["sides"] = [
        { id: frontId, room: frontRoom, parent: parent.front },
      ];
      let backId: string | null = null;
      if (parent.back) {
        backId = newId("d", next.sides);
        next.sides[backId] = piece(parent.back, backRoom, [parent.to, to]);
        sides.push({ id: backId, room: backRoom, parent: parent.back });
      }
      next.lines[id] = { ...parent, from, to, front: frontId, back: backId };
      pieces.push({ id, key: wallKey(parent.from, parent.to), sides });
      continue;
    }
    const faces = build()?.faces(key);
    const source = build()?.line(key);
    if (!faces || !source) return { problem: unverified };
    const frontSide = faces.get(wall.front);
    if (!frontSide) return { problem: unverified };
    const frontId = newId("d", next.sides);
    next.sides[frontId] = { ...frontSide, sector: front };
    let backId: string | null = null;
    if (wall.back !== null && back) {
      const backSide =
        wall.back === wall.front ? frontSide : faces.get(wall.back);
      if (!backSide) return { problem: unverified };
      backId = newId("d", next.sides);
      next.sides[backId] = { ...backSide, sector: back };
    }
    next.lines[id] = {
      from: wall.from,
      to: wall.to,
      front: frontId,
      back: backId,
      flags: source.flags,
      special: source.special,
      tag: source.tag,
    };
  }

  for (const id of removed) {
    const line = graph.lines[id];
    delete next.lines[id];
    delete next.sides[line.front];
    if (line.back) delete next.sides[line.back];
  }

  applyLineSettings(graph, view, after, next);
  const pieceLines = applyPieceSettings(view, after, next, pieces, kept);

  const usedSectors = new Set(
    Object.values(next.sides).map((side) => side.sector),
  );
  const shownSectors = new Set(
    was.sectors.map((room) => sectorOfRoom(graph, room.id)),
  );
  // A sector without a name shows its number, so the ones after a removed
  // sector keep the names they showed.
  let isShifted = false;
  for (const [index, id] of Object.keys(next.sectors).entries()) {
    if (!usedSectors.has(id) && shownSectors.has(id)) {
      delete next.sectors[id];
      isShifted = true;
    } else if (
      isShifted &&
      shownSectors.has(id) &&
      next.sectors[id].name === undefined
    ) {
      next.sectors[id] = { ...next.sectors[id], name: `Sector ${index + 1}` };
    }
  }
  const usedVertices = new Set(
    Object.values(next.lines).flatMap((line) => [line.from, line.to]),
  );
  for (const id of Object.keys(was.vertices)) {
    if (!after.vertices[id] && !usedVertices.has(id)) {
      delete next.vertices[id];
    }
  }

  function wallChanged(key: string, wall: Wall) {
    const then = wallsBefore.get(key);
    return (
      !then ||
      !sameJson(then, wall) ||
      !sameJson(was.lines?.[key] ?? {}, after.lines?.[key] ?? {}) ||
      [wall.front, wall.back].some(
        (room) =>
          room !== null && sectorFor(room) !== sectorOfRoom(graph, room),
      )
    );
  }

  const nextView = roomsView(next);
  const expected =
    Object.keys(pieceLines).length > 0
      ? { ...after, lines: { ...after.lines, ...pieceLines } }
      : after;
  return showsEdit(nextView.map, expected, kept)
    ? { graph: next, view: nextView, rooms: roomSector }
    : {
        problem: unverified,
      };
}

// Floors that share a sector share its heights, light, flats, tag and name.
// Floors the edit gave different values are left to become sectors apart.
function withWholeSectors(graph: MapGraph, was: GameMap, after: GameMap) {
  const old = new Map(was.sectors.map((room) => [room.id, room]));
  const changed = new Map<string, Sector | null>();
  for (const room of after.sectors) {
    const before = old.get(room.id);
    if (!before || sameFields(before, room)) continue;
    const sector = defined(sectorOfRoom(graph, room.id));
    const other = changed.get(sector);
    const isAlone = other === undefined || (other && sameFields(other, room));
    changed.set(sector, isAlone ? room : null);
  }
  if (changed.size === 0) return after;
  return {
    ...after,
    sectors: after.sectors.map((room) => {
      if (!old.has(room.id)) return room;
      const from = changed.get(defined(sectorOfRoom(graph, room.id)));
      return from && !sameFields(from, room)
        ? { ...room, ...fieldsOf(from) }
        : room;
    }),
  };
}

// The room tools number new corners after the ones the rooms show, which can
// pick the id of a vertex only hidden lines use.
function withFreeVertexIds(graph: MapGraph, was: GameMap, after: GameMap) {
  const renamed = new Map<string, string>();
  let count = 0;
  for (const id of Object.keys(after.vertices)) {
    if (Object.hasOwn(was.vertices, id) || !Object.hasOwn(graph.vertices, id)) {
      continue;
    }
    let free: string;
    do {
      count += 1;
      free = `vn${count}`;
    } while (
      Object.hasOwn(graph.vertices, free) ||
      Object.hasOwn(after.vertices, free)
    );
    renamed.set(id, free);
  }
  if (renamed.size === 0) return after;
  const to = (id: string) => renamed.get(id) ?? id;
  const rekey = <T>(record: Record<string, T>) =>
    Object.fromEntries(
      Object.entries(record).map(([key, value]) => {
        const [a, b] = key.split("|");
        return [wallKey(to(a), to(b)), value];
      }),
    );
  return {
    ...after,
    vertices: Object.fromEntries(
      Object.entries(after.vertices).map(([id, point]) => [to(id), point]),
    ),
    sectors: after.sectors.map((room) => ({
      ...room,
      vertices: room.vertices.map(to),
      ...(room.holes ? { holes: room.holes.map((loop) => loop.map(to)) } : {}),
      ...(room.details
        ? { details: room.details.map((loop) => loop.map(to)) }
        : {}),
      ...(room.wallOverrides
        ? { wallOverrides: rekey(room.wallOverrides) }
        : {}),
    })),
    ...(after.lines ? { lines: rekey(after.lines) } : {}),
  };
}

function reconcileThings(graph: MapGraph, was: GameMap, after: GameMap) {
  const shown = new Map(was.things.map((thing) => [thing.id, thing]));
  const wanted = new Map(after.things.map((thing) => [thing.id, thing]));
  const things: MapGraph["things"] = {};
  for (const [id, thing] of Object.entries(graph.things)) {
    const before = shown.get(id);
    if (!before) {
      things[id] = thing;
      continue;
    }
    const now = wanted.get(id);
    if (!now) continue;
    things[id] = sameJson(before, now) ? thing : graphThing(now, thing);
  }
  let count = 0;
  for (const thing of after.things) {
    if (shown.has(thing.id)) continue;
    let id = thing.id;
    while (Object.hasOwn(things, id) || Object.hasOwn(graph.things, id)) {
      id = graphId("t", { ...graph.things, ...things }, () => {
        count += 1;
        return `tn${count}`;
      });
    }
    things[id] = graphThing(thing);
  }
  return things;
}

const thingShownBits =
  thingSkillFlags.reduce((bits, [, bit]) => bits | bit, 0) |
  thingSettingFlags.reduce((bits, [, bit]) => bits | bit, 0);

function graphThing(thing: Thing, old?: GraphThing): GraphThing {
  const skills = thing.skills
    ? thingSkillFlags.reduce(
        (bits, [skill, bit]) =>
          thing.skills?.includes(skill) ? bits | bit : bits,
        0,
      )
    : thingSkillFlags.reduce((bits, [, bit]) => bits | bit, 0);
  const settings = thingSettingFlags.reduce(
    (bits, [flag, bit]) => (thing[flag] ? bits | bit : bits),
    0,
  );
  const angle =
    old && ((old.angle % 360) + 360) % 360 === thing.angle
      ? old.angle
      : thing.angle;
  return {
    x: thing.x,
    y: thing.y,
    type:
      thing.kind === "custom"
        ? (thing.type ?? 0)
        : thingCatalog[thing.kind].doomType,
    angle,
    flags: ((old?.flags ?? 0) & ~thingShownBits) | skills | settings,
  };
}

// Each room the edit leaves lands on a sector: its own when the sector
// changes with it, a new one when only some of the sector's rooms change,
// and one copied from the room it was cut from when it's new.
function reconcileSectors(
  graph: MapGraph,
  view: RoomsView,
  after: GameMap,
  next: MapGraph,
  isSectorWide: boolean,
) {
  const was = view.map;
  const wasRooms = new Map(was.sectors.map((room) => [room.id, room]));
  const afterRooms = new Map(after.sectors.map((room) => [room.id, room]));
  const roomSector = new Map<string, string>();
  const hiddenSides = new Set<string>();
  const shownSides = new Set(view.sideRooms.keys());
  for (const [id, side] of Object.entries(graph.sides)) {
    if (!shownSides.has(id)) hiddenSides.add(side.sector);
  }
  let count = 0;
  const freshSector = (room: Sector) => {
    let id = room.id;
    while (
      Object.hasOwn(next.sectors, id) ||
      sectorOfRoom(graph, id) !== null ||
      !/^[\w-]+$/.test(id)
    ) {
      id = graphId("s", next.sectors, () => {
        count += 1;
        return `sn${count}`;
      });
    }
    return id;
  };
  const roomsOf = new Map<string, Sector[]>();
  for (const room of was.sectors) {
    const sector = defined(sectorOfRoom(graph, room.id));
    roomsOf.set(sector, [...(roomsOf.get(sector) ?? []), room]);
  }
  for (const room of after.sectors) {
    const old = wasRooms.get(room.id);
    if (!old) continue;
    const sector = defined(sectorOfRoom(graph, room.id));
    if (sameFields(old, room)) {
      roomSector.set(room.id, sector);
      continue;
    }
    const siblings = roomsOf.get(sector) ?? [];
    const isWhole =
      (isSectorWide || !hiddenSides.has(sector)) &&
      siblings.every((sibling) => {
        const now = afterRooms.get(sibling.id);
        return !now || sameFields(fieldsOf(now), fieldsOf(room));
      });
    if (isWhole) {
      next.sectors[sector] = withFields(graph.sectors[sector], old, room);
      roomSector.set(room.id, sector);
    } else {
      const id = freshSector(room);
      next.sectors[id] = {
        ...withFields(graph.sectors[sector], old, room),
        name: room.name,
      };
      roomSector.set(room.id, id);
    }
  }
  for (const room of after.sectors) {
    if (wasRooms.has(room.id)) continue;
    const outline = new Set(room.vertices);
    let origin: Sector | undefined;
    let shared = 0;
    for (const old of was.sectors) {
      const count = old.vertices.filter((id) => outline.has(id)).length;
      if (count > shared) {
        origin = old;
        shared = count;
      }
    }
    const id = freshSector(room);
    next.sectors[id] = origin
      ? {
          ...withFields(
            graph.sectors[defined(sectorOfRoom(graph, origin.id))],
            origin,
            room,
          ),
          name: room.name,
        }
      : {
          name: room.name,
          floor: room.floor,
          ceiling: room.ceiling,
          floorTexture: room.floorTexture,
          ceilingTexture: room.ceilingTexture,
          light: room.light,
          special: sectorSpecialOf(room),
          tag: room.tag ?? 0,
        };
    roomSector.set(room.id, id);
  }
  return roomSector;
}

function fieldsOf(room: Sector) {
  return Object.fromEntries(roomFields.map((field) => [field, room[field]]));
}

function sameFields(a: Sector | object, b: Sector | object) {
  return a === b || sameJson(pickFields(a), pickFields(b));
}

function pickFields(room: object) {
  return roomFields.map((field) => (room as Record<string, unknown>)[field]);
}

function withFields(base: GraphSector, old: Sector, room: Sector) {
  const sector = { ...base };
  if (old.name !== room.name) sector.name = room.name;
  for (const field of [
    "floor",
    "ceiling",
    "light",
    "floorTexture",
    "ceilingTexture",
  ] as const) {
    if (old[field] !== room[field]) {
      (sector as Record<string, unknown>)[field] = room[field];
    }
  }
  if (old.effect !== room.effect || old.rawEffect !== room.rawEffect) {
    sector.special = sectorSpecialOf(room);
  }
  if (old.tag !== room.tag) sector.tag = room.tag ?? 0;
  return sector;
}

function applyLineSettings(
  graph: MapGraph,
  view: RoomsView,
  after: GameMap,
  next: MapGraph,
) {
  const was = view.map;
  const wasRooms = new Map(was.sectors.map((room) => [room.id, room]));
  const afterRooms = new Map(after.sectors.map((room) => [room.id, room]));
  for (const id of view.lines) {
    const line = next.lines[id];
    if (!line) continue;
    const old = graph.lines[id];
    const key = wallKey(line.from, line.to);
    const isUntouched =
      line === old &&
      was.lines?.[key] === after.lines?.[key] &&
      [line.front, line.back].every((sideId) => {
        const room = view.sideRooms.get(sideId ?? "") ?? "";
        return wasRooms.get(room) === afterRooms.get(room);
      });
    if (isUntouched) continue;
    next.lines[id] = withSettings(
      line,
      was.lines?.[key] ?? {},
      after.lines?.[key] ?? {},
    );
    const wasSides = (old.back === null) === (line.back === null);
    for (const sideId of [line.front, line.back]) {
      if (!sideId || !wasSides) continue;
      const thenRoom = view.sideRooms.get(sideId);
      if (!thenRoom || !afterRooms.has(thenRoom)) continue;
      const isTwoSided = line.back !== null;
      const thenFace = face(was, wasRooms.get(thenRoom), key, isTwoSided);
      const nowFace = face(after, afterRooms.get(thenRoom), key, isTwoSided);
      const changed: Partial<GraphSide> = {};
      for (const part of [...faceParts, "offsetX", "offsetY"] as const) {
        if (thenFace[part] !== nowFace[part]) {
          (changed as Record<string, unknown>)[part] = nowFace[part];
        }
      }
      if (Object.keys(changed).length > 0) {
        next.sides[sideId] = { ...next.sides[sideId], ...changed };
      }
    }
  }
}

const faceParts = ["upper", "lower", "middle"] as const;

// A piece cut from a wall starts as its parent, then takes the action and
// the textures the edit names for it, such as a switch on one piece. Room
// tools can cut a wall without carrying its settings, so a piece never loses
// one this way. Gives back the settings each piece should then show.
function applyPieceSettings(
  view: RoomsView,
  after: GameMap,
  next: MapGraph,
  pieces: Piece[],
  kept: Set<string>,
) {
  const was = view.map;
  const wasRooms = new Map(was.sectors.map((room) => [room.id, room]));
  const afterRooms = new Map(after.sectors.map((room) => [room.id, room]));
  const shown: Record<string, LineSettings> = {};
  for (const { id, key: parentKey, sides } of pieces) {
    const line = next.lines[id];
    const key = wallKey(line.from, line.to);
    const parent = { ...was.lines?.[parentKey] };
    delete parent.sides;
    delete parent.front;
    const settings: LineSettings = { ...parent, ...after.lines?.[key] };
    if (after.lines?.[key]?.action) delete settings.raw;
    else if (after.lines?.[key]?.raw) delete settings.action;
    if (Object.keys(settings).length > 0) shown[key] = settings;
    next.lines[id] = withSettings(line, parent, settings);
    const isTwoSided = line.back !== null;
    for (const side of sides) {
      const thenRoom = view.sideRooms.get(side.parent);
      if (!thenRoom || !side.room) continue;
      const room = afterRooms.get(side.room);
      const then = face(was, wasRooms.get(thenRoom), parentKey, isTwoSided);
      const now = face(after, room, key, isTwoSided);
      // The room tools name a cut piece's texture only when they set one.
      const named: Partial<Record<(typeof faceParts)[number], string>> =
        isTwoSided
          ? (after.lines?.[key]?.sides?.[side.room] ?? {})
          : { middle: room?.wallOverrides?.[key] };
      const changed = faceParts.filter(
        (part) => named[part] !== undefined && then[part] !== now[part],
      );
      if (changed.length === 0) continue;
      const refaced = { ...next.sides[side.id] };
      for (const part of changed) refaced[part] = now[part] ?? noTexture;
      refaced.offsetX = now.offsetX ?? 0;
      refaced.offsetY = now.offsetY ?? 0;
      next.sides[side.id] = refaced;
      if (changed.length === faceParts.length || !isTwoSided) {
        kept.delete(`${key}|${side.room}`);
      }
    }
  }
  return shown;
}

// A line with the flags and action the rooms changed on its wall.
function withSettings(
  line: GraphLine,
  then: LineSettings,
  now: LineSettings,
): GraphLine {
  let flags = line.flags;
  for (const [flag, bit] of lineSettingFlags) {
    if (Boolean(then[flag]) !== Boolean(now[flag])) {
      flags = now[flag] ? flags | bit : flags & ~bit;
    }
  }
  if (
    line.back !== null &&
    Boolean(then.blocksAll) !== Boolean(now.blocksAll)
  ) {
    flags = now.blocksAll ? flags | lineBlocks : flags & ~lineBlocks;
  }
  let { special, tag } = line;
  if (!sameJson([then.action, then.raw], [now.action, now.raw])) {
    if (now.action) {
      special = lineSpecial(now.action) ?? 0;
      tag = now.action.tag;
    } else if (now.raw) {
      ({ special, tag } = now.raw);
    } else {
      special = 0;
      tag = 0;
    }
  }
  return flags === line.flags && special === line.special && tag === line.tag
    ? line
    : { ...line, flags, special, tag };
}

// What one side of a wall shows in a room map, with the textures the room
// compiler fills in where the side names none.
function face(
  map: GameMap,
  room: Sector | undefined,
  key: string,
  isTwoSided: boolean,
): Partial<GraphSide> {
  const side = (room && map.lines?.[key]?.sides?.[room.id]) || {};
  const offsets = { offsetX: side.offsetX ?? 0, offsetY: side.offsetY ?? 0 };
  if (!room) return offsets;
  if (!isTwoSided) return { ...offsets, middle: wallTextureOf(room, key) };
  return {
    ...offsets,
    upper: wallPartTexture(map, room, key, "upper") ?? noTexture,
    lower: wallPartTexture(map, room, key, "lower") ?? noTexture,
    middle: side.middle ?? noTexture,
  };
}

// The room compiler's build of the edited rooms, for walls the graph has no
// line for yet.
function buildRooms(map: GameMap): Built | null {
  let doom: DoomMap;
  try {
    const rooms = { ...map };
    delete rooms.graph;
    [doom] = readMaps([
      {
        name: "rooms.wad",
        data: packWad(compileLumps(rooms, "MAP01", { hasNodes: false })),
      },
    ]);
  } catch {
    return null;
  }
  const vertexAt = new Map(
    Object.entries(map.vertices).map(([id, point]) => [
      `${Math.round(point.x)},${-Math.round(point.y)}`,
      id,
    ]),
  );
  const lines = new Map<string, DoomMap["lines"][number]>();
  for (const line of doom.lines) {
    const ends = [line.start, line.end].map((index) => {
      const point = doom.vertices[index];
      return vertexAt.get(`${point.x},${point.y}`);
    });
    if (ends[0] && ends[1]) lines.set(wallKey(ends[0], ends[1]), line);
  }
  return {
    faces(key) {
      const line = lines.get(key);
      if (!line) return null;
      const faces = new Map<string, Omit<GraphSide, "sector">>();
      for (const index of [line.front, line.back]) {
        if (index === null) continue;
        const { sector, ...side } = doom.sides[index];
        const room = map.sectors[sector]?.id;
        if (room && !faces.has(room)) faces.set(room, side);
      }
      return faces;
    },
    line(key) {
      const line = lines.get(key);
      return line
        ? { flags: line.flags, special: line.special, tag: line.tag }
        : null;
    },
  };
}

function point(graph: MapGraph, after: GameMap, id: string) {
  return after.vertices[id] ?? graph.vertices[id];
}

function distance(graph: MapGraph, after: GameMap, a: string, b: string) {
  const p = point(graph, after, a);
  const q = point(graph, after, b);
  return Math.hypot(p.x - q.x, p.y - q.y);
}

// Whether a wall is a piece of a removed line, as when a corner is added
// on it.
function contains(
  graph: MapGraph,
  line: GraphLine,
  after: GameMap,
  wall: Wall,
) {
  const a = graph.vertices[line.from];
  const b = graph.vertices[line.to];
  if (!a || !b) return false;
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length === 0) return false;
  return [wall.from, wall.to].every((id) => {
    const p = point(graph, after, id);
    if (!p) return false;
    const across =
      ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / length;
    const along =
      ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / length;
    return Math.abs(across) < 0.5 && along > -0.5 && along < length + 0.5;
  });
}

// Rooms and settings that are the very objects shown need no comparing.
function showsEdit(shown: GameMap, after: GameMap, kept: Set<string>) {
  const renamed = new Map<string, string>();
  const afterRooms = new Map(after.sectors.map((room) => [room.id, room]));
  const shownRooms = new Map(shown.sectors.map((room) => [room.id, room]));
  let byOutline: Map<string, Sector> | null = null;
  for (const room of after.sectors) {
    if (shownRooms.get(room.id) === room) {
      renamed.set(room.id, room.id);
      continue;
    }
    byOutline ??= new Map(shown.sectors.map((item) => [outline(item), item]));
    const match = byOutline.get(outline(room));
    if (!match || !sameFields(fieldsOf(match), fieldsOf(room))) return false;
    if ((match.holes?.length ?? 0) !== (room.holes?.length ?? 0)) return false;
    renamed.set(room.id, match.id);
  }
  if (shown.sectors.length !== after.sectors.length) return false;
  if (
    shown.things.length !== after.things.length ||
    (shown.things.some((thing, index) => thing !== after.things[index]) &&
      thingList(shown) !== thingList(after))
  ) {
    return false;
  }
  for (const [key, wall] of roomWalls(after)) {
    if ("conflict" in wall) return false;
    const rooms = [wall.front, wall.back].flatMap((id) => id ?? []);
    if (
      after.lines?.[key] === shown.lines?.[key] &&
      rooms.every((id) => afterRooms.get(id) === shownRooms.get(id))
    ) {
      continue;
    }
    const now = after.lines?.[key] ?? {};
    const there = shown.lines?.[key] ?? {};
    if (!sameJson(lineFlags(now), lineFlags(there))) return false;
    const nowFront = now.front;
    for (const room of rooms) {
      if (kept.has(`${key}|${room}`)) continue;
      const mapped = renamed.get(room);
      const isTwoSided = wall.back !== null && wall.back !== wall.front;
      const a = face(after, afterRooms.get(room), key, isTwoSided);
      const b = face(shown, shownRooms.get(mapped ?? ""), key, isTwoSided);
      if (!sameJson(sorted(a), sorted(b))) return false;
    }
    if (nowFront && wall.back !== null && wall.back !== wall.front) {
      if (renamed.get(nowFront) !== there.front) return false;
    }
  }
  return true;
}

function outline(room: Sector) {
  return [...room.vertices].toSorted((a, b) => a.localeCompare(b)).join(",");
}

function thingList(map: GameMap) {
  return map.things
    .map((thing) => {
      const rest: Partial<Thing> = { ...thing };
      delete rest.id;
      return JSON.stringify(rest);
    })
    .toSorted((a, b) => a.localeCompare(b))
    .join("|");
}

function lineFlags(settings: LineSettings) {
  const { action } = settings;
  const flags: Record<string, unknown> = {
    ...settings,
    action: action && sorted({ ...action }),
  };
  delete flags.sides;
  delete flags.front;
  return sorted(flags);
}

function sorted(value: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, item]) => item !== undefined && item !== false)
      .toSorted(([a], [b]) => (a < b ? -1 : 1)),
  );
}

function sameJson(a: unknown, b: unknown) {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

function defined<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) {
    throw new Error("A room has no sector.");
  }
  return value;
}
