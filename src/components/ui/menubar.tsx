import * as MenuPrimitive from "@ui-sdk/react/menu";
import * as MenubarPrimitive from "@ui-sdk/react/menubar";
import * as React from "react";

import { cn } from "@/lib/cn";

import { buttonVariants } from "./button";

function Menubar({
  className,
  ...props
}: React.ComponentProps<typeof MenubarPrimitive.Menubar>) {
  return (
    <MenubarPrimitive.Menubar
      className={cn(
        "flex items-center gap-0.5 rounded-none border-0 bg-transparent p-0",
        className,
      )}
      {...props}
    />
  );
}

interface MenubarTriggerProps extends Omit<
  React.ComponentProps<typeof MenuPrimitive.MenuTrigger>,
  "children"
> {
  children?: React.ReactNode;
}

function MenubarTrigger({
  className,
  children,
  ...props
}: MenubarTriggerProps) {
  return (
    <MenuPrimitive.MenuTrigger
      className={cn(
        buttonVariants({
          variant: "ghost",
          className:
            "h-[24px] min-h-0 px-2 py-0 text-muted-foreground hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
        }),
        className,
      )}
      {...props}
    >
      <span className="[text-box:trim-both_cap_alphabetic]">{children}</span>
    </MenuPrimitive.MenuTrigger>
  );
}

export { Menubar, MenubarTrigger };
