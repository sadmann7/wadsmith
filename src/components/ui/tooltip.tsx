import * as TooltipPrimitive from "@ui-sdk/react/tooltip";
import * as React from "react";

import { cn } from "@/lib/cn";

function TooltipContent({
  className,
  sideOffset = 6,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.TooltipContent>) {
  return (
    <TooltipPrimitive.TooltipContent
      sideOffset={sideOffset}
      className={cn(
        "z-50 flex items-center gap-2 rounded-[6px] border border-input bg-popover px-2 py-1 text-sm font-medium text-foreground shadow-popover has-[kbd]:pr-1",
        className,
      )}
      {...props}
    />
  );
}

function TooltipShortcut({
  className,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.TooltipShortcut>) {
  return (
    <TooltipPrimitive.TooltipShortcut
      render={<kbd />}
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-[3px] bg-muted px-1 font-sans text-xs font-medium text-muted-foreground empty:hidden",
        className,
      )}
      {...props}
    />
  );
}

const Tooltip = TooltipPrimitive.Tooltip;
const TooltipTrigger = TooltipPrimitive.TooltipTrigger;

export { Tooltip, TooltipContent, TooltipShortcut, TooltipTrigger };
