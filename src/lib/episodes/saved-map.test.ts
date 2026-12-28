import { expect, it } from "vitest";

import { latestEdited, type SavedMapRecord } from "./saved-map";

const record: SavedMapRecord = {
  projectId: "p",
  slot: "MAP01",
  editedAt: 10,
  mapRevision: 0,
  map: { name: "First Light" },
};

it("ignores a map the editor made by itself", () => {
  expect(latestEdited([])).toBeNull();
  expect(latestEdited([record])).toBeNull();
});

it("picks the map edited last, not one opened or shared later", () => {
  const mine = { ...record, slot: "MAP02", editedHere: true, mapRevision: 3 };
  const older = { ...record, slot: "MAP03", editedAt: 5, mapRevision: 9 };
  const shared = { ...record, editedAt: 99, mapRevision: 4, cloud: {} };
  const copy = { ...record, editedAt: 50 };
  expect(latestEdited([older, shared, mine, copy])).toMatchObject({
    episodeId: "p",
    slot: "MAP02",
  });
});

it("counts maps edited before edits were marked", () => {
  expect(latestEdited([{ ...record, mapRevision: 1 }])?.slot).toBe("MAP01");
});
