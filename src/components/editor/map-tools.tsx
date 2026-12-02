import * as SegmentedControlPrimitive from "@ui-sdk/react/segmented-control";
import {
  CircleDot,
  PenLine,
  Pentagon,
  Route,
  Slash,
  Waypoints,
} from "lucide-react";
import * as React from "react";

import type { EditorShortcut } from "@/lib/editor/shortcuts";

import {
  Tooltip,
  TooltipContent,
  TooltipShortcut,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import type { EditMode } from "./map-editor";

export type MapMode = EditMode | "draw" | "line";

export const modeNames: Record<MapMode, string> = {
  vertices: "Corners",
  lines: "Walls",
  sectors: "Rooms",
  things: "Things",
  draw: "Draw room",
  line: "Draw line",
};

const modes: {
  value: MapMode;
  shortcut: EditorShortcut;
  icon: typeof PenLine;
}[] = [
  { value: "vertices", shortcut: "vertices", icon: Waypoints },
  { value: "lines", shortcut: "lines", icon: Slash },
  { value: "sectors", shortcut: "sectors", icon: Pentagon },
  { value: "things", shortcut: "things", icon: CircleDot },
  { value: "draw", shortcut: "draw", icon: PenLine },
  { value: "line", shortcut: "drawLine", icon: Route },
];

interface MapToolsProps {
  value: MapMode;
  isDrawDisabled?: boolean;
  keys: Record<EditorShortcut, string>;
  onValueChange: (mode: MapMode) => void;
}

export function MapTools({
  value,
  isDrawDisabled = false,
  keys,
  onValueChange,
}: MapToolsProps) {
  return (
    <SegmentedControlPrimitive.SegmentedControl
      aria-label="Mode"
      data-agent-hidden
      data-map-control
      className="map-tools"
      value={value}
      onValueChange={(next) => onValueChange(next as MapMode)}
    >
      {modes.map(({ value: mode, shortcut, icon: Icon }) => (
        <React.Fragment key={mode}>
          {mode === "draw" ? (
            <span className="map-tools-divider" aria-hidden="true" />
          ) : null}
          <Tooltip shortcut={keys[shortcut] || undefined}>
            <TooltipTrigger
              render={
                <SegmentedControlPrimitive.SegmentedControlItem
                  value={mode}
                  aria-label={modeNames[mode]}
                  disabled={
                    isDrawDisabled && (mode === "draw" || mode === "line")
                  }
                />
              }
            >
              <Icon size={18} aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent>
              {modeNames[mode]}
              {keys[shortcut] ? <TooltipShortcut /> : null}
            </TooltipContent>
          </Tooltip>
        </React.Fragment>
      ))}
    </SegmentedControlPrimitive.SegmentedControl>
  );
}
