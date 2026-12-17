// @vitest-environment happy-dom
import { createMenuController } from "@ui-sdk/react/menu";
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";

import type { GameMap, Point } from "@/lib/map/types";

import { defaultKeys, resolveKeys } from "@/lib/editor/keymap";
import { thingCatalog, thingKinds } from "@/lib/map/catalog";
import { sectorAt } from "@/lib/map/geometry";
import { testMap } from "@/lib/map/test-map";

import { MapContextMenu } from "./context-menu";
import { type ThingPick } from "./thing-library";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

const inside: Point = { x: 96, y: 48 };

it("places a thing from a group and makes it the one placed next", async () => {
  const { onCommit, onPlace } = await render(testMap, inside, [
    { kind: "imp" },
  ]);
  open("Place thing");
  open("Enemies");
  click(thingCatalog.demon.label);
  expect(onPlace.mock.calls[0]?.[0]).toEqual({ kind: "demon" });
  const [next, selection] = onCommit.mock.calls[0] ?? [];
  const added = (next as GameMap).things.at(-1);
  expect(added).toMatchObject({ kind: "demon", ...inside });
  expect(selection).toEqual({ keys: [`thing:${added?.id}`], sector: null });
});

it("opens submenus below their item on phones", async () => {
  mockPhone();
  await render(testMap, inside, [{ kind: "imp" }]);
  open("Place thing");
  await React.act(() => new Promise(requestAnimationFrame));
  expect(submenuOf("Place thing")?.getAttribute("data-side")).toBe("bottom");
});

it("closes a submenu when its item is tapped again on phones", async () => {
  mockPhone();
  await render(testMap, inside, [{ kind: "imp" }]);
  const trigger = item("Place thing");
  for (let i = 0; i < 2; i++) await press(trigger, "touch");
  expect(trigger?.getAttribute("aria-expanded")).not.toBe("true");
  expect(document.activeElement).toBe(trigger);
});

it("keeps a hover-opened submenu open when clicked with a mouse on a narrow window", async () => {
  mockPhone();
  await render(testMap, inside, [{ kind: "imp" }]);
  const trigger = item("Place thing");
  React.act(() => {
    trigger?.dispatchEvent(
      new PointerEvent("pointermove", {
        bubbles: true,
        pointerType: "mouse",
        clientX: 10,
        clientY: 10,
      }),
    );
  });
  await React.act(() => new Promise((resolve) => setTimeout(resolve, 200)));
  expect(trigger?.getAttribute("aria-expanded")).toBe("true");
  await press(trigger, "mouse");
  expect(trigger?.getAttribute("aria-expanded")).toBe("true");
});

it("keeps a submenu open when its item is tapped again on wide screens", async () => {
  await render(testMap, inside, [{ kind: "imp" }]);
  const trigger = item("Place thing");
  for (let i = 0; i < 2; i++) await press(trigger, "touch");
  expect(trigger?.getAttribute("aria-expanded")).toBe("true");
});

it("lists the last used thing first, then the recent ones", async () => {
  await render(testMap, inside, [
    { kind: "demon" },
    { kind: "shotgun" },
    { kind: "imp" },
  ]);
  open("Place thing");
  const recent = submenuOf("Place thing")?.querySelector("[role=group]");
  expect(
    [...(recent?.querySelectorAll("[role=menuitem]") ?? [])].map(
      (item) => item.textContent,
    ),
  ).toEqual([
    thingCatalog.demon.label,
    thingCatalog.shotgun.label,
    thingCatalog.imp.label,
  ]);
});

it("groups things like the library and hides empty groups", async () => {
  await render(testMap, inside, [{ kind: "imp" }]);
  open("Place thing");
  expect(subTriggers(submenuOf("Place thing"))).toEqual([
    "Enemies",
    "Items",
    "Keys",
    "Decor",
  ]);
});

it("opens the library from Browse all", async () => {
  const { onBrowse } = await render(testMap, inside, [{ kind: "imp" }]);
  open("Place thing");
  click("Browse all…");
  expect(onBrowse).toHaveBeenCalledOnce();
});

it("turns placing off where nothing can stand and says why", async () => {
  await render(testMap, { x: -500, y: -500 }, [{ kind: "imp" }]);
  const place = item("Place thing");
  expect(place?.getAttribute("aria-disabled")).toBe("true");
  expect(place?.textContent).toContain("Outside any room");
});

it("explains why disabled room actions are unavailable", async () => {
  await render(testMap, inside, [{ kind: "imp" }]);
  const door = item("Make door");
  expect(door?.getAttribute("aria-disabled")).toBe("true");
  expect(door?.textContent).toContain("Player starts here");
  open("Add room");
  const east = item("East");
  expect(east?.getAttribute("aria-disabled")).toBe("true");
  expect(east?.textContent).toContain("Blocked by another room");
});

it("makes a door in a wall two rooms share and selects it", async () => {
  const { onCommit } = await render(testMap, inside, [], {
    kind: "wall",
    sector: "sector-1",
    wall: "v3|v4",
    point: { x: 384, y: 160 },
  });
  click("Make a door");
  const [next, selection] = onCommit.mock.calls[0] ?? [];
  const rooms = (next as GameMap).sectors;
  expect(rooms.map((room) => room.name)).toEqual([
    "Start room",
    "Corridor",
    "Arena",
    "Arena door",
    "Door 1",
  ]);
  expect(rooms.at(-1)?.door).toBeDefined();
  expect(rooms.slice(0, 2).every((room) => !room.door)).toBe(true);
  expect(selection).toEqual({ keys: [], sector: rooms.at(-1)?.id });
});

it("won't turn a room too deep for a door into one", async () => {
  await render(testMap, { x: 700, y: 160 }, []);
  const door = item("Make door");
  expect(door?.getAttribute("aria-disabled")).toBe("true");
  expect(door?.textContent).toContain("Too deep for a door");
});

it("offers no door on a wall with one room, and says why a shared wall can't take one", async () => {
  await render(testMap, inside, [], {
    kind: "wall",
    sector: "sector-1",
    wall: "v1|v6",
    point: { x: 0, y: 160 },
  });
  expect(item("Make a door")).toBeUndefined();
  React.act(() => root?.unmount());
  document.body.replaceChildren();
  await render(testMap, inside, [], {
    kind: "wall",
    sector: "sector-2",
    wall: "v13|v14",
    point: { x: 496, y: 160 },
  });
  const door = item("Make a door");
  expect(door?.getAttribute("aria-disabled")).toBe("true");
  expect(door?.textContent).toContain("Next to a door");
});

it("lets typing find an item in a submenu opened by a click", async () => {
  await render(testMap, inside, [{ kind: "imp" }]);
  const trigger = item("Place thing");
  React.act(() => {
    trigger?.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }),
    );
  });
  await React.act(() => new Promise(requestAnimationFrame));
  const submenu = submenuOf("Place thing");
  expect(submenu?.contains(document.activeElement)).toBe(true);
  for (const key of "ene") {
    React.act(() => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
      );
    });
  }
  expect(submenu?.querySelector("[data-highlighted]")?.textContent).toBe(
    "Enemies",
  );
});

it("lets typing find an item in a submenu opened by hover", async () => {
  await render(testMap, inside, [{ kind: "imp" }]);
  const trigger = item("Place thing");
  React.act(() => {
    trigger?.dispatchEvent(
      new PointerEvent("pointermove", {
        bubbles: true,
        pointerType: "mouse",
        clientX: 10,
        clientY: 10,
      }),
    );
  });
  await React.act(() => new Promise((resolve) => setTimeout(resolve, 200)));
  expect(trigger?.getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement).toBe(trigger);
  const submenu = submenuOf("Place thing");
  for (const key of "ene") {
    React.act(() => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
      );
    });
  }
  expect(submenu?.querySelector("[data-highlighted]")?.textContent).toBe(
    "Enemies",
  );
});

it("explains why a player 2 start cannot change type", async () => {
  const withStart2: GameMap = {
    ...testMap,
    things: [
      ...testMap.things,
      { id: "player-2", kind: "player-2", x: 160, y: 160, angle: 0 },
    ],
  };
  await render(withStart2, inside, [{ kind: "imp" }], {
    kind: "things",
    ids: ["player-2"],
    point: inside,
  });
  const change = item("Change type");
  expect(change?.getAttribute("aria-disabled")).toBe("true");
  expect(change?.textContent).toContain("Start can't change type");
});

function submenuOf(label: string) {
  const id = item(label)?.getAttribute("aria-controls");
  return id ? document.getElementById(id) : null;
}

function subTriggers(menu: HTMLElement | null) {
  return [
    ...(menu?.querySelectorAll<HTMLElement>(":scope > [aria-haspopup=menu]") ??
      []),
  ].map((node) => node.textContent?.trim());
}

async function render(
  map: GameMap,
  point: Point,
  recent: ThingPick[],
  explicitTarget?: React.ComponentProps<typeof MapContextMenu>["target"],
) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const controller = createMenuController();
  const onCommit = vi.fn();
  const onPlace = vi.fn();
  const onBrowse = vi.fn();
  const sector = sectorAt(map, point);
  const noop = () => {};
  React.act(() =>
    root?.render(
      <MapContextMenu
        controller={controller}
        keys={resolveKeys(defaultKeys)}
        map={map}
        target={
          explicitTarget ??
          (sector
            ? { kind: "room", sector: sector.id, point }
            : { kind: "empty", point })
        }
        customThings={new Map()}
        things={{ recent, kinds: thingKinds, onPlace, onBrowse }}
        edit={{
          canCopy: false,
          canTransform: false,
          onCopy: noop,
          onCut: noop,
          onPaste: noop,
          onDuplicate: noop,
          onTransform: noop,
          onTransformBy: noop,
          onPrefabs: noop,
          onCurve: noop,
          onFlip: noop,
          onStairs: noop,
        }}
        textures={{
          picked: null,
          widthOf: () => 64,
          onPick: noop,
          onReplace: noop,
        }}
        onOpenChange={noop}
        onCommit={onCommit}
        onSelect={noop}
        onMoveCamera={noop}
        onTurnCamera={noop}
        onShow={noop}
        onFindCamera={noop}
        onFitMap={noop}
        onDrawRoom={noop}
        grid={32}
        editMode="sectors"
      />,
    ),
  );
  await React.act(async () => {
    void controller.open();
  });
  return { onCommit, onPlace, onBrowse };
}

function open(label: string) {
  const trigger = item(label);
  expect(trigger, label).toBeDefined();
  React.act(() => trigger?.click());
  expect(trigger?.getAttribute("aria-expanded")).toBe("true");
}

function click(label: string) {
  const target = item(label);
  expect(target, label).toBeDefined();
  React.act(() => target?.click());
}

function item(label: string) {
  return [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].find(
    (node) => {
      const text = node.textContent?.trim() ?? "";
      return text === label || text.startsWith(`${label} — `);
    },
  );
}

function mockPhone() {
  const matchMedia = vi.spyOn(window, "matchMedia");
  onTestFinished(() => matchMedia.mockRestore());
  matchMedia.mockImplementation(
    (query) =>
      ({
        matches: query === "(max-width: 639px)",
        media: query,
        addEventListener() {},
        removeEventListener() {},
      }) as unknown as MediaQueryList,
  );
}

async function press(target: Element | null | undefined, pointerType: string) {
  React.act(() => {
    target?.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, pointerType }),
    );
    target?.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }),
    );
  });
  await React.act(() => new Promise(requestAnimationFrame));
}
