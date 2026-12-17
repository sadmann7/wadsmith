// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { testMap } from "@/lib/map/test-map";

import { mapEditor } from "./map-editor";

let resize = () => {};
let unmount = () => {};

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resize = callback;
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

it("fits and centers a spot shown while the map is hidden", () => {
  const fitted = render();
  fitted.setSize(500, 600);
  const { zoom } = fitted.view();
  unmount();

  const map = render();
  map.setSize(800, 600);
  map.setSize(0, 0);
  map.setOptions({ fitAround: ".player-dock" });
  map.setOptions({ focusRequest: { id: 1, point: { x: 64, y: 32 } } });
  map.setSize(500, 600);

  const view = map.view();
  expect(view.zoom).toBe(zoom);
  expect(250 - 64 * view.zoom).toBeCloseTo(view.x);
  expect(300 - 32 * view.zoom).toBeCloseTo(view.y);
});

function render() {
  const instance = mapEditor({ id: "map", map: testMap });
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
    setOptions: (patch: Parameters<typeof instance.setOptions>[0]) =>
      instance.setOptions({ id: "map", map: testMap, ...patch }),
    setSize(width: number, height: number) {
      Object.assign(size, { width, height });
      resize();
    },
    view: () => instance.api.viewport.get(),
  };
}
