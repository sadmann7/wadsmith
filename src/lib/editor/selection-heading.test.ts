import { expect, it } from "vitest";

import { selectionHeading } from "./selection-heading";

const room = { name: "Hall", meta: "Sector · 4 walls" };

it("names several rooms by their count", () => {
  expect(selectionHeading({ things: 0, lines: 0, rooms: 4, room })).toEqual({
    title: "4 rooms",
    meta: "Changes apply to every selected room",
  });
  expect(selectionHeading({ things: 0, lines: 0, rooms: 4 })).toEqual({
    title: "4 rooms",
    meta: "Changes apply to every selected room",
  });
});

it("names one room by its name", () => {
  expect(selectionHeading({ things: 0, lines: 0, rooms: 1, room })).toEqual({
    title: "Hall",
    meta: "Sector · 4 walls",
  });
  expect(selectionHeading({ things: 0, lines: 0, rooms: 0 })).toEqual({
    title: "Nothing selected",
    meta: "Click a room, line or thing on the map",
  });
});

it("names the part the inspector shows when rooms are mixed in", () => {
  const thing = { name: "Imp", meta: "Thing 01 · Enemies" };
  expect(selectionHeading({ things: 2, lines: 0, rooms: 3 }).title).toBe(
    "2 things",
  );
  expect(selectionHeading({ things: 1, thing, lines: 0, rooms: 3 })).toEqual({
    title: "Imp",
    meta: thing.meta,
  });
  expect(selectionHeading({ things: 0, lines: 5, rooms: 3 })).toEqual({
    title: "5 lines",
    meta: "Changes apply to every selected line",
  });
  expect(
    selectionHeading({
      switchTarget: "Not connected",
      things: 0,
      lines: 0,
      rooms: 3,
    }),
  ).toEqual({ title: "Switch", meta: "Not connected" });
  expect(
    selectionHeading({
      things: 0,
      lines: 0,
      rooms: 3,
      placing: "Pick a thing to place",
    }),
  ).toEqual({ title: "Things", meta: "Pick a thing to place" });
  const line = { name: "Wall", meta: "128 long · Room 1" };
  expect(
    selectionHeading({
      things: 0,
      lines: 1,
      line,
      rooms: 1,
      placing: "Pick a thing to place",
    }),
  ).toEqual({ title: "Wall", meta: "128 long · Room 1" });
});
