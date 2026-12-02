import * as SwitchPrimitive from "@ui-sdk/react/switch";
import * as React from "react";

import { cn } from "@/lib/cn";

function Switch({
  className,
  ...props
}: Omit<React.ComponentProps<typeof SwitchPrimitive.Switch>, "children">) {
  return (
    <SwitchPrimitive.Switch
      className={cn(
        "transition-colors",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.SwitchThumb />
    </SwitchPrimitive.Switch>
  );
}

export { Switch };
