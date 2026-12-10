import { Check, Copy } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { type CloudLink, editLink, viewLink } from "@/lib/episodes/cloud";

interface ShareDialogProps {
  name: string;
  link: CloudLink | null;
  problem: string | null;
  onShare: () => Promise<void>;
  onStop: () => void;
  onClose: () => void;
}

export function ShareDialog({
  name,
  link,
  problem,
  onShare,
  onStop,
  onClose,
}: ShareDialogProps) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const share = () => {
    setBusy(true);
    setError(null);
    onShare()
      .catch((error_: Error) => setError(error_.message))
      .finally(() => setBusy(false));
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="w-[520px]">
        <DialogHeader>
          <div className="flex min-w-0 items-baseline gap-2.5">
            <DialogTitle>Share</DialogTitle>
            <DialogDescription>{name}</DialogDescription>
          </div>
          <DialogCloseButton />
        </DialogHeader>
        <div className="grid gap-4 p-5">
          {link ? (
            <>
              {link.secret ? (
                <LinkField
                  heading="Edit together"
                  label="Edit link"
                  value={editLink(location.origin, link)}
                  hint="Anyone with this link can edit the map live with you or open it on another device. Keep it to people you trust."
                />
              ) : null}
              <LinkField
                heading="Let someone copy it"
                label="View link"
                value={viewLink(location.origin, link)}
                hint="Gives someone their own copy of the map. Their changes stay with them."
              />
              {problem ? (
                <p className="m-0 text-sm text-warning" role="status">
                  {problem} Edits wait in this browser and go online once it can
                  reach the copy again.
                </p>
              ) : null}
            </>
          ) : (
            <div className="grid gap-3">
              <p className="m-0 text-sm text-muted-foreground">
                Put this map online to get two links. It also survives clearing
                this browser; your IWAD stays here.
              </p>
              <dl className="m-0 grid gap-2.5 rounded-(--ui-radius) border border-border bg-muted/40 p-3 text-sm">
                <div className="grid gap-0.5">
                  <dt className="font-medium text-foreground">Edit together</dt>
                  <dd className="m-0 text-muted-foreground">
                    An edit link lets anyone with it edit this map live with
                    you, or open it on another device.
                  </dd>
                </div>
                <div className="grid gap-0.5">
                  <dt className="font-medium text-foreground">
                    Let someone copy it
                  </dt>
                  <dd className="m-0 text-muted-foreground">
                    A view link gives someone their own copy. Their changes stay
                    with them.
                  </dd>
                </div>
              </dl>
            </div>
          )}
          {error ? (
            <p className="m-0 text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <DialogFooter className="justify-between">
          {link ? (
            <Button onClick={onStop}>Stop sharing here</Button>
          ) : (
            <span />
          )}
          {link ? (
            <Button variant="primary" onClick={onClose}>
              Done
            </Button>
          ) : (
            <Button variant="primary" disabled={busy} onClick={share}>
              {busy ? "Getting links…" : "Get links"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface LinkFieldProps {
  heading: string;
  label: string;
  value: string;
  hint: string;
}

function LinkField({ heading, label, value, hint }: LinkFieldProps) {
  const [copied, setCopied] = React.useState(false);
  const inputId = React.useId();
  const hintId = React.useId();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={inputId} className="text-sm font-medium text-foreground">
        {heading}
      </label>
      <div className="flex gap-2">
        <Input
          id={inputId}
          className="min-w-0 flex-1 font-mono text-xs"
          aria-describedby={hintId}
          readOnly
          value={value}
          onFocus={(event) => event.currentTarget.select()}
        />
        <Button
          aria-label={copied ? `Copied ${label.toLowerCase()}` : undefined}
          onClick={() =>
            void navigator.clipboard
              ?.writeText(value)
              .then(() => setCopied(true))
          }
        >
          {copied ? (
            <Check size={14} aria-hidden="true" />
          ) : (
            <Copy size={14} aria-hidden="true" />
          )}
          {copied ? "Copied" : `Copy ${label.toLowerCase()}`}
        </Button>
      </div>
      <p id={hintId} className="m-0 text-sm text-muted-foreground">
        {hint}
      </p>
    </div>
  );
}
