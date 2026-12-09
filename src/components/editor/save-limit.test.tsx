// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { GameMap } from "@/lib/map/types";

import { testMap } from "@/lib/map/test-map";

import { EditorScreen } from "./editor-screen";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

it("refuses a person's edit that would take the map past what it keeps", async () => {
  const onSave = vi.fn();
  await render(crowded(20000), onSave);
  await pick("s");
  await press("d", { ctrlKey: true });
  expect(onSave).not.toHaveBeenCalled();
  expect(notices()).toContain(
    "That would make the map too big to save, so nothing changed. The map would have 20,008 corners, more than the 20,000 Wadsmith can keep.",
  );
  expect(statusAlert()).toBe(
    "Nothing changed: that would make the map too big to save.",
  );
}, 60000);

it("takes only removals on a map already past what it keeps", async () => {
  const onSave = vi.fn();
  await render(crowded(20001), onSave);
  await pick("s");
  await press("PageUp", { altKey: true });
  expect(onSave).not.toHaveBeenCalled();
  expect(notices()).toContain(
    "The map is too big to save, so nothing changed. The map has 20,001 corners, more than the 20,000 Wadsmith can keep. Remove some first.",
  );
  expect(statusAlert()).toBe(
    "Nothing changed: the map is too big to save. Remove some first.",
  );
  await press("Delete");
  expect(onSave).toHaveBeenCalledTimes(1);
  const [saved] = onSave.mock.calls[0] as [GameMap];
  expect(Object.keys(saved.vertices).length).toBeLessThan(20001);
  expect(notices().join()).not.toMatch("too big");
  expect(statusAlert()).toBeUndefined();
}, 60000);

function crowded(count: number): GameMap {
  const spare = Array.from(
    { length: count - Object.keys(testMap.vertices).length },
    (_, index) => [`spare-${index}`, { x: -4096 - index, y: -4096 }],
  );
  return {
    ...testMap,
    vertices: { ...testMap.vertices, ...Object.fromEntries(spare) },
  };
}

function statusAlert() {
  return document.querySelector(".status-hint [role=alert]")?.textContent;
}

function notices() {
  return [...document.querySelectorAll(".agent-log")].map(
    (item) => item.textContent,
  );
}

async function press(key: string, init: KeyboardEventInit = {}) {
  const map = document.querySelector<HTMLElement>(
    '[aria-roledescription="map editor"]',
  );
  map?.focus();
  await React.act(async () => {
    map?.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, ...init }),
    );
  });
}

async function pick(modeKey: string) {
  await press(modeKey);
  await press("ArrowRight", { altKey: true });
}

async function render(initialMap: GameMap, onSave: (map: GameMap) => void) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await React.act(async () =>
    root?.render(
      <EditorScreen
        initialMap={initialMap}
        mapName="Test map"
        slot="MAP01"
        par={null}
        saveStatus="saved"
        onSave={onSave}
        watchExternal={() => () => {}}
        onOpenEpisodes={() => {}}
        navigation={() => null}
        onNewMap={() => {}}
        onMapSettings={() => {}}
        onSettingsChange={async () => null}
        playing={false}
        onPlayingChange={() => {}}
        episode={{
          name: "Test",
          maps: [],
          currentId: "",
          canAddMap: false,
          onOpenMap: () => {},
        }}
      />,
    ),
  );
}
