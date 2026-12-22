import type { MapGraph } from "./types";

import { type GraphDraft, partAround, recordOf } from "./graph-draft";
import { graphIndex } from "./graph-index";
import { type Region, sectorRegions } from "./regions";

// Whether an edit leaves a floor open that was closed, or makes a sector whose
// floor isn't. An imported map can hold open floors already, and those stay as
// they are.
export function opensFloor(before: MapGraph, after: MapGraph) {
  const { regions: old } = graphIndex(before);
  const { regions } = graphIndex(after);
  return Object.keys(after.sectors).some((sector) => {
    const floors = regions.get(sector);
    return Object.hasOwn(before.sectors, sector)
      ? floors !== old.get(sector) &&
          getIsWhole(before, sector) &&
          !getIsWhole(after, sector)
      : !getIsWhole(after, sector) || !hasArea(floors);
  });
}

// The same for an edit that isn't finished, reading only what it reaches.
export function draftOpensFloor(draft: GraphDraft) {
  const { index, changes } = draft;
  const { graph } = index;
  const reached = new Set<string>(changes.sectors.keys());
  const lines = new Set(changes.lines.keys());
  for (const vertex of changes.vertices.keys()) {
    for (const line of index.vertexLines.get(vertex) ?? []) lines.add(line);
  }
  const sides = new Set(changes.sides.keys());
  for (const id of lines) {
    for (const line of [graph.lines[id], recordOf(draft, "lines", id)]) {
      if (line) sides.add(line.front);
      if (line?.back) sides.add(line.back);
    }
  }
  for (const id of sides) {
    for (const side of [graph.sides[id], recordOf(draft, "sides", id)]) {
      if (side) reached.add(side.sector);
    }
  }
  const part = partAround(draft, reached);
  const regions = sectorRegions(part, reached);
  const facing = new Map<string, string[]>();
  for (const [id, { sector }] of Object.entries(part.sides)) {
    const ids = facing.get(sector);
    if (ids) ids.push(id);
    else facing.set(sector, [id]);
  }
  return [...reached].some((sector) => {
    if (!recordOf(draft, "sectors", sector)) return false;
    const floors = regions.get(sector);
    const isWhole = getIsClosed(floors, facing.get(sector) ?? []);
    return Object.hasOwn(graph.sectors, sector)
      ? !isWhole && getIsWhole(graph, sector)
      : !isWhole || !hasArea(floors);
  });
}

function getIsWhole(graph: MapGraph, sector: string) {
  const { regions, sectorLines } = graphIndex(graph);
  const sides = (sectorLines.get(sector) ?? []).flatMap((id) => {
    const { front, back } = graph.lines[id];
    return back === null ? [front] : [front, back];
  });
  return getIsClosed(
    regions.get(sector),
    sides.filter((side) => graph.sides[side].sector === sector),
  );
}

// Whether every wall of a sector is part of a floor that closes. A line that
// sticks out into empty space is part of none.
function getIsClosed(floors: Region[] = [], sides: string[]) {
  const loops = floors.flatMap(({ outline, holes, loose }) => [
    outline,
    ...holes,
    ...loose,
  ]);
  const walls = new Set(loops.flatMap((loop) => loop.sides));
  return (
    loops.length > 0 &&
    loops.every((loop) => loop.closed) &&
    sides.every((side) => walls.has(side))
  );
}

function hasArea(floors: Region[] = []) {
  return floors.some(({ outline }) => outline.area >= 1);
}
