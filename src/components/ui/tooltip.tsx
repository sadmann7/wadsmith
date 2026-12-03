import * as TooltipPrimitive from "@ui-sdk/react/tooltip";
import * as React from "react";

import { cn } from "@/lib/cn";

function Tooltip(props: React.ComponentProps<typeof TooltipPrimitive.Tooltip>) {
  return <TooltipPrimitive.Tooltip {...props} />;
}

function TooltipTrigger(
  props: React.ComponentProps<typeof TooltipPrimitive.TooltipTrigger>,
) {
  return <TooltipPrimitive.TooltipTrigger {...props} />;
}

function TooltipContent({
  className,
  side = "top",
  sideOffset = 6,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.TooltipContent>) {
  return (
    <TooltipPrimitive.TooltipContent
      side={side}
      sideOffset={sideOffset}
      className={cn(
        "z-50 inline-flex w-fit max-w-xs origin-(--transform-origin) items-center gap-1.5 rounded-(--ui-radius) bg-foreground px-2 py-1 text-xs font-medium text-background transition-[opacity,scale] duration-150 ease-out has-[kbd]:pr-1 data-ending-style:scale-95 data-ending-style:opacity-0 data-instant:transition-none data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-opacity",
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
        "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[3px] bg-background/20 px-1 font-sans text-xs font-medium text-background empty:hidden",
        className,
      )}
      {...props}
    />
  );
}

export { Tooltip, TooltipContent, TooltipShortcut, TooltipTrigger };
