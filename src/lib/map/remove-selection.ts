import type { GameMap } from "./types";

import { getIsPlayerStart } from "./catalog";
import { switchKeyPrefix, thingKeyPrefix } from "./edit";
import { removeParts, selectedParts } from "./fragment";
import { sectorVertices } from "./geometry";
import { removeCorner, removeSwitch } from "./reshape";

// The map without the selected switches, things and rooms, along with the
// room picked as a whole. In corner mode, corners picked on their own, not as
// part of a whole room, come out of their walls.
export function removeSelection(
  map: GameMap,
  selection: string[],
  pickedRoom: string | null,
  isCornerMode: boolean,
): GameMap {
  const switches = selection
    .filter((key) => key.startsWith(switchKeyPrefix))
    .map((key) => key.slice(switchKeyPrefix.length));
  const parts = selectedParts(map, selection, pickedRoom);
  // A player start outlives its room, so the checks can ask for a new place
  // for it.
  const things = parts.things.filter((id) => {
    const kind = map.things.find((thing) => thing.id === id)?.kind;
    return (
      selection.includes(`${thingKeyPrefix}${id}`) ||
      (kind !== undefined && !getIsPlayerStart(kind))
    );
  });
  const roomCorners = new Set(
    map.sectors
      .filter((sector) => parts.sectors.includes(sector.id))
      .flatMap(sectorVertices),
  );
  const corners = isCornerMode
    ? selection.filter((key) => map.vertices[key] && !roomCorners.has(key))
    : [];
  const removed = removeParts(switches.reduce(removeSwitch, map), {
    sectors: parts.sectors,
    things,
  });
  return corners.reduce(
    (current, id) => removeCorner(current, id) ?? current,
    removed,
  );
}
