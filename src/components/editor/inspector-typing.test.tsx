// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it } from "vitest";

import type { Sector } from "@/lib/map/types";

import { testMap } from "@/lib/map/test-map";
import { createFlatAssets } from "@/lib/wad/assets";

import { SectorInspector } from "./inspector";
import { MapFocusContext } from "./map-focus";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;
let changes: Partial<Sector>[] = [];

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  changes = [];
  document.body.innerHTML = "";
  localStorage.clear();
});

const [room] = testMap.sectors;

it.each([
  { label: "Ceiling", digits: ["2", "25", "256"], patch: { ceiling: 256 } },
  { label: "Floor", digits: ["-", "-6", "-64"], patch: { floor: -64 } },
  { label: "Light level", digits: ["2", "20", "208"], patch: { light: 208 } },
  { label: "Tag", digits: ["1", "12"], patch: { tag: 12 } },
])(
  "puts a typed $label on the room once, on Enter",
  ({ label, digits, patch }) => {
    render();
    for (const text of digits) type(label, text);
    expect(changes).toEqual([]);
    key(field(label), "Enter");
    expect(changes).toEqual([patch]);
    expect(field(label).value).toBe(digits.at(-1));
  },
);

it("puts a typed number on the room when the field loses focus", () => {
  render();
  type("Ceiling", "2");
  type("Ceiling", "25");
  type("Ceiling", "256");
  React.act(() => field("Ceiling").blur());
  expect(changes).toEqual([{ ceiling: 256 }]);
});

it("still steps a number right away", () => {
  render();
  key(field("Ceiling"), "ArrowUp");
  expect(changes).toEqual([{ ceiling: room.ceiling + 8 }]);
});

function render() {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  React.act(() => root?.render(<Harness />));
}

const assets = createFlatAssets();

function Harness() {
  const [sector, setSector] = React.useState(room);
  return (
    <MapFocusContext value={() => {}}>
      <SectorInspector
        map={testMap}
        sector={sector}
        assets={assets}
        onChange={(patch) => {
          changes.push(patch);
          setSector((current) => ({ ...current, ...patch }));
        }}
      />
    </MapFocusContext>
  );
}

function field(label: string) {
  const input = document.querySelector<HTMLInputElement>(
    `input[role="spinbutton"][aria-label="${label}"]`,
  );
  if (!input) throw new Error(`No ${label} field.`);
  return input;
}

function type(label: string, text: string) {
  const input = field(label);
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

function key(target: HTMLElement, name: string) {
  React.act(() => {
    const init = { key: name, bubbles: true, cancelable: true };
    target.dispatchEvent(new KeyboardEvent("keydown", init));
    target.dispatchEvent(new KeyboardEvent("keyup", init));
  });
}
