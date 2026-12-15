import { expect, it } from "vitest";

import { removeSelection } from "./remove-selection";
import { testMap } from "./test-map";

it("removes a switch and a thing selected together", () => {
  const next = removeSelection(
    testMap,
    ["switch:switch-1", "thing:imp-1"],
    null,
    false,
  );
  expect(next.switches.map((item) => item.id)).not.toContain("switch-1");
  expect(next.things.map((thing) => thing.id)).not.toContain("imp-1");
  expect(next.sectors).toHaveLength(testMap.sectors.length);
});

it("removes a selected room with the switch, keeping its player start", () => {
  const next = removeSelection(
    testMap,
    ["switch:switch-1", "room:sector-1"],
    null,
    false,
  );
  expect(next.switches).toHaveLength(0);
  expect(next.sectors.map((sector) => sector.id)).not.toContain("sector-1");
  expect(next.things.map((thing) => thing.id)).toContain("player-1");
});

it("removes the picked room only when one is given", () => {
  expect(removeSelection(testMap, [], null, false)).toBe(testMap);
  const next = removeSelection(testMap, [], "sector-3", false);
  expect(next.sectors.map((sector) => sector.id)).not.toContain("sector-3");
});

it("takes out lone corners only in corner mode", () => {
  expect(removeSelection(testMap, ["v9"], null, false)).toBe(testMap);
  const next = removeSelection(testMap, ["v9"], null, true);
  expect(next.vertices.v9).toBeUndefined();
});
