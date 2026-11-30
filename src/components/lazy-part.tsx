import * as React from "react";

import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

type Part<Props> = React.ComponentType<Props>;

// A failed load is forgotten, unlike with React.lazy or next/dynamic, so the
// next time the part opens it tries again.
export function lazyPart<Props extends object>(
  load: () => Promise<Part<Props>>,
  renderFailure: (props: Props) => React.ReactNode,
) {
  let loaded: Part<Props> | null = null;
  let loading: Promise<Part<Props>> | null = null;

  function request() {
    loading ??= load().then(
      (part) => {
        loaded = part;
        return part;
      },
      (error: unknown) => {
        loading = null;
        throw error;
      },
    );
    return loading;
  }

  function LazyPart(props: Props) {
    const [part, setPart] = React.useState<Part<Props> | null>(() => loaded);
    const [hasFailed, setHasFailed] = React.useState(false);

    React.useEffect(() => {
      if (part) return;
      let isLive = true;
      request().then(
        (next) => {
          if (isLive) setPart(() => next);
        },
        (error: unknown) => {
          console.error(error);
          if (isLive) setHasFailed(true);
        },
      );
      return () => {
        isLive = false;
      };
    }, [part]);

    if (part) {
      const Loaded = part;
      return <Loaded {...props} />;
    }
    return hasFailed ? renderFailure(props) : null;
  }

  return LazyPart;
}

interface PartUnavailableProps {
  onClose: () => void;
}

export function PartUnavailable({ onClose }: PartUnavailableProps) {
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <AlertDialogBackdrop />
      <AlertDialogContent className="w-[420px]">
        <AlertDialogTitle>Can&apos;t open this yet</AlertDialogTitle>
        <AlertDialogDescription>
          This part of Wadsmith hasn&apos;t been downloaded to this browser, and
          the site can&apos;t be reached right now. Check your connection and
          try again. Your maps are still saved here.
        </AlertDialogDescription>
        <div className="flex justify-end">
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
