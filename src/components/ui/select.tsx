import * as SelectPrimitive from "@ui-sdk/react/select";
import { Check } from "lucide-react";
import * as React from "react";

import { cn } from "@/lib/cn";

const popupClass =
  "z-20 origin-(--transform-origin) transition-[opacity,scale] duration-100 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 motion-reduce:transition-none";

const itemClass = "[&_svg]:pointer-events-none";

function SelectTrigger({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.SelectTrigger>) {
  return (
    <SelectPrimitive.SelectTrigger
      className={cn(
        "cursor-default justify-between transition-colors",
        className,
      )}
      {...props}
    />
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

function SelectItem({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.SelectItem>) {
  return (
    <SelectPrimitive.SelectItem
      className={cn(itemClass, className)}
      {...props}
    />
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

function SelectCheck() {
  return (
    <SelectPrimitive.SelectItemIndicator className="pl-3">
      <Check size={14} aria-hidden="true" />
    </SelectPrimitive.SelectItemIndicator>
  );
}

export {
  itemClass,
  popupClass,
  SelectCheck,
  SelectContent,
  SelectItem,
  SelectLabel,
  SelectTrigger,
};

export {
  Select,
  SelectGroup,
  SelectGroupLabel,
  SelectValue,
} from "@ui-sdk/react/select";
