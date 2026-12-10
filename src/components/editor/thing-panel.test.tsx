// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it } from "vitest";

import { useThingPanel } from "@/hooks/use-thing-panel";
import { defaultKeys, resolveKeys } from "@/lib/editor/keymap";
import { testMap } from "@/lib/map/test-map";

import { type MapMode, MapTools } from "./map-tools";
import {
  defaultThingTab,
  ThingLibrary,
  ThingLibraryHandle,
} from "./thing-library";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

it("opens when Things mode starts, without taking focus from the map", () => {
  render("vertices");
  mapElement().focus();
  expect(panel()).toBeNull();
  React.act(() => radio("Things").click());
  expect(panel()).not.toBeNull();
  expect(document.activeElement).toBe(mapElement());
});

it("closes with its close button and returns focus to the map", async () => {
  render("things");
  React.act(() => closeButton().click());
  await nextFrame();
  expect(panel()).toBeNull();
  expect(document.activeElement).toBe(mapElement());
  expect(radio("Things").getAttribute("aria-checked")).toBe("true");
});

it("closes with Escape from inside and returns focus to the map", async () => {
  render("things");
  const tab = panelElement().querySelector<HTMLElement>("[role=radio]");
  if (!tab) throw new Error("The panel has no tabs.");
  tab.focus();
  React.act(() => {
    tab.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  });
  await nextFrame();
  expect(panel()).toBeNull();
  expect(document.activeElement).toBe(mapElement());
});

it("ignores Escape with a modifier", () => {
  render("things");
  React.act(() => {
    closeButton().dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        shiftKey: true,
        bubbles: true,
      }),
    );
  });
  expect(panel()).not.toBeNull();
});

it("opens again when Things is chosen while it's closed, with focus in the search field", async () => {
  render("things");
  React.act(() => closeButton().click());
  await nextFrame();
  expect(panel()).toBeNull();

  React.act(() => radio("Things").click());
  await nextFrame();
  expect(panel()).not.toBeNull();
  expect(radio("Things").getAttribute("aria-checked")).toBe("true");
  expect(document.activeElement?.getAttribute("aria-label")).toBe(
    "Search things",
  );
});

it("leaves focus alone when Things is chosen while the panel is open", async () => {
  render("things");
  mapElement().focus();
  React.act(() => radio("Things").click());
  await nextFrame();
  expect(panel()).not.toBeNull();
  expect(document.activeElement).not.toBe(searchField());
});

it("lights only the Things mode while the panel is open", () => {
  render("things");
  expect(panel()).not.toBeNull();
  const lit = document.querySelectorAll(
    '.map-tools [aria-pressed="true"], .map-tools [aria-checked="true"]',
  );
  expect([...lit].map((element) => element.getAttribute("aria-label"))).toEqual(
    ["Things"],
  );
});

it("keeps its search after closing and reopening", async () => {
  render("things");
  typeSearch("imp");
  expect(searchField().value).toBe("imp");
  React.act(() => closeButton().click());
  React.act(() => radio("Things").click());
  await nextFrame();
  expect(searchField().value).toBe("imp");
});

it("keeps its search and tab when the view moves it to another pane", () => {
  render("things");
  typeSearch("imp");
  const items = [
    ...panelElement().querySelectorAll<HTMLElement>("[role=radio]"),
  ].find((tab) => tab.textContent === "Items");
  if (!items) throw new Error("The panel has no Items tab.");
  React.act(() => items.click());
  const before = document.querySelector(".thing-panel");
  const switchView = [...document.querySelectorAll("button")].find(
    (button) => button.textContent === "Switch view",
  );
  React.act(() => switchView?.click());
  expect(document.querySelector(".thing-panel")).not.toBe(before);
  expect(searchField().value).toBe("imp");
  typeSearch("");
  const checked = panelElement().querySelector(
    '[role=radio][aria-checked="true"]',
  );
  expect(checked?.textContent).toBe("Items");
});

it("shows a handle only while the panel is closed in Things mode", () => {
  render("things");
  expect(handle()).toBeNull();
  React.act(() => closeButton().click());
  const shown = handle();
  expect(shown?.getAttribute("aria-expanded")).toBe("false");
  expect(shown?.getAttribute("aria-controls")).toBe(panelElement().id);
  expect(shown?.getAttribute("aria-keyshortcuts")).toBe("T");
  React.act(() => radio("Select walls").click());
  expect(handle()).toBeNull();
});

it("opens from the handle with focus in the search field", async () => {
  render("things");
  React.act(() => closeButton().click());
  React.act(() => handle()?.click());
  await nextFrame();
  expect(panel()).not.toBeNull();
  expect(handle()).toBeNull();
  expect(document.activeElement).toBe(searchField());
});

it("tells the Things mode tooltip to reopen the panel while it's closed", () => {
  render("things");
  expect(thingsTip()).toBe("Things");
  React.act(() => closeButton().click());
  expect(thingsTip()).toBe("Show things");
  expect(radio("Things").getAttribute("aria-label")).toBe("Things");
});

it("opens again on the next return to Things mode", () => {
  render("things");
  React.act(() => closeButton().click());
  React.act(() => radio("Select walls").click());
  React.act(() => radio("Things").click());
  expect(panel()).not.toBeNull();
});

function mapElement() {
  const element = document.querySelector<HTMLElement>("[aria-label=Map]");
  if (!element) throw new Error("The map isn't in the page.");
  return element;
}

function searchField() {
  const element = panelElement().querySelector<HTMLInputElement>(
    'input[aria-label="Search things"]',
  );
  if (!element) throw new Error("The panel has no search field.");
  return element;
}

function panelElement() {
  const element = document.querySelector<HTMLElement>(".thing-panel");
  if (!element) throw new Error("The panel isn't in the page.");
  return element;
}

function handle() {
  return document.querySelector<HTMLElement>(
    'button[aria-label="Show things"]',
  );
}

function thingsTip() {
  const things = radio("Things");
  const described = things.getAttribute("aria-describedby");
  const tip = described
    ? document.getElementById(described)
    : [...document.querySelectorAll("[role=tooltip]")].find((element) =>
        element.textContent?.startsWith("Things"),
      );
  return tip?.firstChild?.textContent ?? null;
}

function render(initialMode: MapMode) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  React.act(() => root?.render(<Harness initialMode={initialMode} />));
}

interface HarnessProps {
  initialMode: MapMode;
}

function Harness({ initialMode }: HarnessProps) {
  const [mode, setMode] = React.useState(initialMode);
  const [isScene, setIsScene] = React.useState(false);
  const map = React.useRef<HTMLDivElement>(null);
  const thingPanel = useThingPanel({
    isPlacing: mode === "things",
    getDefaultTab: () => defaultThingTab(testMap, null),
    onClose: () => requestAnimationFrame(() => map.current?.focus()),
  });
  const library = (
    <>
      {thingPanel.isCollapsed ? (
        <ThingLibraryHandle
          panelId="things-panel"
          shortcut="T"
          onOpen={thingPanel.open}
        />
      ) : null}
      <React.Activity mode={thingPanel.isShown ? "visible" : "hidden"}>
        <ThingLibrary
          id="things-panel"
          className="thing-panel"
          map={testMap}
          picked={null}
          query={thingPanel.query}
          tab={thingPanel.tab}
          searchRef={thingPanel.searchRef}
          onPick={() => {}}
          onQueryChange={thingPanel.setQuery}
          onTabChange={thingPanel.setTab}
          onClose={thingPanel.close}
        />
      </React.Activity>
    </>
  );
  return (
    <>
      <button type="button" onClick={() => setIsScene(!isScene)}>
        Switch view
      </button>
      <div ref={map} tabIndex={0} aria-label="Map">
        {isScene ? null : library}
      </div>
      <section>{isScene ? library : null}</section>
      <MapTools
        value={mode}
        isThingPanelClosed={thingPanel.isCollapsed}
        keys={resolveKeys(defaultKeys)}
        onValueChange={setMode}
        onReselect={(next) => {
          if (next === "things") thingPanel.open();
        }}
      />
    </>
  );
}

function panel() {
  const element = panelElement();
  return getComputedStyle(element).display === "none" ? null : element;
}

function radio(name: string) {
  const element = document.querySelector<HTMLElement>(
    `[role=radio][aria-label="${name}"]`,
  );
  if (!element) throw new Error(`No ${name} mode.`);
  return element;
}

function closeButton() {
  const element = panelElement().querySelector<HTMLElement>(
    'button[aria-label="Close things"]',
  );
  if (!element) throw new Error("The panel has no close button.");
  return element;
}

function nextFrame() {
  return React.act(
    () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
  );
}

function typeSearch(text: string) {
  const search = searchField();
  React.act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(search, text);
    search.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
