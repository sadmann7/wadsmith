import * as DialogPrimitive from "@ui-sdk/react/dialog";
import { X } from "lucide-react";
import * as React from "react";

import { cn } from "@/lib/cn";

const overlayClass =
  "z-40 transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0 motion-reduce:transition-none";
const contentClass =
  "max-w-[calc(100vw-32px)] gap-0 overflow-hidden rounded-[10px] p-0 shadow-dialog transition-[opacity,scale] duration-150 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 motion-reduce:transition-none";
const titleClass =
  "block shrink-0 font-sans tracking-normal text-foreground normal-case";

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.DialogBackdrop>) {
  return (
    <DialogPrimitive.DialogBackdrop
      className={cn(overlayClass, className)}
      {...props}
    />
  );
}

function DialogContent({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.DialogContent>) {
  return (
    <>
      <DialogOverlay />
      <DialogPrimitive.DialogContent
        className={cn(contentClass, className)}
        {...props}
      />
    </>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"header">) {
  return (
    <header
      data-slot="dialog-header"
      className={cn(
        "flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border px-5",
        className,
      )}
      {...props}
    />
  );
}

function DialogFooter({ className, ...props }: React.ComponentProps<"footer">) {
  return (
    <footer
      data-slot="dialog-footer"
      className={cn(
        "flex items-center gap-3 border-t border-border px-5 py-3",
        className,
      )}
      {...props}
    />
  );
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.DialogTitle>) {
  return (
    <DialogPrimitive.DialogTitle
      className={cn(titleClass, className ?? "text-xl font-semibold")}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.DialogDescription>) {
  return (
    <DialogPrimitive.DialogDescription
      className={cn(
        className ?? "truncate font-mono text-xs text-muted-foreground",
      )}
      {...props}
    />
  );
}

function DialogCloseButton() {
  return (
    <DialogPrimitive.DialogClose
      aria-label="Close"
      className="shrink-0 rounded-xs border-0 bg-transparent p-1 text-muted-foreground opacity-70 transition-opacity hover:text-foreground hover:opacity-100"
    >
      <X size={16} aria-hidden="true" />
    </DialogPrimitive.DialogClose>
  );
}

export {
  contentClass,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogTitle,
  overlayClass,
  titleClass,
};

export { Dialog, DialogClose } from "@ui-sdk/react/dialog";
