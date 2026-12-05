import * as SelectPrimitive from "@ui-sdk/react/select";
import { Check, ChevronDown } from "lucide-react";
import * as React from "react";

import { cn } from "@/lib/cn";

const popupClass =
  "z-20 origin-(--transform-origin) transition-[opacity,scale] duration-100 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 motion-reduce:transition-none";

const itemClass = "[&_svg]:pointer-events-none";

interface SelectTriggerProps extends Omit<
  React.ComponentProps<typeof SelectPrimitive.SelectTrigger>,
  "children"
> {
  children?: React.ReactNode;
}

function SelectTrigger({ className, children, ...props }: SelectTriggerProps) {
  return (
    <SelectPrimitive.SelectTrigger
      className={cn(
        "group/select-trigger min-w-0 cursor-default justify-between transition-control",
        className,
      )}
      {...props}
    >
      {children}
      <ChevronDown
        size={14}
        className="pointer-events-none text-muted-foreground group-data-[open]/select-trigger:rotate-180"
        aria-hidden="true"
      />
    </SelectPrimitive.SelectTrigger>
  );
}

function SelectContent({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.SelectContent>) {
  return (
    <SelectPrimitive.SelectContent
      className={cn(popupClass, className)}
      {...props}
    />
  );
}

interface SelectItemProps extends Omit<
  React.ComponentProps<typeof SelectPrimitive.SelectItem>,
  "children"
> {
  children?: React.ReactNode;
}

function SelectItem({ className, children, ...props }: SelectItemProps) {
  return (
    <SelectPrimitive.SelectItem className={cn(itemClass, className)} {...props}>
      {children}
      <SelectPrimitive.SelectItemIndicator>
        <Check size={14} aria-hidden="true" />
      </SelectPrimitive.SelectItemIndicator>
    </SelectPrimitive.SelectItem>
  );
}

function SelectLabel({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.SelectLabel>) {
  return (
    <SelectPrimitive.SelectLabel
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

function SelectGroupLabel({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.SelectGroupLabel>) {
  return (
    <SelectPrimitive.SelectGroupLabel
      className={cn(
        "px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

export {
  itemClass,
  popupClass,
  SelectContent,
  SelectGroupLabel,
  SelectItem,
  SelectLabel,
  SelectTrigger,
};

export { Select, SelectGroup, SelectValue } from "@ui-sdk/react/select";
