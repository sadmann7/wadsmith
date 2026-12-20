import type { GameMap } from "@/lib/map/types";

import { getHasFeatures, reconcileFeatures } from "./features";
import { reconcileRooms } from "./reconcile";
import { roomsView } from "./rooms-view";
import { parseGraph } from "./storage";

export type RoomEdit = { map: GameMap } | { problem: string };

export const graphMapNote =
  "This map keeps its linedefs and sectors, so it builds exactly as they are. Room edits change only the lines and sectors they reach.";

// An edit made to the rooms of a map that keeps its graph lands in the graph,
// and the rooms shown are read from it again. Switching between rooms and
// the graph happens only when asked, never as a side effect of an edit.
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
  const { graph } = before;
  const landed = getHasFeatures(after)
    ? reconcileFeatures(graph, roomsView(graph), after)
    : reconcileRooms(graph, roomsView(graph), after);
  if ("problem" in landed) return landed;
  const { graph: records, view } = landed;
  const stored = { ...records };
  delete stored.rooms;
  delete stored.source;
  delete stored.kept;
  delete stored.info;
  try {
    parseGraph(stored);
  } catch {
    return {
      problem:
        "That edit goes past what Doom's map format can hold, so nothing changed.",
    };
  }
  return {
    map: {
      ...(after.complevel ? { complevel: after.complevel } : {}),
      ...(after.name !== undefined ? { name: after.name } : {}),
      ...view.map,
      ...(after.notes ? { notes: after.notes } : {}),
      graph: records,
    },
  };
}
