import * as ComboboxPrimitive from "@ui-sdk/react/combobox";
import { Check, ChevronDown } from "lucide-react";
import * as React from "react";

import { cn } from "@/lib/cn";

import { itemClass, popupClass } from "./select";

function ComboboxInput({
  className,
  ...props
}: React.ComponentProps<typeof ComboboxPrimitive.ComboboxInput>) {
  return (
    <ComboboxPrimitive.ComboboxInput
      className={cn("pr-8 transition-control disabled:opacity-50", className)}
      {...props}
    />
  );
}

function ComboboxTrigger({
  className,
  ...props
}: Omit<
  React.ComponentProps<typeof ComboboxPrimitive.ComboboxTrigger>,
  "children"
>) {
  return (
    <ComboboxPrimitive.ComboboxTrigger
      className={cn(
        "group/combobox-trigger absolute inset-y-0 right-0 h-auto w-8 border-0 bg-transparent p-0 text-muted-foreground hover:text-foreground hover:not-disabled:bg-transparent",
        className,
      )}
      {...props}
    >
      <ChevronDown
        size={14}
        className="pointer-events-none text-muted-foreground group-data-[open]/combobox-trigger:rotate-180"
        aria-hidden="true"
      />
    </ComboboxPrimitive.ComboboxTrigger>
  );
}

function ComboboxContent({
  className,
  ...props
}: React.ComponentProps<typeof ComboboxPrimitive.ComboboxContent>) {
  return (
    <ComboboxPrimitive.ComboboxContent
      className={cn(popupClass, className)}
      {...props}
    />
  );
}

interface ComboboxItemProps extends Omit<
  React.ComponentProps<typeof ComboboxPrimitive.ComboboxItem>,
  "children"
> {
  children?: React.ReactNode;
}

function ComboboxItem({ className, children, ...props }: ComboboxItemProps) {
  return (
    <ComboboxPrimitive.ComboboxItem
      className={cn(itemClass, className)}
      {...props}
    >
      {children}
      <ComboboxPrimitive.ComboboxItemIndicator>
        <Check size={14} aria-hidden="true" />
      </ComboboxPrimitive.ComboboxItemIndicator>
    </ComboboxPrimitive.ComboboxItem>
  );
}

function ComboboxLabel({
  className,
  ...props
}: React.ComponentProps<typeof ComboboxPrimitive.ComboboxLabel>) {
  return (
    <ComboboxPrimitive.ComboboxLabel
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

function ComboboxEmpty({
  className,
  ...props
}: React.ComponentProps<typeof ComboboxPrimitive.ComboboxEmpty>) {
  return (
    <ComboboxPrimitive.ComboboxEmpty
      className={cn("px-2 py-1.5 text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxTrigger,
};

export { Combobox, ComboboxList } from "@ui-sdk/react/combobox";
