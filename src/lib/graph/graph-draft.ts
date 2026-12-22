import type { Box } from "@/lib/map/geometry";
import type { Point } from "@/lib/map/types";

import { idAfter } from "@/lib/map/edit";

import type { GraphLine, GraphSector, GraphSide, MapGraph } from "./types";

import {
  carryIndex,
  type Counted,
  graphIndex,
  type GraphIndex,
  idNumber,
  idsNear,
} from "./graph-index";

interface Records {
  vertices: Point;
  lines: GraphLine;
  sides: GraphSide;
  sectors: GraphSector;
}

type Changes = { [Name in Counted]: Map<string, Records[Name] | null> };

// Changes on top of a graph that is only copied when they are done, so an
// edit costs what it reaches and not the size of the map.
export interface GraphDraft {
  index: GraphIndex;
  changes: Changes;
  highest: Record<Counted, number>;
  // Whether two lines with different actions became one.
  isClashing: boolean;
}

export function draftOf(graph: MapGraph): GraphDraft {
  const index = graphIndex(graph);
  return {
    index,
    changes: {
      vertices: new Map(),
      lines: new Map(),
      sides: new Map(),
      sectors: new Map(),
    },
    highest: { ...index.highest },
    isClashing: false,
  };
}

export function finishDraft({ index, changes }: GraphDraft): MapGraph {
  const { graph } = index;
  const names = (Object.keys(changes) as Counted[]).filter(
    (name) => changes[name].size > 0,
  );
  if (names.length === 0) return graph;
  const next = {
    ...graph,
    ...Object.fromEntries(
      names.map((name) => [name, copied(graph[name], changes[name])]),
    ),
  };
  carryIndex(index, next, {
    vertices: [...changes.vertices.keys()],
    lines: [...changes.lines.keys()],
    sides: [...changes.sides.keys()],
    sectors: [...changes.sectors.keys()],
  });
  return next;
}

export function recordOf<Name extends Counted>(
  { index, changes }: GraphDraft,
  name: Name,
  id: string,
): Records[Name] | undefined {
  const changed = changes[name].get(id);
  if (changed !== undefined) return changed ?? undefined;
  const records = recordsOf(index.graph, name);
  return Object.hasOwn(records, id) ? records[id] : undefined;
}

export function known<Name extends Counted>(
  draft: GraphDraft,
  name: Name,
  id: string,
): Records[Name] {
  const record = recordOf(draft, name, id);
  if (!record) throw new Error(`The map has no ${name} ${id}.`);
  return record;
}

export function write<Name extends Counted>(
  { changes, highest }: GraphDraft,
  name: Name,
  id: string,
  record: Records[Name],
) {
  changes[name].set(id, record);
  highest[name] = Math.max(highest[name], idNumber(id));
}

export function drop({ changes }: GraphDraft, name: Counted, id: string) {
  changes[name].set(id, null);
}

const prefixes = { vertices: "v", lines: "l", sides: "d", sectors: "s" };

export function add<Name extends Counted>(
  draft: GraphDraft,
  name: Name,
  record: Records[Name],
) {
  const id = idAfter(
    prefixes[name],
    draft.highest[name],
    (item) => recordOf(draft, name, item) !== undefined,
  );
  write(draft, name, id, record);
  return id;
}

// The parts of the graph that some sectors' floors are traced from.
export function partAround(draft: GraphDraft, sectors: Iterable<string>) {
  const { index, changes } = draft;
  const part: Pick<MapGraph, "vertices" | "lines" | "sides"> = {
    vertices: {},
    lines: {},
    sides: {},
  };
  const lines = new Set(changes.lines.keys());
  for (const side of changes.sides.keys()) {
    const line = index.sideLines.get(side);
    if (line !== undefined) lines.add(line);
  }
  const around = [...sectors].flatMap((id) => index.sectorLines.get(id) ?? []);
  for (const id of inMapOrder(draft, new Set([...around, ...lines]))) {
    const line = recordOf(draft, "lines", id);
    if (!line) continue;
    part.lines[id] = line;
    for (const side of [line.front, line.back]) {
      if (side !== null) part.sides[side] = known(draft, "sides", side);
    }
    for (const end of [line.from, line.to]) {
      part.vertices[end] = known(draft, "vertices", end);
    }
  }
  return part;
}

const orders = new WeakMap<MapGraph, Map<string, number>>();

// Lines as the map lists them, with the ones an edit adds at the end.
export function inMapOrder({ index: { graph } }: GraphDraft, ids: Set<string>) {
  let order = orders.get(graph);
  if (!order) {
    order = new Map(Object.keys(graph.lines).map((id, at) => [id, at]));
    orders.set(graph, order);
  }
  const last = order.size;
  const placeOf = (id: string) => order.get(id) ?? last;
  return [...ids].sort((a, b) => placeOf(a) - placeOf(b));
}

export function linesAt(draft: GraphDraft, vertex: string) {
  const { index, changes } = draft;
  const ids = new Set(index.vertexLines.get(vertex));
  for (const id of changes.lines.keys()) ids.add(id);
  return [...ids].filter((id) => {
    const line = recordOf(draft, "lines", id);
    return line && (line.from === vertex || line.to === vertex);
  });
}

// Every line that may touch the area, and some that don't.
export function linesNear(draft: GraphDraft, area: Box) {
  const { index, changes } = draft;
  const ids = idsNear(index.lineGrid, area);
  for (const id of changes.lines.keys()) ids.add(id);
  for (const vertex of changes.vertices.keys()) {
    for (const id of index.vertexLines.get(vertex) ?? []) ids.add(id);
  }
  return [...ids].flatMap((id) => {
    const line = recordOf(draft, "lines", id);
    if (!line) return [];
    const a = recordOf(draft, "vertices", line.from);
    const b = recordOf(draft, "vertices", line.to);
    return a && b ? [{ id, line, a, b }] : [];
  });
}

export function verticesNear(draft: GraphDraft, area: Box) {
  const ids = idsNear(draft.index.vertexGrid, area);
  for (const id of draft.changes.vertices.keys()) ids.add(id);
  const found: [string, Point][] = [];
  for (const id of ids) {
    const vertex = recordOf(draft, "vertices", id);
    if (
      vertex &&
      vertex.x >= area.left &&
      vertex.x <= area.right &&
      vertex.y >= area.top &&
      vertex.y <= area.bottom
    ) {
      found.push([id, vertex]);
    }
  }
  return found;
}

function recordsOf<Name extends Counted>(graph: MapGraph, name: Name) {
  const records: { [Key in Counted]: Record<string, Records[Key]> } = graph;
  return records[name];
}

// A loop copies a record of thousands of ids in half the time a spread does.
function copied(records: object, changes: Map<string, unknown>) {
  const from = records as Record<string, unknown>;
  const next: Record<string, unknown> = {};
  for (const id of Object.keys(from)) {
    const change = changes.get(id);
    if (change === undefined) next[id] = from[id];
    else if (change !== null) next[id] = change;
  }
  for (const [id, change] of changes) {
    if (change !== null && !Object.hasOwn(from, id)) next[id] = change;
  }
  return next;
}
