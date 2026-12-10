import * as React from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { maxNameLength } from "@/lib/engine/coop";

interface LiveNameDialogProps {
  onSave: (name: string) => void;
  onClose: () => void;
}

export function LiveNameDialog({ onSave, onClose }: LiveNameDialogProps) {
  const [name, setName] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement>(null);
  const trimmed = name.trim();
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!trimmed) return;
    onSave(trimmed);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="w-[400px]"
        initialFocus={() => inputRef.current}
      >
        <form onSubmit={submit}>
          <DialogHeader>
            <div className="min-w-0">
              <DialogTitle>Your name</DialogTitle>
              <DialogDescription>
                Shown on your pointer while editing.
              </DialogDescription>
            </div>
            <DialogCloseButton />
          </DialogHeader>
          <div className="p-5">
            <Field>
              <FieldLabel>Name</FieldLabel>
              <Input
                ref={inputRef}
                maxLength={maxNameLength}
                placeholder="e.g. Alex"
                value={name}
                onValueChange={setName}
              />
            </Field>
          </div>
          <DialogFooter className="justify-between">
            <Button type="button" onClick={onClose}>
              Skip
            </Button>
            <Button type="submit" variant="primary" disabled={!trimmed}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
