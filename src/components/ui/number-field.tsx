import * as NumberInputPrimitive from "@ui-sdk/react/number-input";
import * as React from "react";

import { cn } from "@/lib/cn";

const stepClass =
  "h-auto w-auto rounded-none border-0 bg-transparent text-muted-foreground transition-control [--ui-icon-size:0.75rem] hover:not-disabled:text-foreground";

interface NumberFieldProps extends Omit<
  React.ComponentProps<typeof NumberInputPrimitive.NumberInput>,
  "className" | "children"
> {
  label: string;
  isTypingDeferred?: boolean;
  className?: string;
  placeholder?: string;
}

function NumberField({
  label,
  isTypingDeferred,
  onValueChange,
  className,
  placeholder,
  min,
  max,
  ...props
}: NumberFieldProps) {
  return (
    <NumberInputPrimitive.NumberInput
      min={min}
      max={max}
      {...props}
      onValueChange={(next, details) => {
        if (isTypingDeferred && details.reason === "input-change") {
          details.cancel();
          return;
        }
        onValueChange?.(next, details);
      }}
    >
      <NumberInputPrimitive.NumberInputGroup
        className={cn(
          "grid min-h-8 w-full grid-cols-[28px_minmax(0,1fr)_28px] overflow-hidden rounded-(--ui-radius) border border-input bg-popover has-focus-visible:outline-2 has-focus-visible:outline-offset-0 has-focus-visible:outline-ring [&_:focus-visible]:outline-none",
          className,
        )}
      >
        <NumberInputPrimitive.NumberInputDecrement
          aria-label={`Lower ${label}`}
          className={stepClass}
        />
        <NumberInputPrimitive.NumberInputControl
          aria-label={label}
          placeholder={placeholder}
          className="mx-0 h-auto w-full min-w-0 border-0 bg-transparent"
          // The part is a plain text input, so the spinbutton role and range
          // come from here for screen readers.
          render={(controlProps, state) => (
            <input
              {...controlProps}
              role="spinbutton"
              aria-valuenow={state.value ?? undefined}
              aria-valuemin={min}
              aria-valuemax={max}
            />
          )}
        />
        <NumberInputPrimitive.NumberInputIncrement
          aria-label={`Raise ${label}`}
          className={stepClass}
        />
      </NumberInputPrimitive.NumberInputGroup>
    </NumberInputPrimitive.NumberInput>
  );
}

export { NumberField };
