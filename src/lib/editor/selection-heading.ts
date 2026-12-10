interface Named {
  name: string;
  meta: string;
}

interface SelectionParts {
  switchDoor?: boolean;
  things: number;
  thing?: Named;
  lines: number;
  line?: Named;
  surface?: string;
  placing?: string;
  rooms: number;
  room?: Named;
}

export function selectionHeading(parts: SelectionParts) {
  return { title: headingTitle(parts), meta: headingMeta(parts) };
}

function headingTitle(parts: SelectionParts) {
  if (parts.switchDoor !== undefined) return "Switch";
  if (parts.things > 1) return `${parts.things} things`;
  if (parts.thing) return parts.thing.name;
  if (parts.lines > 1) return `${parts.lines} lines`;
  if (parts.line) return parts.line.name;
  if (parts.surface) return parts.surface;
  if (parts.placing) return "Things";
  if (parts.rooms > 1) return `${parts.rooms} rooms`;
  return parts.room?.name ?? "Nothing selected";
}

function headingMeta(parts: SelectionParts) {
  if (parts.switchDoor !== undefined) {
    return parts.switchDoor ? "Wired to a door" : "Not connected";
  }
  if (parts.things > 1) return "Changes apply to every selected thing";
  if (parts.thing) return parts.thing.meta;
  if (parts.lines > 1) return "Changes apply to every selected line";
  if (parts.line) return parts.line.meta;
  if (parts.surface) return "";
  if (parts.placing) return parts.placing;
  if (parts.rooms > 1) return "Changes apply to every selected room";
  return parts.room?.meta ?? "Click a room, line or thing on the map";
}
