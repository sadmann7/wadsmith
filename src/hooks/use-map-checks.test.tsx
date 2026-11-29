// @vitest-environment happy-dom
import * as React from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import type { CheckRequest } from "@/lib/map/check-worker";
import type { GameMap } from "@/lib/map/types";

import { checkMap } from "@/lib/map/checks";
import { starterMap } from "@/lib/map/starter-map";

import { type MapChecks, useMapChecks } from "./use-map-checks";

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
  answer(issues: MapChecks["issues"]) {
    const { id } = this.requests.at(-1) ?? { id: 0 };
    this.dispatchEvent(new MessageEvent("message", { data: { id, issues } }));
  }
  terminate() {}
}

interface ProbeProps {
  map: GameMap;
}

const broken: GameMap = { ...starterMap, things: [] };

afterEach(() => {
  vi.unstubAllGlobals();
  workers.length = 0;
  document.body.replaceChildren();
});

it("never reports an unchecked map as clean after the worker fails", () => {
  vi.stubGlobal("Worker", FakeWorker);
  expect(checkMap(broken).some((issue) => issue.severity === "error")).toBe(
    true,
  );
  const seen: MapChecks[] = [];
  const context = {};
  function Probe({ map }: ProbeProps) {
    seen.push(useMapChecks(map, context));
    return null;
  }
  const root = createRoot(
    document.body.appendChild(document.createElement("div")),
  );
  React.act(() => root.render(<Probe map={starterMap} />));
  React.act(() => workers[0].answer([]));
  React.act(() => root.render(<Probe map={broken} />));
  seen.length = 0;
  React.act(() => {
    workers[0].dispatchEvent(new Event("error"));
  });
  for (const checks of seen) {
    expect(checks.map === broken && checks.issues.length === 0).toBe(false);
  }
  const last = seen.at(-1);
  expect(last?.map).toBe(broken);
  expect(last?.issues.length).toBeGreaterThan(0);
  React.act(() => root.unmount());
});
