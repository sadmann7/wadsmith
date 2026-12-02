// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { mapKeys } from "@/lib/editor/field-keys";
import { thingCatalog } from "@/lib/map/catalog";
import { testMap } from "@/lib/map/test-map";

import { ThingLibrary, type ThingPick } from "./thing-library";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;
const columns = 3;

beforeEach(() => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      const index =
        this.getAttribute("role") === "option"
          ? [...(this.parentElement?.children ?? [])].indexOf(this)
          : 0;
      const left = (index % columns) * 80;
      const top = Math.floor(index / columns) * 60;
      return DOMRect.fromRect({ x: left, y: top, width: 76, height: 58 });
    },
  );
});

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

it("is one Tab stop, named as a list of things", () => {
  renderLibrary(null);
  const list = document.querySelector("[role=listbox]");
  expect(list?.getAttribute("aria-label")).toBe("Things");
  expect(options().length).toBeGreaterThan(columns * 2);
  expect(tabStops()).toHaveLength(1);
  expect(tabStops()[0]).toBe(options()[0]);
});

it("starts the Tab stop on the picked thing", () => {
  renderLibrary({ kind: "imp" });
  const imp = option(thingCatalog.imp.label);
  expect(tabStops()).toEqual([imp]);
  expect(imp.getAttribute("aria-selected")).toBe("true");
});

it("moves across columns and rows with the arrow keys", () => {
  renderLibrary(null);
  const all = options();
  React.act(() => all[0].focus());
  expect(press("ArrowRight")).toBe(all[1]);
  expect(press("ArrowDown")).toBe(all[1 + columns]);
  expect(press("ArrowLeft")).toBe(all[columns]);
  expect(press("ArrowUp")).toBe(all[0]);
  expect(press("End")).toBe(all.at(-1));
  expect(press("Home")).toBe(all[0]);
});

it("moves focus without picking, and picks on press", () => {
  const { onPick } = renderLibrary(null);
  const all = options();
  React.act(() => all[0].focus());
  press("ArrowRight");
  expect(onPick).not.toHaveBeenCalled();
  React.act(() => all[1].click());
  expect(onPick).toHaveBeenCalledWith({ kind: kindOf(all[1].title) });
});

it("lets the picked thing be pressed again to put it down", () => {
  const { onPick } = renderLibrary({ kind: "imp" });
  React.act(() => option(thingCatalog.imp.label).click());
  expect(onPick).toHaveBeenCalledWith(null);
});

it("keeps the last focused thing as the Tab stop", () => {
  renderLibrary(null);
  const all = options();
  React.act(() => all[0].focus());
  press("ArrowRight");
  press("ArrowRight");
  React.act(() => document.querySelector<HTMLElement>("input")?.focus());
  expect(tabStops()).toEqual([all[2]]);
});

it("leaves the map's keys working while a thing has focus", () => {
  renderLibrary(null);
  React.act(() => options()[0].focus());
  expect(mapKeys()).toBe(true);
  const list = document.createElement("div");
  list.setAttribute("role", "listbox");
  const item = document.createElement("button");
  list.append(item);
  document.body.append(list);
  item.focus();
  expect(mapKeys()).toBe(false);
});

it("still closes the panel with Escape from a thing", () => {
  const { onClose } = renderLibrary(null);
  const first = options()[0];
  React.act(() => first.focus());
  press("Escape");
  expect(onClose).toHaveBeenCalledWith("escape");
});

function option(name: string) {
  const element = options().find((item) => item.title === name);
  if (!element) throw new Error(`No ${name} in the list.`);
  return element;
}

function kindOf(label: string) {
  return Object.entries(thingCatalog).find(
    ([, entry]) => entry.label === label,
  )?.[0];
}

function renderLibrary(picked: ThingPick | null) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const onPick = vi.fn();
  const onClose = vi.fn();
  React.act(() =>
    root?.render(
      <ThingLibrary
        map={testMap}
        picked={picked}
        query=""
        tab="enemy"
        onPick={onPick}
        onQueryChange={() => {}}
        onTabChange={() => {}}
        onClose={onClose}
      />,
    ),
  );
  return { onPick, onClose };
}

function tabStops() {
  return options().filter((item) => item.tabIndex === 0);
}

function press(key: string) {
  React.act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });
  return document.activeElement;
}

function options() {
  return [...document.querySelectorAll<HTMLElement>("[role=option]")];
}
