import { describe, expect, it } from "vitest";

import { readEngineDehackedTables } from "@/lib/engine/dehacked-tables-file";

import { thingInfo } from "./thing-info";

describe("thingInfo", () => {
  it("covers every editor number the engine knows", () => {
    const engineTypes = readEngineDehackedTables()
      .things.map(([type]) => type)
      .filter((type) => type > 0);
    expect(engineTypes.filter((type) => !thingInfo.has(type))).toEqual([]);
  });

  it("gives the documented sizes and hit points", () => {
    expect(thingInfo.get(3001)).toEqual({
      radius: 20,
      height: 56,
      category: "enemy",
      health: 60,
    });
    expect(thingInfo.get(2035)?.radius).toBe(10);
    expect(thingInfo.get(888)?.health).toBe(500);
    expect(thingInfo.get(14164)?.category).toBe("decor");
  });
});
