import * as InputPrimitive from "@ui-sdk/react/input";
import * as React from "react";

import { cn } from "@/lib/cn";

function InputGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="input-group"
      role="group"
      className={cn(
        "group/input-group relative flex h-8 w-full min-w-0 items-center gap-0 rounded-(--ui-radius) border border-input bg-popover px-0 transition-control has-disabled:opacity-50 has-[input[aria-invalid=true]]:border-destructive",
        className,
      )}
      {...props}
    />
  );
}

const addonAligns = {
  "inline-start": "order-first ps-2.5 pe-2",
  "inline-end": "order-last ps-2 pe-2.5",
};

interface InputGroupAddonProps extends React.ComponentProps<"div"> {
  align?: keyof typeof addonAligns;
}

function InputGroupAddon({
  align = "inline-start",
  className,
  onClick,
  ...props
}: InputGroupAddonProps) {
  return (
    <div
      data-slot="input-group-addon"
      data-align={align}
      className={cn(
        "flex h-auto shrink-0 cursor-text items-center justify-center gap-2 text-muted-foreground select-none",
        addonAligns[align],
        className,
      )}
      onClick={(event) => {
        onClick?.(event);
        if ((event.target as HTMLElement).closest("button")) return;
        event.currentTarget.parentElement?.querySelector("input")?.focus();
      }}
      {...props}
    />
  );
}

function InputGroupText({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "flex items-center gap-2 text-xs whitespace-nowrap text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

function InputGroupInput({
  className,
  ...props
}: React.ComponentProps<typeof InputPrimitive.Input>) {
  return (
    <InputPrimitive.Input
      className={cn(
        "h-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-2.5 text-foreground outline-none group-has-[>[data-align=inline-end]]/input-group:pe-0 group-has-[>[data-align=inline-start]]/input-group:ps-0 placeholder:text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

export { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText };
