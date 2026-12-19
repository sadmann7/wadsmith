import type { GameMap } from "@/lib/map/types";

export type RoomEdit = { map: GameMap } | { problem: string };

export const graphMapNote =
  "This map keeps its linedefs and sectors, so it builds exactly as they are. The room tools can't change it yet.";

export const readOnlyNotice =
  "This map keeps its linedefs and sectors, which the room tools can't change yet, so nothing changed.";

// An edit made to the rooms of a map that keeps its graph. Switching between
// rooms and the graph happens only when asked, never as a side effect of an
// edit.
export function landRoomEdit(
  before: GameMap,
  after: GameMap,
  { isModelChange = false } = {},
): RoomEdit {
  if (after === before || isModelChange) return { map: after };
  if (Boolean(before.graph) !== Boolean(after.graph)) {
    return {
      problem:
        "That edit would have changed how the map is kept, so nothing changed.",
    };
  }
  if (!before.graph) return { map: after };
  return { problem: readOnlyNotice };
}
