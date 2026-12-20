import { describe, expect, it } from "vitest";

import type { GameMap } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import { runAgentAction } from "@/lib/editor/agent-actions";
import { checkMap, getHasExit } from "@/lib/map/checks";
import { wallKey } from "@/lib/map/geometry";
import { testMap } from "@/lib/map/test-map";
import { validateMap } from "@/lib/map/validate";

import type { GraphLine } from "./types";

import { convertToGraph } from "./model";
import { landRoomEdit } from "./room-edits";
import { graphMap, lineBlocks } from "./rooms-view";
import { liftMap } from "./test-maps";

const kinds = (map: GameMap) =>
  checkMap(map)
    .filter((issue) => issue.id.endsWith(":copy"))
    .map(({ id, severity, message }) => ({ id, severity, message }));

describe("checks on linedefs and sectors", () => {
  const base = converted(liftMap);

  it("finds an exit on a line the rooms don't show", () => {
    expect(getHasExit(base)).toBe(false);
    const { map } = withHiddenLine(base, { special: 11 });
    expect(Object.keys(map.lines ?? {})).not.toContain("copy");
    expect(getHasExit(map)).toBe(true);
    expect(checkMap(map).map((issue) => issue.id)).not.toContain("no-exit");
  });

  it("finds an exit in a sector that ends the level", () => {
    const graph = defined(base.graph);
    const [id] = Object.keys(graph.sectors);
    expect(
      getHasExit({
        ...base,
        sectors: [],
        graph: {
          ...graph,
          sectors: {
            ...graph.sectors,
            [id]: { ...graph.sectors[id], special: 11 },
          },
        },
      }),
    ).toBe(true);
  });

  it("warns about a press-to-open door with no sector behind it", () => {
    const { map, index } = withHiddenLine(base, { special: 1 });
    expect(validateMap(map)).toEqual([]);
    expect(kinds(map)).toEqual([
      {
        id: "line-door:copy",
        severity: "warning",
        message: `Linedef ${index}: a press-to-open door needs a sector behind the line.`,
      },
    ]);
  });

  it("warns about a switch with no tag, and one whose tag no sector has", () => {
    expect(kinds(withHiddenLine(base, { special: 63 }).map)).toMatchObject([
      { id: "line-target:copy", severity: "warning" },
    ]);
    expect(
      kinds(withHiddenLine(base, { special: 63, tag: 9 }).map),
    ).toMatchObject([{ id: "line-tag:copy", severity: "warning" }]);
  });

  it("warns about a teleporter with no destination in its sector", () => {
    const graph = defined(base.graph);
    const [id] = Object.keys(graph.sectors);
    const tagged: GameMap = graphMap(
      {
        ...graph,
        sectors: { ...graph.sectors, [id]: { ...graph.sectors[id], tag: 5 } },
      },
      { name: base.name },
    );
    const { map } = withHiddenLine(tagged, { special: 97, tag: 5 });
    expect(kinds(map)).toMatchObject([
      { id: "line-teleport:copy", severity: "warning" },
    ]);
    const spot = defined(map.things.find((thing) => thing.kind === "player"));
    const landing = graphMap(
      {
        ...defined(map.graph),
        things: {
          ...defined(map.graph).things,
          landing: { x: spot.x, y: spot.y, type: 14, angle: 0, flags: 7 },
        },
      },
      { name: base.name },
    );
    expect(kinds(landing)).toEqual([]);
  });

  it("says nothing about a hidden line whose special has what it needs", () => {
    const graph = defined(base.graph);
    const [id] = Object.keys(graph.sectors);
    const tagged = graphMap(
      {
        ...graph,
        sectors: { ...graph.sectors, [id]: { ...graph.sectors[id], tag: 5 } },
      },
      { name: base.name },
    );
    expect(kinds(withHiddenLine(tagged, { special: 63, tag: 5 }).map)).toEqual(
      [],
    );
  });

  it("lets a shown teleporter land in a sector the rooms don't show", () => {
    const graph = defined(base.graph);
    const [id, line] = defined(
      Object.entries(graph.lines).find(([, item]) => item.back !== null),
    );
    const [shown] = Object.keys(graph.sectors);
    const lines = { ...graph.lines, [id]: { ...line, special: 97, tag: 7 } };
    const unseen = { ...graph.sectors[shown], tag: 7 };
    const outside = { x: 5000, y: 5000, type: 14, angle: 0, flags: 7 };
    const found = (map: GameMap) =>
      validateMap(map)
        .filter((issue) => issue.id.startsWith("line-"))
        .map((issue) => issue.id.split(":")[0]);
    const hidden = { ...graph, lines, sectors: { ...graph.sectors, unseen } };
    expect(found(graphMap(hidden))).toEqual(["line-teleport"]);
    expect(
      found(graphMap({ ...hidden, things: { ...graph.things, outside } })),
    ).toEqual([]);
    const both = {
      ...hidden,
      sectors: {
        ...hidden.sectors,
        [shown]: { ...graph.sectors[shown], tag: 7 },
      },
    };
    expect(found(graphMap(both))).toEqual(["line-teleport"]);
    expect(
      found(graphMap({ ...both, things: { ...graph.things, outside } })),
    ).toEqual([]);
  });

  it("finds a teleporter's destination by a tag too high for a room to show", () => {
    const graph = defined(base.graph);
    const [id, line] = defined(
      Object.entries(graph.lines).find(([, item]) => item.back !== null),
    );
    const spot = defined(base.things.find((thing) => thing.kind === "player"));
    const at = graphMap({
      ...graph,
      lines: { ...graph.lines, [id]: { ...line, special: 97, tag: 40000 } },
      sectors: {
        ...graph.sectors,
        ...Object.fromEntries(
          Object.entries(graph.sectors).map(([key, value]) => [
            key,
            { ...value, tag: 40000 },
          ]),
        ),
      },
      things: {
        ...graph.things,
        landing: { x: spot.x, y: spot.y, type: 14, angle: 0, flags: 7 },
      },
    });
    expect(at.sectors.every((item) => item.tag === undefined)).toBe(true);
    expect(
      validateMap(at).filter((issue) => issue.id.startsWith("line-")),
    ).toEqual([]);
  });

  it("lets a teleporter be aimed at a room before the edit lands", () => {
    const map = converted(testMap);
    const wall = defined(
      Object.entries(defined(map.graph).lines).find(
        ([, line]) => line.back !== null,
      ),
    )[1];
    const target = defined(
      map.sectors.find(
        (room) =>
          !room.vertices.includes(wall.from) &&
          !room.vertices.includes(wall.to),
      ),
    );
    const result = runAgentAction(map, "setLineAction", {
      wall: wallKey(wall.from, wall.to),
      kind: "teleport",
      room: target.id,
    });
    const landed = landRoomEdit(map, result.map);
    if ("problem" in landed) throw new Error(landed.problem);
    expect(validateMap(landed.map)).toEqual([]);
    expect(
      Object.values(defined(landed.map.graph).things).some(
        (thing) => thing.type === 14,
      ),
    ).toBe(true);
  });

  it("lets a shown line act on a sector the rooms don't show", () => {
    const graph = defined(base.graph);
    const [id, line] = defined(
      Object.entries(graph.lines).find(([, item]) => item.back === null),
    );
    const lines = { ...graph.lines, [id]: { ...line, special: 63, tag: 7 } };
    const tags = (map: GameMap) =>
      validateMap(map).filter((issue) => issue.id.startsWith("line-tag:"));
    expect(tags(graphMap({ ...graph, lines }))).toHaveLength(1);
    expect(
      tags(
        graphMap({
          ...graph,
          lines,
          sectors: {
            ...graph.sectors,
            unseen: { ...Object.values(graph.sectors)[0], tag: 7 },
          },
        }),
      ),
    ).toEqual([]);
  });
});

function converted(map: GameMap) {
  const result = convertToGraph(map);
  if ("problem" in result) throw new Error(result.problem);
  return result.map;
}

// Two lines on one wall are lines the rooms can't show.
function withHiddenLine(map: GameMap, patch: Partial<GraphLine>) {
  const graph = defined(map.graph);
  const [, line] = defined(
    Object.entries(graph.lines).find(([, item]) => item.back === null),
  );
  return {
    map: graphMap(
      {
        ...graph,
        lines: {
          ...graph.lines,
          copy: { ...line, flags: lineBlocks, special: 0, tag: 0, ...patch },
        },
      },
      { name: map.name },
    ),
    index: Object.keys(graph.lines).length,
  };
}
