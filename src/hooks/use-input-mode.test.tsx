// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";

import { useInputMode } from "./use-input-mode";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;

beforeEach(() => {
  root = createRoot(document.createElement("div"));
  React.act(() => root.render(<Probe />));
});

afterEach(() => {
  React.act(() => root.unmount());
});

it("starts without a mode", () => {
  expect(mode()).toBeUndefined();
});

it("stays on the pointer when a shortcut follows a click on the map", () => {
  click();
  for (const key of [
    "Shift",
    "ArrowRight",
    "Escape",
    "q",
    "t",
    "F2",
    "Enter",
  ]) {
    press(key);
    expect(mode()).toBe("pointer");
  }
});

it("switches to the keyboard on Tab and Shift+Tab", () => {
  click();
  press("Tab");
  expect(mode()).toBe("keyboard");
  click();
  press("Tab", { shiftKey: true });
  expect(mode()).toBe("keyboard");
});

it("drops the keyboard ring when the map is clicked after Tab", () => {
  press("Tab");
  click();
  expect(mode()).toBe("pointer");
});

it("keeps the keyboard mode through the keys that return focus to the map", () => {
  press("Tab");
  for (const key of ["Enter", "Escape", "q", "F2"]) {
    press(key);
    expect(mode()).toBe("keyboard");
  }
});

it("hears a press that a handler stops", () => {
  const stop = (event: Event) => event.stopPropagation();
  document.body.addEventListener("pointerdown", stop);
  press("Tab");
  document.body.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true }),
  );
  document.body.removeEventListener("pointerdown", stop);
  expect(mode()).toBe("pointer");
});

it("lands a key press's colour changes in one frame, but not typing", async () => {
  click();
  press("t");
  expect(document.documentElement.dataset.holdTransitions).toBe("");
  await nextFrame();
  await nextFrame();
  expect(document.documentElement.dataset.holdTransitions).toBeUndefined();

  const field = document.body.appendChild(document.createElement("input"));
  field.dispatchEvent(
    new KeyboardEvent("keydown", { key: "t", bubbles: true }),
  );
  expect(document.documentElement.dataset.holdTransitions).toBeUndefined();
  field.remove();
});

it("clears the mode when the editor closes", () => {
  press("Tab");
  React.act(() => root.unmount());
  expect(mode()).toBeUndefined();
  root = createRoot(document.createElement("div"));
  React.act(() => root.render(<Probe />));
});

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

function Probe() {
  useInputMode();
  return null;
}

function mode() {
  return document.documentElement.dataset.inputMode;
}

function press(key: string, init: KeyboardEventInit = {}) {
  window.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, ...init }),
  );
}

function click() {
  window.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
}
