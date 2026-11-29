import * as CollapsiblePrimitive from "@ui-sdk/react/collapsible";
import { ChevronDown } from "lucide-react";
import * as React from "react";

interface PlayerDockProps {
  isCollapsed: boolean;
  onCollapsedChange: (isCollapsed: boolean) => void;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export function PlayerDock({
  isCollapsed,
  onCollapsedChange,
  actions,
  children,
}: PlayerDockProps) {
  return (
    <CollapsiblePrimitive.Collapsible
      className="player-dock"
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
