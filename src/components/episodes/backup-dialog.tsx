import type { Dependency } from "@/lib/episodes/dependencies";
import type { EpisodeMap } from "@/lib/episodes/episode-data";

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

import { dependencyRows, LossList } from "./loss-list";

interface BackupDialogProps {
  name: string;
  maps: EpisodeMap[];
  dependencies: Dependency[];
  onDownload: () => void;
  onClose: () => void;
}

export function BackupDialog({
  name,
  maps,
  dependencies,
  onDownload,
  onClose,
}: BackupDialogProps) {
  const broken = maps.filter((entry) => entry.broken);
  const kept = maps.length - broken.length;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="w-[560px]">
        <DialogHeader>
          <div className="flex min-w-0 items-baseline gap-2.5">
            <DialogTitle>Back up</DialogTitle>
            <DialogDescription>
              {name} · {kept} {kept === 1 ? "map" : "maps"}
            </DialogDescription>
          </div>
          <DialogCloseButton />
        </DialogHeader>
        <div className="relative grid min-h-0 gap-4 overflow-y-auto p-5">
          <LossList
            title="Left out of the backup"
            note={
              dependencies.length > 0
                ? `The backup holds the maps and their settings, not files added to this browser. Keep ${dependencies.length === 1 ? "this one" : "these"} with it, and add ${dependencies.length === 1 ? "it" : "them"} again where you restore it, or the maps lose what they take from ${dependencies.length === 1 ? "it" : "them"}.`
                : undefined
            }
            rows={[
              ...dependencyRows(dependencies),
              ...broken.map((entry) => ({
                label: entry.slot,
                detail: "Couldn't be read, so the backup leaves it out.",
              })),
            ]}
          />
        </div>
        <DialogFooter className="justify-end">
          <Button variant="primary" onClick={onDownload}>
            Download backup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
