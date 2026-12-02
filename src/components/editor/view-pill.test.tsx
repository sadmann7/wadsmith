// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { MenuContent, MenuItem } from "@/components/ui/menu";

import { ViewPill } from "./view-pill";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

it("is a named toolbar with one Tab stop", () => {
  render();
  const toolbar = document.querySelector("[role=toolbar]");
  expect(toolbar?.getAttribute("aria-label")).toBe("Grid and zoom");
  expect(tabStops()).toEqual([control("Grid 32")]);
});

it("moves between grid, snap and zoom with Left and Right", () => {
  render();
  React.act(() => control("Grid 32").focus());
  expect(press("ArrowRight")).toBe(control("Snap to grid"));
  expect(press("ArrowRight")).toBe(control("Zoom"));
  expect(press("ArrowRight")).toBe(control("Grid 32"));
  expect(press("ArrowLeft")).toBe(control("Zoom"));
  expect(press("Home")).toBe(control("Grid 32"));
  expect(press("End")).toBe(control("Zoom"));
});

it("keeps the last focused control as the Tab stop", () => {
  render();
  React.act(() => control("Grid 32").focus());
  press("ArrowRight");
  React.act(() => control("Snap to grid").blur());
  expect(tabStops()).toEqual([control("Snap to grid")]);
});

it("moves past snapping without turning it on, and turns it on when pressed", () => {
  const { onSnapChange } = render();
  React.act(() => control("Grid 32").focus());
  press("ArrowRight");
  press("ArrowRight");
  expect(onSnapChange).not.toHaveBeenCalled();
  React.act(() => control("Snap to grid").click());
  expect(onSnapChange.mock.calls[0]?.[0]).toBe(true);
});

it("opens the grid menu with Down", () => {
  render();
  const grid = control("Grid 32");
  React.act(() => grid.focus());
  press("ArrowDown");
  expect(grid.getAttribute("aria-expanded")).toBe("true");
});

function render() {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const onSnapChange = vi.fn();
  React.act(() =>
    root?.render(
      <ViewPill
        gridSize={32}
        gridTitle="Grid size and snapping"
        gridMenu={
          <MenuContent>
            <MenuItem value="16">16</MenuItem>
          </MenuContent>
        }
        isSnapping={false}
        snapTitle="Snap to grid"
        zoomMenu={
          <MenuContent>
            <MenuItem value="fit">Fit</MenuItem>
          </MenuContent>
        }
        zoomRef={(node) => {
          if (node) node.textContent = "100%";
        }}
        onSnapChange={onSnapChange}
        onZoomAction={() => {}}
      />,
    ),
  );
  return { onSnapChange };
}

function controls() {
  return [...document.querySelectorAll<HTMLElement>("[role=toolbar] button")];
}

function control(name: string) {
  const element = controls().find((item) =>
    (item.getAttribute("aria-label") ?? item.textContent ?? "").startsWith(
      name,
    ),
  );
  if (!element) throw new Error(`No ${name} control.`);
  return element;
}

function tabStops() {
  return controls().filter((item) => item.tabIndex === 0);
}

function press(key: string) {
  React.act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });
  return document.activeElement;
}
