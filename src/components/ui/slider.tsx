import * as SliderPrimitive from "@ui-sdk/react/slider";
import * as React from "react";

import { cn } from "@/lib/cn";

interface SliderProps extends Omit<
  React.ComponentProps<typeof SliderPrimitive.Slider>,
  "children"
> {
  label: string;
  children?: React.ReactNode;
}

function Slider({ label, className, children, ...props }: SliderProps) {
  return (
    <SliderPrimitive.Slider
      className={cn("flex w-full flex-col gap-1.5", className)}
      {...props}
    >
      {children}
      <SliderPrimitive.SliderControl className="relative flex h-[18px] w-full touch-none items-center select-none data-disabled:opacity-50">
        <SliderPrimitive.SliderTrack className="relative h-1.5 w-full grow rounded-full bg-muted select-none">
          <SliderPrimitive.SliderIndicator className="h-full rounded-full bg-foreground select-none" />
          <SliderPrimitive.SliderThumb
            aria-label={label}
            className="block size-4 shrink-0 rounded-full border border-input bg-popover shadow-sm transition-[box-shadow] select-none hover:ring-4 hover:ring-ring/50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-0 has-[:focus-visible]:outline-ring data-[dragging]:ring-4 data-[dragging]:ring-ring/50"
          />
        </SliderPrimitive.SliderTrack>
      </SliderPrimitive.SliderControl>
    </SliderPrimitive.Slider>
  );
}

export { Slider };

export { SliderValue } from "@ui-sdk/react/slider";
