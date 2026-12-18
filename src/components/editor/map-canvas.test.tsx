// @vitest-environment happy-dom
import * as React from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import type { GameMap } from "@/lib/map/types";

import { MapCanvas } from "./map-canvas";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

it("reuses the painted things as cursors move and repaints when selection changes", async ({
  onTestFinished,
}) => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  onTestFinished(() => {
    React.act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  });
  let dots = 0;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    scale: () => {},
    beginPath: () => {},
    arc: () => {},
    fill: () => {
      dots++;
    },
  } as unknown as CanvasRenderingContext2D);
  const map: GameMap = {
    vertices: {},
    sectors: [],
    switches: [],
    things: Array.from({ length: 1000 }, (_, i) => ({
      id: String(i),
      kind: i === 0 ? "imp" : "clip",
      angle: 0,
      x: 8 * (i % 40),
      y: 8 * Math.floor(i / 40),
    })),
  };
  const selection = ["thing:1"];
  const props = {
    map,
    editMode: "things" as const,
    callouts: [],
    links: [],
    trail: null,
    sound: { rooms: new Map(), woken: ["0"], deaf: [] },
  };
  await React.act(async () => root.render(<MapCanvas {...props} />));
  const surface = host.querySelector(".map");
  if (!surface) throw new Error("Missing map");
  Object.defineProperties(surface, {
    clientWidth: { value: 320 },
    clientHeight: { value: 200 },
  });
  const hover = (clientX: number) =>
    React.act(async () => {
      surface.dispatchEvent(
        new PointerEvent("pointermove", {
          clientX,
          clientY: 40,
          bubbles: true,
        }),
      );
    });
  await hover(60);
  expect(dots).toBe(map.things.length - 1);
  dots = 0;
  await hover(100);
  expect(host.querySelector('[data-map-key="thing:253"]')).not.toBeNull();
  const at = { x: 40, y: 64 };
  await React.act(async () =>
    root.render(
      <MapCanvas
        {...props}
        agentAt={at}
        peers={[{ peer: 1, name: "Pat", at }]}
      />,
    ),
  );
  expect(dots).toBe(0);
  await React.act(async () =>
    root.render(<MapCanvas {...props} selection={selection} />),
  );
  expect(dots).toBe(map.things.length - 2);
  expect(
    host.querySelector('[data-map-key="thing:1"][data-selected]'),
  ).not.toBeNull();
  dots = 0;
  await React.act(async () =>
    root.render(<MapCanvas {...props} selection={selection} sound={null} />),
  );
  expect(dots).toBe(map.things.length - 1);
});
