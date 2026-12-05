import * as ResizablePrimitive from "@ui-sdk/react/resizable";
import * as React from "react";

import { cn } from "@/lib/cn";

function ResizablePanelGroup({
  className,
  ...props
}: React.ComponentProps<typeof ResizablePrimitive.Resizable>) {
  return (
    <ResizablePrimitive.Resizable
      className={cn(
        "flex h-full w-full data-[orientation=vertical]:flex-col",
        className,
      )}
      {...props}
    />
  );
}

function ResizablePanel(
  props: React.ComponentProps<typeof ResizablePrimitive.ResizablePanel>,
) {
  return <ResizablePrimitive.ResizablePanel {...props} />;
}

function ResizableHandle({
  className,
  ...props
}: React.ComponentProps<typeof ResizablePrimitive.ResizableHandle>) {
  return (
    <ResizablePrimitive.ResizableHandle
      className={cn(
        "relative z-10 w-px bg-border transition-control focus-visible:bg-ring data-[dragging]:bg-ring data-[hovering]:bg-ring",
        className,
      )}
      {...props}
    />
  );
}

export { ResizableHandle, ResizablePanel, ResizablePanelGroup };
