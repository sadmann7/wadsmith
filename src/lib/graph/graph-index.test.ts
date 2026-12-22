import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import type { Point } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import { readMaps } from "@/lib/wad/read-map";

import type { MapGraph } from "./types";

import {
  drawStroke,
  joinSectors,
  mergeSectors,
  moveSector,
  moveVertices,
  splitLine,
  updateLine,
  updateSector,
} from "./commands";
import { graphFromDoom, graphFromRooms } from "./convert";
import { areaOf, graphIndex, idsNear } from "./graph-index";
import { sectorRegions } from "./regions";
import { roomsView } from "./rooms-view";
import { checkGraphChange } from "./storage";
import { twoRooms } from "./test-maps";

const wad = new Uint8Array(
  readFileSync(
    resolve(import.meta.dirname, "../wad/fixtures/freedoom1-e1m8-e3m3.wad"),
  ),
);
const levels = readMaps([{ name: "freedoom1.wad", data: wad }]);

describe("carrying what a graph's records work out to from edit to edit", () => {
  it.each(levels)(
    "matches starting over on $slot",
    { timeout: 60_000 },
    (level) => {
      const random = randomFrom(level.lines.length);
      const past = [graphFromDoom(level)];
      roomsView(past[0]);
      for (let step = 0; step < 24; step += 1) {
        const graph = defined(past.at(-1));
        if (random() < 0.2 && past.length > 1) past.pop();
        else past.push(edited(graph, random));
        if (random() < 0.3) continue;
        const now = defined(past.at(-1));
        expectSame(now);
      }
    },
  );
});

function randomFrom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

function edited(graph: MapGraph, random: () => number): MapGraph {
  const pick = (records: object) => {
    const ids = Object.keys(records);
    return ids[Math.floor(random() * ids.length)];
  };
  const near = (point: Point, size: number) => ({
    x: point.x + Math.round((random() - 0.5) * size),
    y: point.y + Math.round((random() - 0.5) * size),
  });
  const vertex = pick(graph.vertices);
  const at = graph.vertices[vertex];
  const kind = Math.floor(random() * 9);
  if (kind === 0) return moveVertices(graph, { [vertex]: near(at, 64) });
  if (kind === 1) {
    return moveVertices(graph, {
      [vertex]: graph.vertices[pick(graph.vertices)],
    });
  }
  if (kind === 2) return moveSector(graph, pick(graph.sectors), { x: 8, y: 8 });
  if (kind === 3) {
    return updateSector(graph, pick(graph.sectors), { special: 9, light: 40 });
  }
  if (kind === 4) return updateLine(graph, pick(graph.lines), { special: 1 });
  if (kind === 5) return splitLine(graph, pick(graph.lines), at).graph;
  const line = graph.lines[pick(graph.lines)];
  if (kind === 6 && line.back) {
    const ids = [graph.sides[line.front].sector, graph.sides[line.back].sector];
    const join = random() < 0.5 ? joinSectors : mergeSectors;
    return join(graph, ids) ?? graph;
  }
  return drawStroke(graph, [near(at, 32), near(at, 400), near(at, 400)]).graph;
}

function expectSame(graph: MapGraph) {
  const index = graphIndex(graph);
  const view = roomsView(graph);
  const vertexLines = new Map<string, string[]>();
  for (const [id, line] of Object.entries(graph.lines)) {
    for (const end of new Set([line.from, line.to])) {
      vertexLines.set(end, [...(vertexLines.get(end) ?? []), id]);
    }
    const a = graph.vertices[line.from];
    const b = graph.vertices[line.to];
    if (!idsNear(index.lineGrid, areaOf(a, b)).has(id)) {
      throw new Error(`${id} isn't found where it is.`);
    }
  }
  expect(sorted(index.vertexLines)).toEqual(sorted(vertexLines));
  for (const [id, vertex] of Object.entries(graph.vertices)) {
    if (!idsNear(index.vertexGrid, areaOf(vertex, vertex)).has(id)) {
      throw new Error(`${id} isn't found where it is.`);
    }
  }
  expect(Object.fromEntries(index.regions)).toEqual(
    Object.fromEntries(sectorRegions(graph)),
  );
  const fresh = roomsView(structuredClone(graph));
  expect(view.map).toEqual(fresh.map);
  expect(view.sideRooms).toEqual(fresh.sideRooms);
  expect(view.lines).toEqual(fresh.lines);
  // Leaves the graph under test as the one the next edit starts from.
  graphIndex(graph);
}

function sorted(lists: Map<string, string[]>) {
  return Object.fromEntries(
    [...lists].map(([id, items]) => [id, items.toSorted()]),
  );
}

it("refuses a side two lines share, however often it's asked", () => {
  const [first, ...others] = Object.keys(graphFromRooms(twoRooms).lines);
  for (const other of others) {
    const graph = graphFromRooms(twoRooms);
    const side = graph.lines[other].front;
    for (const end of ["front", "back"]) {
      const line = { ...graph.lines[first], [end]: side };
      const lines = { ...graph.lines, [first]: line };
      expect(() => checkGraphChange(graph, { ...graph, lines })).toThrow(
        /share one side/,
      );
    }
  }
});
