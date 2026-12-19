import { expect, it } from "vitest";

import type { Thing } from "@/lib/map/types";

import { groupThings, nearbyThings } from "./thing-layer";

const things = Array.from({ length: 2500 }, (_, i): Thing => ({
  id: String(i),
  x: (i % 50) * 64,
  y: Math.floor(i / 50) * 64,
  kind: i === 0 ? "player" : "clip",
  angle: 0,
}));
const view = { left: 0, top: 0, right: 3200, bottom: 3200 };

it("keeps nearby, hovered, selected, player and sound handles without losing a mark", () => {
  const { handles, marks } = groupThings(
    things,
    ["thing:800"],
    { rooms: new Map(), woken: ["19"], deaf: ["101"] },
    view,
    0.125,
  );
  const nearby = nearbyThings(marks, view, 0.125, "510");
  expect(handles.length).toBeLessThan(30);
  expect([...handles, ...nearby].map(({ id }) => id)).toEqual(
    expect.arrayContaining(["0", "19", "101", "510", "511", "800"]),
  );
  expect(nearby.includes(things[510])).toBe(true);
  expect(marks).not.toContain(things[800]);
  expect(new Set([...marks, ...handles])).toEqual(new Set(things));
});

it("restores icons at readable spacing and keeps an offscreen selection", () => {
  const { handles, marks } = groupThings(
    things,
    ["thing:2499"],
    null,
    { ...view, right: 768, bottom: 768 },
    1,
  );
  expect(marks).toEqual([]);
  expect(handles).toContain(things[2499]);
  expect(handles).not.toContain(things[2498]);
  expect(handles).toContain(things[400]);
});

it("limits nearby handles even when hundreds share one point", () => {
  const pile = things.map((thing) => ({ ...thing, x: 0, y: 0 }));
  const { handles, marks } = groupThings(pile, [], null, view, 1);
  const nearby = nearbyThings(marks, view, 1, "2499");
  expect(handles.length + nearby.length).toBeLessThan(20);
  expect(nearby).toContain(pile[2499]);
  expect(marks.length).toBe(2499);
});
