// @vitest-environment happy-dom
import { mount } from "@ui-sdk/core/testing";
import { afterEach, expect, it } from "vitest";

import { testMap } from "@/lib/map/test-map";

import { mapEditor } from "./map-editor";

let unmount = () => {};

afterEach(() => unmount());

it("keeps the focus on the map when a mode hides the focused corner", async () => {
  const { root, handle } = render();
  handle.focus();
  expect(document.activeElement).toBe(handle);
  handle.style.display = "none";
  handle.blur();
  await settle();
  expect(document.activeElement).toBe(root);
});

it("keeps the focus on the map when the focused corner is removed", async () => {
  const { root, handle } = render();
  handle.focus();
  handle.blur();
  handle.remove();
  await settle();
  expect(document.activeElement).toBe(root);
});

it("lets the focus go when it leaves a corner that stays shown", async () => {
  const { handle } = render();
  handle.focus();
  handle.blur();
  await settle();
  expect(document.activeElement).toBe(document.body);
});

it("leaves the focus alone when the map itself is hidden", async () => {
  const { root, handle } = render();
  handle.focus();
  root.style.display = "none";
  handle.blur();
  await settle();
  expect(document.activeElement).toBe(document.body);
});

function render() {
  const mounted = mount(
    mapEditor,
    { map: testMap },
    `<root aria-label="Map"><handle value="v1"></handle></root>`,
  );
  unmount = mounted.unmount;
  const root = document.querySelector<HTMLElement>('[aria-label="Map"]');
  const handle = document.querySelector<HTMLElement>('[data-map-key="v1"]');
  if (!root || !handle) throw new Error("The map has no corner.");
  return { root, handle };
}

function settle() {
  return new Promise<void>((resolve) => queueMicrotask(resolve));
}
