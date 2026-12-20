import { describe, expect, it } from "vitest";

import type { GameMap } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import { checkMap, getHasExit } from "@/lib/map/checks";
import { validateMap } from "@/lib/map/validate";

import type { GraphLine } from "./types";

import { convertToGraph } from "./model";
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
    const map = graphMap({
      ...graph,
      lines: { ...graph.lines, [id]: { ...line, special: 97, tag: 7 } },
      sectors: {
        ...graph.sectors,
        unseen: { ...Object.values(graph.sectors)[0], tag: 7 },
      },
    });
    expect(
      validateMap(map).filter((issue) => issue.id.startsWith("line-")),
    ).toEqual([]);
    const [shown] = Object.keys(graph.sectors);
    const shared = graphMap({
      ...defined(map.graph),
      sectors: {
        ...defined(map.graph).sectors,
        [shown]: { ...graph.sectors[shown], tag: 7 },
      },
    });
    expect(
      validateMap(shared).filter((issue) => issue.id.startsWith("line-")),
    ).toEqual([]);
    const alone = graphMap({
      ...graph,
      lines: defined(map.graph).lines,
      sectors: {
        ...graph.sectors,
        [shown]: { ...graph.sectors[shown], tag: 7 },
      },
    });
    expect(validateMap(alone).map((issue) => issue.id.split(":")[0])).toEqual([
      "line-teleport",
    ]);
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
