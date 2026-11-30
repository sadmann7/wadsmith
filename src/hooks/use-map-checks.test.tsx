// @vitest-environment happy-dom
import * as React from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import type { CheckRequest } from "@/lib/map/check-worker";
import type { GameMap } from "@/lib/map/types";

import { checkMap } from "@/lib/map/checks";
import { starterMap } from "@/lib/map/starter-map";

import { type MapChecks, useMapChecks } from "./use-map-checks";

vi.mock("@/lib/map/checks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/map/checks")>();
  return { ...actual, checkMap: vi.fn(actual.checkMap) };
});

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const workers: FakeWorker[] = [];

class FakeWorker extends EventTarget {
  requests: CheckRequest[] = [];
  constructor() {
    super();
    workers.push(this);
  }
  postMessage(request: CheckRequest) {
    this.requests.push(request);
  }
  answer(issues: NonNullable<MapChecks>["issues"]) {
    const { id } = this.requests.at(-1) ?? { id: 0 };
    this.dispatchEvent(new MessageEvent("message", { data: { id, issues } }));
  }
  fail(type = "error") {
    this.dispatchEvent(new Event(type));
  }
  terminate() {}
}

interface ProbeProps {
  map: GameMap;
}

const broken: GameMap = { ...starterMap, things: [] };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(checkMap).mockClear();
  workers.length = 0;
  document.body.replaceChildren();
});

it("leaves the check to a working worker and reads as checking until it answers", () => {
  vi.stubGlobal("Worker", FakeWorker);
  const probe = renderProbe(broken);
  expect(workers[0].requests.at(-1)?.map).toBe(broken);
  expect(probe.seen.length).toBeGreaterThan(0);
  expect(probe.seen.every((checks) => checks === null)).toBe(true);
  const issues = [
    { id: "no-start", severity: "error" as const, message: "No start." },
  ];
  React.act(() => workers[0].answer(issues));
  expect(probe.seen.at(-1)).toEqual({ map: broken, issues });
  expect(checkMap).not.toHaveBeenCalled();
  probe.unmount();
});

it("checks on the page when the worker fails before it answers", () => {
  vi.stubGlobal("Worker", FakeWorker);
  const probe = renderProbe(broken);
  React.act(() => workers[0].fail());
  for (const checks of probe.seen)
    expect(checks?.issues.length ?? 1).not.toBe(0);
  expect(probe.seen.at(-1)?.map).toBe(broken);
  expect(hasErrors(probe.seen.at(-1))).toBe(true);
  probe.unmount();
});

it("checks on the page when the worker can't read a message", () => {
  vi.stubGlobal("Worker", FakeWorker);
  const probe = renderProbe(broken);
  React.act(() => workers[0].fail("messageerror"));
  expect(probe.seen.at(-1)?.map).toBe(broken);
  expect(hasErrors(probe.seen.at(-1))).toBe(true);
  probe.unmount();
});

it("checks on the page when a map can't be sent to the worker", () => {
  vi.stubGlobal(
    "Worker",
    class extends FakeWorker {
      override postMessage() {
        throw new DOMException("Can't clone.", "DataCloneError");
      }
    },
  );
  const probe = renderProbe(broken);
  expect(probe.seen.at(-1)?.map).toBe(broken);
  expect(hasErrors(probe.seen.at(-1))).toBe(true);
  probe.unmount();
});

it("checks on the page when a worker can't start", () => {
  vi.stubGlobal(
    "Worker",
    vi.fn(function blocked() {
      throw new DOMException("Blocked.", "SecurityError");
    }),
  );
  const probe = renderProbe(broken);
  expect(probe.seen.at(-1)?.map).toBe(broken);
  expect(hasErrors(probe.seen.at(-1))).toBe(true);
  probe.unmount();
});

it("checks on the page without workers", () => {
  vi.stubGlobal("Worker", undefined);
  const probe = renderProbe(broken);
  expect(probe.seen.every((checks) => checks !== null)).toBe(true);
  expect(hasErrors(probe.seen.at(-1))).toBe(true);
  probe.unmount();
});

it("never reports an unchecked map as clean after the worker fails", () => {
  vi.stubGlobal("Worker", FakeWorker);
  expect(hasErrors({ map: broken, issues: checkMap(broken) })).toBe(true);
  const probe = renderProbe(starterMap);
  React.act(() => workers[0].answer([]));
  probe.rerender(broken);
  probe.seen.length = 0;
  React.act(() => workers[0].fail());
  for (const checks of probe.seen) {
    expect(checks?.map === broken && checks.issues.length === 0).toBe(false);
  }
  const last = probe.seen.at(-1);
  expect(last?.map).toBe(broken);
  expect(last?.issues.length).toBeGreaterThan(0);
  probe.unmount();
});

const context = {};

function renderProbe(map: GameMap) {
  const seen: (MapChecks | null)[] = [];
  function Probe({ map }: ProbeProps) {
    seen.push(useMapChecks(map, context));
    return null;
  }
  const root = createRoot(
    document.body.appendChild(document.createElement("div")),
  );
  React.act(() => root.render(<Probe map={map} />));
  return {
    seen,
    rerender: (next: GameMap) =>
      React.act(() => root.render(<Probe map={next} />)),
    unmount: () => React.act(() => root.unmount()),
  };
}

function hasErrors(checks: MapChecks | null | undefined) {
  return Boolean(checks?.issues.some((issue) => issue.severity === "error"));
}
