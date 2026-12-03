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
        "z-50 flex items-center gap-2 text-xs font-medium has-[kbd]:pr-1",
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
        "inline-flex h-[18px] min-w-[18px] items-center justify-center px-1 font-sans text-xs opacity-75 empty:hidden",
        className,
      )}
      {...props}
    />
  );
}

const Tooltip = TooltipPrimitive.Tooltip;
const TooltipTrigger = TooltipPrimitive.TooltipTrigger;

export { Tooltip, TooltipContent, TooltipShortcut, TooltipTrigger };
