import * as DrawerPrimitive from "@ui-sdk/react/drawer";
import * as React from "react";

import { cn } from "@/lib/cn";

function DrawerOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.DrawerBackdrop>) {
  return (
    <DrawerPrimitive.DrawerBackdrop
      className={cn("fixed inset-0 bg-scrim select-none", className)}
      {...props}
    />
  );
}

function DrawerContent({
  className,
  ...props
}: React.ComponentProps<typeof DrawerPrimitive.DrawerContent>) {
  return (
    <>
      <DrawerOverlay />
      <DrawerPrimitive.DrawerContent
        className={cn(
          "h-full max-h-none gap-0 border-0 border-border bg-background p-0 text-foreground shadow-popover data-[side=left]:border-r data-[side=right]:border-l",
          className,
        )}
        {...props}
      />
    </>
  );
}

export { DrawerContent, DrawerOverlay };

export {
  Drawer,
  DrawerClose,
  DrawerTitle,
  DrawerTrigger,
} from "@ui-sdk/react/drawer";
