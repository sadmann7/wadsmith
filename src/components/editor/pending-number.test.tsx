// @vitest-environment happy-dom
import type { MapPatch } from "@rooms/map-patch";

import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { GameMap } from "@/lib/map/types";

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

it("keeps a typed ceiling when the press that ends it steps the floor", async () => {
  const onSave = vi.fn();
  await render(onSave);
  await press("s");
  await press("ArrowRight", { altKey: true });
  const before = roomOf(testMap, field("Ceiling").value);
  type(field("Ceiling"), String(before.ceiling + 72));
  expect(onSave).not.toHaveBeenCalled();
  const raise = document.querySelector<HTMLElement>(
    '[aria-label="Raise Floor"]',
  );
  // One press takes focus from the ceiling, which puts it on the map, and
  // steps the floor before anything is drawn again.
  await React.act(async () => {
    const init = { bubbles: true, cancelable: true, button: 0 };
    const pointer = { ...init, pointerId: 1, pointerType: "mouse" };
    raise?.dispatchEvent(new PointerEvent("pointerdown", pointer));
    raise?.dispatchEvent(new MouseEvent("mousedown", init));
    raise?.dispatchEvent(new PointerEvent("pointerup", pointer));
    raise?.dispatchEvent(new MouseEvent("mouseup", init));
    raise?.dispatchEvent(new MouseEvent("click", init));
  });
  expect(document.activeElement).toBe(field("Floor"));
  const [saved] = onSave.mock.calls.at(-1) as [GameMap];
  const after = saved.sectors.find((sector) => sector.id === before.id);
  expect(after?.ceiling).toBe(before.ceiling + 72);
  expect(after?.floor).toBe(before.floor + 8);
}, 60000);

it.each(["undo", "redo"])(
  "keeps a ceiling another editor changed away and back before %s",
  async (action) => {
    const onSave = vi.fn();
    const remote = await render(onSave);
    await press("s");
    await press("ArrowRight", { altKey: true });
    type(field("Ceiling"), "176");
    React.act(() => field("Ceiling").blur());
    expect(onSave.mock.lastCall?.[0].sectors[0].ceiling).toBe(176);
    const isRedo = action === "redo";
    if (isRedo) await press("z", { ctrlKey: true });
    const ceiling = isRedo ? testMap.sectors[0].ceiling : 176;
    expect(onSave.mock.lastCall?.[0].sectors[0].ceiling).toBe(ceiling);
    await React.act(async () => {
      remote({ merge: { sectors: { "sector-1": { ceiling: 144 } } } });
      remote({ merge: { sectors: { "sector-1": { ceiling } } } });
    });
    expect(onSave.mock.lastCall?.[1]).toEqual({ remote: true });
    onSave.mockClear();
    await press("z", { ctrlKey: true, shiftKey: isRedo });
    expect(onSave).not.toHaveBeenCalled();
  },
);

it("leaves a room move whole when another editor restores one of its corners", async () => {
  const onSave = vi.fn();
  const remote = await render(onSave);
  await press("s");
  await press("ArrowRight", { altKey: true });
  await press("ArrowLeft");
  const moved: GameMap = onSave.mock.lastCall?.[0];
  expect(moved.vertices.v1.x).toBeLessThan(testMap.vertices.v1.x);
  const vertices = moved.sectors[0].vertices;
  await React.act(async () => {
    remote({
      set: { vertices: { v1: null } },
      merge: { sectors: { "sector-1": { vertices: vertices.slice(1) } } },
    });
    remote({
      set: { vertices: { v1: moved.vertices.v1 } },
      merge: { sectors: { "sector-1": { vertices } } },
    });
  });
  onSave.mockClear();
  await press("z", { ctrlKey: true });
  expect(onSave).not.toHaveBeenCalled();
});

function roomOf(map: GameMap, ceiling: string) {
  const room = map.sectors.find((sector) => String(sector.ceiling) === ceiling);
  if (!room) throw new Error(`No room with a ceiling of ${ceiling}.`);
  return room;
}

function field(label: string) {
  const input = document.querySelector<HTMLInputElement>(
    `input[role="spinbutton"][aria-label="${label}"]`,
  );
  if (!input) throw new Error(`No ${label} field.`);
  return input;
}

function type(input: HTMLInputElement, text: string) {
  React.act(() => {
    input.focus();
    // React tracks the value it set, so only the prototype's setter makes
    // the change look typed.
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(input, text);
    input.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        inputType: "insertText",
        data: text.at(-1),
      }),
    );
  });
}

async function press(key: string, init: KeyboardEventInit = {}) {
  const map = document.querySelector<HTMLElement>(
    '[aria-roledescription="map editor"]',
  );
  map?.focus();
  await React.act(async () => {
    map?.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, ...init }),
    );
  });
}

async function render(onSave: (map: GameMap) => void) {
  let remote: (patch: MapPatch) => void;
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await React.act(async () =>
    root?.render(
      <EditorScreen
        initialMap={testMap}
        mapName="Test map"
        slot="MAP01"
        par={null}
        saveStatus="saved"
        onSave={onSave}
        watchRemote={(listener) => {
          remote = listener;
          return () => {};
        }}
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
  return (patch: MapPatch) => remote(patch);
}
