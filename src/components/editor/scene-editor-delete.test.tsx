// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import type { GameMap } from "@/lib/map/types";

import { surfaceKey } from "@/lib/map/surfaces";
import { testMap } from "@/lib/map/test-map";
import { SceneCamera } from "@/lib/preview/scene-camera";
import { createFlatAssets } from "@/lib/wad/assets";

import { SceneCanvas } from "./scene-editor";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

it.each(["Delete", "Backspace"])(
  "hands %s to the page when no thing is selected",
  (key) => {
    const onDelete = vi.fn(() => true);
    const onMapChange = vi.fn();
    const canvas = render({ selected: null, onDelete, onMapChange });
    const event = press(canvas, key);
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
    expect(onMapChange).not.toHaveBeenCalled();
  },
);

it("leaves the key alone when the page has nothing to delete", () => {
  const onDelete = vi.fn(() => false);
  const canvas = render({ selected: null, onDelete });
  expect(press(canvas, "Delete").defaultPrevented).toBe(false);
  expect(onDelete).toHaveBeenCalledTimes(1);
});

it("deletes a selected thing itself", () => {
  const onDelete = vi.fn(() => true);
  const changes: GameMap[] = [];
  const canvas = render({
    selected: surfaceKey({ kind: "thing", thing: "imp-1" }),
    onDelete,
    onMapChange: (next) => changes.push(next),
  });
  press(canvas, "Delete");
  expect(onDelete).not.toHaveBeenCalled();
  expect(changes).toHaveLength(1);
  expect(changes[0].things.some((thing) => thing.id === "imp-1")).toBe(false);
});

function render(props: {
  selected: string | null;
  onDelete: () => boolean;
  onMapChange?: (map: GameMap) => void;
}) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  React.act(() =>
    root?.render(
      <SceneCanvas
        map={testMap}
        assets={createFlatAssets()}
        camera={new SceneCamera(testMap)}
        {...props}
      />,
    ),
  );
  const canvas = host.querySelector("canvas");
  if (!canvas) throw new Error("No 3D canvas");
  return canvas;
}

function press(canvas: HTMLCanvasElement, key: string) {
  const event = new KeyboardEvent("keydown", {
    key,
    code: key,
    bubbles: true,
    cancelable: true,
  });
  React.act(() => {
    canvas.dispatchEvent(event);
  });
  return event;
}
