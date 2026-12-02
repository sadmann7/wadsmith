import * as TogglePrimitive from "@ui-sdk/react/toggle";
import * as ToolbarPrimitive from "@ui-sdk/react/toolbar";
import { Grid3x3, Magnet } from "lucide-react";
import * as React from "react";

import { Menu, MenuTrigger } from "@/components/ui/menu";

interface ViewPillProps {
  gridSize: number;
  gridTitle: string;
  gridMenu: React.ReactNode;
  isSnapping: boolean;
  snapKeys?: string;
  snapTitle: string;
  zoomMenu: React.ReactNode;
  zoomRef: React.Ref<HTMLSpanElement>;
  onSnapChange: (snap: boolean) => void;
  onZoomAction: (action: string) => void;
}

export function ViewPill({
  gridSize,
  gridTitle,
  gridMenu,
  isSnapping,
  snapKeys,
  snapTitle,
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
        <ToolbarPrimitive.ToolbarButton
          render={<MenuTrigger />}
          className="view-pill-button"
          aria-label={`Grid ${gridSize}`}
          title={gridTitle}
        >
          <Grid3x3 size={16} aria-hidden="true" />
          {gridSize}
        </ToolbarPrimitive.ToolbarButton>
        {gridMenu}
      </Menu>
      <TogglePrimitive.Toggle
        className="view-pill-button"
        aria-label="Snap to grid"
        aria-keyshortcuts={snapKeys}
        title={snapTitle}
        pressed={isSnapping}
        onPressedChange={onSnapChange}
      >
        <Magnet size={16} aria-hidden="true" />
      </TogglePrimitive.Toggle>
      <ToolbarPrimitive.ToolbarSeparator className="map-tools-divider" />
      <Menu onAction={onZoomAction}>
        <ToolbarPrimitive.ToolbarButton
          render={<MenuTrigger />}
          className="view-pill-button"
          title="Zoom"
        >
          <span className="sr-only">Zoom </span>
          <span ref={zoomRef} />
        </ToolbarPrimitive.ToolbarButton>
        {zoomMenu}
      </Menu>
    </ToolbarPrimitive.Toolbar>
  );
}
