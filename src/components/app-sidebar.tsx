import { PanelLeft, Plus, Star } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { KbdText } from "@/components/ui/kbd";
import {
  Tooltip,
  TooltipContent,
  TooltipShortcut,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { type GameInfo, slotCount } from "@/lib/engine/game";
import {
  type Episode,
  type EpisodeStart,
  maxNameLength,
} from "@/lib/episodes/episode-data";
import { pathOf, type Route } from "@/lib/episodes/routes";
import { featuredMaps } from "@/lib/map/featured";
import { blankMap } from "@/lib/map/starter-map";

import { LogoMark } from "./logo";
import { MapOutline } from "./map-outline";
import { MapPlan } from "./map-plan";

export interface SidebarProps {
  episodes: Episode[];
  counts: Record<string, number>;
  current: Route | null;
  durable: boolean;
  game: GameInfo;
  onNavigate?: (route: Route) => void;
  onCreateEpisode?: (name: string, start: EpisodeStart) => void;
}

export function AppSidebar({
  episodes,
  counts,
  current,
  durable,
  game,
  onNavigate,
  onCreateEpisode,
}: SidebarProps) {
  const [creating, setCreating] = React.useState(false);
  const currentEpisode =
    current?.kind === "episode" || current?.kind === "map" ? current.id : null;
  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <div className="flex h-[48px] shrink-0 items-center px-[18px]">
        <SidebarLink
          route={{ kind: "home" }}
          current={false}
          onNavigate={onNavigate}
        >
          <LogoMark className="size-5 shrink-0" />
          <span className="text-[15px] font-bold tracking-[0.06em]">
            WADSMITH
          </span>
        </SidebarLink>
      </div>
      <nav
        aria-label="Main"
        className="relative flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-2.5 pt-1"
      >
        <SidebarLink
          route={{ kind: "featured" }}
          current={current?.kind === "featured"}
          onNavigate={onNavigate}
        >
          <Star size={15} aria-hidden="true" className="shrink-0" />
          Featured maps
        </SidebarLink>
        <div className="grid gap-0.5">
          <div className="mb-1 flex h-6 items-center justify-between pr-1 pl-2 text-xs text-muted-foreground">
            Episodes
            {onCreateEpisode ? (
              <button
                type="button"
                className="grid size-[24px] place-items-center rounded-[3px] border-0 bg-transparent p-0 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label="New episode"
                title="New episode"
                onClick={() => setCreating(true)}
              >
                <Plus size={14} aria-hidden="true" />
              </button>
            ) : null}
          </div>
          {episodes.map((item) => {
            const active = item.id === currentEpisode;
            return (
              <SidebarLink
                key={item.id}
                route={{ kind: "episode", id: item.id }}
                current={active}
                onNavigate={onNavigate}
              >
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-full bg-primary"
                  />
                ) : null}
                <span className="min-w-0 flex-1 truncate pl-1.5">
                  {item.name}
                </span>
                <span className="font-mono text-xs font-normal text-muted-foreground">
                  {counts[item.id] ?? 0}
                  <span className="sr-only"> maps</span>
                </span>
              </SidebarLink>
            );
          })}
        </div>
      </nav>
      <div className="mx-2.5 grid shrink-0 gap-1 border-t border-border px-2 pt-3 pb-4">
        <div className="flex items-center gap-2 text-sm text-foreground">
          <span
            aria-hidden="true"
            className={`size-1.5 rounded-full ${durable ? "bg-success" : "bg-warning"}`}
          />
          {durable ? "Saved in this browser" : "Kept until this tab closes"}
        </div>
        <p className="m-0 text-sm text-muted-foreground">
          Back up an episode to keep it safe or move it to another computer.
        </p>
        <div className="mt-1 flex gap-3 text-sm text-muted-foreground">
          <a
            className="underline underline-offset-4 hover:text-foreground"
            href="https://github.com/sadmann7/wadsmith"
          >
            GitHub
          </a>
          <Link
            href="/source"
            aria-current={current === null ? "page" : undefined}
            className="underline underline-offset-4 hover:text-foreground aria-[current=page]:text-foreground"
          >
            Source · Woof GPL-2.0+
          </Link>
        </div>
      </div>
      {creating && onCreateEpisode ? (
        <NewEpisodeDialog
          durable={durable}
          game={game}
          onClose={() => setCreating(false)}
          onSubmit={(name, start) => {
            onCreateEpisode(name, start);
            setCreating(false);
          }}
        />
      ) : null}
    </div>
  );
}

interface SidebarDrawerProps extends SidebarProps {
  className?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  shortcut?: string;
}

export function SidebarDrawer({
  className = "",
  open: openProp,
  onOpenChange,
  shortcut,
  ...props
}: SidebarDrawerProps) {
  const [ownOpen, setOwnOpen] = React.useState(false);
  const open = openProp ?? ownOpen;
  const setOpen = (next: boolean) => {
    setOwnOpen(next);
    onOpenChange?.(next);
  };
  const navigate = props.onNavigate
    ? (route: Route) => {
        setOpen(false);
        props.onNavigate?.(route);
      }
    : undefined;
  return (
    <Drawer side="left" preventEdgeSwipe open={open} onOpenChange={setOpen}>
      <Tooltip type="label" shortcut={shortcut}>
        <TooltipTrigger
          render={
            <DrawerTrigger
              className={buttonVariants({
                variant: "ghost",
                size: "icon",
                className: `shrink-0 ${className}`,
              })}
            />
          }
        >
          <PanelLeft size={16} aria-hidden="true" />
        </TooltipTrigger>
        <TooltipContent side="bottom">
          Show sidebar
          {shortcut ? (
            <TooltipShortcut>
              <KbdText keys={shortcut} />
            </TooltipShortcut>
          ) : null}
        </TooltipContent>
      </Tooltip>
      <DrawerContent className="w-[248px]">
        <DrawerTitle className="sr-only">Wadsmith</DrawerTitle>
        <AppSidebar {...props} onNavigate={navigate} />
      </DrawerContent>
    </Drawer>
  );
}

interface AppShellProps {
  sidebar: SidebarProps;
  crumbs?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({
  sidebar,
  crumbs,
  actions,
  children,
}: AppShellProps) {
  // A page without crumbs or actions keeps the bar only for the phone drawer.
  const bare = !crumbs && !actions;
  return (
    <div className="grid h-[var(--app-height,100dvh)] grid-cols-[248px_minmax(0,1fr)] bg-background text-foreground max-[760px]:grid-cols-1">
      <aside className="min-h-0 border-r border-border max-[760px]:hidden">
        <AppSidebar {...sidebar} />
      </aside>
      <div className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)]">
        <header
          className={`flex h-[48px] min-w-0 items-center gap-3 border-b border-border px-8 max-[760px]:px-3 ${bare ? "min-[760px]:hidden" : ""}`}
        >
          <SidebarDrawer {...sidebar} className="min-[760px]:hidden" />
          {crumbs ? (
            <nav
              aria-label="Breadcrumb"
              className="flex min-w-0 flex-1 items-center gap-2 text-sm text-muted-foreground"
            >
              {crumbs}
            </nav>
          ) : (
            <div className="flex-1">
              <SidebarLink
                route={{ kind: "home" }}
                current={false}
                onNavigate={sidebar.onNavigate}
              >
                <span className="text-base font-bold tracking-[0.12em] text-primary">
                  WADSMITH
                </span>
              </SidebarLink>
            </div>
          )}
          {actions ? (
            <div className="flex shrink-0 items-center gap-2">{actions}</div>
          ) : null}
        </header>
        <div className="relative min-h-0 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

interface CrumbProps {
  children: React.ReactNode;
}

export function Crumb({ children }: CrumbProps) {
  return <span className="truncate text-foreground">{children}</span>;
}

const rowClass =
  "relative flex items-center gap-2.5 rounded-[3px] px-2 py-1.5 text-sm text-foreground no-underline hover:bg-muted hover:text-foreground aria-[current=page]:bg-muted aria-[current=page]:font-semibold aria-[current=page]:text-foreground";

interface SidebarLinkProps {
  route: Route;
  current: boolean;
  onNavigate?: (route: Route) => void;
  children: React.ReactNode;
}

function SidebarLink({
  route,
  current,
  onNavigate,
  children,
}: SidebarLinkProps) {
  const follow = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!onNavigate || event.metaKey || event.ctrlKey || event.shiftKey) {
      return;
    }
    event.preventDefault();
    onNavigate(route);
  };
  return (
    <a
      href={pathOf(route)}
      aria-current={current ? "page" : undefined}
      className={rowClass}
      onClick={follow}
    >
      {children}
    </a>
  );
}

interface NewEpisodeDialogProps {
  durable: boolean;
  game: GameInfo;
  onSubmit: (name: string, start: EpisodeStart) => void;
  onClose: () => void;
}

function NewEpisodeDialog({
  durable,
  game,
  onSubmit,
  onClose,
}: NewEpisodeDialogProps) {
  const [name, setName] = React.useState("");
  const [start, setStart] = React.useState<EpisodeStart>("one");
  const starts = startsFor(game);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (name.trim()) onSubmit(name.trim(), start);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="w-[600px]">
        <form onSubmit={submit} className="flex min-h-0 flex-col">
          <DialogHeader>
            <DialogTitle>New episode</DialogTitle>
            <DialogCloseButton />
          </DialogHeader>
          <div className="relative grid min-h-0 gap-5 overflow-y-auto p-5">
            <Field>
              <FieldLabel>Name</FieldLabel>
              <Input
                maxLength={maxNameLength}
                value={name}
                onValueChange={setName}
              />
            </Field>
            <fieldset className="m-0 grid gap-2 border-0 p-0">
              <legend className="mb-2 p-0 text-sm text-muted-foreground">
                Start with
              </legend>
              <div className="grid grid-cols-2 gap-2.5">
                {starts.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={start === item.value}
                    className="grid gap-2 rounded-[3px] border border-input bg-transparent p-2 text-left text-foreground aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-foreground"
                    onClick={() => {
                      setStart(item.value);
                      if (item.value === "freedoom" && !name.trim()) {
                        setName(game.label);
                      }
                    }}
                  >
                    <StartPreview start={item.value} game={game} />
                    <span className="grid gap-0.5 px-1 pb-1">
                      <span className="text-sm font-semibold">
                        {item.label}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {item.detail}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </fieldset>
          </div>
          <DialogFooter className="justify-end">
            <p className="m-0 mr-auto text-sm text-muted-foreground">
              {durable
                ? "Saved in this browser."
                : "Kept until this tab closes."}
            </p>
            <Button onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              type="submit"

              disabled={!name.trim()}
            >
              Create episode
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function startsFor(
  game: GameInfo,
): { value: EpisodeStart; label: string; detail: string }[] {
  return [
    { value: "empty", label: "Empty", detail: "No maps yet" },
    {
      value: "one",
      label: "One map",
      detail: "A starter room in the first slot",
    },
    {
      value: "featured",
      label: "Featured maps",
      detail: `All ${featuredMaps.length}, in the first ${featuredMaps.length} slots`,
    },
    {
      value: "freedoom",
      label: game.label,
      detail: `All ${slotCount(game)} levels of ${game.label}`,
    },
  ];
}

interface StartPreviewProps {
  start: EpisodeStart;
  game: GameInfo;
}

function StartPreview({ start, game }: StartPreviewProps) {
  if (start === "empty") {
    return (
      <div className="grid h-[92px] place-items-center bg-background text-muted-foreground">
        <Plus size={18} aria-hidden="true" />
      </div>
    );
  }
  if (start === "one") {
    return (
      <MapOutline
        map={blankMap}
        className="h-[92px] w-full bg-background p-5"
        solidColor="var(--color-muted-foreground)"
      />
    );
  }
  if (start === "freedoom") {
    return (
      <div className="grid h-[92px] grid-cols-8 content-center gap-1 bg-background p-3">
        {Array.from({ length: slotCount(game) }, (_, index) => (
          <span key={index} className="h-3 rounded-[1px] bg-line-strong" />
        ))}
      </div>
    );
  }
  return (
    <div className="grid h-[92px] grid-cols-4 gap-1 bg-background p-2">
      {featuredMaps.map((item) => (
        <MapPlan key={item.id} map={item.map} className="size-full" />
      ))}
    </div>
  );
}
