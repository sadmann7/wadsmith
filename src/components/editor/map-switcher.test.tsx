// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it } from "vitest";

import { MapSwitcher } from "./map-switcher";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

it("marks only maps with errors", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await React.act(async () =>
    root?.render(
      <MapSwitcher
        episodeName="Test"
        maps={[
          { id: "a", slot: "MAP01", name: "Hangar", hasError: false },
          { id: "b", slot: "MAP02", name: "Plant", hasError: true },
        ]}
        currentId="a"
        canAddMap={false}
        onOpenMap={() => {}}
        onAddMap={() => {}}
        onEpisodeHome={() => {}}
      />,
    ),
  );
  await React.act(async () => {
    document
      .querySelector<HTMLButtonElement>('[aria-label^="Switch map"]')
      ?.click();
    await new Promise(requestAnimationFrame);
  });
  const items = [...document.querySelectorAll('[role="menuitem"]')];
  expect(items.map((item) => item.getAttribute("aria-label"))).toEqual(
    expect.arrayContaining(["MAP01 Hangar", "MAP02 Plant, has errors"]),
  );
  expect(document.querySelectorAll(".bg-destructive")).toHaveLength(1);
});
