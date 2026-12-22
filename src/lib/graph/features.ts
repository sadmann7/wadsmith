import type { GameMap, LineSettings, Sector } from "@/lib/map/types";
import type {
  DoomLine,
  DoomMap,
  DoomSector,
  DoomSide,
} from "@/lib/wad/read-map";

import { compiledSectorTags, graphId } from "@/lib/map/edit";
import { sectorEdges, wallKey } from "@/lib/map/geometry";
import { inspectMap } from "@/lib/map/validate";
import { compileLumps } from "@/lib/wad/compile";
import { packWad } from "@/lib/wad/pack";
import { readMaps } from "@/lib/wad/read-map";

import type { GraphLine, GraphSide, MapGraph } from "./types";

import { type Reconciled, reconcileRooms } from "./reconcile";
import {
  lineBlocks,
  lineSettingFlags,
  lineTwoSidedFlag,
  type RoomsView,
  roomsView,
  sectorOfRoom,
} from "./rooms-view";

const unbuilt =
  "This map's rooms don't build as rooms, so a door, lift or switch can't be added to it yet, and nothing changed.";
const unkept =
  "That door, lift or switch can't be kept in the map's linedefs and sectors, so nothing changed.";

// A door, lift, switch, shut line or scrolling wall, which the room compiler
// turns into linedef specials, tags and sectors.
export function getHasFeatures(map: GameMap) {
  return (
    map.switches.length > 0 ||
    map.sectors.some((room) => room.door || room.lift) ||
    Object.values(map.lines ?? {}).some((line) => line.shut || line.scrolls)
  );
}

export function withoutFeatures(map: GameMap): GameMap {
  const lines = Object.entries(map.lines ?? {}).flatMap(
    ([key, line]): [string, LineSettings][] => {
      const settings = { ...line };
      delete settings.shut;
      delete settings.scrolls;
      return Object.keys(settings).length > 0 ? [[key, settings]] : [];
    },
  );
  const plain: GameMap = {
    ...map,
    sectors: map.sectors.map((room) => {
      const rest = { ...room };
      delete rest.door;
      delete rest.lift;
      return rest;
    }),
    switches: [],
    lines: Object.fromEntries(lines),
  };
  if (lines.length === 0) delete plain.lines;
  return plain;
}

// Lands an edit that adds a door, lift or switch to a map that keeps its
// graph. The room compiler builds the edited rooms with and without them, and
// only what differs between the builds is written to the graph. The rooms
// then show the specials and sectors, not the door, lift or switch.
export function reconcileFeatures(
  graph: MapGraph,
  view: RoomsView,
  edited: GameMap,
): Reconciled {
  const tagged = withFreeTags(graph, withWholeFeatures(graph, edited));
  const plain = withoutFeatures(tagged);
  const isOneSector = (a: Sector, b: Sector) =>
    partOf(graph, a) === partOf(graph, b);
  const before = build(plain, isOneSector);
  const after = build(withFeatureDefaults(tagged, view.map), isOneSector);
  if (!before || !after) return { problem: unbuilt };
  const count = tagged.sectors.length;
  if (before.sectors.length !== count || after.sectors.length < count) {
    return { problem: unkept };
  }
  // The game lowers a sector to the lowest floor beside any part of it.
  const flat = new Map(
    inspectMap(plainRooms(tagged)).warnings.flatMap(({ id, message }) =>
      id.startsWith("lift-flat:")
        ? [[id.slice("lift-flat:".length), message]]
        : [],
    ),
  );
  const stuck = tagged.sectors.find((room) =>
    tagged.sectors.every(
      (other) => !isOneSector(room, other) || flat.has(other.id),
    ),
  );
  if (stuck) return { problem: `${flat.get(stuck.id)} Nothing changed.` };

  const target: GameMap = {
    ...plain,
    sectors: plain.sectors.map((room, index) => {
      const was = before.sectors[index];
      const now = after.sectors[index];
      const next: Sector = { ...room };
      if (was.ceiling !== now.ceiling) next.ceiling = now.ceiling;
      if (was.tag !== now.tag) {
        if (now.tag > 0) next.tag = now.tag;
        else delete next.tag;
      }
      return next;
    }),
  };
  const landed = reconcileRooms(graph, view, target, { isSectorWide: true });
  if ("problem" in landed) return landed;
  const sectorOf = (index: number) =>
    index < count ? landed.rooms.get(tagged.sectors[index].id) : undefined;

  const next: MapGraph = {
    ...landed.graph,
    vertices: { ...landed.graph.vertices },
    lines: { ...landed.graph.lines },
    sides: { ...landed.graph.sides },
    sectors: { ...landed.graph.sectors },
  };
  const lineAt = new Map<string, string | null>();
  for (const [id, line] of Object.entries(next.lines)) {
    const from = next.vertices[line.from];
    const to = next.vertices[line.to];
    if (!from || !to) continue;
    const key = pairKey(spot(from.x, from.y), spot(to.x, to.y));
    lineAt.set(key, lineAt.has(key) ? null : id);
  }
  const known = new Set(
    Object.values(tagged.vertices).map((point) =>
      spot(Math.round(point.x), Math.round(point.y)),
    ),
  );
  const isRoomLine = (doom: DoomMap, line: DoomLine) =>
    known.has(spotOf(doom, line.start)) && known.has(spotOf(doom, line.end));

  const wasLines = new Map<string, DoomLine>();
  for (const line of before.lines) {
    if (!isRoomLine(before, line)) return { problem: unkept };
    wasLines.set(keyOf(before, line), line);
  }
  const controls: DoomLine[] = [];
  const worked = new Set<number>();
  for (const built of after.lines) {
    if (!isRoomLine(after, built)) {
      controls.push(built);
      continue;
    }
    const key = keyOf(after, built);
    const old = wasLines.get(key);
    if (!old) return { problem: unkept };
    const isTurned = spotOf(before, old.start) !== spotOf(after, built.start);
    const sides = sidePairs(before, old, after, built, isTurned);
    if (!sides) return { problem: unkept };
    const [facing, behind] = sides.map(([, side]) => side.sector);
    const { door, lift } = tagged.sectors[facing];
    const isMovedWhole =
      behind !== undefined &&
      facing !== behind &&
      Boolean(door ?? lift) &&
      isOneSector(tagged.sectors[facing], tagged.sectors[behind]);
    if (isMovedWhole) continue;
    const isSame =
      (!isTurned || old.special !== 0) &&
      old.flags === built.flags &&
      old.special === built.special &&
      old.tag === built.tag &&
      sides.every(([was, now]) => sameSide(was, now));
    if (isSame) continue;
    const id = lineAt.get(key);
    if (!id || !landed.view.lines.has(id)) return { problem: unkept };
    let line = next.lines[id];
    const isDetail =
      built.back !== null && sides[0][1].sector === sides[1]?.[1].sector;
    // The game works a special from its line's front, so a line that takes
    // one faces as built, whichever way the cut that made it left it. A line
    // that keeps a special of its own keeps its facing.
    const isRetriggered = built.special !== 0 && built.special !== old.special;
    if (isRetriggered) {
      for (const [, side] of sides) worked.add(side.sector);
      after.sectors.forEach((sector, index) => {
        if (built.tag > 0 && sector.tag === built.tag) worked.add(index);
      });
    }
    if (
      line.back !== null &&
      (isRetriggered || (isTurned && built.special === 0))
    ) {
      const front = sectorOf(sides[0][1].sector);
      const from = next.vertices[line.from];
      const isFacing = isDetail
        ? spot(from.x, from.y) === spotOf(after, built.start)
        : next.sides[line.front].sector === front;
      if (!isFacing) {
        if (!isDetail && next.sides[line.back].sector !== front) {
          return { problem: unkept };
        }
        line = {
          ...line,
          from: line.to,
          to: line.from,
          front: line.back,
          back: line.front,
        };
      }
    }
    // A line that takes a special is built whole, so a piece cut from a wall
    // doesn't open as a door with that wall's tag and flags.
    const changed = isRetriggered ? shownFlags : old.flags ^ built.flags;
    next.lines[id] = {
      ...line,
      flags: (line.flags & ~changed) | (built.flags & changed),
      special: old.special === built.special ? line.special : built.special,
      tag: isRetriggered || old.tag !== built.tag ? built.tag : line.tag,
    };
    for (const [at, [was, now]] of sides.entries()) {
      if (sameSide(was, now)) continue;
      const sideId = isDetail
        ? sideAt(next, next.lines[id], spotOf(after, built.start), at)
        : sideFacing(next, next.lines[id], sectorOf(now.sector));
      if (!sideId) return { problem: unkept };
      // A face that takes a new texture takes the alignment built for it.
      const isRefaced = faceParts.some((part) => was[part] !== now[part]);
      const side = { ...next.sides[sideId] };
      for (const part of faceParts) {
        if (was[part] !== now[part]) side[part] = now[part];
      }
      for (const part of offsetParts) {
        if (isRefaced || was[part] !== now[part]) side[part] = now[part];
      }
      next.sides[sideId] = side;
    }
  }

  // A door or lift that opens to a press or a step needs a wall to take its
  // special. A wall with an action of its own, or a shut one, can't.
  const idle = tagged.sectors.find(
    (room) =>
      (room.door?.opensBy === "use" ||
        room.lift?.trigger === "use" ||
        room.lift?.trigger === "walk") &&
      !tagged.sectors.some(
        (other, index) => worked.has(index) && isOneSector(other, room),
      ),
  );
  if (idle) {
    return {
      problem: `${idle.name} would have no wall that can work it, so nothing changed.`,
    };
  }
  const added = addControls(next, after, controls, count, sectorOf);
  if (added) return added;
  return { graph: next, view: roomsView(next), rooms: landed.rooms };
}

const shownFlags = lineSettingFlags.reduce(
  (bits, [, bit]) => bits | bit,
  lineBlocks | lineTwoSidedFlag,
);

const faceParts = ["upper", "lower", "middle"] as const;
const offsetParts = ["offsetX", "offsetY"] as const;
const sideParts = [...faceParts, ...offsetParts];

function sameSide(a: DoomSide, b: DoomSide) {
  return sideParts.every((part) => a[part] === b[part]);
}

// Each side of a line in the build with the door, lift or switch, beside the
// same room's side in the build without, front first.
function sidePairs(
  before: DoomMap,
  old: DoomLine,
  after: DoomMap,
  built: DoomLine,
  isTurned: boolean,
): [DoomSide, DoomSide][] | null {
  if (old.front === null || built.front === null) return null;
  if ((old.back === null) !== (built.back === null)) return null;
  const was = [before.sides[old.front]];
  const now = [after.sides[built.front]];
  if (old.back !== null && built.back !== null) {
    was.push(before.sides[old.back]);
    now.push(after.sides[built.back]);
  }
  if (was.some((side) => !side) || now.some((side) => !side)) return null;
  if (isTurned) was.reverse();
  if (was.some((side, at) => side.sector !== now[at].sector)) return null;
  return now.map((side, at) => [was[at], side]);
}

function sideFacing(graph: MapGraph, line: GraphLine, sector?: string) {
  if (!sector) return null;
  const sides = [line.front, line.back].filter(
    (id): id is string => id !== null && graph.sides[id]?.sector === sector,
  );
  return sides.length === 1 ? sides[0] : null;
}

// A line inside one sector has it on both sides, so its sides are told apart
// by the way the line runs.
function sideAt(graph: MapGraph, line: GraphLine, start: string, at: number) {
  const from = graph.vertices[line.from];
  const runs = spot(from.x, from.y) === start;
  return (at === 0) === runs ? line.front : line.back;
}

const noRoom =
  "There's no room left beside the map for the lift's control sector, so nothing changed.";
const wordLimit = 32767;
const controlGap = 64;

// The lift control the room compiler builds beside the map: a hidden sector
// at the lift's low height, joined to a second region of the lift's sector.
// It moves clear of everything the graph holds, shown as rooms or not.
function addControls(
  next: MapGraph,
  after: DoomMap,
  controls: DoomLine[],
  count: number,
  sectorOf: (index: number) => string | undefined,
): { problem: string } | null {
  if (controls.length === 0) {
    return after.sectors.length === count ? null : { problem: unkept };
  }
  const corners = new Set(controls.flatMap((line) => [line.start, line.end]));
  const left = Math.min(...[...corners].map((at) => after.vertices[at].x));
  const right = Math.max(...[...corners].map((at) => after.vertices[at].x));
  const edge = Math.max(
    ...Object.values(next.vertices).map((point) => point.x),
  );
  const shift = Math.max(0, edge + controlGap - left);
  if (right + shift > wordLimit) return { problem: noRoom };

  const counter = { v: 0, s: 0, l: 0, d: 0 };
  const fresh = (prefix: "v" | "s" | "l" | "d", taken: object) =>
    graphId(prefix, taken, () => {
      let id: string;
      do {
        counter[prefix] += 1;
        id = `${prefix}c${counter[prefix]}`;
      } while (Object.hasOwn(taken, id));
      return id;
    });
  const vertexIds = new Map<number, string>();
  for (const at of corners) {
    const id = fresh("v", next.vertices);
    vertexIds.set(at, id);
    next.vertices[id] = {
      x: after.vertices[at].x + shift,
      y: 0 - after.vertices[at].y,
    };
  }
  const sectorIds = new Map<number, string>();
  const sectorId = (index: number, sector: DoomSector | undefined) => {
    if (index < count) return sectorOf(index);
    if (!sector) return undefined;
    let id = sectorIds.get(index);
    if (!id) {
      id = fresh("s", next.sectors);
      sectorIds.set(index, id);
      next.sectors[id] = { ...sector, name: "Lift control" };
    }
    return id;
  };
  for (const built of controls) {
    const from = vertexIds.get(built.start);
    const to = vertexIds.get(built.end);
    const sides: (string | null)[] = [];
    for (const index of [built.front, built.back]) {
      if (index === null) {
        sides.push(null);
        continue;
      }
      const { sector, ...faces } = after.sides[index];
      const id = sectorId(sector, after.sectors[sector]);
      if (!id) return { problem: unkept };
      const sideId = fresh("d", next.sides);
      next.sides[sideId] = { ...faces, sector: id } satisfies GraphSide;
      sides.push(sideId);
    }
    const [front, back] = sides;
    if (!from || !to || !front) return { problem: unkept };
    next.lines[fresh("l", next.lines)] = {
      from,
      to,
      front,
      back,
      flags: built.flags,
      special: built.special,
      tag: built.tag,
    };
  }
  return sectorIds.size === after.sectors.length - count
    ? null
    : { problem: unkept };
}

// The rooms of a graph show every face's textures and every line's facing,
// which would stand in for what a new door or lift sets. A room that becomes
// a door gives up its faces and tracks, and one that becomes a lift to use
// gives up its lines' facing, so the lift ends up behind each of them.
function withFeatureDefaults(map: GameMap, was: GameMap): GameMap {
  const shown = new Set(was.sectors.map((room) => room.id));
  const doors = map.sectors.filter((room) => room.door && shown.has(room.id));
  const lifts = map.sectors.filter(
    (room) => room.lift?.trigger === "use" && shown.has(room.id),
  );
  if (doors.length === 0 && lifts.length === 0) return map;
  const doorIds = new Set(doors.map((room) => room.id));
  const lines = { ...map.lines };
  for (const door of doors) {
    for (const { from, to } of sectorEdges(door)) {
      const key = wallKey(from, to);
      const sides = lines[key]?.sides;
      if (!sides) continue;
      lines[key] = {
        ...lines[key],
        sides: Object.fromEntries(
          Object.entries(sides).map(([room, side]) => {
            const face = { ...side };
            delete face.upper;
            if (room === door.id) delete face.middle;
            return [room, face];
          }),
        ),
      };
    }
  }
  for (const lift of lifts) {
    for (const { from, to } of sectorEdges(lift)) {
      const key = wallKey(from, to);
      const line = lines[key];
      if (!line?.front || line.action || line.raw?.special) continue;
      const settings = { ...line };
      delete settings.front;
      lines[key] = settings;
    }
  }
  return {
    ...map,
    sectors: map.sectors.map((room) => {
      if (!doorIds.has(room.id)) return room;
      const rest = { ...room };
      delete rest.wallOverrides;
      return rest;
    }),
    lines,
  };
}

// A door or lift is a whole sector, so each of its other rooms becomes one too.
function withWholeFeatures(graph: MapGraph, map: GameMap): GameMap {
  const featured = new Map(
    map.sectors
      .filter((room) => room.door || room.lift)
      .map((room) => [partOf(graph, room), room]),
  );
  return {
    ...map,
    sectors: map.sectors.map((room) => {
      const like = featured.get(partOf(graph, room));
      if (!like || room.door || room.lift) return room;
      const { door, lift, floor, ceiling } = like;
      return {
        ...room,
        floor,
        ceiling,
        ...(door && { door }),
        ...(lift && { lift }),
      };
    }),
  };
}

// The sector a room is part of, or the room itself when it's new.
function partOf(graph: MapGraph, { id }: Sector) {
  return sectorOfRoom(graph, id) ?? `new ${id}`;
}

// The room compiler numbers a lift's or a switched room's tag after the tags
// the rooms show. The graph can hold tags they don't show, so each such room
// gets a tag nothing in the graph uses.
function withFreeTags(graph: MapGraph, map: GameMap): GameMap {
  const compiled = compiledSectorTags(map);
  const used = new Set<number>([0]);
  for (const sector of Object.values(graph.sectors)) used.add(sector.tag);
  for (const line of Object.values(graph.lines)) used.add(line.tag);
  for (const room of map.sectors) used.add(room.tag ?? 0);
  for (const line of Object.values(map.lines ?? {})) {
    used.add(line.action?.tag ?? line.raw?.tag ?? 0);
  }
  let free = 1;
  const given = new Map<string, number>();
  const sectors = map.sectors.map((room) => {
    if (room.tag || !compiled.get(room.id)) return room;
    const part = partOf(graph, room);
    let tag = given.get(part);
    if (!tag) {
      while (used.has(free)) free += 1;
      used.add(free);
      tag = free;
      given.set(part, tag);
    }
    return { ...room, tag };
  });
  return { ...map, sectors };
}

function plainRooms(map: GameMap): GameMap {
  const rooms = { ...map };
  delete rooms.graph;
  return rooms;
}

// The records the room compiler builds for a room map, read back.
function build(
  map: GameMap,
  isOneSector: (a: Sector, b: Sector) => boolean,
): DoomMap | null {
  try {
    const rooms = plainRooms(map);
    const [doom] = readMaps([
      {
        name: "rooms.wad",
        data: packWad(
          compileLumps(rooms, "MAP01", { hasNodes: false, isOneSector }),
        ),
      },
    ]);
    return doom ?? null;
  } catch {
    return null;
  }
}

function spotOf(doom: DoomMap, index: number) {
  return spot(doom.vertices[index].x, -doom.vertices[index].y);
}

function keyOf(doom: DoomMap, line: DoomLine) {
  return pairKey(spotOf(doom, line.start), spotOf(doom, line.end));
}

function spot(x: number, y: number) {
  return `${x},${y}`;
}

function pairKey(a: string, b: string) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}
