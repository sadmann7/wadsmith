// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { testMap } from "@/lib/map/test-map";

import { mapEditor } from "./map-editor";

type Options = Partial<Parameters<typeof mapEditor>[0]>;

let observe = () => {};
let unmount = () => {};

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        observe = callback;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
});

const spot = { x: 64, y: 32 };

it("fits and centers a spot shown as the hidden map comes back", () => {
  const zoom = fittedZoom(500, 600);
  const map = render();
  map.resize(1200, 600);
  map.resize(0, 0);
  map.setOptions({ fitAround: ".player-dock" });

  map.resize(500, 600, false);
  map.setOptions({ focusRequest: { id: 1, point: spot } });
  observe();

  expect(map.view().zoom).toBe(zoom);
  expectCentered(map.view(), 500, 600);
});

it("waits for the map to be shown to center a spot asked for while hidden", () => {
  const zoom = fittedZoom(500, 600);
  const map = render();
  map.resize(1200, 600);
  map.resize(0, 0);
  map.setOptions({ focusRequest: { id: 1, point: spot } });
  map.resize(500, 600);

  expect(map.view().zoom).toBe(zoom);
  expectCentered(map.view(), 500, 600);
});

function fittedZoom(width: number, height: number) {
  const map = render();
  map.resize(width, height);
  const { zoom } = map.view();
  unmount();
  return zoom;
}

function expectCentered(
  view: { x: number; y: number; zoom: number },
  width: number,
  height: number,
) {
  expect(view.x).toBeCloseTo(width / 2 - spot.x * view.zoom);
  expect(view.y).toBeCloseTo(height / 2 - spot.y * view.zoom);
}

function render() {
  const options = { id: "map", map: testMap };
  const instance = mapEditor(options);
  const root = document.createElement("div");
  document.body.append(root);
  const size = { width: 0, height: 0 };
  Object.defineProperties(root, {
    clientWidth: { get: () => size.width },
    clientHeight: { get: () => size.height },
  });
  root.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: 0, ...size });
  instance.part("root", {}).el = root;
  const detach = instance.api.attach(root);
  unmount = () => {
    detach?.();
    instance.destroy();
    root.remove();
  };
  return {
    setOptions(patch: Options) {
      Object.assign(options, patch);
      instance.setOptions(options);
    },
    resize(width: number, height: number, isObserved = true) {
      Object.assign(size, { width, height });
      if (isObserved) observe();
    },
    view: () => instance.api.viewport.get(),
  };
}
