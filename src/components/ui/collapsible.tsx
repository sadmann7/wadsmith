import * as CollapsiblePrimitive from "@ui-sdk/react/collapsible";
import * as React from "react";

import { cn } from "@/lib/cn";

function Collapsible(
  props: React.ComponentProps<typeof CollapsiblePrimitive.Collapsible>,
) {
  return <CollapsiblePrimitive.Collapsible {...props} />;
}

function CollapsibleTrigger({
  className,
  ...props
}: React.ComponentProps<typeof CollapsiblePrimitive.CollapsibleTrigger>) {
  return (
    <CollapsiblePrimitive.CollapsibleTrigger
      className={cn(
        "group/collapsible flex cursor-default items-center gap-1.5 rounded-(--ui-radius) border-0 bg-transparent p-0 text-left text-foreground [&_svg]:shrink-0",
        className,
      )}
      {...props}
    />
  );
}

function CollapsibleContent(
  props: React.ComponentProps<typeof CollapsiblePrimitive.CollapsiblePanel>,
) {
  return <CollapsiblePrimitive.CollapsiblePanel {...props} />;
}

export { Collapsible, CollapsibleContent, CollapsibleTrigger };
