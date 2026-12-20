import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

export type ModelChange = "convert" | "rooms";

const copy: Record<
  ModelChange,
  { title: string; body: string[]; action: string }
> = {
  convert: {
    title: "Convert to linedefs and sectors?",
    body: [
      "The map then keeps the linedefs and sectors the game is built from, so a sector can have more than one floor and a line can carry an action across open floor.",
      "Doors, lifts and switches become plain line actions and sectors. Room edits then change only the lines and sectors they reach, and a door, lift or switch you add becomes line actions and sectors too. The rooms are kept, so you can go back to them from the File menu.",
    ],
    action: "Convert",
  },
  rooms: {
    title: "Go back to rooms?",
    body: [
      "The map goes back to the rooms it was converted from, exactly as they were. Changes made since converting are left out.",
      "You can undo this.",
    ],
    action: "Go back to rooms",
  },
};

interface ModelDialogProps {
  change: ModelChange;
  onConfirm: () => void;
  onClose: () => void;
}

export function ModelDialog({ change, onConfirm, onClose }: ModelDialogProps) {
  const { title, body, action } = copy[change];
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <AlertDialogContent className="w-[440px]">
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription className="grid gap-2">
          {body.map((paragraph) => (
            <span key={paragraph}>{paragraph}</span>
          ))}
        </AlertDialogDescription>
        <AlertDialogFooter>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {action}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
