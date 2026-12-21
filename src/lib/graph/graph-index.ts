import type { Box } from "@/lib/map/geometry";
import type { Point } from "@/lib/map/types";

import type { MapGraph } from "./types";

import { type Region, sectorRegions } from "./regions";

export type Counted = "vertices" | "lines" | "sides" | "sectors";

interface Grid {
  cells: Map<number, string[]>;
  // Items too long to file under every cell they cross.
  wide: string[];
}

// What finding a record by place or by its neighbors needs, so an edit reads
// only the records around it.
export interface GraphIndex {
  graph: MapGraph;
  vertexLines: Map<string, string[]>;
  sideLines: Map<string, string>;
  // The lines with a side in each sector.
  sectorLines: Map<string, string[]>;
  vertexGrid: Grid;
  lineGrid: Grid;
  // The highest number an id of each collection has.
  highest: Record<Counted, number>;
  // A sector keeps the same list of regions until an edit reaches it or a
  // sector beside it.
  regions: Map<string, Region[]>;
}

const indexes = new WeakMap<MapGraph, GraphIndex>();
let last: GraphIndex | null = null;

// The index of a graph, worked out from the last one asked for when the two
// share most of their records.
export function graphIndex(graph: MapGraph): GraphIndex {
  const cached = indexes.get(graph);
  if (cached) {
    last = cached;
    return cached;
  }
  return keep(
    (last && nextIndex(last, graph, changesTo(last.graph, graph))) ??
      firstIndex(graph),
  );
}

type Changed = Record<Counted, string[]>;

// The index of a graph whose changed records are already known.
export function carryIndex(from: GraphIndex, graph: MapGraph, to: Changed) {
  keep(nextIndex(from, graph, to) ?? firstIndex(graph));
}

// The ids filed in the cells the area touches. Some lie outside the area.
export function idsNear({ cells, wide }: Grid, area: Box) {
  const { left, right, top, bottom } = cellsOf(area);
  const found = new Set(wide);
  if ((right - left + 1) * (bottom - top + 1) > cells.size) {
    for (const ids of cells.values()) for (const id of ids) found.add(id);
    return found;
  }
  for (let x = left; x <= right; x += 1) {
    for (let y = top; y <= bottom; y += 1) {
      for (const id of cells.get(cellKey(x, y)) ?? []) found.add(id);
    }
  }
  return found;
}

export function areaOf(a: Point, b: Point, margin = 0): Box {
  return {
    left: Math.min(a.x, b.x) - margin,
    right: Math.max(a.x, b.x) + margin,
    top: Math.min(a.y, b.y) - margin,
    bottom: Math.max(a.y, b.y) + margin,
  };
}

const counted: Counted[] = ["vertices", "lines", "sides", "sectors"];

function firstIndex(graph: MapGraph): GraphIndex {
  const vertexGrid: Grid = { cells: new Map(), wide: [] };
  const lineGrid: Grid = { cells: new Map(), wide: [] };
  const vertexLines = new Map<string, string[]>();
  const sideLines = new Map<string, string>();
  const sectorLines = new Map<string, string[]>();
  for (const [id, vertex] of Object.entries(graph.vertices)) {
    file(vertexGrid, id, areaOf(vertex, vertex));
  }
  for (const [id, line] of Object.entries(graph.lines)) {
    for (const end of new Set([line.from, line.to])) {
      const lines = vertexLines.get(end);
      if (lines) lines.push(id);
      else vertexLines.set(end, [id]);
    }
    sideLines.set(line.front, id);
    if (line.back !== null) sideLines.set(line.back, id);
    for (const sector of sectorsBeside(graph, id)) {
      const lines = sectorLines.get(sector);
      if (lines) lines.push(id);
      else sectorLines.set(sector, [id]);
    }
    const area = lineArea(graph, id);
    if (area) file(lineGrid, id, area);
  }
  return {
    graph,
    vertexLines,
    sideLines,
    sectorLines,
    vertexGrid,
    lineGrid,
    highest: Object.fromEntries(
      counted.map((name) => [name, highestIn(graph[name])]),
    ) as GraphIndex["highest"],
    regions: sectorRegions(graph),
  };
}

function sectorsBeside(graph: MapGraph, lineId: string) {
  const sectors = new Set<string>();
  const line = graph.lines[lineId];
  if (!line) return sectors;
  for (const side of [line.front, line.back]) {
    const sector = side === null ? undefined : graph.sides[side]?.sector;
    if (sector !== undefined) sectors.add(sector);
  }
  return sectors;
}

function lineArea(graph: MapGraph, id: string) {
  const { from, to } = graph.lines[id];
  const [a, b] = [graph.vertices[from], graph.vertices[to]];
  return a && b ? areaOf(a, b) : null;
}

export function idNumber(id: string) {
  return Number(/^[a-z](\d+)[a-z]*$/.exec(id)?.[1] ?? 0);
}

function highestIn(records: object) {
  let highest = 0;
  for (const id of Object.keys(records)) {
    const number = idNumber(id);
    if (number > highest) highest = number;
  }
  return highest;
}

// Past this many changed records, starting over is quicker.
const mostChanges = 2000;

function nextIndex(
  from: GraphIndex,
  graph: MapGraph,
  changed: Changed,
): GraphIndex | null {
  const old = from.graph;
  const { vertices, lines, sides } = changed;
  if (vertices.length + lines.length + sides.length > mostChanges) return null;

  const touched = new Set<string>();
  const facing = new Map<string, Set<string>>();
  const touch = (at: MapGraph, line: string | undefined) => {
    if (line === undefined) return;
    for (const sector of sectorsBeside(at, line)) {
      touched.add(sector);
      if (at !== graph) continue;
      const lines = facing.get(sector) ?? new Set();
      facing.set(sector, lines.add(line));
    }
  };

  const vertexGrid = copyGrid(from.vertexGrid, vertices.length > 0);
  const lineGrid = copyGrid(
    from.lineGrid,
    vertices.length > 0 || lines.length > 0,
  );
  const vertexLines =
    lines.length > 0 ? new Map(from.vertexLines) : from.vertexLines;
  const sideLines = lines.length > 0 ? new Map(from.sideLines) : from.sideLines;

  const moved = new Set(lines);
  for (const id of vertices) {
    const before = old.vertices[id];
    const after = graph.vertices[id];
    if (before) unfile(vertexGrid, id, areaOf(before, before));
    if (after) file(vertexGrid, id, areaOf(after, after));
    for (const line of from.vertexLines.get(id) ?? []) moved.add(line);
  }
  for (const id of moved) {
    touch(old, id);
    if (old.lines[id]) {
      const area = lineArea(old, id);
      if (area) unfile(lineGrid, id, area);
    }
  }
  for (const id of lines) {
    const line = old.lines[id];
    if (!line) continue;
    for (const end of new Set([line.from, line.to])) {
      const rest = (vertexLines.get(end) ?? []).filter((item) => item !== id);
      if (rest.length > 0) vertexLines.set(end, rest);
      else vertexLines.delete(end);
    }
    sideLines.delete(line.front);
    if (line.back !== null) sideLines.delete(line.back);
  }
  for (const id of lines) {
    const line = graph.lines[id];
    if (!line) continue;
    for (const end of new Set([line.from, line.to])) {
      vertexLines.set(end, [...(vertexLines.get(end) ?? []), id]);
    }
    sideLines.set(line.front, id);
    if (line.back !== null) sideLines.set(line.back, id);
  }
  for (const id of moved) {
    touch(graph, id);
    if (graph.lines[id]) {
      const area = lineArea(graph, id);
      if (area) file(lineGrid, id, area);
    }
  }
  for (const id of sides) {
    if (old.sides[id]?.sector === graph.sides[id]?.sector) continue;
    touch(old, from.sideLines.get(id));
    touch(graph, sideLines.get(id));
  }

  const sectorLines = sectorLinesAfter(from, graph, facing, touched);
  const regions = touched.size > 0 ? new Map(from.regions) : from.regions;
  for (const id of touched) {
    const found = sectorRegions(
      graph,
      new Set([id]),
      sectorLines.get(id) ?? [],
    );
    const list = found.get(id);
    if (list) regions.set(id, list);
    else regions.delete(id);
  }
  return {
    graph,
    vertexLines,
    sideLines,
    sectorLines,
    vertexGrid,
    lineGrid,
    highest: Object.fromEntries(
      counted.map((name) => [
        name,
        nextHighest(from.highest[name], changed[name], graph[name]),
      ]),
    ) as GraphIndex["highest"],
    regions,
  };
}

// Rooms of a sector that are the same size are numbered in line order, so
// each sector's lines stay in the order the map has them.
function sectorLinesAfter(
  from: GraphIndex,
  graph: MapGraph,
  facing: Map<string, Set<string>>,
  touched: Set<string>,
) {
  if (touched.size === 0) return from.sectorLines;
  const sectorLines = new Map(from.sectorLines);
  const unordered = new Map<string, Set<string>>();
  for (const id of touched) {
    const kept = (sectorLines.get(id) ?? []).filter((line) =>
      sectorsBeside(graph, line).has(id),
    );
    const lines = new Set([...kept, ...(facing.get(id) ?? [])]);
    if (lines.size > kept.length) unordered.set(id, lines);
    if (lines.size > 0) sectorLines.set(id, kept);
    else sectorLines.delete(id);
  }
  if (unordered.size === 0) return sectorLines;
  const wanted = new Set([...unordered.values()].flatMap((ids) => [...ids]));
  const ordered = Object.keys(graph.lines).filter((id) => wanted.has(id));
  for (const [id, lines] of unordered) {
    sectorLines.set(
      id,
      ordered.filter((line) => lines.has(line)),
    );
  }
  return sectorLines;
}

function copyGrid(grid: Grid, isChanged: boolean): Grid {
  return isChanged ? { cells: new Map(grid.cells), wide: grid.wide } : grid;
}

function nextHighest(highest: number, changed: string[], records: object) {
  let next = highest;
  for (const id of changed) {
    const number = idNumber(id);
    if (Object.hasOwn(records, id)) next = Math.max(next, number);
    else if (number === highest) return highestIn(records);
  }
  return next;
}

function keep(index: GraphIndex) {
  indexes.set(index.graph, index);
  last = index;
  return index;
}

function changesTo(from: MapGraph, to: MapGraph): Changed {
  return {
    vertices: changedKeys(from.vertices, to.vertices),
    lines: changedKeys(from.lines, to.lines),
    sides: changedKeys(from.sides, to.sides),
    sectors: changedKeys(from.sectors, to.sectors),
  };
}

// The ids whose record is another object now, was added or is gone.
export function changedKeys<T>(
  from: Record<string, T>,
  to: Record<string, T>,
): string[] {
  if (from === to) return [];
  const changed: string[] = [];
  const now = Object.keys(to);
  let kept = 0;
  for (const id of now) {
    const old = from[id];
    if (old !== undefined) kept += 1;
    if (old !== to[id]) changed.push(id);
  }
  const before = Object.keys(from);
  if (before.length > kept) {
    for (const id of before) if (to[id] === undefined) changed.push(id);
  }
  return changed;
}

const mostCells = 64;

// A grid's lists may be shared with the index it came from, so a change
// writes a new list.
function file(grid: Grid, id: string, area: Box) {
  const { left, right, top, bottom } = cellsOf(area);
  if ((right - left + 1) * (bottom - top + 1) > mostCells) {
    grid.wide = [...grid.wide, id];
    return;
  }
  for (let x = left; x <= right; x += 1) {
    for (let y = top; y <= bottom; y += 1) {
      const key = cellKey(x, y);
      grid.cells.set(key, [...(grid.cells.get(key) ?? []), id]);
    }
  }
}

function unfile(grid: Grid, id: string, area: Box) {
  const { left, right, top, bottom } = cellsOf(area);
  if ((right - left + 1) * (bottom - top + 1) > mostCells) {
    grid.wide = grid.wide.filter((item) => item !== id);
    return;
  }
  for (let x = left; x <= right; x += 1) {
    for (let y = top; y <= bottom; y += 1) {
      const key = cellKey(x, y);
      const ids = (grid.cells.get(key) ?? []).filter((item) => item !== id);
      if (ids.length > 0) grid.cells.set(key, ids);
      else grid.cells.delete(key);
    }
  }
}

const cellRow = 4096;

function cellKey(x: number, y: number) {
  return (x + cellRow / 2) * cellRow + y + cellRow / 2;
}

const cellSize = 256;

function cellsOf({ left, right, top, bottom }: Box) {
  return {
    left: Math.floor(left / cellSize),
    right: Math.floor(right / cellSize),
    top: Math.floor(top / cellSize),
    bottom: Math.floor(bottom / cellSize),
  };
}
