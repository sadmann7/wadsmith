// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import type { GameMap } from "@/lib/map/types";

import { mapKeys, notTyping } from "@/lib/editor/field-keys";
import { surfaceKey } from "@/lib/map/surfaces";
import { testMap } from "@/lib/map/test-map";
import { SceneCamera } from "@/lib/preview/scene-camera";
import { createFlatAssets } from "@/lib/wad/assets";

import { mapEditor } from "./map-editor";
import { SceneCanvas } from "./scene-editor";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it("does not nudge wall textures on 3D arrow keys unless nudgeTextures is on", () => {
  const wall = surfaceKey({
    kind: "wall",
    sector: "sector-1",
    wall: "v1|v2",
    part: "middle",
  });
  const camera = new SceneCamera(testMap);
  const assets = createFlatAssets();
  const changes: GameMap[] = [];

  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);

  const renderCanvas = (nudgeTextures: boolean) => {
    React.act(() =>
      root?.render(
        <SceneCanvas
          map={testMap}
          assets={assets}
          camera={camera}
          selected={wall}
          nudgeTextures={nudgeTextures}
          onMapChange={(next) => changes.push(next)}
        />,
      ),
    );
  };

  renderCanvas(false);
  const canvas = host.querySelector("canvas");
  if (!canvas) throw new Error("No 3D canvas");
  React.act(() => {
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        code: "ArrowRight",
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  expect(changes).toHaveLength(0);

  renderCanvas(true);
  React.act(() => {
    canvas.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        code: "ArrowRight",
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  expect(changes).toHaveLength(1);
  expect(changes[0].lines?.["v1|v2"]?.sides?.["sector-1"]?.offsetX).toBe(-1);
});

it("turns the 3D camera from the 2D map with Shift+arrows, comma/period, and turnTo", () => {
  const camera = new SceneCamera(testMap);
  camera.position = { ...camera.position, x: 100, y: 100, angle: 0 };

  const instance = mapEditor({ id: "map", map: testMap, camera });
  instance.api.cameraKeydown(
    new KeyboardEvent("keydown", { key: "ArrowLeft", shiftKey: true }),
  );
  expect(camera.position.angle).toBe(15);

  instance.api.cameraKeydown(new KeyboardEvent("keydown", { key: "." }));
  expect(camera.position.angle).toBe(330);

  camera.turnTo({ x: 100, y: 0 });
  expect(Math.round(camera.position.angle)).toBe(90);
});

it("blocks typing shortcuts in inputs and dialogs while keeping undo on select triggers", () => {
  const selectTrigger = document.createElement("button");
  selectTrigger.setAttribute("role", "combobox");
  document.body.append(selectTrigger);
  selectTrigger.focus();
  expect(notTyping()).toBe(true);
  expect(mapKeys()).toBe(false);

  const comboInput = document.createElement("input");
  comboInput.setAttribute("role", "combobox");
  document.body.append(comboInput);
  comboInput.focus();
  expect(notTyping()).toBe(false);

  const dialog = document.createElement("div");
  dialog.setAttribute("role", "dialog");
  const btn = document.createElement("button");
  dialog.append(btn);
  document.body.append(dialog);
  btn.focus();
  expect(notTyping()).toBe(false);
});
