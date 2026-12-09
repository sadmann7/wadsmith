// @vitest-environment happy-dom
import { createMenuController } from "@ui-sdk/react/menu";
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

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

it("turns placing off where nothing can stand", async () => {
  await render(testMap, { x: -500, y: -500 }, [{ kind: "imp" }]);
  expect(item("Place thing")?.getAttribute("aria-disabled")).toBe("true");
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

async function render(map: GameMap, point: Point, recent: ThingPick[]) {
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
          sector
            ? { kind: "room", sector: sector.id, point }
            : { kind: "empty", point }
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
    (node) => node.textContent?.trim() === label,
  );
}
