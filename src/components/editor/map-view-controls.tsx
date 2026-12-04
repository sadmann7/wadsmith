import { ariaKeyshortcuts } from "@ui-sdk/core";
import * as TogglePrimitive from "@ui-sdk/react/toggle";
import { Grid3x3, Magnet } from "lucide-react";
import * as React from "react";

import type { EditorShortcut } from "@/lib/editor/shortcuts";

import { KbdText } from "@/components/ui/kbd";
import { Menu, MenuTrigger } from "@/components/ui/menu";
import { toggleVariants } from "@/components/ui/toggle";
import {
  Tooltip,
  TooltipContent,
  TooltipShortcut,
  TooltipTrigger,
} from "@/components/ui/tooltip";

type ShortcutKeys = Partial<Record<EditorShortcut, string>>;

interface GridControlsProps {
  gridSize: number;
  gridMenu: React.ReactNode;
  isSnapping: boolean;
  keys: ShortcutKeys;
  onSnapChange: (snap: boolean) => void;
}

export function GridControls({
  gridSize,
  gridMenu,
  isSnapping,
  keys,
  onSnapChange,
}: GridControlsProps) {
  return (
    <div
      role="group"
      aria-label="Grid"
      className="grid-controls"
      data-map-control
      data-agent-hidden
    >
      <Menu>
        <Tooltip>
          <TooltipTrigger
            render={
              <MenuTrigger
                className={toggleVariants({
                  variant: "floating",
                  size: "float-bottom",
                  className: "font-mono text-xs",
                })}
                aria-label={`Grid ${gridSize}`}
                aria-keyshortcuts={shortcutList([
                  keys.gridSmaller,
                  keys.gridLarger,
                ])}
              />
            }
          >
            <Grid3x3 size={16} aria-hidden="true" />
            {gridSize}
          </TooltipTrigger>
          <TooltipContent>
            Grid size
            <ControlKeys keys={[keys.gridSmaller, keys.gridLarger]} />
          </TooltipContent>
        </Tooltip>
        {gridMenu}
      </Menu>
      <Tooltip type="label" shortcut={keys.snap || undefined}>
        <TooltipTrigger
          render={
            <TogglePrimitive.Toggle
              className={toggleVariants({
                variant: "floating",
                size: "float-bottom",
                className: "px-0",
              })}
              aria-label="Snap to grid"
              pressed={isSnapping}
              onPressedChange={onSnapChange}
            />
          }
        >
          <Magnet size={16} aria-hidden="true" />
        </TooltipTrigger>
        <TooltipContent>
          Snap to grid
          <ControlKeys keys={[keys.snap]} />
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

interface ZoomControlProps {
  keys: ShortcutKeys;
  zoomMenu: React.ReactNode;
  zoomRef: React.Ref<HTMLSpanElement>;
  onZoomAction: (action: string) => void;
}

export function ZoomControl({
  keys,
  zoomMenu,
  zoomRef,
  onZoomAction,
}: ZoomControlProps) {
  return (
    <Menu onAction={onZoomAction}>
      <Tooltip>
        <TooltipTrigger
          render={
            <MenuTrigger
              className={toggleVariants({
                variant: "floating",
                size: "float-top",
                className: "map-zoom w-[56px] font-mono text-xs",
              })}
              data-map-control
              data-agent-hidden
              aria-keyshortcuts={shortcutList([keys.zoomOut, keys.zoomIn])}
            />
          }
        >
          <span className="sr-only">Zoom </span>
          <span ref={zoomRef} />
        </TooltipTrigger>
        <TooltipContent side="bottom">
          Zoom
          <ControlKeys keys={[keys.zoomOut, keys.zoomIn]} />
        </TooltipContent>
      </Tooltip>
      {zoomMenu}
    </Menu>
  );
}

function shortcutList(keys: (string | undefined)[]) {
  const list = keys
    .filter((key): key is string => Boolean(key))
    .map((key) => ariaKeyshortcuts(key));
  return list.length > 0 ? list.join(" ") : undefined;
}

interface ControlKeysProps {
  keys: (string | undefined)[];
}

function ControlKeys({ keys }: ControlKeysProps) {
  return keys.map((key) =>
    key ? (
      <TooltipShortcut key={key}>
        <KbdText keys={key} />
      </TooltipShortcut>
    ) : null,
  );
}
