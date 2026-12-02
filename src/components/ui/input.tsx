import * as InputPrimitive from "@ui-sdk/react/input";
import * as React from "react";

import { cn } from "@/lib/cn";

const variants = {
  default: "",
  ghost: "border-transparent bg-transparent px-1.5 hover:border-input",
};

interface InputProps extends React.ComponentProps<typeof InputPrimitive.Input> {
  variant?: keyof typeof variants;
}

function Input({ variant = "default", className, ...props }: InputProps) {
  return (
    <InputPrimitive.Input
      className={cn(
        "transition-colors disabled:opacity-50 aria-invalid:border-destructive",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}

function InputGroup({ className, ...props }: React.ComponentProps<"label">) {
  return (
    <label
      className={cn(
        "flex min-h-8 items-center gap-2 rounded-(--ui-radius) border border-input bg-popover px-2.5 has-focus-visible:border-ring has-focus-visible:outline-1 has-focus-visible:outline-offset-0 has-focus-visible:outline-ring",
        className,
      )}
      {...props}
    />
  );
}

function InputGroupInput({
  className,
  ...props
}: React.ComponentProps<typeof InputPrimitive.Input>) {
  return (
    <InputPrimitive.Input
      className={cn(
        "h-auto border-0 bg-transparent px-0 outline-none",
        className,
      )}
      {...props}
    />
  );
}

export { Input, InputGroup, InputGroupInput };
