// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it } from "vitest";

import { updateLineSide } from "@/lib/map/edit";
import { wallKey } from "@/lib/map/geometry";
import { findWallSurfaces } from "@/lib/map/similar";
import { testMap } from "@/lib/map/test-map";
import { createFlatAssets } from "@/lib/wad/assets";

import { FindDialog } from "./find-dialog";
import { LinesInspector } from "./inspector";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

const assets = createFlatAssets();

it("shows surface counts and replaces matching textures from Find and replace", async () => {
  const shared = wallKey("v3", "v4");
  const map = updateLineSide(
    updateLineSide(testMap, shared, "sector-1", { upper: "BROWN1" }),
    shared,
    "sector-2",
    { lower: "STEP1" },
  );
  const replaced: unknown[] = [];
  render(
    <FindDialog
      map={map}
      assets={assets}
      custom={new Map()}
      onSelect={() => {}}
      onReplace={(kind, from, to) => replaced.push({ kind, from, to })}
      onClose={() => {}}
    />,
  );
  expect(document.body.textContent).toContain("Find and replace");
  expect(document.body.textContent).toContain("Replace with");
  expect(document.body.textContent).toMatch(/surface/);
  await React.act(() => new Promise((done) => setTimeout(done, 50)));
  expect(document.activeElement?.getAttribute("role")).toBe("combobox");

  const trigger = document.querySelector<HTMLButtonElement>(
    'button[aria-label="Show replace with textures"]',
  );
  if (!trigger) throw new Error("No Replace with trigger");
  React.act(() => trigger.click());
  await React.act(() => new Promise((done) => setTimeout(done, 50)));
  const option = [...document.querySelectorAll('[role="option"]')].find(
    (item) => item.textContent?.includes("BRICK1"),
  );
  if (!(option instanceof HTMLElement)) throw new Error("No BRICK1 option");
  React.act(() => option.click());

  expect(document.body.textContent).toContain("will change");
  const submit = document.querySelector<HTMLButtonElement>(
    'button[type="submit"]',
  );
  if (!submit) throw new Error("No submit button");
  expect(submit.textContent).toMatch(/^Replace \d+$/);
  React.act(() => submit.click());
  expect(replaced).toEqual([{ kind: "wall", from: "BROWN1", to: "BRICK1" }]);
});

it("splits mixed line selections by wall part and scopes Find selections", () => {
  const shared = wallKey("v3", "v4");
  const map = updateLineSide(
    updateLineSide(testMap, shared, "sector-1", { upper: "TEKGREN2" }),
    shared,
    "sector-2",
    { lower: "STEP1" },
  );

  render(
    <LinesInspector
      map={map}
      walls={[shared, "v1|v15"]}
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
  const labels = [...document.querySelectorAll("label")].map(
    (label) => label.textContent,
  );
  expect(labels).toContain("Wall");
  expect(labels).toContain("Upper");
  expect(labels).toContain("Lower");

  React.act(() => root?.unmount());
  const surfaces = findWallSurfaces(map, "TEKGREN2");
  render(
    <LinesInspector
      map={map}
      walls={[shared, "v1|v15"]}
      onlySurfaces={surfaces}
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
  expect(document.body.textContent).toContain("1 matching part");
});

function render(element: React.ReactElement) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  React.act(() => root?.render(element));
}
