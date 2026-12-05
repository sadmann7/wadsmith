// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import type { GameMap } from "@/lib/map/types";

import { thingCatalog } from "@/lib/map/catalog";
import { testMap } from "@/lib/map/test-map";

import {
  defaultThingTab,
  ThingLibrary,
  withRecentThing,
} from "./thing-library";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

it("opens on the player start while the map has none", () => {
  render({
    ...testMap,
    things: testMap.things.filter((thing) => thing.kind !== "player"),
  });
  expect(shownThings()).toContain(thingCatalog.player.label);
});

it("opens on the enemies once the map has a player start", () => {
  render(testMap);
  expect(shownThings()).toContain(thingCatalog.imp.label);
  expect(shownThings()).not.toContain(thingCatalog.player.label);
});

it("says whether Escape or the close button closed it", () => {
  const onClose = render(testMap);
  const close = document.querySelector<HTMLElement>(
    'button[aria-label="Close things"]',
  );
  React.act(() => close?.click());
  React.act(() => {
    close?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  });
  expect(onClose.mock.calls).toEqual([["button"], ["escape"]]);
});

it("keeps recent things newest first, once each, up to six", () => {
  let recent = withRecentThing([], { kind: "imp" });
  for (const kind of ["demon", "shotgun", "imp"] as const) {
    recent = withRecentThing(recent, { kind });
  }
  expect(recent).toEqual([
    { kind: "imp" },
    { kind: "shotgun" },
    { kind: "demon" },
  ]);
  recent = withRecentThing(recent, { kind: "custom", type: 3001 });
  recent = withRecentThing(recent, { kind: "custom", type: 3002 });
  recent = withRecentThing(recent, { kind: "custom", type: 3001 });
  expect(recent).toHaveLength(5);
  expect(recent[0]).toEqual({ kind: "custom", type: 3001 });
  for (const kind of ["zombieman", "spectre"] as const) {
    recent = withRecentThing(recent, { kind });
  }
  expect(recent).toHaveLength(6);
  expect(recent.at(-1)).toEqual({ kind: "shotgun" });
});

function render(map: GameMap) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const onClose = vi.fn();
  React.act(() =>
    root?.render(
      <ThingLibrary
        map={map}
        picked={null}
        query=""
        tab={defaultThingTab(map, null)}
        onPick={() => {}}
        onQueryChange={() => {}}
        onTabChange={() => {}}
        onClose={onClose}
      />,
    ),
  );
  return onClose;
}

function shownThings() {
  return [...document.querySelectorAll("[role=option]")].map((button) =>
    button.getAttribute("title"),
  );
}
