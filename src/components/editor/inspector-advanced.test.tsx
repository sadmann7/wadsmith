// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it } from "vitest";

import type { Complevel, GameMap } from "@/lib/map/types";

import { updateSector } from "@/lib/map/edit";
import { sectorEdges, wallKey } from "@/lib/map/geometry";
import { testMap } from "@/lib/map/test-map";
import { createFlatAssets } from "@/lib/wad/assets";

import {
  LineInspector,
  LinesInspector,
  SectorInspector,
  SwitchInspector,
  ThingInspector,
} from "./inspector";
import { MapFocusContext } from "./map-focus";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  localStorage.clear();
});

const assets = createFlatAssets();
const [room] = testMap.sectors;
const [edge, nextEdge] = sectorEdges(room);
const wall = wallKey(edge.from, edge.to);
const nextWall = wallKey(nextEdge.from, nextEdge.to);

it("keeps a wall's raw fields in a closed Advanced section", () => {
  renderLine("vanilla");
  const advanced = advancedSection();
  expect(
    advanced.querySelector("h2 button")?.getAttribute("aria-expanded"),
  ).toBe("false");
  expect(advanced.textContent).toContain("Offset X");
  expect(advanced.textContent).toContain("Special number");
  expect(advanced.textContent).toContain("Blocks sound");
});

it("lists port flags on a wall only for a map that targets the port", () => {
  renderLine("vanilla");
  expect(document.body.textContent).not.toContain("(MBF21)");
  expect(document.body.textContent).not.toContain("(Boom)");
  React.act(() => root?.unmount());
  renderLine("mbf21");
  expect(document.body.textContent).toContain("Blocks players only (MBF21)");
  expect(document.body.textContent).toContain("Let use pass through (Boom)");
});

it("still lists a port flag that is set on a vanilla map", () => {
  const map = withLevel("vanilla");
  render(
    <LineInspector
      {...lineProps}
      map={{ ...map, lines: { [wall]: { passUse: true } } }}
    />,
  );
  expect(document.body.textContent).toContain("Let use pass through (Boom)");
  expect(document.body.textContent).not.toContain("(MBF21)");
});

it("lists a port flag that only some of the selected lines have", () => {
  render(
    <LinesInspector
      map={{ ...withLevel("vanilla"), lines: { [wall]: { passUse: true } } }}
      walls={[wall, nextWall]}
      assets={assets}
      onPaint={() => {}}
      onOffset={() => {}}
      onFlag={() => {}}
      onAction={() => {}}
      onTag={() => {}}
      onTargetChange={() => {}}
      onFrontChange={() => {}}
    />,
  );
  expect(advancedSection().textContent).toContain("Let use pass through");
  expect(document.body.textContent).not.toContain("(MBF21)");
});

it("names a line special the editor can't describe", () => {
  render(
    <LineInspector
      {...lineProps}
      map={{
        ...withLevel("boom"),
        lines: { [wall]: { raw: { special: 242, tag: 3 } } },
      }}
    />,
  );
  const [trigger] = [
    ...document.querySelectorAll('button[role="combobox"]'),
  ].filter((item) => item.textContent?.includes("Special 242"));
  expect(trigger).toBeDefined();
  expect(document.body.textContent).not.toContain("Nothing");
});

it.each([
  { tag: 3, raw: { special: 0, tag: 3 } },
  { tag: 0, raw: undefined },
])(
  "clears a special the editor can't name with tag $tag on Nothing",
  async ({ tag, raw }) => {
    const changes: unknown[] = [];
    render(
      <MapFocusContext value={() => {}}>
        <LineInspector
          {...lineProps}
          map={{
            ...withLevel("boom"),
            lines: { [wall]: { raw: { special: 242, tag } } },
          }}
          onLineChange={(patch) => changes.push(patch)}
        />
      </MapFocusContext>,
    );
    const trigger = [
      ...document.querySelectorAll<HTMLButtonElement>(
        'button[role="combobox"]',
      ),
    ].find((item) => item.textContent?.includes("Special 242"));
    if (!trigger) throw new Error("No When triggered select");
    React.act(() => trigger.click());
    await React.act(() => new Promise((done) => setTimeout(done, 50)));
    const nothing = [...document.querySelectorAll('[role="option"]')].find(
      (item) => item.textContent === "Nothing",
    );
    if (!(nothing instanceof HTMLElement)) throw new Error("No Nothing option");
    React.act(() => nothing.click());
    expect(changes).toEqual([{ action: undefined, raw }]);
  },
);

it("gives a thing's position and facing the shared spinbutton", () => {
  const imp = testMap.things.find((thing) => thing.kind === "imp");
  if (!imp) throw new Error("No imp");
  render(
    <ThingInspector
      map={withLevel("vanilla")}
      things={[imp]}
      onChange={() => {}}
    />,
  );
  const facing = document.querySelector('[aria-label="Facing"]');
  expect(facing?.getAttribute("role")).toBe("spinbutton");
  expect(facing?.getAttribute("aria-valuemax")).toBe("359");
  for (const label of ["X", "Y"]) {
    expect(
      document.querySelector(`[aria-label="${label}"]`)?.getAttribute("role"),
    ).toBe("spinbutton");
  }
});

it("keeps a room's special number and tag in Advanced", () => {
  render(
    <SectorInspector
      map={withLevel("vanilla")}
      sector={room}
      assets={assets}
      onChange={() => {}}
    />,
  );
  const advanced = advancedSection();
  expect(advanced.textContent).toContain("Special number");
  expect(advanced.textContent).toContain("Tag");
  expect(document.body.textContent).toContain("Works as a lift");
});

it("shows lift trigger and height fields when a room works as a lift", () => {
  const liftRoom = {
    ...room,
    floor: 128,
    ceiling: 256,
    lift: { trigger: "use" as const, repeat: true },
  };
  render(
    <SectorInspector
      map={{
        ...withLevel("vanilla"),
        sectors: [liftRoom, ...testMap.sectors.slice(1)],
      }}
      sector={liftRoom}
      assets={assets}
      onChange={() => {}}
    />,
  );
  expect(document.body.textContent).toContain("Triggered by");
  expect(document.body.textContent).toContain("Works");
  expect(document.body.textContent).toContain("Moves fast");
  expect(
    document.querySelector('[aria-label="Low"]')?.getAttribute("role"),
  ).toBe("spinbutton");
  expect(
    document.querySelector('[aria-label="High"]')?.getAttribute("role"),
  ).toBe("spinbutton");
});

it("keeps Closes again on when a door opens with a switch", async () => {
  const changes: unknown[] = [];
  render(
    <MapFocusContext value={() => {}}>
      <SectorInspector
        map={withLevel("vanilla")}
        sector={{
          ...room,
          door: { opensBy: "use", closes: true, texture: "BIGDOOR2" },
        }}
        assets={assets}
        onChange={(patch) => changes.push(patch)}
      />
    </MapFocusContext>,
  );
  const trigger = [
    ...document.querySelectorAll<HTMLButtonElement>('button[role="combobox"]'),
  ].find((item) => item.textContent === "Use");
  if (!trigger) throw new Error("No Opens with select");
  React.act(() => trigger.click());
  await React.act(() => new Promise((done) => setTimeout(done, 50)));
  const option = [...document.querySelectorAll('[role="option"]')].find(
    (item) => item.textContent === "Switch",
  );
  if (!(option instanceof HTMLElement)) throw new Error("No Switch option");
  React.act(() => option.click());
  expect(changes).toEqual([
    {
      door: {
        opensBy: "switch",
        key: undefined,
        closes: true,
        texture: "BIGDOOR2",
      },
    },
  ]);
});

it("shows the written tag in a wired door's Advanced section and lets switches pick Once or Every time", () => {
  const wiredDoor = testMap.sectors.find((sector) => sector.id === "sector-4");
  if (!wiredDoor) throw new Error("No wired door");
  const doorChanges: unknown[] = [];
  render(
    <SectorInspector
      map={withLevel("vanilla")}
      sector={wiredDoor}
      assets={assets}
      onChange={(patch) => doorChanges.push(patch)}
    />,
  );
  const advanced = advancedSection();
  expect(advanced.textContent).toContain("Special, tag 1");
  expect(advanced.textContent).toContain("Written as tag 1 on build");
  expect(
    document.querySelector<HTMLInputElement>('[aria-label="Tag"]')?.placeholder,
  ).toBe("1");
  const keepButton = [
    ...advanced.querySelectorAll<HTMLButtonElement>("button"),
  ].find((item) => item.textContent === "Keep tag 1");
  if (!keepButton) throw new Error("No Keep tag 1 button");
  React.act(() => keepButton.click());
  expect(doorChanges).toEqual([{ tag: 1 }]);

  React.act(() => root?.unmount());
  const changes: unknown[] = [];
  render(
    <MapFocusContext value={() => {}}>
      <SwitchInspector
        map={withLevel("vanilla")}
        item={testMap.switches[0]}
        doors={[wiredDoor]}
        assets={assets}
        light={160}
        onChange={(patch) => changes.push(patch)}
      />
    </MapFocusContext>,
  );
  expect(document.body.textContent).toContain("Special 61 · Tag 1");
  const onceButton = [
    ...document.querySelectorAll<HTMLButtonElement>("button"),
  ].find((item) => item.textContent === "Once");
  if (!onceButton) throw new Error("No Once button");
  React.act(() => onceButton.click());
  expect(changes).toEqual([{ once: true }]);

  React.act(() => root?.unmount());
  render(
    <MapFocusContext value={() => {}}>
      <SwitchInspector
        map={withLevel("vanilla")}
        item={{ ...testMap.switches[0], once: true }}
        doors={[wiredDoor]}
        assets={assets}
        light={160}
        onChange={() => {}}
      />
    </MapFocusContext>,
  );
  expect(document.body.textContent).toContain("Special 103 · Tag 1");

  React.act(() => root?.unmount());
  render(
    <MapFocusContext value={() => {}}>
      <SwitchInspector
        map={withLevel("vanilla")}
        item={{ ...testMap.switches[0], door: null }}
        doors={[wiredDoor]}
        assets={assets}
        light={160}
        onChange={() => {}}
      />
    </MapFocusContext>,
  );
  expect(document.body.textContent).not.toContain("Every time");
});

it("hides Boom and MBF thing flags on a vanilla map", () => {
  const imp = testMap.things.find((thing) => thing.kind === "imp");
  if (!imp) throw new Error("No imp");
  render(
    <ThingInspector
      map={withLevel("vanilla")}
      things={[imp]}
      onChange={() => {}}
    />,
  );
  expect(advancedSection().textContent).toContain("Only in network games");
  expect(document.body.textContent).not.toContain("(Boom)");
  expect(document.body.textContent).not.toContain("(MBF)");
});

it("shows Secret door on by default next to a secret room and toggles it", () => {
  const behindSecret = updateSector(testMap, "sector-3", { effect: "secret" });
  const doorRoom = behindSecret.sectors[3];
  const changes: Partial<typeof doorRoom>[] = [];
  render(
    <SectorInspector
      map={behindSecret}
      sector={doorRoom}
      assets={assets}
      onChange={(patch) => changes.push(patch)}
    />,
  );
  const toggle = [
    ...document.querySelectorAll<HTMLButtonElement>('button[role="switch"]'),
  ].find((button) =>
    button.closest("label")?.textContent?.includes("Secret door"),
  );
  expect(toggle?.getAttribute("aria-checked")).toBe("true");
  React.act(() => toggle?.click());
  expect(changes.at(-1)?.door?.secret).toBe(false);
});

function withLevel(complevel: Complevel): GameMap {
  return { ...testMap, complevel };
}

const lineProps = {
  map: testMap,
  wall,
  sector: room.id,
  assets,
  onSelectSide: () => {},
  onPaint: () => {},
  onLineChange: () => {},
  onSideChange: () => {},
  onTargetChange: () => {},
};

function renderLine(complevel: Complevel) {
  render(<LineInspector {...lineProps} map={withLevel(complevel)} />);
}

function render(element: React.ReactElement) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  React.act(() => root?.render(element));
}

function advancedSection() {
  const found = document.querySelector('[data-section="advanced"]');
  if (!found) throw new Error("No Advanced section");
  return found;
}
