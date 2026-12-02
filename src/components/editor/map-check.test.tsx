// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it } from "vitest";

import { testMap } from "@/lib/map/test-map";

import { EditorScreen } from "./editor-screen";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

it("starts the map check closed and opens it from the problem count", async () => {
  await render();
  const check = document.querySelector<HTMLDetailsElement>(
    'details[aria-label="Map check"]',
  );
  expect(check?.open).toBe(false);
  expect(check?.querySelector("summary")?.textContent).toMatch(
    /\d+ (error|warning)/,
  );
  const count = document.querySelector<HTMLButtonElement>(
    'button[aria-label^="Map check: "]',
  );
  React.act(() => count?.click());
  expect(check?.open).toBe(true);
  expect(document.activeElement).toBe(check);
});

async function render() {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await React.act(async () =>
    root?.render(
      <EditorScreen
        initialMap={{
          ...testMap,
          things: testMap.things.filter((thing) => thing.kind !== "player"),
        }}
        mapName="Test"
        slot="MAP01"
        par={0}
        saveStatus="saved"
        onSave={() => {}}
        watchExternal={() => () => {}}
        onOpenEpisodes={() => {}}
        navigation={null}
        onNewMap={() => {}}
        onMapSettings={() => {}}
        onParChange={() => {}}
        playing={false}
        onPlayingChange={() => {}}
        episode={{
          name: "Test",
          maps: [],
          currentId: "",
          canAddMap: false,
          onOpenMap: () => {},
        }}
      />,
    ),
  );
}
