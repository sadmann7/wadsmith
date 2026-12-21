import * as patches from "@rooms/graph-patch";
import { describe, expect, it, vi } from "vitest";

import type { GameMap } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import { convertToGraph } from "@/lib/graph/model";
import { landRoomEdit } from "@/lib/graph/room-edits";
import {
  addNote,
  addRoom,
  removeNote,
  setRoomDoor,
  splitWall,
  updateLine,
  updateLineSide,
  updateSector,
  updateThing,
} from "@/lib/map/edit";
import { testMap } from "@/lib/map/test-map";

import { createEditHistory } from "./edit-history";

const options = { limit: 3, groupDelay: 60_000 };

const converted = convertToGraph(testMap);
if (!("map" in converted)) throw new Error(converted.problem);
const graphed = converted.map;

describe("an edit history", () => {
  it("undoes and redoes one's own edits", () => {
    const history = createEditHistory(options);
    const moved = updateThing(testMap, "imp-1", { x: 800 });
    history.record(testMap, moved);
    expect(history.canUndo()).toBe(true);
    const back = history.undo(moved);
    expect(back).toEqual(testMap);
    expect(history.canRedo()).toBe(true);
    expect(history.redo(testMap)).toEqual(moved);
    expect(history.undo(moved)).toEqual(testMap);
    expect(history.undo(testMap)).toBeUndefined();
  });

  it("reports the label of each undone and redone step", () => {
    const history = createEditHistory(options);
    const painted = updateLineSide(testMap, "v1|v2", "sector-1", {
      middle: "BRICK7",
    });
    history.record(testMap, painted);
    const undone = history.undoStep(painted);
    expect(undone).toEqual({ map: testMap, label: "wall texture" });
    const redone = history.redoStep(testMap);
    expect(redone).toEqual({ map: painted, label: "wall texture" });
  });

  it("leaves someone else's later edit alone", () => {
    const history = createEditHistory(options);
    const mine = updateThing(testMap, "imp-1", { x: 800 });
    history.record(testMap, mine);
    // Another editor changes a room meanwhile.
    const theirs = updateSector(mine, "sector-3", { light: 90 });
    const undone = history.undo(theirs);
    expect(undone?.things[3].x).toBe(testMap.things[3].x);
    expect(undone?.sectors[2].light).toBe(90);
  });

  it("leaves a field someone else changed since", () => {
    const history = createEditHistory(options);
    const mine = updateSector(testMap, "sector-3", { light: 240, floor: 8 });
    history.record(testMap, mine);
    const theirs = updateSector(mine, "sector-3", { light: 96 });
    const undone = defined(history.undo(theirs));
    expect(room(undone).light).toBe(96);
    expect(room(undone).floor).toBe(room(testMap).floor);
    // Redo sets again only what the undo took back.
    const redone = defined(history.redo(undone));
    expect(room(redone).light).toBe(96);
    expect(room(redone).floor).toBe(8);
  });

  it("goes back past a step none of whose changes are its own any more", () => {
    const history = createEditHistory(options);
    const first = updateSector(testMap, "sector-3", { floor: 8 });
    history.record(testMap, first);
    const mine = updateSector(first, "sector-3", { ceilingTexture: "F_SKY1" });
    history.record(first, mine);
    const theirs = updateSector(mine, "sector-3", {
      ceilingTexture: "CEIL5_1",
    });
    const undone = defined(history.undo(theirs));
    expect(room(undone).ceilingTexture).toBe("CEIL5_1");
    expect(room(undone).floor).toBe(room(testMap).floor);
    expect(history.canUndo()).toBe(false);
    expect(room(defined(history.redo(undone))).floor).toBe(8);
    expect(history.canRedo()).toBe(false);
  });

  it("doesn't undo someone else's sky through an older step that set it", () => {
    const history = createEditHistory(options);
    const sky = updateSector(testMap, "sector-3", { ceilingTexture: "F_SKY1" });
    const back = updateSector(sky, "sector-3", { ceilingTexture: "CEIL5_1" });
    history.record(testMap, sky);
    history.record(sky, back);
    const theirs = updateSector(back, "sector-3", { ceilingTexture: "F_SKY1" });
    expect(history.undo(theirs)).toBeUndefined();
    expect(history.canRedo()).toBe(false);
  });

  it("doesn't redo past someone else's sky into a step that replaced it", () => {
    const history = createEditHistory(options);
    const sky = updateSector(testMap, "sector-3", { ceilingTexture: "F_SKY1" });
    const back = updateSector(sky, "sector-3", { ceilingTexture: "CEIL5_1" });
    history.record(testMap, sky);
    history.record(sky, back);
    const start = defined(history.undo(defined(history.undo(back))));
    const theirs = updateSector(start, "sector-3", {
      ceilingTexture: "F_SKY1",
    });
    expect(history.redo(theirs)).toBeUndefined();
    expect(history.canUndo()).toBe(false);
  });

  it("takes a grouped edit back only as far as another editor's change", () => {
    const history = createEditHistory(options);
    const first = updateThing(testMap, "imp-1", { x: 800 });
    history.record(testMap, first, { group: "nudge" });
    const theirs = updateThing(first, "imp-1", { x: 720 });
    const mine = updateThing(theirs, "imp-1", { x: 760 });
    history.record(theirs, mine, { group: "nudge" });
    const undone = defined(history.undo(mine));
    expect(imp(undone)).toBe(720);
    expect(history.undo(undone)).toBeUndefined();
    expect(history.redo(undone)).toEqual(mine);
  });

  it("undoes the other wall even when someone restores one wall's paint", () => {
    const history = createEditHistory(options);
    const both = updateSector(testMap, "sector-3", {
      wallOverrides: { "v9|v10": "METAL", "v10|v11": "SKIN2" },
    });
    history.record(testMap, both);
    const mine = updateSector(both, "sector-3", {
      wallOverrides: { "v9|v10": "BROWN1", "v10|v11": "SKIN2" },
    });
    history.record(both, mine);
    const theirs = updateSector(mine, "sector-3", {
      wallOverrides: room(both).wallOverrides,
    });
    const undone = defined(history.undo(theirs));
    expect(room(undone).wallOverrides).toEqual({ "v9|v10": "METAL" });
    expect(history.redo(undone)).toEqual(theirs);
  });

  it("keeps a later light level matching an evicted step of a batch", () => {
    const history = createEditHistory({ ...options, limit: 1 });
    const first = updateSector(testMap, "sector-3", { light: 240, floor: 8 });
    history.record(testMap, first, { batch: "agent-1" });
    const mine = updateSector(first, "sector-3", { light: 160 });
    history.record(first, mine, { batch: "agent-1" });
    const theirs = updateSector(mine, "sector-3", { light: 240 });
    const undone = defined(history.undoBatch("agent-1", theirs));
    expect(room(undone).light).toBe(240);
    expect(room(undone).floor).toBe(room(testMap).floor);
  });

  it("takes back a door whole or not at all", () => {
    const history = createEditHistory(options);
    const door = { opensBy: "use", closes: true, texture: "BIGDOOR1" } as const;
    const mine = setRoomDoor(testMap, "sector-3", door);
    history.record(testMap, mine);
    const theirs = setRoomDoor(mine, "sector-3", {
      ...door,
      texture: "BIGDOOR4",
    });
    expect(history.undo(theirs)).toBeUndefined();
    expect(history.canUndo()).toBe(false);
  });

  it("moves a thing back only if nobody moved it since", () => {
    const history = createEditHistory(options);
    const mine = updateThing(testMap, "imp-1", { x: 700, y: 200 });
    history.record(testMap, mine);
    const theirs = updateThing(mine, "imp-1", { x: 720 });
    expect(history.undo(theirs)).toBeUndefined();
  });

  it("leaves a split wall whole when someone reshaped its rooms since", () => {
    const history = createEditHistory(options);
    const start = updateSector(
      updateLine(testMap, "v5|v6", { hidden: true }),
      "sector-1",
      { wallOverrides: { "v5|v6": "SKIN2" } },
    );
    const mine = defined(splitWall(start, "v5|v6", { x: 192, y: 320 }));
    history.record(start, mine.map);
    const theirs = defined(splitWall(mine.map, "v1|v6", { x: 0, y: 160 }));
    expect(history.undo(theirs.map)).toBeUndefined();
    expect(history.canUndo()).toBe(false);
  });

  it("keeps a wall's settings someone else added since", () => {
    const history = createEditHistory(options);
    const mine = updateLine(testMap, "v5|v6", { hidden: true });
    history.record(testMap, mine);
    const theirs = updateLineSide(mine, "v5|v6", "sector-1", {
      middle: "SKIN2",
    });
    const undone = defined(history.undo(theirs));
    expect(undone.lines?.["v5|v6"]).toEqual({
      sides: { "sector-1": { middle: "SKIN2" } },
    });
    expect(defined(history.redo(undone)).lines?.["v5|v6"]).toEqual(
      theirs.lines?.["v5|v6"],
    );
  });

  it("leaves a field someone else changed between undo and redo", () => {
    const history = createEditHistory(options);
    const mine = updateSector(testMap, "sector-3", { light: 240 });
    history.record(testMap, mine);
    const undone = defined(history.undo(mine));
    const theirs = updateSector(undone, "sector-3", { light: 64 });
    expect(history.redo(theirs)).toBeUndefined();
    expect(history.canUndo()).toBe(false);
    expect(history.canRedo()).toBe(false);
  });

  it("undoes one wall's paint and leaves the paint someone else changed", () => {
    const history = createEditHistory(options);
    const mine = updateSector(testMap, "sector-3", {
      wallOverrides: { "v1|v2": "BROWN1", "v2|v3": "BROWN1" },
    });
    history.record(testMap, mine);
    const theirs = updateSector(mine, "sector-3", {
      wallOverrides: { "v1|v2": "METAL", "v2|v3": "BROWN1", "v3|v4": "SKIN2" },
    });
    const undone = defined(history.undo(theirs));
    expect(room(undone).wallOverrides).toEqual({
      "v1|v2": "METAL",
      "v3|v4": "SKIN2",
    });
    expect(room(defined(history.redo(undone))).wallOverrides).toEqual({
      "v1|v2": "METAL",
      "v2|v3": "BROWN1",
      "v3|v4": "SKIN2",
    });
  });

  it("brings back a drawn room with others' edits to it", () => {
    const history = createEditHistory(options);
    const drawn = addRoom(testMap, [
      { x: -200, y: 0 },
      { x: -100, y: 0 },
      { x: -100, y: 100 },
      { x: -200, y: 100 },
    ]);
    history.record(testMap, drawn.map);
    const theirs = updateSector(drawn.map, drawn.id, {
      floor: 40,
      floorTexture: "NUKAGE1",
    });
    const undone = defined(history.undo(theirs));
    expect(undone.sectors.some((sector) => sector.id === drawn.id)).toBe(false);
    const redone = defined(history.redo(undone));
    expect(redone).toEqual(theirs);
  });

  it("keeps corners someone else's room uses since", () => {
    const history = createEditHistory(options);
    const mine = addRoom(testMap, [
      { x: -200, y: 0 },
      { x: -100, y: 0 },
      { x: -100, y: 100 },
      { x: -200, y: 100 },
    ]);
    history.record(testMap, mine.map);
    const corners = mine.map.sectors.at(-1)?.vertices ?? [];
    // Another editor draws a room against two of those corners.
    const [a, b] = corners;
    const theirs = {
      ...mine.map,
      vertices: { ...mine.map.vertices, far: { x: -150, y: -80 } },
      sectors: [
        ...mine.map.sectors,
        { ...testMap.sectors[0], id: "sector-9", vertices: [a, b, "far"] },
      ],
    };
    const undone = defined(history.undo(theirs));
    expect(undone.sectors.some((sector) => sector.id === mine.id)).toBe(false);
    expect(undone.vertices[a]).toEqual(mine.map.vertices[a]);
    expect(undone.vertices[b]).toEqual(mine.map.vertices[b]);
    // The corners only this room used go with it.
    expect(undone.vertices[corners[2]]).toBeUndefined();
  });

  it("won't bring back a room whose corners someone else removed", () => {
    const history = createEditHistory(options);
    const removed = {
      ...testMap,
      sectors: testMap.sectors.filter((sector) => sector.id !== "sector-2"),
    };
    history.record(testMap, removed);
    // Another editor then removes corners the corridor used.
    const vertices = Object.fromEntries(
      Object.entries(removed.vertices).filter(
        ([id]) => id !== "v13" && id !== "v14",
      ),
    );
    const theirs = {
      ...removed,
      vertices,
      sectors: removed.sectors.filter(
        (sector) => !sector.vertices.some((id) => id === "v13" || id === "v14"),
      ),
    };
    expect(history.undo(theirs)).toBeUndefined();
  });

  it("forgets its steps when the map is swapped whole", () => {
    const history = createEditHistory(options);
    history.record(testMap, updateThing(testMap, "imp-1", { x: 1 }));
    history.clear();
    expect(history.canUndo()).toBe(false);
  });

  it("joins a group's edits into one step and keeps only so many", () => {
    const history = createEditHistory(options);
    const a = updateThing(testMap, "imp-1", { x: 1 });
    const b = updateThing(a, "imp-1", { x: 2 });
    history.record(testMap, a, { group: "drag" });
    history.record(a, b, { group: "drag" });
    expect(history.undo(b)).toEqual(testMap);
    expect(history.canUndo()).toBe(false);

    let map = testMap;
    for (let x = 10; x < 15; x += 1) {
      const next = updateThing(map, "imp-1", { x });
      history.record(map, next);
      map = next;
    }
    let steps = 0;
    for (let back = history.undo(map); back; back = history.undo(back)) {
      steps += 1;
    }
    expect(steps).toBe(3);
    // An edit that changes nothing adds no step.
    const fresh = createEditHistory(options);
    fresh.record(testMap, testMap);
    expect(fresh.canUndo()).toBe(false);
  });

  it("undoes a batch's steps one at a time or all together", () => {
    const history = createEditHistory({ limit: 10, groupDelay: 60_000 });
    const batch = { batch: "agent-1" };
    const first = updateThing(testMap, "imp-1", { x: 800 });
    history.record(testMap, first, batch);
    const second = updateSector(first, "sector-3", { light: 90 });
    history.record(first, second, batch);
    const mine = updateThing(second, "player-1", { x: 120 });
    history.record(second, mine);
    const third = updateThing(mine, "imp-1", { x: 900 });
    history.record(mine, third, batch);

    const back = defined(history.undo(third));
    expect(imp(back)).toBe(800);
    expect(back.sectors[2].light).toBe(90);
    expect(history.redo(back)).toEqual(third);

    const undone = defined(history.undoBatch("agent-1", third));
    expect(imp(undone)).toBe(imp(testMap));
    expect(undone.sectors[2].light).toBe(testMap.sectors[2].light);
    expect(player(undone)).toBe(120);
    expect(history.canRedo()).toBe(false);
    expect(history.undo(undone)).toEqual(
      updateThing(undone, "player-1", { x: player(testMap) }),
    );
    expect(history.canUndo()).toBe(false);
  });

  it("undoes the rest of a batch after some steps were undone by hand", () => {
    const history = createEditHistory({ limit: 10, groupDelay: 60_000 });
    const batch = { batch: "agent-1" };
    const first = updateThing(testMap, "imp-1", { x: 800 });
    history.record(testMap, first, batch);
    const second = updateSector(first, "sector-3", { light: 90 });
    history.record(first, second, batch);

    const partly = defined(history.undo(second));
    expect(history.undoBatch("agent-1", partly)).toEqual(testMap);
    expect(history.canRedo()).toBe(false);

    history.record(testMap, first, batch);
    const all = defined(history.undo(first));
    expect(history.undoBatch("agent-1", all)).toBe(all);
    expect(history.canRedo()).toBe(false);
  });

  it("keeps a redone step in its batch", () => {
    const history = createEditHistory({ limit: 10, groupDelay: 60_000 });
    const first = updateThing(testMap, "imp-1", { x: 800 });
    history.record(testMap, first, { batch: "agent-1" });
    const back = defined(history.undo(first));
    const again = defined(history.redo(back));
    expect(history.undoBatch("agent-1", again)).toEqual(testMap);
  });

  it("keeps a batch whole when its oldest steps pass the limit", () => {
    const history = createEditHistory({ limit: 3, groupDelay: 60_000 });
    let map = testMap;
    for (let x = 10; x < 16; x += 1) {
      const next = updateThing(map, "imp-1", { x });
      history.record(map, next, { batch: "agent-1" });
      map = next;
    }
    const back = defined(history.undo(map));
    expect(imp(back)).toBe(14);
    expect(history.undoBatch("agent-1", back)).toEqual(testMap);
  });

  it("keeps a batch whole when hand edits push its steps past the limit", () => {
    const history = createEditHistory({ limit: 3, groupDelay: 60_000 });
    const first = updateThing(testMap, "imp-1", { x: 800 });
    history.record(testMap, first, { batch: "agent-1" });
    const mine = updateThing(first, "player-1", { x: 120 });
    history.record(first, mine);
    const second = updateSector(mine, "sector-3", { light: 90 });
    history.record(mine, second, { batch: "agent-1" });
    let map = second;
    for (let x = 10; x < 12; x += 1) {
      const next = updateThing(map, "player-1", { x });
      history.record(map, next);
      map = next;
    }
    const undone = defined(history.undoBatch("agent-1", map));
    expect(imp(undone)).toBe(imp(testMap));
    expect(undone.sectors[2].light).toBe(testMap.sectors[2].light);
    expect(player(undone)).toBe(11);
  });

  it("won't undo a batch none of whose steps are left", () => {
    const history = createEditHistory({ limit: 2, groupDelay: 60_000 });
    const first = updateThing(testMap, "imp-1", { x: 800 });
    history.record(testMap, first, { batch: "agent-1" });
    let map = first;
    for (let x = 10; x < 12; x += 1) {
      const next = updateThing(map, "player-1", { x });
      history.record(map, next);
      map = next;
    }
    expect(history.hasBatch("agent-1")).toBe(false);
    expect(history.undoBatch("agent-1", map)).toBeUndefined();
  });

  it("undoes only the newest step by hand once a batch passes the limit", () => {
    const history = createEditHistory({ limit: 2, groupDelay: 60_000 });
    const first = updateThing(testMap, "imp-1", { x: 800 });
    history.record(testMap, first, { batch: "agent-1" });
    const mine = updateThing(first, "imp-1", { x: 900 });
    history.record(first, mine);
    const second = updateSector(mine, "sector-3", { light: 90 });
    history.record(mine, second, { batch: "agent-1" });
    const back = defined(history.undo(second));
    expect(imp(back)).toBe(900);
    expect(back.sectors[2].light).toBe(testMap.sectors[2].light);
    expect(imp(defined(history.undo(back)))).toBe(800);
    expect(history.canUndo()).toBe(false);
  });

  it("forgets a batch with the rest of the history", () => {
    const history = createEditHistory({ limit: 1, groupDelay: 60_000 });
    const first = updateThing(testMap, "imp-1", { x: 800 });
    history.record(testMap, first, { batch: "agent-1" });
    const second = updateThing(first, "imp-1", { x: 900 });
    history.record(first, second, { batch: "agent-1" });
    history.clear();
    expect(history.hasBatch("agent-1")).toBe(false);
    expect(history.undoBatch("agent-1", second)).toBeUndefined();
  });

  it("keeps the redo of a hand edit when undoing a batch", () => {
    const history = createEditHistory({ limit: 10, groupDelay: 60_000 });
    const first = updateThing(testMap, "imp-1", { x: 800 });
    history.record(testMap, first, { batch: "agent-1" });
    const mine = updateThing(first, "player-1", { x: 120 });
    history.record(first, mine);
    const back = defined(history.undo(mine));
    const undone = defined(history.undoBatch("agent-1", back));
    expect(imp(undone)).toBe(imp(testMap));
    expect(player(defined(history.redo(undone)))).toBe(120);
  });

  it("names the steps still on the map", () => {
    const history = createEditHistory({ limit: 2, groupDelay: 60_000 });
    const first = updateThing(testMap, "imp-1", { x: 800 });
    const a = history.record(testMap, first, { batch: "agent-1" });
    expect(history.record(first, first)).toBeUndefined();
    const second = updateThing(first, "imp-1", { x: 810 });
    const b = history.record(first, second, { group: "nudge" });
    const third = updateThing(second, "imp-1", { x: 820 });
    expect(history.record(second, third, { group: "nudge" })).toBe(b);
    const fourth = updateSector(third, "sector-3", { light: 90 });
    const c = history.record(third, fourth, { batch: "agent-1" });
    expect(history.getDoneIds()).toEqual(new Set([a, b, c]));

    const back = defined(history.undo(fourth));
    expect(history.getDoneIds()).toEqual(new Set([a, b]));
    expect(history.redo(back)).toEqual(fourth);
    expect(history.getDoneIds()).toEqual(new Set([a, b, c]));

    defined(history.undoBatch("agent-1", fourth));
    expect(history.getDoneIds()).toEqual(new Set([b]));
  });

  it("takes back a note on a shared graph map, not the step before it", () => {
    const history = createEditHistory(options);
    const start = addNote(graphed, { x: 32, y: 32 }, "keep");
    const [room] = start.sectors;
    const dimmed = land(start, updateSector(start, room.id, { light: 96 }));
    history.record(start, dimmed);
    const [note] = defined(dimmed.notes);
    const removed = land(dimmed, removeNote(dimmed, note.id));
    history.record(dimmed, removed);
    const shared = { isModelFixed: true, isShared: true };
    const undone = defined(history.undoStep(removed, shared));
    expect(undone.map.notes).toEqual(start.notes);
    expect(undone.map.graph).toEqual(dimmed.graph);
    const redone = defined(history.redoStep(undone.map, shared));
    expect(redone.map.notes).toBeUndefined();
  });

  it("makes no graph patches for a map that isn't shared", () => {
    const history = createEditHistory(options);
    const made = vi.spyOn(patches, "diffGraphs");
    const [room] = graphed.sectors;
    const next = land(graphed, updateSector(graphed, room.id, { light: 96 }));
    made.mockClear();
    history.record(graphed, next);
    expect(history.undo(next)).toEqual(graphed);
    expect(made).not.toHaveBeenCalled();
    made.mockRestore();
  });
});

function land(before: GameMap, next: GameMap) {
  const landed = landRoomEdit(before, next);
  if ("problem" in landed) throw new Error(landed.problem);
  return landed.map;
}

function imp(map: GameMap) {
  return map.things.find((thing) => thing.id === "imp-1")?.x;
}

function player(map: GameMap) {
  return map.things.find((thing) => thing.id === "player-1")?.x;
}

function room(map: GameMap) {
  return defined(map.sectors.find((sector) => sector.id === "sector-3"));
}
