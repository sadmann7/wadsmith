// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { defaultKeys, resolveKeys } from "@/lib/editor/keymap";

import { type MapMode, MapTools } from "./map-tools";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

it("names the six modes in plain words, with their keys", () => {
  const { radios } = renderTools("things");
  expect(radios.map((radio) => radio.getAttribute("aria-label"))).toEqual([
    "Corners",
    "Walls",
    "Rooms",
    "Things",
    "Draw room",
    "Draw line",
  ]);
  expect(
    radios.map((radio) => radio.getAttribute("aria-keyshortcuts")),
  ).toEqual(["V", "L", "S", "T", "D", "Shift+D"]);
});

it("presses the current mode only", () => {
  const { radios } = renderTools("things");
  expect(radios.map((radio) => radio.getAttribute("aria-checked"))).toEqual([
    "false",
    "false",
    "false",
    "true",
    "false",
    "false",
  ]);
});

it("switches mode when another one is pressed", () => {
  const { radios, onValueChange } = renderTools("things");
  React.act(() => radios[2].click());
  expect(onValueChange).toHaveBeenCalledWith("sectors");
});

it("turns off only the draw tools when drawing can't happen", () => {
  const { radios } = renderTools("things", true);
  expect(radios.map((radio) => radio.hasAttribute("disabled"))).toEqual([
    false,
    false,
    false,
    false,
    true,
    true,
  ]);
});

it("sets the draw tools apart from the selection modes", () => {
  const { container, radios } = renderTools("vertices");
  const divider = container.querySelector(".map-tools-divider");
  if (!divider) throw new Error("The toolbar has no divider.");
  const follows = (a: Node, b: Node) =>
    Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  expect(follows(radios[3], divider)).toBe(true);
  expect(follows(divider, radios[4])).toBe(true);
  expect(divider.getAttribute("aria-hidden")).toBe("true");
});

it("shows the mode and its key in the tooltip", () => {
  const { container } = renderTools("things");
  const tips = [...container.ownerDocument.querySelectorAll("[role=tooltip]")];
  const rooms = tips.find((tip) => tip.textContent?.startsWith("Rooms"));
  expect(
    rooms?.querySelector("kbd")?.textContent?.replace(/[\u2066\u2069]/g, ""),
  ).toBe("S");
});

function renderTools(value: MapMode, isDrawDisabled = false) {
  const onValueChange = vi.fn();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  React.act(() =>
    root?.render(
      <MapTools
        value={value}
        isDrawDisabled={isDrawDisabled}
        keys={resolveKeys(defaultKeys)}
        onValueChange={onValueChange}
      />,
    ),
  );
  const radios = [...container.querySelectorAll<HTMLElement>("[role=radio]")];
  return { container, radios, onValueChange };
}
