// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  delete (window as { __uiSdkStorage?: unknown }).__uiSdkStorage;
  document.documentElement.removeAttribute("data-color-scheme");
});

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

it("follows the system when nothing is saved", async () => {
  const { colorScheme } = await mount();
  expect(colorScheme.get().value).toBe("system");
  expect(scheme()).toBe("system");
});

it("restores a saved choice", async () => {
  localStorage.setItem("wadsmith:theme", "dark");
  const { colorScheme } = await mount();
  expect(colorScheme.get().value).toBe("dark");
  expect(scheme()).toBe("dark");
});

it("falls back to the system for an unknown saved value", async () => {
  localStorage.setItem("wadsmith:theme", "sepia");
  const { colorScheme } = await mount();
  expect(colorScheme.get().value).toBe("system");
  expect(scheme()).toBe("system");
});

it("saves a new choice and shows it on the page", async () => {
  const { colorScheme } = await mount();
  await React.act(async () => {
    colorScheme.set("light");
  });
  expect(localStorage.getItem("wadsmith:theme")).toBe("light");
  expect(scheme()).toBe("light");
});

it("holds control transitions for the frame a new scheme lands in", async () => {
  const { colorScheme } = await mount();
  await React.act(async () => {
    colorScheme.set("dark");
  });
  expect(document.documentElement.dataset.holdTransitions).toBe("");
  await nextFrame();
  await nextFrame();
  expect(document.documentElement.dataset.holdTransitions).toBeUndefined();
});

it("sets the saved scheme before hydration", async () => {
  const { AppPreferences } = await import("./app-preferences");
  const html = renderToString(<AppPreferences>page</AppPreferences>);
  expect(html).toContain("<script");
  expect(html).toContain("wadsmith:theme");
});

async function mount() {
  const { AppPreferences } = await import("./app-preferences");
  const container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  await React.act(async () => {
    root?.render(<AppPreferences>page</AppPreferences>);
  });
  await React.act(() => Promise.resolve());
  return import("@/lib/theme");
}

function scheme() {
  return document.documentElement.getAttribute("data-color-scheme");
}

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}
