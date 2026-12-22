import type { Point } from "@/lib/map/types";

import { complevels } from "@/lib/map/complevel";
import { MapFileError } from "@/lib/map/file-error";

import type {
  GraphLine,
  GraphSector,
  GraphSide,
  GraphThing,
  MapGraph,
} from "./types";

import { changedKeys, graphIndex } from "./graph-index";

// A format of its own while the graph is a prototype, so the editor's map
// reader refuses these files instead of misreading them.
export const graphFormat = "wadsmith-graph-prototype";
export const graphVersion = 1;

export function serializeGraph(graph: MapGraph) {
  return JSON.stringify({
    format: graphFormat,
    version: graphVersion,
    map: graph,
  });
}

export function parseGraph(value: unknown): MapGraph {
  const map = object(value, "The map");
  const vertices = Object.fromEntries(
    record(map.vertices, "The vertices").map(([id, item]) => [
      id,
      point(item, "A vertex"),
    ]),
  );
  const sectors = Object.fromEntries(
    record(map.sectors, "The sectors").map(([id, raw]) => {
      const item = object(raw, "A sector");
      const sector: GraphSector = {
        floor: int(item.floor, "A floor"),
        ceiling: int(item.ceiling, "A ceiling"),
        floorTexture: texture(item.floorTexture, "A floor"),
        ceilingTexture: texture(item.ceilingTexture, "A ceiling"),
        light: int(item.light, "A light level"),
        special: int(item.special, "A sector special", true),
        tag: int(item.tag, "A sector tag", true),
        ...(typeof item.name === "string" ? { name: item.name } : {}),
      };
      return [id, sector];
    }),
  );
  const sides = Object.fromEntries(
    record(map.sides, "The sides").map(([id, raw]) => {
      const item = object(raw, "A side");
      if (
        typeof item.sector !== "string" ||
        !Object.hasOwn(sectors, item.sector)
      ) {
        fail("A side faces a sector that isn't there.");
      }
      const side: GraphSide = {
        sector: item.sector,
        upper: texture(item.upper, "An upper texture"),
        lower: texture(item.lower, "A lower texture"),
        middle: texture(item.middle, "A middle texture"),
        offsetX: int(item.offsetX, "A side's offset"),
        offsetY: int(item.offsetY, "A side's offset"),
      };
      return [id, side];
    }),
  );
  const owned = new Set<string>();
  const sideOf = (value: unknown) => {
    if (typeof value !== "string" || !Object.hasOwn(sides, value)) {
      fail("A line uses a side that isn't there.");
    }
    if (owned.has(value)) fail("Two lines share one side.");
    owned.add(value);
    return value;
  };
  const lines = Object.fromEntries(
    record(map.lines, "The lines").map(([id, raw]) => {
      const item = object(raw, "A line");
      const ends = [item.from, item.to];
      if (
        ends.some(
          (end) => typeof end !== "string" || !Object.hasOwn(vertices, end),
        )
      ) {
        fail("A line ends at a vertex that isn't there.");
      }
      const line: GraphLine = {
        from: item.from as string,
        to: item.to as string,
        front: sideOf(item.front),
        back: item.back === null ? null : sideOf(item.back),
        flags: int(item.flags, "A line's flags", true),
        special: int(item.special, "A line special", true),
        tag: int(item.tag, "A line tag", true),
      };
      return [id, line];
    }),
  );
  const things = Object.fromEntries(
    record(map.things, "The things").map(([id, raw]) => {
      const item = object(raw, "A thing");
      const thing: GraphThing = {
        ...point(item, "A thing"),
        type: int(item.type, "A thing type", true),
        angle: int(item.angle, "A thing angle"),
        flags: int(item.flags, "A thing's flags", true),
      };
      return [id, thing];
    }),
  );
  const complevel = complevels.find((level) => level === map.complevel);
  if (map.complevel !== undefined && !complevel) {
    fail("The map names an unknown compatibility level.");
  }
  return {
    ...(typeof map.name === "string" ? { name: map.name } : {}),
    ...(complevel ? { complevel } : {}),
    vertices,
    lines,
    sides,
    sectors,
    things,
  };
}

const collections = [
  "vertices",
  "lines",
  "sides",
  "sectors",
  "things",
] as const;

// Refuses a graph the format can't hold, reading only what changed since a
// graph it could.
export function checkGraphChange(before: MapGraph, after: MapGraph) {
  for (const name of collections) {
    if (Object.keys(after[name]).length > maxRecords) {
      fail(`The ${name} are too many for a map.`);
    }
  }
  const owners = graphIndex(before).sideLines;
  const index = graphIndex(after);
  const vertices = changedKeys(before.vertices, after.vertices);
  const sides = changedKeys(before.sides, after.sides);
  const sectors = changedKeys(before.sectors, after.sectors);
  const lines = pick(after.lines, [
    ...changedKeys(before.lines, after.lines),
    ...vertices.flatMap((id) => index.vertexLines.get(id) ?? []),
    ...sides.flatMap((id) => index.sideLines.get(id) ?? []),
    ...sectors.flatMap((id) => index.sectorLines.get(id) ?? []),
  ]);
  const facing = Object.values(lines).flatMap(({ front, back }) =>
    back === null ? [front] : [front, back],
  );
  const reached = pick(after.sides, [...sides, ...facing]);
  parseGraph({
    ...after,
    vertices: pick(after.vertices, [
      ...vertices,
      ...Object.values(lines).flatMap((line) => [line.from, line.to]),
    ]),
    lines,
    sides: reached,
    sectors: pick(after.sectors, [
      ...sectors,
      ...Object.values(reached).map((side) => side.sector),
    ]),
    things: pick(after.things, changedKeys(before.things, after.things)),
  });
  const getHasSide = (id: string | undefined, side: string) => {
    const line = id === undefined ? undefined : after.lines[id];
    return line?.front === side || line?.back === side;
  };
  for (const [id, line] of Object.entries(lines)) {
    for (const side of [line.front, line.back]) {
      if (side === null) continue;
      const owner = owners.get(side);
      if (
        index.sideLines.get(side) !== id ||
        (owner !== id && getHasSide(owner, side))
      ) {
        fail("Two lines share one side.");
      }
    }
  }
}

function pick<T>(records: Record<string, T>, ids: Iterable<string>) {
  return Object.fromEntries(
    [...new Set(ids)].flatMap((id) =>
      Object.hasOwn(records, id) ? [[id, records[id]] as const] : [],
    ),
  );
}

function fail(message: string): never {
  throw new MapFileError(message);
}

function object(value: unknown, what: string) {
  if (typeof value !== "object" || value === null) fail(`${what} is missing.`);
  return value as Record<string, unknown>;
}

const maxRecords = 65535;

function record(value: unknown, what: string) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail(`${what} isn't a list of records.`);
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > maxRecords) fail(`${what} has too many records.`);
  return entries;
}

// Editor y is Doom's flipped, so it runs one higher than a signed word.
function point(value: unknown, what: string): Point {
  const item = object(value, what);
  const y = int(Number.isInteger(item.y) ? -(item.y as number) : item.y, what);
  return { x: int(item.x, what), y: 0 - y };
}

function int(value: unknown, what: string, unsigned = false) {
  const low = unsigned ? 0 : -32768;
  const high = unsigned ? 65535 : 32767;
  if (!Number.isInteger(value) || (value as number) < low) {
    fail(`${what} isn't a whole number in range.`);
  }
  if ((value as number) > high) fail(`${what} is out of range.`);
  return value as number;
}

function texture(value: unknown, what: string) {
  if (typeof value !== "string" || value.length > 8) {
    fail(`${what} isn't a texture name.`);
  }
  return value;
}
