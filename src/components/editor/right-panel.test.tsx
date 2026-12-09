// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";

import type { GameMap } from "@/lib/map/types";

import { testMap } from "@/lib/map/test-map";

import { EditorScreen, type NavigationDrawer } from "./editor-screen";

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

it("shows the map's home while nothing is selected", async () => {
  await render();
  expect(sectionTitles()).toEqual([
    "Map check",
    "Map",
    "Things by skill",
    "Last playtest",
  ]);
  expect(panel().querySelector(".selection-header h2")?.textContent).toBe(
    "Test map",
  );
  expect(panel().textContent).not.toContain("Nothing selected");
  expect(button("Back to Test map")).toBeNull();
});

it("swaps the home for one room's inspector and goes back", async () => {
  await render();
  await pick("s");
  const name = panel().querySelector<HTMLInputElement>(
    'input[aria-label="Room name"]',
  );
  expect(name?.value).toBe("Start room");
  expect(sectionTitles()).toContain("Height");
  expect(sectionTitles()).not.toContain("Things by skill");
  await click(button("Back to Test map"));
  expect(sectionTitles()).toContain("Things by skill");
});

it("names each room when several are selected and narrows to one", async () => {
  await render({ ...testMap, things: [] });
  await press("s");
  await press("a", { ctrlKey: true });
  const chips = [
    ...panel().querySelectorAll('[aria-label="Selected rooms"] button'),
  ];
  expect(chips.map((chip) => chip.textContent)).toEqual(
    testMap.sectors.map((room) => room.name),
  );
  expect(panel().querySelector(".selection-header h2")?.textContent).toBe(
    `${testMap.sectors.length} rooms`,
  );
  await click(chips[1]);
  expect(
    panel().querySelector<HTMLInputElement>('input[aria-label="Room name"]')
      ?.value,
  ).toBe(testMap.sectors[1].name);
});

it("links a wall to the room it belongs to", async () => {
  await render();
  await pick("l");
  expect(panel().querySelector(".selection-header h2")?.textContent).toMatch(
    /Wall|Line/,
  );
  const link = panel().querySelector<HTMLButtonElement>(".part-of button");
  expect(link?.parentElement?.textContent).toMatch(/^Part of /);
  const room = link?.getAttribute("aria-label")?.replace("Select room ", "");
  await click(link);
  expect(
    panel().querySelector<HTMLInputElement>('input[aria-label="Room name"]')
      ?.value,
  ).toBe(room);
});

it("shows a thing's icon and the room it stands in", async () => {
  await render();
  await press("t");
  for (
    let step = 0;
    step < 8 && !sectionTitles().includes("Placement");
    step++
  ) {
    await press("ArrowRight", { altKey: true });
  }
  expect(sectionTitles()).toContain("Placement");
  const type = [...panel().querySelectorAll("*")].find(
    (item) => item.childElementCount === 0 && item.textContent === "Type",
  );
  const trigger = type?.parentElement?.querySelector("button");
  expect(trigger?.querySelector("svg.lucide")).toBeTruthy();
  expect(panel().querySelector(".part-of")?.textContent).toMatch(
    /^In .+Select room$/,
  );
});

it("puts Map check first when the map has an error", async () => {
  await render({
    ...testMap,
    things: testMap.things.filter((thing) => thing.kind !== "player"),
  });
  const first = panel().firstElementChild;
  expect(first?.getAttribute("data-section")).toBe("map check");
  expect(first?.textContent).toMatch(/\d+ error/);
});

it("keeps Map check below the name when it only warns", async () => {
  await render();
  expect(panel().firstElementChild?.className).toContain("selection-header");
});

it("remembers which sections are closed", async () => {
  await render();
  const trigger = sectionTrigger("Things by skill");
  expect(trigger?.getAttribute("aria-expanded")).toBe("true");
  await click(trigger);
  expect(sectionTrigger("Things by skill")?.getAttribute("aria-expanded")).toBe(
    "false",
  );
  React.act(() => root?.unmount());
  document.body.innerHTML = "";
  await render();
  expect(sectionTrigger("Things by skill")?.getAttribute("aria-expanded")).toBe(
    "false",
  );
  expect(sectionTrigger("Map check")?.getAttribute("aria-expanded")).toBe(
    "true",
  );
});

it("hides the panel from the top bar and remembers it", async () => {
  await render();
  const toggle = panelToggle();
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(toggle.getAttribute("aria-controls")).toBe(panel().id);
  await click(toggle);
  expect(panel().hidden).toBe(true);
  expect(panelToggle().getAttribute("aria-expanded")).toBe("false");
  React.act(() => root?.unmount());
  document.body.innerHTML = "";
  await render();
  expect(panel().hidden).toBe(true);
  await click(panelToggle());
  expect(panel().hidden).toBe(false);
});

it("keeps the reconnecting notice in the status bar while the panel is hidden", async () => {
  const notice = "Reconnecting to the online copy. Edits wait here until then.";
  await render(testMap, () => null, { online: notice, connection: notice });
  await click(panelToggle());
  expect(panel().hidden).toBe(true);
  expect(statusHint()).toContain(notice);
});

it("leaves other online notices out of the status bar", async () => {
  const notice = "The version not kept was saved as MAP03.";
  await render(testMap, () => null, { online: notice, connection: null });
  expect(panel().textContent).toContain(notice);
  expect(statusHint()).not.toContain(notice);
});

it("toggles the panel with Ctrl+\\ and the sidebar with Ctrl+Shift+\\", async () => {
  const drawers: NavigationDrawer[] = [];
  await render(testMap, (drawer) => {
    drawers.push(drawer);
    return null;
  });
  expect(drawers.at(-1)?.shortcut).toBe("mod+shift+\\");
  await pressWindow("\\", { ctrlKey: true });
  expect(panel().hidden).toBe(true);
  await pressWindow("\\", { ctrlKey: true });
  expect(panel().hidden).toBe(false);
  await pressWindow("|", { ctrlKey: true, shiftKey: true });
  expect(drawers.at(-1)?.open).toBe(true);
  expect(panel().hidden).toBe(false);
  await pressWindow("|", { ctrlKey: true, shiftKey: true });
  expect(drawers.at(-1)?.open).toBe(false);
});

it("hints at a selection while the panel is hidden", async () => {
  await render();
  await click(panelToggle());
  expect(inspectHint()).toBeNull();
  await press("s");
  await press("a", { ctrlKey: true });
  expect(panel().hidden).toBe(true);
  expect(inspectHint()).not.toBeNull();
  await press("Escape");
  expect(inspectHint()).toBeNull();
  await pick("s");
  await click(inspectHint());
  expect(panel().hidden).toBe(false);
  expect(inspectHint()).toBeNull();
  expect(
    panel().querySelector<HTMLInputElement>('input[aria-label="Room name"]'),
  ).not.toBeNull();
});

it("reopens the hidden panel on Map check from the top bar", async () => {
  await render({
    ...testMap,
    things: testMap.things.filter((thing) => thing.kind !== "player"),
  });
  await click(panelToggle());
  const badge = document.querySelector<HTMLButtonElement>(
    'header button[aria-label^="Map check:"]',
  );
  await click(badge);
  expect(panel().hidden).toBe(false);
  expect(panel().firstElementChild?.getAttribute("data-section")).toBe(
    "map check",
  );
});

function sectionTitles() {
  return [...panel().querySelectorAll("[data-section] h2 button")].map((item) =>
    [...item.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent)
      .join(""),
  );
}

function sectionTrigger(title: string) {
  return [...panel().querySelectorAll("[data-section] h2 button")].find(
    (item) => item.textContent?.startsWith(title),
  );
}

function statusHint() {
  return document.querySelector(".status-hint")?.textContent ?? "";
}

function inspectHint() {
  return document.querySelector<HTMLButtonElement>(".inspect-hint");
}

async function pressWindow(key: string, init: KeyboardEventInit = {}) {
  await React.act(async () => {
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, ...init }),
    );
  });
}

function button(name: string) {
  return document.querySelector<HTMLButtonElement>(
    `button[aria-label="${name}"]`,
  );
}

async function click(element: Element | null | undefined) {
  if (!(element instanceof HTMLElement)) throw new Error("Nothing to click");
  await React.act(async () => element.click());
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

async function render(
  map: GameMap = testMap,
  navigation: (drawer: NavigationDrawer) => React.ReactNode = () => null,
  notices: { online: string | null; connection: string | null } = {
    online: null,
    connection: null,
  },
) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await React.act(async () =>
    root?.render(
      <EditorScreen
        initialMap={map}
        mapName="Test map"
        slot="MAP01"
        par={null}
        saveStatus="saved"
        onlineNotice={notices.online}
        connectionNotice={notices.connection}
        onSave={() => {}}
        watchExternal={() => () => {}}
        onOpenEpisodes={() => {}}
        navigation={navigation}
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

function panelToggle() {
  const toggle = document.querySelector<HTMLButtonElement>(
    'header button[aria-controls="editor-panel"]',
  );
  if (!toggle) throw new Error("No panel toggle");
  return toggle;
}

function panel() {
  const aside = document.querySelector<HTMLElement>("aside.side");
  if (!aside) throw new Error("No side panel");
  return aside;
}
