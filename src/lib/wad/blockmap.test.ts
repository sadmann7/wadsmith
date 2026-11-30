import { describe, expect, it } from "vitest";

import { denseGrid } from "@/lib/map/test-grid";

import { buildBlockmap } from "./blockmap";
import { compileLumps, type Lump } from "./compile";
import { vanillaLimits } from "./limits";

describe("blockmap", () => {
  it("builds a dense map past vanilla's limit with offsets ports can read", () => {
    const lumps = compileLumps(denseGrid(100, 64));
    const words = blockmapOf(lumps);
    expect(words.length).toBeGreaterThan(32767);
    expect(words.length).toBeLessThanOrEqual(65535);
    const blocks = words[2] * words[3];
    for (let block = 0; block < blocks; block += 1) {
      const offset = words[4 + block];
      expect(words[offset]).toBe(0);
      expect(words.indexOf(0xffff, offset)).toBeGreaterThan(offset);
    }
    expect(warningIds(lumps)).toContain("vanilla-blockmap");
  }, 30_000);

  it("leaves the blockmap to the engine past 65,535 words", () => {
    const corners = [
      { start: { x: 0, y: 0 }, end: { x: 32000, y: 0 } },
      { start: { x: 0, y: 32000 }, end: { x: 32000, y: 32000 } },
    ];
    expect(buildBlockmap(corners)).toBeNull();
    const empty: Lump[] = [{ name: "BLOCKMAP", data: new Uint8Array() }];
    expect(vanillaLimits(empty)).toContainEqual(
      expect.objectContaining({
        id: "vanilla-blockmap",
        detail: expect.stringContaining("Over 65,535"),
      }),
    );
  });

  it("keeps a small map within vanilla's limit", () => {
    expect(warningIds(compileLumps(denseGrid(4)))).not.toContain(
      "vanilla-blockmap",
    );
  });
});

function blockmapOf(lumps: Lump[]) {
  const data = lumps.find((lump) => lump.name === "BLOCKMAP")?.data;
  if (!data) throw new Error("No blockmap");
  return Array.from(
    new Uint16Array(data.buffer, data.byteOffset, data.length / 2),
  );
}

function warningIds(lumps: Lump[]) {
  return vanillaLimits(lumps).map((issue) => issue.id);
}
