import * as TogglePrimitive from "@ui-sdk/react/toggle";
import * as React from "react";

import { cn } from "@/lib/cn";

const groupVariants = {
  default: "flex gap-0.5",
  segmented: "grid gap-0.5 rounded-[3px] bg-muted p-[3px]",
};

const variants = {
  default:
    "hover:not-aria-pressed:bg-muted hover:not-aria-pressed:text-foreground aria-pressed:bg-accent aria-pressed:text-foreground",
  outline:
    "border border-input shadow-xs hover:not-aria-pressed:bg-accent hover:not-aria-pressed:text-foreground aria-pressed:bg-accent aria-pressed:text-foreground",
  segmented:
    "hover:not-aria-pressed:text-foreground aria-pressed:bg-input/30 aria-pressed:text-foreground aria-pressed:shadow-sm aria-pressed:ring-1 aria-pressed:ring-input aria-pressed:ring-inset",
  ghost:
    "rounded-[6px] hover:not-disabled:not-aria-disabled:not-aria-pressed:not-data-checked:bg-accent hover:not-disabled:not-aria-disabled:not-aria-pressed:not-data-checked:text-foreground focus-visible:outline-1 focus-visible:outline-offset-1 aria-pressed:bg-primary/14 aria-pressed:text-primary data-checked:bg-primary/14 data-checked:text-primary hover:aria-pressed:bg-primary/18 hover:data-checked:bg-primary/18 disabled:opacity-35 aria-disabled:opacity-35 data-[disabled]:opacity-35",
  floating:
    "rounded-[10px] border border-border bg-popover shadow-popover hover:not-aria-disabled:not-aria-pressed:bg-accent hover:not-aria-disabled:not-aria-pressed:text-foreground focus-visible:outline-1 focus-visible:outline-offset-1 data-popup-open:bg-accent data-popup-open:text-foreground aria-pressed:bg-primary-tint aria-pressed:text-primary hover:aria-pressed:bg-primary-tint-hover aria-disabled:[&_svg]:opacity-35",
};

const sizes = {
  default: "min-h-[26px] px-2",
  sm: "h-[30px] min-w-[30px] px-[10px]",
  lg: "h-[36px] min-w-[36px] gap-[6px] px-[8px]",
  "icon-sm": "size-[30px] p-0",
  "icon-lg": "size-[36px] p-0",
  "float-top": "h-[38px] min-w-[38px] gap-[6px] px-[10px]",
  "float-bottom": "h-[44px] min-w-[44px] gap-[6px] px-[12px]",
};

type ToggleVariant = keyof typeof variants;
type ToggleSize = keyof typeof sizes;

function toggleVariants({
  variant = "default",
  size = "default",
  className,
}: { variant?: ToggleVariant; size?: ToggleSize; className?: string } = {}) {
  return cn(
    "inline-flex cursor-default items-center justify-center gap-2 rounded-[2px] border-0 bg-transparent whitespace-nowrap text-muted-foreground transition-control disabled:opacity-50 data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
    sizes[size],
    variants[variant],
    className,
  );
}

interface ToggleGroupProps extends React.ComponentProps<
  typeof TogglePrimitive.ToggleGroup
> {
  variant?: keyof typeof groupVariants;
}

function ToggleGroup({
  variant = "default",
  className,
  ...props
}: ToggleGroupProps) {
  return (
    <TogglePrimitive.ToggleGroup
      className={cn(groupVariants[variant], className)}
      {...props}
    />
  );
}

interface ToggleProps extends React.ComponentProps<
  typeof TogglePrimitive.Toggle
> {
  variant?: ToggleVariant;
  size?: ToggleSize;
}

function Toggle({ variant, size, className, ...props }: ToggleProps) {
  return (
    <TogglePrimitive.Toggle
      className={cn(toggleVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export {
  Toggle,
  ToggleGroup,
  toggleVariants,
  type ToggleSize,
  type ToggleVariant,
};
