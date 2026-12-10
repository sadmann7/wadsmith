// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { PlayerDock } from "./player-dock";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

it("shows the player view under an expanded bar", () => {
  const { container, bar } = renderDock(false);
  expect(bar.textContent).toBe("Player view");
  expect(bar.getAttribute("aria-expanded")).toBe("true");
  expect(container.querySelector("[data-testid=scene]")).not.toBeNull();
});

it("collapses to the bar when the bar is pressed", () => {
  const { bar, onCollapsedChange } = renderDock(false);
  React.act(() => bar.click());
  expect(onCollapsedChange).toHaveBeenCalledWith(true);
});

it("leaves only the bar while collapsed, and expands from it", () => {
  const { container, bar, onCollapsedChange } = renderDock(true);
  expect(bar.getAttribute("aria-expanded")).toBe("false");
  expect(container.querySelector("[data-testid=scene]")).toBeNull();
  React.act(() => bar.click());
  expect(onCollapsedChange).toHaveBeenCalledWith(false);
});

it("keeps its actions out of the bar, so pressing one leaves the dock open", () => {
  const onAction = vi.fn();
  const { container, bar, onCollapsedChange } = renderDock(
    false,
    <button type="button" onClick={onAction}>
      Follow
    </button>,
  );
  const action = [...container.querySelectorAll("button")].find(
    (button) => button.textContent === "Follow",
  );
  expect(bar.contains(action ?? null)).toBe(false);
  React.act(() => action?.click());
  expect(onAction).toHaveBeenCalledOnce();
  expect(onCollapsedChange).not.toHaveBeenCalled();
});

it("lets clicks pass through while drawing", () => {
  const { container } = renderDock(false, undefined, true);
  expect(container.querySelector(".player-dock")?.className).toContain(
    "pointer-events-none",
  );
});

function renderDock(
  isCollapsed: boolean,
  actions?: React.ReactNode,
  isDrawing = false,
) {
  const onCollapsedChange = vi.fn();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  React.act(() =>
    root?.render(
      <PlayerDock
        isCollapsed={isCollapsed}
        isDrawing={isDrawing}
        onCollapsedChange={onCollapsedChange}
        actions={actions}
      >
        <canvas data-testid="scene" />
      </PlayerDock>,
    ),
  );
  const bar = container.querySelector("button");
  if (!bar) throw new Error("The dock has no bar to press.");
  return { container, bar, onCollapsedChange };
}
