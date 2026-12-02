import * as SegmentedControlPrimitive from "@ui-sdk/react/segmented-control";
import * as React from "react";

interface SegmentedControlProps extends Omit<
  React.ComponentProps<typeof SegmentedControlPrimitive.SegmentedControl>,
  "children"
> {
  children?: React.ReactNode;
}

function SegmentedControl({
  className,
  children,
  ...props
}: SegmentedControlProps) {
  return (
    <SegmentedControlPrimitive.SegmentedControl
      className={className}
      {...props}
    >
      <SegmentedControlPrimitive.SegmentedControlIndicator className="transition-[top,left,width] duration-150 motion-reduce:transition-none" />
      {children}
    </SegmentedControlPrimitive.SegmentedControl>
  );
}

function SegmentedControlItem({
  className,
  ...props
}: React.ComponentProps<
  typeof SegmentedControlPrimitive.SegmentedControlItem
>) {
  return (
    <SegmentedControlPrimitive.SegmentedControlItem
      className={className}
      {...props}
    />
  );
}

export { SegmentedControl, SegmentedControlItem };
