import type { GameMap } from "@/lib/map/types";
import type { DoomMap } from "@/lib/wad/read-map";

import { compileLumps, type Lump } from "@/lib/wad/compile";
import { packWad } from "@/lib/wad/pack";
import { readMaps } from "@/lib/wad/read-map";

import type { GraphLine, MapGraph } from "./types";

// Ids follow the WAD's record order, so a map compiled from them keeps it.
export function graphFromDoom(
  doom: Pick<DoomMap, "vertices" | "lines" | "sides" | "sectors" | "things">,
  details: Pick<MapGraph, "name" | "complevel"> = {},
): MapGraph {
  const used = new Set(doom.lines.flatMap((line) => [line.start, line.end]));
  const vertices: MapGraph["vertices"] = {};
  doom.vertices.forEach((vertex, index) => {
    if (used.has(index)) {
      vertices[`v${index + 1}`] = { x: vertex.x, y: 0 - vertex.y };
    }
  });
  const sectors: MapGraph["sectors"] = {};
  doom.sectors.forEach((sector, index) => {
    sectors[`s${index + 1}`] = { ...sector };
  });
  const sides: MapGraph["sides"] = {};
  doom.sides.forEach((side, index) => {
    if (side.sector >= doom.sectors.length) return;
    sides[`d${index + 1}`] = {
      sector: `s${side.sector + 1}`,
      upper: side.upper,
      lower: side.lower,
      middle: side.middle,
      offsetX: side.offsetX,
      offsetY: side.offsetY,
    };
  });
  const sideId = (index: number | null) =>
    index !== null && sides[`d${index + 1}`] ? `d${index + 1}` : null;
  const lines: MapGraph["lines"] = {};
  doom.lines.forEach((line, index) => {
    const front = sideId(line.front);
    const back = sideId(line.back);
    const record: Omit<GraphLine, "front" | "back"> = {
      from: `v${line.start + 1}`,
      to: `v${line.end + 1}`,
      flags: line.flags,
      special: line.special,
      tag: line.tag,
    };
    if (front) {
      lines[`l${index + 1}`] = { ...record, front, back };
    } else if (back) {
      lines[`l${index + 1}`] = {
        ...record,
        from: record.to,
        to: record.from,
        front: back,
        back: null,
      };
    }
  });
  const things: MapGraph["things"] = {};
  doom.things.forEach((thing, index) => {
    things[`t${index + 1}`] = { ...thing, y: 0 - thing.y };
  });
  return {
    ...(details.name ? { name: details.name } : {}),
    ...(details.complevel ? { complevel: details.complevel } : {}),
    vertices,
    lines,
    sides,
    sectors,
    things,
  };
}

// Reads a room map through the compiler, so doors, lifts, switches and lift
// control sectors arrive as the linedefs and sectors the game would see.
export function graphFromRooms(
  map: GameMap,
  lumps: Lump[] = compileLumps(map),
): MapGraph {
  const [level] = readMaps([{ name: "rooms.wad", data: packWad(lumps) }]);
  const graph = graphFromDoom(level, {
    name: map.name,
    complevel: map.complevel,
  });
  map.sectors.forEach((sector, index) => {
    const id = `s${index + 1}`;
    if (graph.sectors[id]) graph.sectors[id].name = sector.name;
  });
  return graph;
}
