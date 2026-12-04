// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { MenuContent, MenuItem } from "@/components/ui/menu";

import { GridControls, ZoomControl } from "./map-view-controls";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

it("makes each control its own Tab stop, outside any toolbar", () => {
  render();
  expect(document.querySelector("[role=toolbar]")).toBeNull();
  expect(tabStops()).toEqual([
    control("Grid 32"),
    control("Snap to grid"),
    control("Zoom"),
  ]);
});

it("leaves arrow keys to the page", () => {
  render();
  React.act(() => control("Grid 32").focus());
  expect(press("ArrowRight")).toBe(control("Grid 32"));
});

it("keeps grid, snap and zoom away from the page agent", () => {
  render();
  for (const name of ["Grid 32", "Snap to grid", "Zoom"]) {
    expect(control(name).closest("[data-agent-hidden]")).not.toBeNull();
  }
});

it("turns snapping on when pressed", () => {
  const { onSnapChange } = render();
  React.act(() => control("Snap to grid").click());
  expect(onSnapChange.mock.calls[0]?.[0]).toBe(true);
});

it("names zoom with its level and shortcuts", () => {
  render();
  const zoom = control("Zoom");
  expect(zoom.textContent).toBe("Zoom 100%");
  expect(zoom.getAttribute("aria-keyshortcuts")).toBe("- =");
});

it("opens the zoom menu and runs its actions", () => {
  const { onZoomAction } = render();
  const zoom = control("Zoom");
  React.act(() => zoom.click());
  expect(zoom.getAttribute("aria-expanded")).toBe("true");
  const fit = [
    ...document.querySelectorAll<HTMLElement>("[role=menuitem]"),
  ].find((item) => item.textContent === "Fit");
  React.act(() => fit?.click());
  expect(onZoomAction.mock.calls[0]?.[0]).toBe("fit");
});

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

function controls() {
  return [...document.querySelectorAll<HTMLElement>("button")];
}

function render() {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const onSnapChange = vi.fn();
  const onZoomAction = vi.fn();
  const keys = {
    gridSmaller: "[",
    gridLarger: "]",
    snap: "g",
    zoomIn: "=",
    zoomOut: "-",
  };
  React.act(() =>
    root?.render(
      <>
        <GridControls
          gridSize={32}
          gridMenu={
            <MenuContent>
              <MenuItem value="16">16</MenuItem>
            </MenuContent>
          }
          isSnapping={false}
          keys={keys}
          onSnapChange={onSnapChange}
        />
        <ZoomControl
          keys={keys}
          zoomMenu={
            <MenuContent>
              <MenuItem value="fit">Fit</MenuItem>
            </MenuContent>
          }
          zoomRef={(node) => {
            if (node) node.textContent = "100%";
          }}
          onZoomAction={onZoomAction}
        />
      </>,
    ),
  );
  return { onSnapChange, onZoomAction };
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
