import type { MapGraph } from "@/lib/graph/types";
import type { Point } from "@/lib/map/types";

import { graphFromDoom } from "@/lib/graph/from-doom";
import { getIsWholeMap, lumpData } from "@/lib/graph/lump-data";
import { formatLimitMessage, formatLimits } from "@/lib/map/format-limits";

import type { Lump } from "./compile";

import { buildBlockmap } from "./blockmap";
import { type Box, buildNodes, type NodeLine } from "./nodes";
import { packWad } from "./pack";
import { readMaps } from "./read-map";

const noSidedef = 0xffff;

// Writes the graph's records in their stored order. Only the nodes,
// subsectors, segs and blockmap are derived.
export function compileGraphLumps(graph: MapGraph, slot = "MAP01"): Lump[] {
  const source = sourceLumps(graph);
  if (source) return [{ name: slot, data: new Uint8Array() }, ...source];
  const lines = Object.values(graph.lines).filter(
    (line) =>
      graph.vertices[line.from] &&
      graph.vertices[line.to] &&
      graph.sides[line.front] &&
      graph.sectors[graph.sides[line.front].sector],
  );
  const used = new Set(lines.flatMap((line) => [line.from, line.to]));
  const vertexIds = Object.keys(graph.vertices).filter((id) => used.has(id));
  const vertexIndex = new Map(vertexIds.map((id, index) => [id, index]));
  const vertices = vertexIds.map((id) => toDoom(graph.vertices[id]));
  const sectorIds = Object.keys(graph.sectors);
  const sectorIndex = new Map(sectorIds.map((id, index) => [id, index]));
  const backOf = (line: (typeof lines)[number]) =>
    line.back !== null &&
    graph.sides[line.back] &&
    sectorIndex.has(graph.sides[line.back].sector)
      ? line.back
      : null;
  const sidesUsed = new Set(
    lines.flatMap((line) => [line.front, backOf(line) ?? []].flat()),
  );
  const sideIds = Object.keys(graph.sides).filter((id) => sidesUsed.has(id));
  const sideIndex = new Map(sideIds.map((id, index) => [id, index]));

  const nodeLines: NodeLine[] = lines.map((line) => {
    const back = backOf(line);
    return {
      start: vertexIndex.get(line.from) ?? 0,
      end: vertexIndex.get(line.to) ?? 0,
      frontSector: sectorIndex.get(graph.sides[line.front].sector) ?? 0,
      backSector:
        back === null ? null : (sectorIndex.get(graph.sides[back].sector) ?? 0),
    };
  });
  const bsp = buildNodes(vertices, nodeLines);

  const things = lumpWriter();
  for (const thing of Object.values(graph.things)) {
    const at = toDoom(thing);
    things
      .int16(at.x)
      .int16(at.y)
      .int16(thing.angle)
      .int16(thing.type)
      .int16(thing.flags);
  }

  const linedefs = lumpWriter();
  for (const [index, line] of lines.entries()) {
    const back = backOf(line);
    linedefs
      .int16(nodeLines[index].start)
      .int16(nodeLines[index].end)
      .int16(line.flags)
      .int16(line.special)
      .int16(line.tag)
      .int16(sideIndex.get(line.front) ?? noSidedef)
      .int16(back === null ? noSidedef : (sideIndex.get(back) ?? noSidedef));
  }

  const sidedefs = lumpWriter();
  for (const id of sideIds) {
    const side = graph.sides[id];
    sidedefs
      .int16(side.offsetX)
      .int16(side.offsetY)
      .name(side.upper)
      .name(side.lower)
      .name(side.middle)
      .int16(sectorIndex.get(side.sector) ?? 0);
  }

  const vertexes = lumpWriter();
  for (const vertex of bsp.vertices) vertexes.int16(vertex.x).int16(vertex.y);

  const segs = lumpWriter();
  for (const seg of bsp.segs) {
    const line = nodeLines[seg.line];
    const from = vertices[seg.side === 0 ? line.start : line.end];
    const to = vertices[seg.side === 0 ? line.end : line.start];
    const radians = Math.atan2(to.y - from.y, to.x - from.x);
    const turn =
      (radians < 0 ? radians + Math.PI * 2 : radians) / (Math.PI * 2);
    segs
      .int16(seg.start)
      .int16(seg.end)
      .int16(turn * 65536)
      .int16(seg.line)
      .int16(seg.side)
      .int16(seg.offset);
  }

  const ssectors = lumpWriter();
  for (const subsector of bsp.subsectors) {
    ssectors.int16(subsector.count).int16(subsector.first);
  }

  const nodes = lumpWriter();
  for (const node of bsp.nodes) {
    nodes
      .int16(node.x)
      .int16(node.y)
      .int16(node.dx)
      .int16(node.dy)
      .box(node.rightBox)
      .box(node.leftBox)
      .int16(node.rightChild)
      .int16(node.leftChild);
  }

  const sectors = lumpWriter();
  for (const id of sectorIds) {
    const sector = graph.sectors[id];
    sectors
      .int16(sector.floor)
      .int16(sector.ceiling)
      .name(sector.floorTexture)
      .name(sector.ceilingTexture)
      .int16(sector.light)
      .int16(sector.special)
      .int16(sector.tag);
  }

  const blockmap = lumpWriter();
  for (const word of buildBlockmap(
    nodeLines.map((line) => ({
      start: vertices[line.start],
      end: vertices[line.end],
    })),
  ) ?? []) {
    blockmap.int16(word);
  }

  const lumps = [
    { name: slot, data: new Uint8Array() },
    { name: "THINGS", data: things.finish() },
    { name: "LINEDEFS", data: linedefs.finish() },
    { name: "SIDEDEFS", data: sidedefs.finish() },
    { name: "VERTEXES", data: vertexes.finish() },
    { name: "SEGS", data: segs.finish() },
    { name: "SSECTORS", data: ssectors.finish() },
    { name: "NODES", data: nodes.finish() },
    { name: "SECTORS", data: sectors.finish() },
    {
      name: "REJECT",
      data: new Uint8Array(Math.ceil(sectorIds.length ** 2 / 8)),
    },
    { name: "BLOCKMAP", data: blockmap.finish() },
  ];
  for (const { lump, size, what, limit } of formatLimits) {
    const count =
      (lumps.find((item) => item.name === lump)?.data.length ?? 0) / size;
    if (count > limit) throw new Error(formatLimitMessage(what, count, limit));
  }
  return lumps;
}

// A map's own lumps build it byte for byte while they still read back as
// exactly its records.
const checkedSources = new WeakMap<MapGraph, Lump[] | null>();

function sourceLumps(graph: MapGraph) {
  if (!graph.source) return null;
  if (checkedSources.has(graph)) return checkedSources.get(graph) ?? null;
  const lumps = readSource(graph);
  checkedSources.set(graph, lumps);
  return lumps;
}

function readSource(graph: MapGraph) {
  const lumps = (graph.source ?? []).map((lump) => ({
    name: lump.name,
    data: lumpData(lump),
  }));
  if (
    !getIsWholeMap(
      lumps.map((lump) => ({ name: lump.name, size: lump.data.length })),
    )
  ) {
    return null;
  }
  try {
    const [level] = readMaps([
      {
        name: "source.wad",
        data: packWad([{ name: "MAP01", data: new Uint8Array() }, ...lumps]),
      },
    ]);
    return sameRecords(graphFromDoom(level), graph) ? lumps : null;
  } catch {
    return null;
  }
}

function sameRecords(a: MapGraph, b: MapGraph) {
  return recordsKey(a) === recordsKey(b);
}

// A sector's name is the editor's own and never reaches the WAD. Records
// compare in their stored order, field by field.
function recordsKey(graph: MapGraph) {
  return JSON.stringify(
    [graph.vertices, graph.lines, graph.sides, graph.sectors, graph.things].map(
      (kind) =>
        Object.entries(kind).map(([id, record]) => [
          id,
          Object.entries(record as object)
            .filter(([field]) => field !== "name")
            .toSorted(([x], [y]) => (x < y ? -1 : 1)),
        ]),
    ),
  );
}

function toDoom(point: Point): Point {
  return { x: Math.round(point.x), y: -Math.round(point.y) };
}

function lumpWriter() {
  const bytes: number[] = [];
  const writer = {
    int16(value: number) {
      const word = Math.round(value) & 0xffff;
      bytes.push(word & 0xff, word >> 8);
      return writer;
    },
    name(value: string) {
      for (let index = 0; index < 8; index += 1) {
        bytes.push(value.charCodeAt(index) || 0);
      }
      return writer;
    },
    box(box: Box) {
      return writer
        .int16(box.top)
        .int16(box.bottom)
        .int16(box.left)
        .int16(box.right);
    },
    finish: () => Uint8Array.from(bytes),
  };
  return writer;
}
