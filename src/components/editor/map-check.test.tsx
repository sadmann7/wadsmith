// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";

import { testMap } from "@/lib/map/test-map";

import { EditorScreen } from "./editor-screen";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

it("opens a closed map check from the problem count and focuses it", async () => {
  await render();
  const trigger = checkTrigger();
  expect(trigger?.getAttribute("aria-expanded")).toBe("true");
  expect(trigger?.textContent).toMatch(/\d+ (error|warning)/);
  React.act(() => trigger?.click());
  expect(checkTrigger()?.getAttribute("aria-expanded")).toBe("false");
  const count = document.querySelector<HTMLButtonElement>(
    'button[aria-label^="Map check: "]',
  );
  await React.act(async () => {
    count?.click();
    await new Promise(requestAnimationFrame);
  });
  expect(checkTrigger()?.getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement).toBe(checkTrigger());
});

it("shows only errors in the top bar and the selection header", async () => {
  await render();
  const status = document.querySelector('header [aria-label^="Map check: "]');
  expect(status?.getAttribute("aria-label")).toMatch(
    /^Map check: \d+ errors?$/,
  );
  expect(status?.tagName).toBe("BUTTON");
  expect(document.querySelector("header")?.textContent).not.toMatch(
    /warning|problem/,
  );
});

it("treats a map with only warnings as ready in the top bar", async () => {
  await render(testMap);
  expect(checkTrigger()?.textContent).toMatch(/\d+ warnings?/);
  expect(
    document.querySelector('header button[aria-label^="Map check: "]'),
  ).toBeNull();
  expect(document.querySelector("header")?.textContent).toContain(
    "Map check: Ready",
  );
  expect(document.querySelector(".check-pill")).toBeNull();
});

function checkTrigger() {
  return document.querySelector<HTMLButtonElement>(
    '[data-section="map check"] h2 button',
  );
}

async function render(
  initialMap = {
    ...testMap,
    things: testMap.things.filter((thing) => thing.kind !== "player"),
  },
) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await React.act(async () =>
    root?.render(
      <EditorScreen
        initialMap={initialMap}
        mapName="Test"
        slot="MAP01"
        par={0}
        saveStatus="saved"
        onSave={() => {}}
        watchExternal={() => () => {}}
        onOpenEpisodes={() => {}}
        navigation={() => null}
        onNewMap={() => {}}
        onMapSettings={() => {}}
        onSettingsChange={async () => null}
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
