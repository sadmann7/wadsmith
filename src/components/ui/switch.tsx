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
        "peer group/switch relative inline-flex h-[1.125rem] w-8 shrink-0 cursor-pointer items-center rounded-full border border-line-strong bg-muted p-[2px] transition-control aria-invalid:border-destructive data-checked:border-foreground data-checked:bg-foreground data-disabled:cursor-not-allowed data-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.SwitchThumb className="pointer-events-none block size-3 rounded-full bg-muted-foreground data-checked:ms-auto data-checked:bg-popover" />
    </SwitchPrimitive.Switch>
  );
}

export { Switch };
