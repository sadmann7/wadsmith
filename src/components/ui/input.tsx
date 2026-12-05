import * as InputPrimitive from "@ui-sdk/react/input";
import * as React from "react";

import { cn } from "@/lib/cn";

const variants = {
  default: "border-input bg-popover px-2.5",
  ghost: "border-transparent bg-transparent px-1.5 hover:border-input",
};

interface InputProps extends React.ComponentProps<typeof InputPrimitive.Input> {
  variant?: keyof typeof variants;
}

function Input({ variant = "default", className, ...props }: InputProps) {
  return (
    <InputPrimitive.Input
      className={cn(
        "h-8 w-full min-w-0 rounded-(--ui-radius) border transition-control placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}

export { Input };
