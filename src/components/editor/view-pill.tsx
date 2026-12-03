import { ariaKeyshortcuts } from "@ui-sdk/core";
import * as TogglePrimitive from "@ui-sdk/react/toggle";
import * as ToolbarPrimitive from "@ui-sdk/react/toolbar";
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

interface ViewPillProps {
  gridSize: number;
  gridMenu: React.ReactNode;
  isSnapping: boolean;
  keys: Partial<Record<EditorShortcut, string>>;
  zoomMenu: React.ReactNode;
  zoomRef: React.Ref<HTMLSpanElement>;
  onSnapChange: (snap: boolean) => void;
  onZoomAction: (action: string) => void;
}

export function ViewPill({
  gridSize,
  gridMenu,
  isSnapping,
  keys,
  zoomMenu,
  zoomRef,
  onSnapChange,
  onZoomAction,
}: ViewPillProps) {
  return (
    <ToolbarPrimitive.Toolbar
      aria-label="Grid and zoom"
      className="view-pill"
      data-map-control
      data-agent-hidden
    >
      <Menu>
        <Tooltip>
          <TooltipTrigger
            render={
              <ToolbarPrimitive.ToolbarButton
                render={<MenuTrigger />}
                className={toggleVariants({
                  variant: "ghost",
                  size: "lg",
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
            <PillKeys keys={[keys.gridSmaller, keys.gridLarger]} />
          </TooltipContent>
        </Tooltip>
        {gridMenu}
      </Menu>
      <Tooltip type="label" shortcut={keys.snap || undefined}>
        <TooltipTrigger
          render={
            <TogglePrimitive.Toggle
              className={toggleVariants({ variant: "ghost", size: "icon-lg" })}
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
          <PillKeys keys={[keys.snap]} />
        </TooltipContent>
      </Tooltip>
      <ToolbarPrimitive.ToolbarSeparator className="map-tools-divider" />
      <Menu onAction={onZoomAction}>
        <Tooltip>
          <TooltipTrigger
            render={
              <ToolbarPrimitive.ToolbarButton
                render={<MenuTrigger />}
                className={toggleVariants({
                  variant: "ghost",
                  size: "lg",
                  className: "font-mono text-xs",
                })}
                aria-keyshortcuts={shortcutList([keys.zoomOut, keys.zoomIn])}
              />
            }
          >
            <span className="sr-only">Zoom </span>
            <span ref={zoomRef} />
          </TooltipTrigger>
          <TooltipContent>
            Zoom
            <PillKeys keys={[keys.zoomOut, keys.zoomIn]} />
          </TooltipContent>
        </Tooltip>
        {zoomMenu}
      </Menu>
    </ToolbarPrimitive.Toolbar>
  );
}

function shortcutList(keys: (string | undefined)[]) {
  const list = keys
    .filter((key): key is string => Boolean(key))
    .map((key) => ariaKeyshortcuts(key));
  return list.length > 0 ? list.join(" ") : undefined;
}

interface PillKeysProps {
  keys: (string | undefined)[];
}

function PillKeys({ keys }: PillKeysProps) {
  return keys.map((key) =>
    key ? (
      <TooltipShortcut key={key}>
        <KbdText keys={key} />
      </TooltipShortcut>
    ) : null,
  );
}
