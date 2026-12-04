import * as CheckboxPrimitive from "@ui-sdk/react/checkbox";
import { Check } from "lucide-react";
import * as React from "react";

import { cn } from "@/lib/cn";

function Checkbox({
  className,
  ...props
}: Omit<React.ComponentProps<typeof CheckboxPrimitive.Checkbox>, "children">) {
  return (
    <CheckboxPrimitive.Checkbox
      className={cn(
        "peer relative flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-[calc(var(--ui-radius)/2)] border border-input bg-popover p-0 text-popover transition-colors aria-invalid:border-destructive data-checked:border-foreground data-checked:bg-foreground data-disabled:cursor-not-allowed data-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.CheckboxIndicator className="grid place-content-center text-current transition-none">
        <Check size={12} strokeWidth={3} aria-hidden="true" />
      </CheckboxPrimitive.CheckboxIndicator>
    </CheckboxPrimitive.Checkbox>
  );
}

export { Checkbox };
