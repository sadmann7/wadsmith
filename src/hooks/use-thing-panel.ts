import * as React from "react";

interface UseThingPanelOptions {
  isPlacing: boolean;
  onPlace: () => void;
  onClose: () => void;
}

export function useThingPanel({
  isPlacing,
  onPlace,
  onClose,
}: UseThingPanelOptions) {
  const [isOpen, setIsOpen] = React.useState(true);
  const [wasPlacing, setWasPlacing] = React.useState(isPlacing);
  const searchRef = React.useRef<HTMLInputElement>(null);
  if (isPlacing !== wasPlacing) {
    setWasPlacing(isPlacing);
    if (isPlacing) setIsOpen(true);
  }
  const isShown = isPlacing && isOpen;

  const close = () => {
    setIsOpen(false);
    onClose();
  };

  const toggle = () => {
    if (isShown) {
      close();
      return;
    }
    if (!isPlacing) onPlace();
    setIsOpen(true);
    requestAnimationFrame(() => searchRef.current?.focus());
  };

  return { isShown, searchRef, close, toggle };
}
