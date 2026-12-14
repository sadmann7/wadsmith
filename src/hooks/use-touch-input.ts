import * as React from "react";

// A laptop with a touchscreen reports a fine pointer, so the latest press
// decides once there is one.
export function useTouchInput() {
  const [isTouch, setIsTouch] = React.useState(
    () => matchMedia("(pointer: coarse)").matches,
  );
  React.useEffect(() => {
    const onPointerDown = (event: PointerEvent) =>
      setIsTouch(event.pointerType === "touch");
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, []);
  return isTouch;
}
