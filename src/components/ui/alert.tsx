import * as React from "react";

import { cn } from "@/lib/cn";

const variants = {
  default: "border-border",
  destructive: "border-destructive/50 text-destructive",
};

interface AlertProps extends React.ComponentProps<"div"> {
  variant?: keyof typeof variants;
}

function Alert({ variant = "default", className, ...props }: AlertProps) {
  return (
    <div
      data-slot="alert"
      role="alert"
      className={cn(
        "relative w-full rounded-lg border bg-card px-4 py-3 text-left wrap-anywhere",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}

export { Alert };
