import { expect, it } from "vitest";

import type { MapIssue } from "@/lib/map/validate";

import { testMap } from "@/lib/map/test-map";

import { selectionProblems } from "./selection-problems";

const [start, corridor] = testMap.sectors;
const thing = testMap.things.find((item) => item.kind === "player");
const wall = `${start.vertices[0]}|${start.vertices[1]}`;
const issues: MapIssue[] = [
  { id: "room", message: "Room problem", target: start.id },
  { id: "thing", message: "Thing problem", target: thing?.id },
  { id: "wall", message: "Wall problem", target: wall },
  { id: "other", message: "Corridor problem", target: corridor.id },
  { id: "map", message: "Map problem" },
];

it("takes in a room's own problems and those of what stands in it", () => {
  const found = selectionProblems(testMap, issues, {
    kind: "rooms",
    ids: [start.id],
  });
  expect(found.map(({ issue }) => issue.id)).toEqual(["room", "thing", "wall"]);
  expect(found.every(({ room }) => room === null)).toBe(true);
});

it("names the room each problem sits in when several are selected", () => {
  const found = selectionProblems(testMap, issues, {
    kind: "rooms",
    ids: [start.id, corridor.id],
  });
  expect(found.find(({ issue }) => issue.id === "other")?.room).toBe(
    corridor.name,
  );
});

it("matches a wall or thing by its own key", () => {
  expect(
    selectionProblems(testMap, issues, { kind: "targets", ids: [wall] }).map(
      ({ issue }) => issue.id,
    ),
  ).toEqual(["wall"]);
});
