import * as CollapsiblePrimitive from "@ui-sdk/react/collapsible";
import { ChevronDown } from "lucide-react";
import * as React from "react";

import { cn } from "@/lib/cn";

interface PlayerDockProps {
  isCollapsed: boolean;
  isDrawing?: boolean;
  onCollapsedChange: (isCollapsed: boolean) => void;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export function PlayerDock({
  isCollapsed,
  isDrawing = false,
  onCollapsedChange,
  actions,
  children,
}: PlayerDockProps) {
  return (
    <CollapsiblePrimitive.Collapsible
      className={cn(
        "player-dock",
        isDrawing && "pointer-events-none opacity-40",
      )}
      open={!isCollapsed}
      onOpenChange={(open) => onCollapsedChange(!open)}
    >
      <div className="player-dock-head">
        <CollapsiblePrimitive.CollapsibleTrigger className="player-dock-bar">
          Player view
          <ChevronDown size={14} aria-hidden="true" />
        </CollapsiblePrimitive.CollapsibleTrigger>
        {actions}
      </div>
      <CollapsiblePrimitive.CollapsiblePanel className="scene-frame">
        {children}
      </CollapsiblePrimitive.CollapsiblePanel>
    </CollapsiblePrimitive.Collapsible>
  );
}
