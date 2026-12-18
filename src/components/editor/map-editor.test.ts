import { partAttrs } from "@ui-sdk/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GameMap } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import {
  addRoom,
  addThing,
  applyPositions,
  removeSector,
  removeThing,
} from "@/lib/map/edit";
import { pickedRooms } from "@/lib/map/fragment";
import { roomPoint, wallOwners } from "@/lib/map/geometry";
import { drawRoom, removeCorner } from "@/lib/map/reshape";
import { testMap } from "@/lib/map/test-map";
import { SceneCamera } from "@/lib/preview/scene-camera";

import { mapEditor, type MapGrab, type MapTool } from "./map-editor";

const announced = vi.hoisted(() => [] as string[]);

vi.mock("@ui-sdk/core", async (load) => ({
  ...(await load<typeof import("@ui-sdk/core")>()),
  announce: (message: string) => {
    announced.push(message);
  },
}));

type Instance = ReturnType<typeof mapEditor>;

const id = "map";
const empty: GameMap = { vertices: {}, sectors: [], things: [], switches: [] };

interface Slot {
  selects: {
    subscribe: (part: object, listener: () => void, props: object) => void;
  };
}

const { slots } = mapEditor as unknown as { slots: Record<string, Slot> };

describe("batched thing handles", () => {
  const map: GameMap = {
    ...empty,
    things: [
      { id: "first", x: 64, y: 64, angle: 0, kind: "clip" },
      { id: "last", x: 80, y: 64, angle: 0, kind: "imp" },
    ],
  };

  it("exposes selection when a painted thing gains a button", () => {
    const instance = mapEditor({ id, map, selection: ["thing:last"] });
    const pressed = (value: string) =>
      partAttrs(instance.part("handle", { value }))["aria-pressed"];
    expect(pressed("thing:first")).toBe("false");
    expect(pressed("thing:last")).toBe("true");
    expect(pressed("v1")).toBeUndefined();
  });

  it("focuses a newly selected mark without reading the map instructions again", ({
    onTestFinished,
  }) => {
    const instance = mapEditor({
      id,
      map,
      editMode: "things",
      thingHitRadius: 12,
      selection: ["thing:first"],
    });
    const surface = rootSurface(instance);
    const focusMap = vi.fn();
    surface.el.focus = focusMap;
    const frame = vi.fn<(callback: FrameRequestCallback) => number>();
    vi.stubGlobal("requestAnimationFrame", frame);
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal(
      "document",
      Object.assign(new EventTarget(), { activeElement: surface.el }),
    );
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    instance.api.keydown(press("ArrowRight", { altKey: true }));
    expect(focusMap).not.toHaveBeenCalled();
    const button = instance.part("handle", { value: "thing:last" });
    const focus = vi.fn();
    button.el = { focus, isConnected: true } as unknown as HTMLElement;
    button.store.set({ selection: ["thing:last"] });
    frame.mock.calls[0][0](0);
    expect(focus).toHaveBeenCalledOnce();
  });

  it("picks the last overlapping button and drags it in one edit without a hover", () => {
    const onSelectionChange = vi.fn();
    const onMapChange = vi.fn();
    const instance = mapEditor({
      id,
      map,
      editMode: "things",
      thingHitRadius: 12,
      onSelectionChange,
      onMapChange,
      grid: 16,
    });
    const surface = rootSurface(instance, true);
    instance.api.pointerdown(pointer(70, 64));
    expect(onSelectionChange.mock.calls[0]?.[0]).toEqual(["thing:last"]);
    surface.move(102, 64);
    expect(onMapChange).not.toHaveBeenCalled();
    expect(instance.part("root", {}).store.get().moving).toMatchObject({
      keys: ["thing:last"],
      dx: 32,
    });
    surface.release(102, 64);
    expect(onMapChange).toHaveBeenCalledTimes(1);
    expect(onMapChange.mock.calls[0][0].things).toEqual([
      map.things[0],
      { ...map.things[1], x: 112 },
    ]);
  });

  it("uses the round screen footprint for hover, context menu and touch after zooming", () => {
    const onGrabChange = vi.fn();
    const onContextTarget = vi.fn();
    const onSelectionChange = vi.fn();
    const instance = mapEditor({
      id,
      map,
      editMode: "vertices",
      thingHitRadius: 12,
      onGrabChange,
      onContextTarget,
      onSelectionChange,
    });
    rootSurface(instance);
    instance.api.viewport.zoomTo(2);
    instance.api.pointermove(pointer(139, 128, { buttons: 0 }));
    expect(onGrabChange).toHaveBeenLastCalledWith({
      kind: "thing",
      key: "thing:first",
    });
    instance.api.pointermove(pointer(138, 138, { buttons: 0 }));
    expect(onGrabChange).toHaveBeenLastCalledWith(null);
    instance.api.pointermove(pointer(116, 124, { buttons: 0 }));
    expect(onGrabChange).toHaveBeenLastCalledWith({
      kind: "thing",
      key: "thing:first",
    });
    instance.api.contextmenu(pointer(139, 128, { button: 2, buttons: 2 }));
    expect(onContextTarget).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: "things", ids: ["first"] }),
    );
    const tap = pointer(160, 128, { pointerType: "touch" });
    instance.api.pointerdown(tap);
    instance.api.click(tap);
    expect(onSelectionChange.mock.calls[0]?.[0]).toEqual(["thing:last"]);
  });

  it.each(["lines", "sectors"] as const)(
    "leaves faded marks out of %s mode picking",
    (editMode) => {
      const onContextTarget = vi.fn();
      const instance = mapEditor({
        id,
        map,
        editMode,
        thingHitRadius: 12,
        onContextTarget,
      });
      rootSurface(instance);
      instance.api.contextmenu(pointer(64, 64, { button: 2, buttons: 2 }));
      expect(onContextTarget).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "empty" }),
      );
    },
  );
});

describe("map editor parts", () => {
  it("leave every shape alone on a pan or zoom", () => {
    const instance = mapEditor({ id, map: testMap });
    const parts = listen(instance);
    instance.api.viewport.panBy(40, 0);
    instance.api.viewport.zoomTo(2);
    expect(parts.heard()).toEqual([
      "caption sector-1",
      "caption sector-1",
      "caption sector-2",
      "caption sector-2",
    ]);
  });

  it("wake only the parts of a moved corner", () => {
    const instance = mapEditor({ id, map: testMap });
    const parts = listen(instance);
    instance.setOptions({ id, map: moved(testMap, "v1", 8) });
    expect(parts.heard()).toEqual([
      "caption sector-1",
      "handle v1",
      "port door:sector-4",
      "port door:sector-4",
      "sector sector-1",
      "wall v1|v15",
    ]);
  });

  it("wake only the parts of a dragged corner", () => {
    const instance = mapEditor({ id, map: testMap });
    const parts = listen(instance);
    const { store } = instance.part("handle", { value: "v1" });
    const keys = ["v1"];
    const dragged = [
      "caption sector-1",
      "handle v1",
      "port door:sector-4",
      "sector sector-1",
      "wall v1|v15",
    ];
    store.set({ moving: { keys, dx: 8, dy: 0 } });
    expect(parts.heard()).toEqual(dragged);
    store.set({ moving: { keys, dx: 16, dy: 0 } });
    expect(parts.heard()).toEqual(dragged);
    store.set({ moving: null });
    expect(parts.heard()).toEqual(dragged);
  });

  it("keep a room's name with the room while it's dragged, even beside a pillar", () => {
    const hall: GameMap = {
      ...testMap,
      vertices: {
        a: { x: 0, y: 0 },
        b: { x: 512, y: 0 },
        c: { x: 512, y: 512 },
        d: { x: 0, y: 512 },
        e: { x: 64, y: 8 },
        f: { x: 448, y: 8 },
        g: { x: 448, y: 448 },
        h: { x: 64, y: 448 },
      },
      sectors: [
        {
          ...testMap.sectors[0],
          name: "Hall of the long walkway",
          vertices: ["a", "b", "c", "d"],
          holes: [["e", "f", "g", "h"]],
        },
      ],
      things: [],
      lines: {},
      switches: [],
    };
    const instance = mapEditor({ id, map: hall });
    const props = {
      value: "sector-1",
      corners: ["a", "b", "c", "d"],
      holes: [["e", "f", "g", "h"]],
    };
    const leftOf = () =>
      parseFloat(
        String(partAttrs(instance.part("caption", props)).style).match(
          /left:\s*([-\d.]+)px/,
        )?.[1] ?? "NaN",
      );
    const before = leftOf();
    const { store } = instance.part("handle", { value: "a" });
    store.set({
      moving: {
        keys: ["a", "b", "c", "d", "e", "f", "g", "h"],
        dx: 256,
        dy: 0,
      },
    });
    expect(leftOf()).toBeCloseTo(before + 256);
    store.set({ moving: { keys: ["e", "h"], dx: 56, dy: 0 } });
    const reshaped = applyPositions(hall, {
      e: { x: 120, y: 8 },
      h: { x: 120, y: 448 },
    });
    const spot = roomPoint(reshaped, reshaped.sectors[0]).x;
    expect(spot).not.toBeCloseTo(roomPoint(hall, hall.sectors[0]).x);
    expect(leftOf()).toBeCloseTo(spot);
  });

  it("wake a part for its own selection and highlight", () => {
    const instance = mapEditor({ id, map: testMap });
    const parts = listen(instance);
    instance.setOptions({ id, map: testMap, selection: ["v10"] });
    // A room shows as selected once all its corners are, so it hears each one.
    expect(parts.heard()).toEqual(["handle v10", "sector sector-3"]);
    instance.setOptions({
      id,
      map: testMap,
      selection: ["v10"],
      activeSector: "sector-3",
    });
    expect(parts.heard()).toEqual(["sector sector-3"]);
    instance.setOptions({
      id,
      map: testMap,
      selection: ["v10"],
      activeSector: "sector-3",
      highlightedWall: "v9|v10",
    });
    expect(parts.heard()).toEqual(["wall v9|v10"]);
  });

  it("drop the pressed corner on the grid and carry the rest along", () => {
    let result = null as GameMap | null;
    const map = moved(testMap, "v15", 3);
    const instance = mapEditor({
      id,
      map,
      onMapChange: (next) => {
        result = next;
      },
    });
    const { store } = instance.part("handle", { value: "v1" });
    const keys = ["v1", "v15"];
    store.set({ moving: { keys, dx: 5, dy: 0 } });
    store.set({ moving: null });
    instance.api.move.moveBy(keys, 5, 0, { reason: "drag" });
    expect(defined(result).vertices.v1).toEqual({ x: 8, y: 0 });
    expect(defined(result).vertices.v15).toEqual({ x: 171, y: 0 });
  });

  it("join a corner dropped onto another corner", () => {
    let result = null as GameMap | null;
    const instance = mapEditor({
      id,
      map: testMap,
      onMapChange: (next) => {
        result = next;
      },
    });
    const { store } = instance.part("handle", { value: "v15" });
    store.set({ moving: { keys: ["v15"], dx: 64, dy: 0 } });
    store.set({ moving: null });
    instance.api.move.moveBy(["v15"], 64, 0, { reason: "drag" });
    expect(defined(result).vertices.v15).toBeUndefined();
    expect(defined(result).sectors[0].vertices).not.toContain("v15");
    expect(defined(result).sectors[0].vertices).toContain("v16");
  });

  it("commit nothing for a drop that lands where it started", () => {
    let changes = 0;
    const instance = mapEditor({
      id,
      map: testMap,
      onMapChange: () => {
        changes += 1;
      },
    });
    const { store } = instance.part("handle", { value: "v1" });
    store.set({ moving: { keys: ["v1"], dx: 3, dy: 0 } });
    store.set({ moving: null });
    expect(instance.api.move.moveBy(["v1"], 3, 0, { reason: "drag" })).toBe(
      false,
    );
    expect(changes).toBe(0);
  });

  it("delete the selected rooms with the things standing in them", () => {
    let result = null as GameMap | null;
    const instance = mapEditor({
      id,
      map: testMap,
      selection: ["v3", "v13", "v14", "v4", "thing:imp-1"],
      onMapChange: (next) => {
        result = next;
      },
    });
    instance.api.keydown(press("Delete"));
    const left = defined(result);
    expect(left.sectors.map((sector) => sector.id)).toEqual([
      "sector-1",
      "sector-3",
      "sector-4",
    ]);
    // The shotgun stood in the corridor, and the imp was picked by itself.
    expect(left.things.map((thing) => thing.id)).toEqual([
      "player-1",
      "zombieman-1",
    ]);
  });

  it("keep a player start when its room is deleted", () => {
    let result = null as GameMap | null;
    const instance = mapEditor({
      id,
      map: testMap,
      activeSector: "sector-1",
      onMapChange: (next) => {
        result = next;
      },
    });
    instance.api.keydown(press("Backspace"));
    expect(defined(result).sectors.map((sector) => sector.id)).not.toContain(
      "sector-1",
    );
    expect(defined(result).things.map((thing) => thing.id)).toContain(
      "player-1",
    );
  });

  it("take a lone corner out of its walls in corner mode", () => {
    let result = null as GameMap | null;
    const instance = mapEditor({
      id,
      map: testMap,
      editMode: "vertices",
      selection: ["v6"],
      onMapChange: (next) => {
        result = next;
      },
    });
    instance.api.keydown(press("Delete"));
    expect(defined(result).vertices.v6).toBeUndefined();
    expect(defined(result).sectors[0].vertices).toEqual([
      "v1",
      "v15",
      "v16",
      "v2",
      "v3",
      "v4",
      "v5",
    ]);
  });

  it("join a corner dropped onto the middle of a wall", () => {
    let result = null as GameMap | null;
    const instance = mapEditor({
      id,
      map: testMap,
      onMapChange: (next) => {
        result = next;
      },
    });
    const { store } = instance.part("handle", { value: "v12" });
    // The arena's corner at 512,384 lands on the start room's bottom wall.
    store.set({ moving: { keys: ["v12"], dx: -256, dy: -64 } });
    store.set({ moving: null });
    instance.api.move.moveBy(["v12"], -256, -64, { reason: "drag" });
    expect(defined(result).sectors[0].vertices).toContain("v12");
  });

  it("split a room with a line drawn from wall to wall", () => {
    let result = null as GameMap | null;
    const instance = mapEditor({
      id,
      map: testMap,
      tool: "line",
      onMapChange: (next) => {
        result = next;
      },
    });
    const { store } = instance.part("handle", { value: "v1" });
    store.set({
      drawing: [
        { x: 0, y: 256 },
        { x: 384, y: 256 },
      ],
    });
    instance.api.keydown(press("Enter"));
    expect(defined(result).sectors).toHaveLength(testMap.sectors.length + 1);
  });

  it("select every wall in line mode, and swap rooms in sector mode", () => {
    let picked: string[] = [];
    const lines = mapEditor({
      id,
      map: testMap,
      editMode: "lines",
      onSelectionChange: (next) => {
        picked = next;
      },
    });
    lines.api.keydown(press("a", { ctrlKey: true }));
    expect(picked).toContain("wall:v1|v15");
    expect(picked.every((key) => key.startsWith("wall:"))).toBe(true);

    const rooms = mapEditor({
      id,
      map: testMap,
      editMode: "sectors",
      activeSector: "sector-1",
      onSelectionChange: (next) => {
        picked = next;
      },
    });
    rooms.api.keydown(press("i", { ctrlKey: true }));
    expect(picked.filter((key) => key.startsWith("room:"))).toEqual([
      "room:sector-2",
      "room:sector-3",
      "room:sector-4",
    ]);
  });

  it("swap rooms in a row without taking in the one between", () => {
    let map = {
      vertices: {},
      sectors: [],
      things: [],
      switches: [],
    } as GameMap;
    for (const left of [0, 128, 256]) {
      map = drawRoom(map, box(left, 0, left + 128, 128), {}, 1).map;
    }
    const [first, middle, last] = map.sectors.map((sector) => sector.id);
    let picked: string[] = [];
    const instance = mapEditor({
      id,
      map,
      editMode: "sectors",
      activeSector: middle,
      onSelectionChange: (next) => {
        picked = next;
      },
    });
    instance.api.keydown(press("i", { ctrlKey: true }));
    expect(picked).toEqual([`room:${first}`, `room:${last}`]);
    expect(pickedRooms(map, picked, null)).toEqual([first, last]);
  });

  it("select a room narrower than the grid with a click inside it", () => {
    let map = {
      vertices: {},
      sectors: [],
      things: [],
      switches: [],
    } as GameMap;
    for (const [left, right] of [
      [0, 256],
      [272, 528],
      [256, 272],
    ]) {
      map = drawRoom(map, box(left, 0, right, 128), {}, 1).map;
    }
    const door = map.sectors[2].id;
    let active: string | null = null;
    const instance = mapEditor({
      id,
      map,
      grid: 16,
      editMode: "sectors",
      onActiveSectorChange: (next) => {
        active = next;
      },
    });
    instance.api.click(pointer(264, 64));
    expect(active).toBe(door);
  });

  it("pick the next room or door with Alt and an arrow in sector mode", () => {
    const active: (string | null)[] = [];
    const changed = vi.fn();
    announced.length = 0;
    const instance = mapEditor({
      id,
      map: testMap,
      editMode: "sectors",
      onActiveSectorChange: (next) => {
        active.push(next);
      },
      onMapChange: changed,
    });
    for (let step = 0; step < 4; step++) {
      instance.api.keydown(press("ArrowRight", { altKey: true }));
    }
    expect(active).toEqual(["sector-1", "sector-2", "sector-4", "sector-3"]);
    expect(announced).toEqual([
      "Room: Start room",
      "Room: Corridor",
      "Door: Arena door",
      "Room: Arena",
    ]);
    instance.api.keydown(press("ArrowLeft", { altKey: true }));
    expect(active.at(-1)).toBe("sector-4");
    expect(changed).not.toHaveBeenCalled();
  });

  it("pick a corner in corner mode and a wall in line mode with Alt and an arrow", () => {
    let picked: string[] = [];
    const corners = mapEditor({
      id,
      map: testMap,
      selection: ["v1"],
      onSelectionChange: (next) => {
        picked = next;
      },
    });
    corners.api.keydown(press("ArrowRight", { altKey: true }));
    expect(picked).toEqual(["v15"]);
    corners.api.keydown(press("ArrowDown", { altKey: true }));
    expect(picked).toEqual(["v6"]);

    const lines = mapEditor({
      id,
      map: testMap,
      editMode: "lines",
      selection: ["wall:v1|v6"],
      onSelectionChange: (next) => {
        picked = next;
      },
    });
    lines.api.keydown(press("ArrowRight", { altKey: true }));
    expect(picked).toEqual(["wall:v3|v4"]);
  });

  it("keep Alt and an arrow from the browser in every tool, and pick only with select", () => {
    for (const tool of ["draw", "line", "thing", "switch"] as const) {
      const selected = vi.fn();
      announced.length = 0;
      const instance = mapEditor({
        id,
        map: testMap,
        editMode: "sectors",
        tool,
        onActiveSectorChange: selected,
      });
      const preventDefault = vi.fn();
      instance.api.keydown(
        press("ArrowLeft", { altKey: true, preventDefault }),
      );
      expect(preventDefault).toHaveBeenCalled();
      expect(selected).not.toHaveBeenCalled();
      expect(announced).toEqual(["Pick works with the select tool"]);
    }
  });

  it("keep Alt and an arrow from the browser mid-drag and mid-connect, without picking", () => {
    const drafts = [
      { moving: { keys: ["v1"], dx: 8, dy: 0 } },
      {
        connecting: {
          from: "switch:switch-1",
          to: null,
          x: 0,
          y: 0,
          keyboard: true,
        },
      },
    ];
    for (const draft of drafts) {
      const selected = vi.fn();
      announced.length = 0;
      const instance = mapEditor({
        id,
        map: testMap,
        editMode: "sectors",
        onActiveSectorChange: selected,
      });
      instance.part("handle", { value: "v1" }).store.set(draft);
      const preventDefault = vi.fn();
      instance.api.keydown(
        press("ArrowLeft", { altKey: true, preventDefault }),
      );
      expect(preventDefault).toHaveBeenCalled();
      expect(selected).not.toHaveBeenCalled();
      expect(announced).toEqual([]);
    }
  });

  it("pick switches and stacked things in thing mode with Alt and an arrow", () => {
    let picked: string[] = [];
    announced.length = 0;
    const stacked: GameMap = {
      ...testMap,
      things: [
        ...testMap.things,
        { id: "imp-2", kind: "imp", x: 832, y: 64, angle: 0 },
      ],
    };
    const options = {
      id,
      map: stacked,
      editMode: "things" as const,
      selection: ["thing:player-1"],
      onSelectionChange: (next: string[]) => {
        picked = next;
      },
    };
    const things = mapEditor(options);
    things.api.keydown(press("ArrowUp", { altKey: true }));
    expect(picked).toEqual(["switch:switch-1"]);
    things.setOptions({ ...options, selection: ["thing:zombieman-1"] });
    things.api.keydown(press("ArrowRight", { altKey: true }));
    expect(picked).toEqual(["thing:imp-1"]);
    things.setOptions({ ...options, selection: ["thing:imp-1"] });
    things.api.keydown(press("ArrowRight", { altKey: true }));
    expect(picked).toEqual(["thing:imp-2"]);
    things.setOptions({ ...options, selection: ["thing:imp-2"] });
    things.api.keydown(press("ArrowRight", { altKey: true }));
    expect(picked).toEqual(["thing:imp-2"]);
    expect(announced).toEqual([
      "Switch switch-1",
      "imp",
      "imp",
      "Nothing that way",
    ]);
  });

  it("nudge a room picked whole, with what stands in it", () => {
    let result = null as GameMap | null;
    const instance = mapEditor({
      id,
      map: testMap,
      editMode: "sectors",
      selection: ["room:sector-2"],
      onMapChange: (next) => {
        result = next;
      },
    });
    instance.api.keydown(press("ArrowDown"));
    expect(defined(result).vertices.v13).toEqual({ x: 496, y: 104 });
    const shotgun = defined(result).things.find(
      (thing) => thing.id === "shotgun-1",
    );
    expect(shotgun).toMatchObject({ x: 448, y: 168 });
  });

  it("nudge the active room in sector and corner mode, 8 steps with Shift", () => {
    for (const editMode of ["sectors", "vertices"] as const) {
      const changes: GameMap[] = [];
      const options = {
        id,
        map: testMap,
        editMode,
        activeSector: "sector-2",
        onMapChange: (next: GameMap) => {
          changes.push(next);
        },
      };
      const instance = mapEditor(options);
      instance.api.keydown(press("ArrowDown"));
      expect(defined(changes[0]).vertices.v13).toEqual({ x: 496, y: 104 });
      instance.setOptions({ ...options, map: changes[0] });
      instance.api.keydown(press("ArrowLeft", { shiftKey: true }));
      expect(defined(changes[1]).vertices.v13).toEqual({ x: 432, y: 104 });
    }
  });

  it("leave the map alone for keys pressed on a map control", () => {
    const onMapChange = vi.fn();
    const instance = mapEditor({
      id,
      map: testMap,
      editMode: "sectors",
      selection: ["room:sector-2"],
      onMapChange,
    });
    for (const key of ["ArrowRight", "Home", "End", "Delete"]) {
      instance.api.keydown(press(key, { target: mapControl }));
    }
    expect(onMapChange).not.toHaveBeenCalled();
  });

  it("still clear the selection with Escape pressed on a map control", () => {
    const onSelectionChange = vi.fn();
    const instance = mapEditor({
      id,
      map: testMap,
      selection: ["room:sector-2"],
      onSelectionChange,
    });
    instance.api.keydown(press("Escape", { target: mapControl }));
    expect(onSelectionChange).toHaveBeenCalledWith([], expect.anything());
  });

  it("raise floors, ceilings and light with Page Up, Home and Alt", () => {
    let result = null as GameMap | null;
    const instance = mapEditor({
      id,
      map: testMap,
      editMode: "sectors",
      selection: ["room:sector-1", "room:sector-2"],
      onMapChange: (next, details) => {
        expect(details.reason).toBe("height-key");
        result = next;
      },
    });
    instance.api.keydown(press("PageUp"));
    expect(defined(result).sectors[0].floor).toBe(8);
    expect(defined(result).sectors[1].floor).toBe(-8);
    instance.api.keydown(press("End", { shiftKey: true }));
    expect(defined(result).sectors[0].ceiling).toBe(104);
    instance.api.keydown(press("PageDown", { altKey: true }));
    expect(defined(result).sectors[0].light).toBe(160);
  });

  it("place a thing of the chosen kind with Insert in thing mode", () => {
    let result = null as GameMap | null;
    let picked: string[] = [];
    const instance = mapEditor({
      id,
      map: testMap,
      editMode: "things",
      thingKind: "shotgun",
      onMapChange: (next) => {
        result = next;
      },
      onSelectionChange: (next) => {
        picked = next;
      },
    });
    instance.api.pointermove({ clientX: 0, clientY: 0 } as PointerEvent);
    instance.api.keydown(press("Insert"));
    const placed = defined(result).things.at(-1);
    expect(placed?.kind).toBe("shotgun");
    expect(picked).toEqual([`thing:${placed?.id}`]);
  });

  it("zoom a level at a time on each zoom request", () => {
    const instance = mapEditor({ id, map: testMap });
    instance.api.viewport.zoomTo(0.9);
    const zoom = () => instance.api.viewport.get().zoom;
    instance.setOptions({ id, map: testMap, zoomRequest: { id: 1, steps: 1 } });
    expect(zoom()).toBeCloseTo(1);
    instance.setOptions({ id, map: testMap, zoomRequest: { id: 2, steps: 1 } });
    expect(zoom()).toBeCloseTo(1.5);
    instance.setOptions({ id, map: testMap, zoomRequest: { id: 2, steps: 1 } });
    expect(zoom()).toBeCloseTo(1.5);
    instance.setOptions({
      id,
      map: testMap,
      zoomRequest: { id: 3, steps: -2 },
    });
    expect(zoom()).toBeCloseTo(2 / 3);
    instance.setOptions({ id, map: testMap, zoomRequest: { id: 4, zoom: 2 } });
    expect(zoom()).toBe(2);
  });

  it("zoom on a mouse wheel's notch, and not on a trackpad's scroll", () => {
    const instance = mapEditor({ id, map: testMap });
    const zoom = () => instance.api.viewport.get().zoom;
    instance.api.wheel(scroll({ deltaY: 100, wheelDeltaY: -120 }));
    expect(zoom()).toBeCloseTo(2 / 3);
    instance.api.wheel(
      scroll({ deltaY: 4, wheelDeltaY: -12, timeStamp: 1000 }),
    );
    expect(zoom()).toBeCloseTo(2 / 3);
  });

  it("step once a frame however fast the wheel spins", () => {
    const instance = mapEditor({ id, map: testMap });
    const zoom = () => instance.api.viewport.get().zoom;
    for (let notch = 0; notch < 10; notch++) {
      instance.api.wheel(
        scroll({ deltaY: -100, wheelDeltaY: 120, timeStamp: notch }),
      );
    }
    expect(zoom()).toBeCloseTo(1.5);
    instance.api.wheel(
      scroll({ deltaY: -100, wheelDeltaY: 120, timeStamp: 20 }),
    );
    expect(zoom()).toBeCloseTo(2);
  });

  it("follow a pinch but cap how far one flick goes", () => {
    const instance = mapEditor({ id, map: testMap });
    const zoom = () => instance.api.viewport.get().zoom;
    instance.api.wheel(scroll({ deltaY: -2, ctrlKey: true }));
    expect(zoom()).toBeCloseTo(Math.exp(0.02));
    for (let event = 0; event < 12; event++) {
      instance.api.wheel(
        scroll({ deltaY: -25, ctrlKey: true, timeStamp: 100 }),
      );
    }
    expect(zoom()).toBeCloseTo(Math.exp(0.22));
  });

  it("leave - and = to the zoom shortcuts", () => {
    const instance = mapEditor({ id, map: testMap });
    instance.api.keydown(press("-"));
    instance.api.keydown(press("="));
    expect(instance.api.viewport.get().zoom).toBe(1);
    instance.api.viewport.zoomTo(2);
    instance.api.keydown(press("0"));
    expect(instance.api.viewport.get().zoom).toBe(1);
  });

  it("put a thing under the camera above it wherever things take clicks", () => {
    const onThing = (
      editMode: "vertices" | "lines" | "sectors" | "things",
      at = { x: 96, y: 160 },
      zoom = 1,
    ) => {
      const camera = new SceneCamera(testMap);
      camera.moveTo(testMap, at);
      const instance = mapEditor({ id, map: testMap, camera, editMode });
      instance.api.viewport.zoomTo(zoom);
      return (
        partAttrs(instance.part("camera", {}))["data-on-thing"] !== undefined
      );
    };
    expect(onThing("things")).toBe(true);
    expect(onThing("vertices")).toBe(true);
    expect(onThing("lines")).toBe(false);
    expect(onThing("sectors")).toBe(false);
    expect(onThing("things", { x: 104, y: 160 })).toBe(true);
    expect(onThing("things", { x: 104, y: 160 }, 4)).toBe(false);
    expect(onThing("things", { x: 136, y: 160 })).toBe(false);
  });

  it("clear the selection with Escape", () => {
    let picked: string[] | null = null;
    const instance = mapEditor({
      id,
      map: testMap,
      selection: ["v1", "thing:imp-1"],
      onSelectionChange: (next) => {
        picked = next;
      },
    });
    instance.api.keydown(press("Escape"));
    expect(picked).toEqual([]);
  });

  it("show a wall picked as one of several", () => {
    const instance = mapEditor({ id, map: testMap, editMode: "lines" });
    const parts = listen(instance);
    instance.setOptions({
      id,
      map: testMap,
      editMode: "lines",
      selection: ["wall:v1|v15", "wall:v9|v10"],
    });
    expect(parts.heard()).toEqual(["wall v1|v15", "wall v9|v10"]);
  });

  it("move every selected wall's corners with the arrow keys", () => {
    let result = null as GameMap | null;
    const instance = mapEditor({
      id,
      map: testMap,
      editMode: "lines",
      selection: ["wall:v9|v10"],
      onMapChange: (next) => {
        result = next;
      },
    });
    instance.api.keydown(press("ArrowDown"));
    expect(defined(result).vertices.v9).toEqual({ x: 512, y: -56 });
    expect(defined(result).vertices.v10).toEqual({ x: 960, y: -56 });
  });

  it("wake the measure as a wall is drawn and when a wall is selected", () => {
    const instance = mapEditor({ id, map: testMap, tool: "draw" });
    let heard = 0;
    const part = instance.part("measure" as never, {} as never);
    slots.measure.selects.subscribe(
      part,
      () => {
        heard += 1;
      },
      {},
    );
    const { store } = instance.part("handle", { value: "v1" });
    store.set({ drawing: [{ x: 0, y: 0 }] });
    store.set({ cursor: { x: 64, y: 0 } });
    expect(heard).toBe(2);
    instance.setOptions({
      id,
      map: testMap,
      tool: "select",
      highlightedWall: "v9|v10",
    });
    expect(heard).toBeGreaterThan(2);
  });

  it("wake no shape for the same map rendered again", () => {
    const instance = mapEditor({ id, map: testMap });
    const parts = listen(instance);
    instance.setOptions({ id, map: testMap });
    expect(parts.heard()).toEqual([]);
    instance.setOptions({ id, map: { ...testMap } });
    expect(parts.heard()).toEqual(["port door:sector-4", "port door:sector-4"]);
  });

  it("wake the room names when a thing moves, so they can step out of its way", () => {
    const instance = mapEditor({ id, map: testMap });
    const parts = listen(instance);
    instance.setOptions({
      id,
      map: { ...testMap, things: testMap.things.map((t) => ({ ...t })) },
    });
    expect(parts.heard()).toContain("caption sector-2");
  });
});

describe("map editor drags during a co-op edit", () => {
  it("end a drag cleanly when someone else deletes its only corner", () => {
    const instance = mapEditor({ id, map: testMap });
    const { store } = instance.part("handle", { value: "v1" });
    store.set({ moving: { keys: ["v1"], dx: 16, dy: 0 } });
    instance.setOptions({ id, map: defined(removeCorner(testMap, "v1")) });
    expect(() =>
      store.set({ moving: { keys: ["v1"], dx: 32, dy: 0 } }),
    ).not.toThrow();
    expect(store.get().moving).toBeNull();
  });

  it("carry on without a dragged corner someone else deletes", () => {
    let result = null as GameMap | null;
    let draft = null as GameMap | null;
    const options = {
      id,
      onMapChange: (next: GameMap) => {
        result = next;
      },
      onDraftMapChange: (next: GameMap | null) => {
        draft = next;
      },
    };
    const instance = mapEditor({
      ...options,
      map: testMap,
      selection: ["v1", "v15"],
    });
    const surface = dragSurface();
    instance.api.move.pointerdown(pointer(0, 0), "v15", surface.el);
    surface.move(16, 0);
    const edited = defined(removeCorner(testMap, "v1"));
    instance.setOptions({ ...options, map: edited, selection: ["v15"] });
    expect(
      instance.part("handle", { value: "v15" }).store.get().moving?.keys,
    ).toEqual(["v15"]);
    expect(defined(draft).vertices.v1).toBeUndefined();
    surface.move(32, 32);
    surface.release(32, 32);
    expect(defined(result).vertices.v1).toBeUndefined();
    expect(defined(result).vertices.v15).toEqual({
      x: edited.vertices.v15.x + 32,
      y: edited.vertices.v15.y + 32,
    });
  });

  it("end the drag of a thing someone else deletes", () => {
    let changes = 0;
    let draft = null as GameMap | null;
    const options = {
      id,
      onMapChange: () => {
        changes += 1;
      },
      onDraftMapChange: (next: GameMap | null) => {
        draft = next;
      },
    };
    const instance = mapEditor({ ...options, map: testMap });
    const surface = dragSurface();
    instance.api.move.pointerdown(pointer(0, 0), "thing:imp-1", surface.el);
    surface.move(16, 0);
    expect(draft).not.toBeNull();
    instance.setOptions({ ...options, map: removeThing(testMap, "imp-1") });
    expect(
      instance.part("handle", { value: "v15" }).store.get().moving,
    ).toBeNull();
    expect(draft).toBeNull();
    surface.move(64, 0);
    surface.release(64, 0);
    expect(changes).toBe(0);
  });

  it("stop a room drag someone else deletes, and leave its neighbor alone", () => {
    const hall = addRoom(empty, box(0, 0, 256, 256), {}, 1).map;
    const side = addRoom(hall, box(256, 0, 512, 256), {}, 1);
    const changes: GameMap[] = [];
    const options = {
      id,
      editMode: "sectors" as const,
      onMapChange: (next: GameMap) => {
        changes.push(next);
      },
    };
    expect(Object.keys(side.map.vertices)).toHaveLength(6);
    const instance = mapEditor({ ...options, map: side.map });
    const surface = rootSurface(instance, true);
    const { store } = instance.part("handle", { value: "v1" });
    instance.api.pointerdown(pointer(384, 128));
    surface.move(400, 160);
    surface.move(416, 192);
    expect(store.get().moving).not.toBeNull();
    announced.length = 0;
    const edited = removeSector(side.map, side.id);
    expect(Object.keys(edited.vertices)).toHaveLength(4);
    instance.setOptions({ ...options, map: edited });
    expect(store.get().moving).toBeNull();
    expect(announced).toEqual([
      "Someone else deleted the room you were dragging, so the drag stopped.",
    ]);
    surface.move(448, 224);
    surface.release(448, 224);
    expect(changes).toEqual([]);
  });

  it("stop the drag of a deleted room whose corners its neighbors keep", () => {
    const left = addRoom(empty, box(0, 0, 256, 256), {}, 1).map;
    const middle = addRoom(left, box(256, 0, 512, 256), {}, 1);
    const map = addRoom(middle.map, box(512, 0, 768, 256), {}, 1).map;
    const changes: GameMap[] = [];
    const options = {
      id,
      editMode: "sectors" as const,
      onMapChange: (next: GameMap) => {
        changes.push(next);
      },
    };
    const instance = mapEditor({ ...options, map });
    const surface = rootSurface(instance, true);
    const { store } = instance.part("handle", { value: "v1" });
    instance.api.pointerdown(pointer(384, 128));
    surface.move(400, 160);
    surface.move(416, 192);
    expect(store.get().moving).not.toBeNull();
    announced.length = 0;
    const edited = removeSector(map, middle.id);
    expect(edited.vertices).toEqual(map.vertices);
    instance.setOptions({ ...options, map: edited });
    expect(store.get().moving).toBeNull();
    expect(announced).toEqual([
      "Someone else deleted the room you were dragging, so the drag stopped.",
    ]);
    surface.move(448, 224);
    surface.release(448, 224);
    expect(changes).toEqual([]);
  });

  it("stop a room drag deleted after someone else moved one of its corners", () => {
    const hall = addRoom(empty, box(0, 0, 256, 256), {}, 1).map;
    const side = addRoom(hall, box(256, 0, 512, 256), {}, 1);
    const shared = defined(
      Object.keys(side.map.vertices).find((key) => {
        const point = side.map.vertices[key];
        return point.x === 256 && point.y === 0;
      }),
    );
    const changes: GameMap[] = [];
    const options = {
      id,
      editMode: "sectors" as const,
      onMapChange: (next: GameMap) => {
        changes.push(next);
      },
    };
    const instance = mapEditor({ ...options, map: side.map });
    const surface = rootSurface(instance, true);
    const { store } = instance.part("handle", { value: "v1" });
    instance.api.pointerdown(pointer(384, 128));
    surface.move(400, 160);
    surface.move(416, 192);
    const nudged = moved(side.map, shared, -32);
    instance.setOptions({ ...options, map: nudged });
    expect(store.get().positions[shared]).toEqual({ x: 256, y: 0 });
    announced.length = 0;
    instance.setOptions({ ...options, map: removeSector(nudged, side.id) });
    expect(store.get().moving).toBeNull();
    expect(announced).toEqual([
      "Someone else deleted the room you were dragging, so the drag stopped.",
    ]);
    expect(store.get().positions[shared]).toEqual({ x: 224, y: 0 });
    surface.move(448, 224);
    surface.release(448, 224);
    expect(changes).toEqual([]);
  });

  it("keep dragging a room when a thing it carries is deleted", () => {
    const room = addRoom(empty, box(0, 0, 256, 256), {}, 1).map;
    const placed = addThing(room, "imp", { x: 128, y: 128 });
    const thing = defined(placed.map.things.at(-1)).id;
    const changes: GameMap[] = [];
    const options = {
      id,
      editMode: "sectors" as const,
      onMapChange: (next: GameMap) => {
        changes.push(next);
      },
    };
    const instance = mapEditor({ ...options, map: placed.map });
    const surface = rootSurface(instance, true);
    const { store } = instance.part("handle", { value: "v1" });
    instance.api.pointerdown(pointer(64, 64));
    surface.move(80, 64);
    surface.move(128, 64);
    expect(store.get().moving?.keys).toContain(`thing:${thing}`);
    announced.length = 0;
    instance.setOptions({ ...options, map: removeThing(placed.map, thing) });
    expect(store.get().moving).not.toBeNull();
    expect(announced).toEqual([]);
    surface.release(128, 64);
    expect(changes).toHaveLength(1);
    expect(changes[0].things).toEqual([]);
    expect(
      Object.values(changes[0].vertices).map((point) => point.x),
    ).toContain(64);
  });

  it("show a co-op edit in the draft of a drag it leaves alone", () => {
    let draft = null as GameMap | null;
    const options = {
      id,
      onDraftMapChange: (next: GameMap | null) => {
        draft = next;
      },
    };
    const instance = mapEditor({ ...options, map: testMap });
    const surface = dragSurface();
    instance.api.move.pointerdown(pointer(0, 0), "v15", surface.el);
    surface.move(16, 0);
    instance.setOptions({ ...options, map: removeThing(testMap, "imp-1") });
    expect(defined(draft).things.some((thing) => thing.id === "imp-1")).toBe(
      false,
    );
  });
});

describe("map editor drags of what someone else moves", () => {
  it("drop a corner where it's let go, not by the other move as well", () => {
    let result = null as GameMap | null;
    let draft = null as GameMap | null;
    const options = {
      id,
      onMapChange: (next: GameMap) => {
        result = next;
      },
      onDraftMapChange: (next: GameMap | null) => {
        draft = next;
      },
    };
    const instance = mapEditor({ ...options, map: testMap });
    const { store } = instance.part("handle", { value: "v15" });
    const surface = dragSurface(true);
    instance.api.move.pointerdown(pointer(0, 0), "v15", surface.el);
    surface.move(8, -8);
    surface.move(16, -16);
    instance.setOptions({ ...options, map: moved(testMap, "v15", -16) });
    expect(store.get().positions.v15).toEqual(testMap.vertices.v15);
    expect(defined(draft).vertices.v15).toEqual({ x: 176, y: -16 });
    surface.move(32, -32);
    surface.release(32, -32);
    expect(defined(result).vertices.v15).toEqual({ x: 192, y: -32 });
  });

  it("drop a room and its things where they're let go", () => {
    let result = null as GameMap | null;
    const options = {
      id,
      onMapChange: (next: GameMap) => {
        result = next;
      },
    };
    const instance = mapEditor({ ...options, map: testMap });
    const surface = rootSurface(instance);
    instance.api.pointerdown(pointer(440, 140));
    surface.move(440, 172);
    const shotgun = defined(
      testMap.things.find((thing) => thing.id === "shotgun-1"),
    );
    const edited = {
      ...moved(testMap, "v13", -16),
      things: testMap.things.map((thing) =>
        thing === shotgun ? { ...thing, x: thing.x + 32 } : thing,
      ),
    };
    instance.setOptions({ ...options, map: edited });
    surface.move(440, 204);
    surface.release(440, 204);
    expect(defined(result).vertices.v13).toEqual({ x: 496, y: 160 });
    expect(
      defined(result).things.find((thing) => thing.id === "shotgun-1"),
    ).toMatchObject({ x: 448, y: 224 });
  });

  it("drop a thing where it's let go", () => {
    let result = null as GameMap | null;
    const options = {
      id,
      onMapChange: (next: GameMap) => {
        result = next;
      },
    };
    const instance = mapEditor({ ...options, map: testMap });
    const surface = dragSurface();
    instance.api.move.pointerdown(pointer(0, 0), "thing:imp-1", surface.el);
    surface.move(16, 0);
    instance.setOptions({
      ...options,
      map: {
        ...testMap,
        things: testMap.things.map((thing) =>
          thing.id === "imp-1" ? { ...thing, y: thing.y + 64 } : thing,
        ),
      },
    });
    surface.move(32, 0);
    surface.release(32, 0);
    expect(
      defined(result).things.find((thing) => thing.id === "imp-1"),
    ).toMatchObject({ x: 864, y: 64 });
  });

  it("show the other move once a drag of the same corner is let go unmoved", async () => {
    let changes = 0;
    const options = {
      id,
      onMapChange: () => {
        changes += 1;
      },
    };
    const instance = mapEditor({ ...options, map: testMap });
    const { store } = instance.part("handle", { value: "v15" });
    const surface = dragSurface();
    instance.api.move.pointerdown(pointer(0, 0), "v15", surface.el);
    surface.move(16, 0);
    instance.setOptions({ ...options, map: moved(testMap, "v15", 32) });
    surface.move(0, 0);
    surface.release(0, 0);
    await Promise.resolve();
    expect(changes).toBe(0);
    expect(store.get().positions.v15).toEqual({ x: 192, y: 0 });
  });
});

describe("map editor drags from inside a room", () => {
  it("move a room with what stands in it in every mode but things", () => {
    for (const editMode of ["vertices", "lines", "sectors"] as const) {
      const changes: GameMap[] = [];
      const instance = mapEditor({
        id,
        map: testMap,
        editMode,
        onMapChange: (next) => {
          changes.push(next);
        },
      });
      const surface = rootSurface(instance);
      instance.api.pointerdown(pointer(440, 140));
      surface.move(440, 172);
      surface.move(440, 204);
      surface.release(440, 204);
      expect(changes).toHaveLength(1);
      expect(changes[0].vertices.v13).toEqual({ x: 496, y: 160 });
      expect(changes[0].vertices.v1).toEqual(testMap.vertices.v1);
      expect(
        changes[0].things.find((thing) => thing.id === "shotgun-1"),
      ).toMatchObject({ x: 448, y: 224 });
    }
  });

  it("move a wall rather than its room when the press lands on it", () => {
    let result = null as GameMap | null;
    const instance = mapEditor({
      id,
      map: testMap,
      onMapChange: (next) => {
        result = next;
      },
    });
    const surface = rootSurface(instance);
    instance.api.pointerdown(pointer(440, 100));
    surface.move(440, 116);
    surface.move(440, 132);
    surface.release(440, 132);
    expect(defined(result).vertices.v3).toEqual({ x: 384, y: 128 });
    expect(defined(result).vertices.v13).toEqual({ x: 496, y: 128 });
    expect(defined(result).vertices.v4).toEqual(testMap.vertices.v4);
  });

  it("box in from empty space, and from inside a room with Shift", () => {
    let changes = 0;
    const instance = mapEditor({
      id,
      map: testMap,
      onMapChange: () => {
        changes += 1;
      },
    });
    const surface = rootSurface(instance);
    const { store } = instance.part("handle", { value: "v1" });
    instance.api.pointerdown(pointer(-20, -20));
    surface.move(0, 0);
    surface.move(20, 20);
    surface.release(20, 20);
    expect(store.get().selection).toEqual(["v1"]);
    instance.api.pointerdown(pointer(440, 140, { shiftKey: true }));
    surface.move(480, 180);
    surface.move(520, 240);
    surface.release(520, 240);
    expect(changes).toBe(0);
    expect(store.get().selection).toEqual(
      expect.arrayContaining(["v1", "v14", "v8", "thing:shotgun-1"]),
    );
  });

  it("put a dragged room back on Escape, keeping the selection", () => {
    let changes = 0;
    const instance = mapEditor({
      id,
      map: testMap,
      onMapChange: () => {
        changes += 1;
      },
    });
    const surface = rootSurface(instance);
    const { store } = instance.part("handle", { value: "v1" });
    instance.api.pointerdown(pointer(440, 140));
    surface.move(480, 180);
    expect(store.get().moving?.keys).toContain("v13");
    surface.key("Escape");
    expect(store.get().moving).toBeNull();
    surface.release(480, 180);
    expect(changes).toBe(0);
    expect(store.get().activeSector).toBe("sector-2");
  });

  it.each(["v1", "thing:shotgun-1", "switch:switch-1", ""])(
    "pan and pinch from %s without editing the map",
    (key) => {
      const onMapChange = vi.fn();
      const instance = mapEditor({ id, map: testMap, onMapChange });
      const { el } = rootSurface(instance);
      const { store } = instance.part("root", {});
      const target = {
        closest: (selector: string) =>
          key && selector === "[data-map-key]"
            ? { dataset: { mapKey: key } }
            : null,
      };
      const start = pointer(140, 120, {
        pointerType: "touch",
        target,
        stopPropagation: () => {},
      });
      if (key.startsWith("switch:")) instance.api.pressPort(start, key, el);
      else if (key) instance.api.pressHandle(start, key, el);
      instance.api.pointerdown(start);
      const send = (type: string, pointerId: number, x: number, y: number) =>
        el.dispatchEvent(
          Object.assign(new Event(type), {
            pointerId,
            pointerType: "touch",
            clientX: x,
            clientY: y,
          }),
        );
      send("pointermove", 1, 180, 150);
      expect(instance.api.viewport.get()).toEqual({ x: 40, y: 30, zoom: 1 });
      instance.api.pointerdown(
        pointer(240, 150, {
          pointerType: "touch",
          pointerId: 2,
          isPrimary: false,
        }),
      );
      send("pointermove", 1, 150, 160);
      send("pointermove", 2, 270, 160);
      expect(instance.api.viewport.get().zoom).toBe(2);
      expect(instance.api.viewport.toCanvas(210, 160)).toEqual({
        x: 170,
        y: 120,
      });
      send("pointercancel", 2, 270, 160);
      send("pointermove", 1, 160, 160);
      send("pointerup", 1, 160, 160);
      expect(instance.api.viewport.toCanvas(220, 160)).toEqual({
        x: 170,
        y: 120,
      });
      expect(store.get().selection).toEqual([]);
      expect(store.get().moving).toBeNull();
      expect(store.get().connecting).toBeNull();
      expect(onMapChange).not.toHaveBeenCalled();
    },
  );

  it("clear the last touch target when a map control is held", () => {
    const onContextTarget = vi.fn();
    const instance = mapEditor({ id, map: testMap, onContextTarget });
    rootSurface(instance);
    instance.api.pointerdown(pointer(440, 140, { pointerType: "touch" }));
    expect(onContextTarget).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: "room" }),
    );
    instance.api.pointerdown(
      pointer(800, 10, { pointerType: "touch", target: mapControl }),
    );
    expect(onContextTarget).toHaveBeenLastCalledWith(null);
  });

  it("settle a touch pinch around its midpoint", () => {
    const instance = mapEditor({ id, map: testMap });
    const { el } = rootSurface(instance);
    instance.api.pointerdown(pointer(100, 160, { pointerType: "touch" }));
    instance.api.pointerdown(
      pointer(200, 160, {
        pointerType: "touch",
        pointerId: 2,
        isPrimary: false,
      }),
    );
    const move = pointer(204, 160, {
      pointerType: "touch",
      pointerId: 2,
      isPrimary: false,
    });
    instance.api.pointermove(move);
    el.dispatchEvent(
      Object.assign(new Event("pointermove"), {
        clientX: 204,
        clientY: 160,
        pointerId: 2,
      }),
    );
    expect(instance.api.viewport.get().zoom).toBeCloseTo(1.04);
    for (const pointerId of [1, 2])
      el.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId }));
    expect(instance.api.viewport.get().zoom).toBe(1);
    expect(instance.api.viewport.toCanvas(152, 160)).toEqual({
      x: 150,
      y: 160,
    });
  });

  it("select a thing on tap without placing another one", () => {
    const onMapChange = vi.fn();
    const instance = mapEditor({
      id,
      map: testMap,
      tool: "thing",
      onMapChange,
    });
    const { el } = rootSurface(instance);
    const key = "thing:shotgun-1";
    const target = {
      closest: (selector: string) =>
        selector === "[data-map-key]" ? { dataset: { mapKey: key } } : null,
    };
    const start = pointer(448, 160, { pointerType: "touch", target });
    instance.api.pressHandle(start, key, el);
    instance.api.pointerdown(start);
    instance.api.click(pointer(448, 160));
    expect(instance.part("root", {}).store.get().selection).toEqual([key]);
    expect(onMapChange).not.toHaveBeenCalled();
  });

  it("name what a drag from the pointer would move", () => {
    const grabs: (MapGrab | null)[] = [];
    const instance = mapEditor({
      id,
      map: testMap,
      onGrabChange: (grab) => {
        grabs.push(grab);
      },
    });
    const { store } = instance.part("handle", { value: "v1" });
    const hover = (x: number, y: number, key?: string) =>
      instance.api.pointermove(
        pointer(x, y, {
          buttons: 0,
          target: {
            closest: () => (key ? { dataset: { mapKey: key } } : null),
          },
        }),
      );
    hover(440, 140);
    expect(store.get().grab).toBe("room:sector-2");
    hover(440, 100);
    hover(0, 0, "v1");
    hover(448, 160, "thing:shotgun-1");
    hover(200, 600);
    expect(store.get().grab).toBeNull();
    expect(grabs).toEqual([
      { kind: "room", key: "room:sector-2" },
      { kind: "wall", key: "wall:v13|v3" },
      { kind: "corner", key: "v1" },
      { kind: "thing", key: "thing:shotgun-1" },
      null,
    ]);
  });

  it("say a drag moves the selection when the room is one of several picked", () => {
    const grabs: (MapGrab | null)[] = [];
    const instance = mapEditor({
      id,
      map: testMap,
      editMode: "sectors",
      selection: ["room:sector-1", "room:sector-2"],
      onGrabChange: (grab) => {
        grabs.push(grab);
      },
    });
    instance.api.pointermove(pointer(440, 140, { buttons: 0 }));
    instance.setOptions({
      id,
      map: testMap,
      editMode: "lines",
      selection: ["room:sector-1", "room:sector-2"],
      onGrabChange: (grab) => {
        grabs.push(grab);
      },
    });
    instance.api.pointermove(pointer(440, 141, { buttons: 0 }));
    expect(grabs).toEqual([
      { kind: "selection", key: "room:sector-2" },
      { kind: "room", key: "room:sector-2" },
    ]);
  });

  it("name nothing to move while Shift turns a press into a box", () => {
    const grabs: (MapGrab | null)[] = [];
    const instance = mapEditor({
      id,
      map: testMap,
      onGrabChange: (grab) => {
        grabs.push(grab);
      },
    });
    instance.api.pointermove(pointer(440, 140, { buttons: 0 }));
    instance.api.keydown(press("Shift", { shiftKey: true }));
    instance.api.keyup(press("Shift"));
    expect(grabs).toEqual([
      { kind: "room", key: "room:sector-2" },
      null,
      { kind: "room", key: "room:sector-2" },
    ]);
  });
});

describe("map editor drops of a dragged room", () => {
  const hall = addRoom(empty, box(0, 0, 256, 256), {}, 1);
  const started = addThing(hall.map, "player", { x: 128, y: 128 }).map;
  const loose = addRoom(started, box(320, 64, 448, 192), {}, 1);
  const map = loose.map;
  const sharedWalls = (next: GameMap) =>
    [...wallOwners(next)].filter(
      ([, owners]) => owners.length === 2 && owners[0] !== owners[1],
    );

  it("snap a room flush to a wall it comes near, light that wall and join them", () => {
    const changes: GameMap[] = [];
    const instance = mapEditor({
      id,
      map,
      editMode: "sectors",
      onMapChange: (next) => {
        changes.push(next);
      },
    });
    const surface = rootSurface(instance, true);
    const { store } = instance.part("handle", { value: "v1" });
    instance.api.pointerdown(pointer(384, 128));
    surface.move(360, 128);
    surface.move(328, 128);
    expect(store.get().moving).toMatchObject({ dx: -64, dy: 0 });
    expect(store.get().snapWalls).toHaveLength(1);
    expect(partAttrs(instance.part("root", {}))["data-drop"]).toBe("join");
    const [glowing] = store.get().snapWalls;
    const [from, to] = defined(glowing).split("|");
    expect(
      partAttrs(instance.part("wall", { value: glowing, from, to }))[
        "data-snap"
      ],
    ).toBe("");
    surface.release(328, 128);
    expect(changes).toHaveLength(1);
    expect(sharedWalls(changes[0])).toHaveLength(1);
    expect(store.get().snapWalls).toEqual([]);
  });

  it("refuse a drop over another room, and mark the spot as blocked", () => {
    let changes = 0;
    const instance = mapEditor({
      id,
      map,
      editMode: "sectors",
      onMapChange: () => {
        changes += 1;
      },
    });
    const surface = rootSurface(instance, true);
    const { store } = instance.part("handle", { value: "v1" });
    instance.api.pointerdown(pointer(384, 128));
    surface.move(320, 128);
    surface.move(256, 128);
    expect(store.get().dropBlocked).toBe(true);
    expect(partAttrs(instance.part("root", {}))["data-drop"]).toBe("blocked");
    surface.release(256, 128);
    expect(changes).toBe(0);
    expect(store.get().dropBlocked).toBe(false);
  });

  it("copy a room with Alt held, and leave the room where it was", () => {
    const changes: GameMap[] = [];
    const instance = mapEditor({
      id,
      map,
      editMode: "sectors",
      onMapChange: (next) => {
        changes.push(next);
      },
    });
    const surface = rootSurface(instance, true);
    const { store } = instance.part("handle", { value: "v1" });
    instance.api.pointerdown(pointer(384, 128, { altKey: true }));
    surface.move(384, 200);
    surface.move(384, 264);
    expect(store.get().copying).toBe(true);
    expect(store.get().moving).toMatchObject({ dx: 0, dy: 128 });
    surface.release(384, 264);
    expect(changes).toHaveLength(1);
    const [next] = changes;
    expect(next.sectors).toHaveLength(3);
    expect(next.vertices).toMatchObject(map.vertices);
    expect(sharedWalls(next)).toHaveLength(1);
    expect(
      pickedRooms(next, store.get().selection, null).filter(
        (room) => room !== loose.id,
      ),
    ).toHaveLength(1);
  });
});

describe("map editor drawing", () => {
  beforeEach(() => {
    vi.stubGlobal("window", new EventTarget());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("draw a room with one drag of the draw tool", () => {
    let result = null as GameMap | null;
    const instance = mapEditor({
      id,
      map: testMap,
      tool: "draw",
      drawShape: "rectangle",
      onMapChange: (next) => {
        result = next;
      },
    });
    instance.api.pointerdown(pointer(2000, 2000));
    instance.api.pointermove(pointer(2256, 2128));
    release(2256, 2128);
    expect(defined(result).sectors).toHaveLength(testMap.sectors.length + 1);
  });

  it("finish a drag of the draw tool released off the map", () => {
    let result = null as GameMap | null;
    const instance = mapEditor({
      id,
      map: testMap,
      tool: "draw",
      drawShape: "rectangle",
      onMapChange: (next) => {
        result = next;
      },
    });
    instance.api.pointerdown(pointer(2000, 2000));
    release(2256, 2128);
    expect(defined(result).sectors).toHaveLength(testMap.sectors.length + 1);
  });

  it("leave a drag of the draw tool to its own pointer, and drop it when canceled", () => {
    let result = null as GameMap | null;
    const instance = mapEditor({
      id,
      map: testMap,
      tool: "draw",
      drawShape: "rectangle",
      onMapChange: (next) => {
        result = next;
      },
    });
    instance.api.pointerdown(pointer(2000, 2000));
    release(2256, 2128, "pointerup", 2);
    expect(result).toBeNull();
    release(2256, 2128, "pointercancel");
    release(2256, 2128);
    expect(result).toBeNull();
    const { store } = instance.part("handle", { value: "v1" });
    expect(store.get().drawing).toEqual([]);
  });

  it("pan rather than draw with Space held in the draw tool", () => {
    let result = null as GameMap | null;
    const instance = mapEditor({
      id,
      map: testMap,
      tool: "draw",
      drawShape: "rectangle",
      onMapChange: (next) => {
        result = next;
      },
    });
    instance.api.keydown(press(" ", { target: undefined }));
    instance.api.pointerdown(pointer(2000, 2000));
    release(2256, 2128);
    instance.api.click(pointer(2256, 2128));
    instance.api.pointerdown(pointer(2000, 2000));
    instance.api.click(pointer(2000, 2000));
    const { store } = instance.part("handle", { value: "v1" });
    expect(result).toBeNull();
    expect(store.get().drawing).toEqual([]);
  });

  it("start a room on a click of the draw tool and finish it on the next", () => {
    let result = null as GameMap | null;
    const instance = mapEditor({
      id,
      map: testMap,
      tool: "draw",
      drawShape: "rectangle",
      onMapChange: (next) => {
        result = next;
      },
    });
    instance.api.pointerdown(pointer(2000, 2000));
    release(2000, 2000);
    instance.api.click(pointer(2000, 2000));
    expect(result).toBeNull();
    instance.api.pointerdown(pointer(2256, 2128));
    instance.api.click(pointer(2256, 2128));
    expect(defined(result).sectors).toHaveLength(testMap.sectors.length + 1);
  });

  it("keep the draw tool after a room, so the next one starts on the next click", () => {
    const tools: string[] = [];
    let result = testMap;
    const options = {
      id,
      map: testMap,
      tool: "draw" as const,
      drawShape: "rectangle" as const,
      onToolChange: (tool: string) => tools.push(tool),
      onMapChange: (next: GameMap) => {
        result = next;
        instance.setOptions({ ...options, map: next });
      },
    };
    const instance = mapEditor(options);
    for (const y of [2000, 2400]) {
      instance.api.pointerdown(pointer(2000, y));
      instance.api.pointermove(pointer(2256, y + 128));
      release(2256, y + 128);
    }
    expect(result.sectors).toHaveLength(testMap.sectors.length + 2);
    expect(tools).toEqual([]);
  });

  it("drop a half-drawn room when another tool is picked", () => {
    const instance = mapEditor({ id, map: testMap, tool: "draw" });
    const { store } = instance.part("handle", { value: "v1" });
    store.set({ drawing: [{ x: 2000, y: 2000 }] });
    instance.setOptions({ id, map: testMap, tool: "select" });
    instance.setOptions({ id, map: testMap, tool: "draw" });
    expect(store.get().drawing).toEqual([]);
  });

  it.each(["select", "line"] as const)(
    "keep the corner a draw request starts from in the %s tool as the draw tool comes on",
    (from) => {
      let tool: MapTool = from;
      const options = {
        id,
        map: testMap,
        onToolChange: (next: MapTool) => {
          tool = next;
        },
      };
      const instance = mapEditor({ ...options, tool });
      const { store } = instance.part("handle", { value: "v1" });
      const drawRequest = { id: 1, point: { x: 2000, y: 2000 } };
      instance.setOptions({ ...options, tool, drawRequest });
      instance.setOptions({ ...options, tool, drawRequest });
      expect(tool).toBe("draw");
      expect(store.get().drawing).toEqual([{ x: 2000, y: 2000 }]);
    },
  );

  it("delete the room just drawn with Delete while still drawing", () => {
    let result = testMap;
    const options = {
      id,
      map: testMap,
      tool: "draw" as const,
      drawShape: "rectangle" as const,
      onMapChange: (next: GameMap) => {
        result = next;
        instance.setOptions({ ...options, map: next });
      },
      onActiveSectorChange: (sector: string | null) =>
        instance.setOptions({ ...options, map: result, activeSector: sector }),
    };
    const instance = mapEditor(options);
    instance.api.pointerdown(pointer(2000, 2000));
    instance.api.pointermove(pointer(2256, 2128));
    release(2256, 2128);
    expect(result.sectors).toHaveLength(testMap.sectors.length + 1);
    instance.api.keydown(press("Delete"));
    expect(result.sectors).toHaveLength(testMap.sectors.length);
  });

  it("drop the room being drawn on Esc, and leave the draw tool on the next", () => {
    const tools: string[] = [];
    const instance = mapEditor({
      id,
      map: testMap,
      tool: "draw",
      onToolChange: (tool) => tools.push(tool),
    });
    const { store } = instance.part("handle", { value: "v1" });
    store.set({ drawing: [{ x: 2000, y: 2000 }] });
    instance.api.keydown(press("Escape"));
    expect(store.get().drawing).toEqual([]);
    expect(tools).toEqual([]);
    instance.api.keydown(press("Escape"));
    expect(tools).toEqual(["select"]);
  });

  it("turn a placed player start down its room, away from the wall beside it", () => {
    const hall: GameMap = {
      ...testMap,
      vertices: {
        a: { x: 0, y: 0 },
        b: { x: 512, y: 0 },
        c: { x: 512, y: 64 },
        d: { x: 0, y: 64 },
      },
      sectors: [{ ...testMap.sectors[0], vertices: ["a", "b", "c", "d"] }],
      things: [],
      lines: {},
      switches: [],
    };
    let result = hall;
    const instance = mapEditor({
      id,
      map: hall,
      tool: "thing",
      thingKind: "player",
      onMapChange: (next) => {
        result = next;
      },
    });
    instance.api.click(pointer(480, 32));
    expect(result.things).toEqual([
      expect.objectContaining({ kind: "player", angle: 180 }),
    ]);
  });
});

// Wires parts the way a renderer does, so a change reaches a part only when
// its slot's `selects` lets it through.
function listen(instance: Instance) {
  const heard: string[] = [];
  const hear = (slot: string, props: Record<string, unknown>) => {
    const part = instance.part(slot as never, props as never);
    slots[slot].selects.subscribe(
      part,
      () => heard.push(`${slot} ${part.key}`),
      props,
    );
  };
  const [start, corridor, arena] = testMap.sectors;
  hear("sector", { value: start.id, corners: start.vertices, door: false });
  hear("sector", { value: arena.id, corners: arena.vertices, door: false });
  hear("wall", { value: "v1|v15", from: "v1", to: "v15" });
  hear("wall", { value: "v9|v10", from: "v9", to: "v10" });
  hear("handle", { value: "v1" });
  hear("handle", { value: "v10" });
  hear("handle", { value: "thing:imp-1" });
  hear("port", { value: "door:sector-4" });
  hear("caption", { value: start.id, corners: start.vertices });
  hear("caption", { value: corridor.id, corners: corridor.vertices });
  return { heard: () => heard.splice(0).toSorted() };
}

// Pointer moves reach the drag through the element's document, and wait for
// a frame that only a release flushes here.
// With `frames`, a drag's moves land at once rather than on a frame that
// never comes.
function dragSurface(frames = false) {
  const doc = Object.assign(new EventTarget(), {
    defaultView: {
      requestAnimationFrame: (run: FrameRequestCallback) => {
        if (!frames) return 1;
        run(0);
        return 0;
      },
      cancelAnimationFrame: () => {},
      setTimeout: () => 0,
    },
    pointerLockElement: null,
  });
  const el = Object.assign(new EventTarget(), {
    ownerDocument: doc,
    setPointerCapture: () => {},
    hasPointerCapture: () => false,
    releasePointerCapture: () => {},
  }) as unknown as HTMLElement;
  const send = (type: string, clientX: number, clientY: number) =>
    doc.dispatchEvent(
      Object.assign(new Event(type), {
        clientX,
        clientY,
        pointerId: 1,
        pointerType: "mouse",
        buttons: type === "pointerup" ? 0 : 1,
      }),
    );
  return {
    el,
    move: (x: number, y: number) => send("pointermove", x, y),
    release: (x: number, y: number) => send("pointerup", x, y),
    key: (key: string) =>
      doc.dispatchEvent(
        Object.assign(new Event("keydown"), { key, preventDefault: () => {} }),
      ),
  };
}

// The map's root, which presses on the map drag through.
function rootSurface(instance: Instance, frames = false) {
  const surface = dragSurface(frames);
  Object.assign(surface.el, {
    isConnected: true,
    focus: () => {},
    contains: () => true,
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0 }),
  });
  instance.part("root", {}).el = surface.el;
  return surface;
}

function release(
  clientX: number,
  clientY: number,
  type = "pointerup",
  pointerId = 1,
) {
  const event = Object.assign(new Event(type), {
    clientX,
    clientY,
    pointerId,
  });
  window.dispatchEvent(event);
}

function moved(map: GameMap, corner: string, dx: number): GameMap {
  const point = map.vertices[corner];
  return {
    ...map,
    vertices: { ...map.vertices, [corner]: { x: point.x + dx, y: point.y } },
  };
}

function box(left: number, top: number, right: number, bottom: number) {
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
}

function scroll(input: Partial<WheelEvent> & { wheelDeltaY?: number }) {
  return {
    deltaMode: 0,
    deltaX: 0,
    deltaY: 0,
    clientX: 0,
    clientY: 0,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    timeStamp: 0,
    preventDefault: () => {},
    ...input,
  } as WheelEvent;
}

function pointer(
  clientX: number,
  clientY: number,
  overrides: Record<string, unknown> = {},
) {
  return {
    clientX,
    clientY,
    pointerId: 1,
    button: 0,
    buttons: 1,
    isPrimary: true,
    pointerType: "mouse",
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    target: { closest: () => null },
    preventDefault: () => {},
    ...overrides,
  } as unknown as PointerEvent;
}

const mapControl = {
  closest: (selector: string) =>
    selector === "[data-map-control]" ? {} : null,
} as unknown as EventTarget;

function press(key: string, keys: Partial<KeyboardEvent> = {}) {
  return {
    key,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
    preventDefault: () => {},
    ...keys,
  } as KeyboardEvent;
}
