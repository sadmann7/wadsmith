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
        "peer transition-colors aria-invalid:border-destructive",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.CheckboxIndicator className="grid place-content-center">
        <Check size={12} strokeWidth={3} aria-hidden="true" />
      </CheckboxPrimitive.CheckboxIndicator>
    </CheckboxPrimitive.Checkbox>
  );
}

export { Checkbox };
