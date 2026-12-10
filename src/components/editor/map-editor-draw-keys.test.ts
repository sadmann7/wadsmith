// @vitest-environment happy-dom
import { mount } from "@ui-sdk/core/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { GameMap } from "@/lib/map/types";

import { testMap } from "@/lib/map/test-map";

import { mapEditor } from "./map-editor";

const announced = vi.hoisted(() => [] as string[]);

vi.mock("@ui-sdk/core", async (load) => ({
  ...(await load<typeof import("@ui-sdk/core")>()),
  announce: (message: string) => {
    announced.push(message);
  },
}));

let unmount = () => {};

beforeEach(() => {
  announced.length = 0;
});

afterEach(() => {
  unmount();
  document.body.innerHTML = "";
});

it("draws a room by keyboard with arrow keys, Enter/Space and Enter on the first corner", () => {
  let latest: GameMap = testMap;
  const mounted = mount(
    mapEditor,
    {
      map: testMap,
      tool: "draw",
      grid: 64,
      onMapChange: (next) => {
        latest = next;
      },
    },
    `<root aria-label="Map"><cursor></cursor><draft></draft><measure></measure></root>`,
  );
  unmount = mounted.unmount;

  const root = document.querySelector<HTMLElement>('[aria-label="Map"]');
  if (!root) throw new Error("No map root");
  root.focus();

  const press = (key: string) => {
    root.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
    root.dispatchEvent(
      new KeyboardEvent("keyup", { key, bubbles: true, cancelable: true }),
    );
  };

  for (let i = 0; i < 6; i += 1) press("ArrowUp");
  press("Enter");
  press("ArrowRight");
  press("ArrowRight");
  press(" ");
  press("ArrowDown");
  press("ArrowDown");
  press("Enter");
  press("ArrowLeft");
  press("ArrowLeft");
  press(" ");
  press("ArrowUp");
  press("ArrowUp");
  press("Enter");

  expect(latest.sectors.length).toBe(testMap.sectors.length + 1);
  expect(announced.at(-1) ?? "").toMatch(/Drew .* with 4 corners/);
});

it("announces corner count and wall length while drawing and lets Backspace undo a corner", () => {
  const mounted = mount(
    mapEditor,
    { map: testMap, tool: "draw", grid: 32 },
    `<root aria-label="Map"><cursor></cursor><draft></draft></root>`,
  );
  unmount = mounted.unmount;

  const root = document.querySelector<HTMLElement>('[aria-label="Map"]');
  if (!root) throw new Error("No map root");
  root.focus();

  const press = (key: string) => {
    root.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
    root.dispatchEvent(
      new KeyboardEvent("keyup", { key, bubbles: true, cancelable: true }),
    );
  };

  press("Enter");
  press("ArrowRight");
  press("ArrowRight");
  const moved = announced.at(-1) ?? "";
  expect(moved).toContain("1 corner");
  expect(moved).toContain("wall 64");

  press(" ");
  const placed = announced.at(-1) ?? "";
  expect(placed).toContain("Corner 2");
  expect(placed).toContain("wall 64");

  press("Backspace");
  expect(announced.at(-1) ?? "").toContain("1 corner left");
});

it("still closes a mouse-drawn room on Enter when the pointer moves away", () => {
  let latest: GameMap = testMap;
  const mounted = mount(
    mapEditor,
    {
      map: testMap,
      tool: "draw",
      grid: 64,
      onMapChange: (next) => {
        latest = next;
      },
    },
    `<root aria-label="Map"><cursor></cursor><draft></draft></root>`,
  );
  unmount = mounted.unmount;

  const root = document.querySelector<HTMLElement>('[aria-label="Map"]');
  if (!root) throw new Error("No map root");
  root.focus();

  const clickAt = (x: number, y: number) => {
    root.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: x,
        clientY: y,
        bubbles: true,
      }),
    );
    root.dispatchEvent(
      new MouseEvent("click", { clientX: x, clientY: y, bubbles: true }),
    );
  };

  clickAt(0, -320);
  clickAt(128, -320);
  clickAt(128, -192);
  root.dispatchEvent(
    new PointerEvent("pointermove", {
      clientX: 400,
      clientY: -400,
      bubbles: true,
    }),
  );
  root.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    }),
  );

  expect(latest.sectors.length).toBe(testMap.sectors.length + 1);
});

it("uses point wording in line mode and does not announce a line drawn outside rooms", () => {
  let latest: GameMap = testMap;
  const mounted = mount(
    mapEditor,
    {
      map: testMap,
      tool: "line",
      grid: 64,
      onMapChange: (next) => {
        latest = next;
      },
    },
    `<root aria-label="Map"><cursor></cursor><draft></draft></root>`,
  );
  unmount = mounted.unmount;

  const root = document.querySelector<HTMLElement>('[aria-label="Map"]');
  if (!root) throw new Error("No map root");
  root.focus();

  const press = (key: string) => {
    root.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
    root.dispatchEvent(
      new KeyboardEvent("keyup", { key, bubbles: true, cancelable: true }),
    );
  };

  for (let i = 0; i < 6; i += 1) press("ArrowUp");
  press("Enter");
  press("ArrowRight");
  expect(announced.at(-1) ?? "").toContain("1 point");
  press("Enter");
  press("Enter");

  expect(latest).toBe(testMap);
  expect(announced.join("\n")).not.toContain("Drew line");
  expect(announced.at(-1) ?? "").toContain("inside a room");
});

it("keeps the keyboard cursor steady when the pointer moves over the map", () => {
  const mounted = mount(
    mapEditor,
    { map: testMap, tool: "draw", grid: 64 },
    `<root aria-label="Map"><cursor></cursor><draft></draft></root>`,
  );
  unmount = mounted.unmount;

  const root = document.querySelector<HTMLElement>('[aria-label="Map"]');
  if (!root) throw new Error("No map root");
  root.focus();

  const press = (key: string) => {
    root.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
    root.dispatchEvent(
      new KeyboardEvent("keyup", { key, bubbles: true, cancelable: true }),
    );
  };

  press("ArrowRight");
  const before = announced.at(-1) ?? "";
  root.dispatchEvent(
    new PointerEvent("pointermove", {
      clientX: 500,
      clientY: 500,
      bubbles: true,
    }),
  );
  press("Enter");
  expect(announced.at(-1) ?? "").toContain(before.replace("Cursor at ", ""));
});
