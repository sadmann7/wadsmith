// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { testMap } from "@/lib/map/test-map";
import { getIsOffline } from "@/lib/offline";

import { PlayTogether } from "./play-together";

vi.mock("@/hooks/use-iwad", () => ({ useIwad: () => null }));
vi.mock("@/lib/offline", () => ({ getIsOffline: vi.fn(() => false) }));
vi.mock("@/lib/engine/coop", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/engine/coop")>()),
  roomsUrl: "wss://rooms.test",
  openTransport: vi.fn(() => {
    throw new Error("No rooms in tests.");
  }),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  vi.mocked(getIsOffline).mockReturnValue(false);
  document.body.replaceChildren();
});

it("says a room needs a connection instead of creating one offline", () => {
  vi.mocked(getIsOffline).mockReturnValue(true);
  render();
  React.act(() => createRoomButton().click());
  expect(document.querySelector("[role='alert']")?.textContent).toMatch(
    /You're offline\. Playing together needs a connection\./,
  );
  expect(createRoomButton().disabled).toBe(false);
});

const coopMap = {
  ...testMap,
  things: [
    ...testMap.things,
    { id: "player-2", kind: "player-2" as const, x: 128, y: 160, angle: 0 },
  ],
};

function render() {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  React.act(() =>
    root?.render(
      <PlayTogether
        map={coopMap}
        title="Test"
        slot="MAP01"
        par={null}
        onStart={() => {}}
        onClose={() => {}}
      />,
    ),
  );
}

function createRoomButton() {
  const button = [...document.querySelectorAll("button")].find(
    (item) => item.textContent?.trim() === "Create room",
  );
  if (!button) throw new Error("No Create room button.");
  return button;
}
