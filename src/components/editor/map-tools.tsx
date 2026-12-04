import * as SegmentedControlPrimitive from "@ui-sdk/react/segmented-control";
import * as TogglePrimitive from "@ui-sdk/react/toggle";
import {
  CircleDot,
  PenLine,
  Pentagon,
  Route,
  Shapes,
  Slash,
  Waypoints,
} from "lucide-react";
import * as React from "react";

import type { EditorShortcut } from "@/lib/editor/shortcuts";

import { KbdText } from "@/components/ui/kbd";
import { toggleVariants } from "@/components/ui/toggle";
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
  isLibraryOpen?: boolean;
  keys: Record<EditorShortcut, string>;
  onValueChange: (mode: MapMode) => void;
  onLibraryToggle?: () => void;
}

export function MapTools({
  value,
  isDrawDisabled = false,
  isLibraryOpen = false,
  keys,
  onValueChange,
  onLibraryToggle,
}: MapToolsProps) {
  const groupRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const group = groupRef.current;
    if (!group?.contains(document.activeElement)) return;
    group
      .querySelector<HTMLElement>(`[aria-label="${modeNames[value]}"]`)
      ?.focus();
  }, [value]);

  return (
    <div className="map-tools" data-agent-hidden data-map-control>
      <SegmentedControlPrimitive.SegmentedControl
        ref={groupRef}
        aria-label="Mode"
        className="map-tools-group"
        value={value}
        onValueChange={(next) => onValueChange(next as MapMode)}
      >
        {modes.map(({ value: mode, shortcut, icon: Icon }) => (
          <React.Fragment key={mode}>
            {mode === "draw" ? (
              <span className="map-tools-divider" aria-hidden="true" />
            ) : null}
            <Tooltip type="label" shortcut={keys[shortcut] || undefined}>
              <TooltipTrigger
                render={
                  <SegmentedControlPrimitive.SegmentedControlItem
                    value={mode}
                    aria-label={modeNames[mode]}
                    className={toggleVariants({
                      variant: "ghost",
                      size: "icon-lg",
                    })}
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
                {keys[shortcut] ? (
                  <TooltipShortcut>
                    <KbdText keys={keys[shortcut]} />
                  </TooltipShortcut>
                ) : null}
              </TooltipContent>
            </Tooltip>
          </React.Fragment>
        ))}
      </SegmentedControlPrimitive.SegmentedControl>
      {onLibraryToggle ? (
        <>
          <span className="map-tools-divider" aria-hidden="true" />
          <Tooltip type="label">
            <TooltipTrigger
              render={
                <TogglePrimitive.Toggle
                  className={toggleVariants({
                    variant: "ghost",
                    size: "icon-lg",
                  })}
                  aria-label="Place things"
                  pressed={isLibraryOpen}
                  onPressedChange={onLibraryToggle}
                />
              }
            >
              <Shapes size={18} aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent>Place things</TooltipContent>
          </Tooltip>
        </>
      ) : null}
    </div>
  );
}
