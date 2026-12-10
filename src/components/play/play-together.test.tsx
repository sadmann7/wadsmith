// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { type CoopGame } from "@/lib/engine/room";
import { testMap } from "@/lib/map/test-map";
import { getIsOffline } from "@/lib/offline";
import { readLumps } from "@/lib/wad/inspect";

import { PlayTogether } from "./play-together";

let hostedGame: CoopGame | null = null;

vi.mock("@/hooks/use-iwad", () => ({ useIwad: () => null }));
vi.mock("@/lib/offline", () => ({ getIsOffline: vi.fn(() => false) }));
vi.mock("@/lib/engine/coop", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/engine/coop")>()),
  roomsUrl: "wss://rooms.test",
  openTransport: vi.fn(() => ({
    identify: () => {},
    post: () => {},
    listen: () => () => {},
    close: () => {},
  })),
}));
vi.mock("@/lib/engine/room", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/engine/room")>()),
  hostRoom: vi.fn((_transport, options: { game: CoopGame }) => {
    hostedGame = options.game;
    return {
      start: () => {},
      send: () => {},
      signal: () => {},
      stall: () => {},
      players: () => [],
      close: () => {},
    };
  }),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  hostedGame = null;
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

it("compiles a co-op map in its own slot", () => {
  render("MAP02");
  React.act(() => createRoomButton().click());
  if (!hostedGame) throw new Error("Co-op room was not hosted.");
  const lumps = readLumps({
    name: "map.wad",
    data: hostedGame.wad,
  });
  expect(lumps[0]?.name).toBe("MAP02");
});

const coopMap = {
  ...testMap,
  things: [
    ...testMap.things,
    { id: "player-2", kind: "player-2" as const, x: 128, y: 160, angle: 0 },
  ],
};

function render(slot = "MAP01") {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  React.act(() =>
    root?.render(
      <PlayTogether
        map={coopMap}
        title="Test"
        slot={slot}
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
