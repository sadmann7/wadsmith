import { Archivo } from "next/font/google";
import Link from "next/link";

import { LogoMark } from "@/components/logo";
import { MapPlan } from "@/components/map-plan";
import { cn } from "@/lib/cn";
import { defined } from "@/lib/defined";
import { databaseName } from "@/lib/episodes/saved-map";
import { featuredMaps } from "@/lib/map/featured";

import { Clip } from "./clip";
import { HeroActions } from "./hero-actions";
import { HeroMap } from "./hero-map";
import { landingButton } from "./landing-button";
import { PlayIcon } from "./landing-icons";
import { MapPlayer, MapPlayerProvider, PlayerHeading } from "./map-player";
import { ViewMap } from "./view-map";

const display = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-display",
});

const heroMap = findMap("cinder-chapel");

const clips = [
  {
    title: "Draw a room",
    text: "Click where the corners go. Rooms that share a wall open onto each other.",
    name: "draw",
    position: "object-left",
    width: 1476,
    alt: "Drawing a new room against the west hall",
    isWide: true,
    hasThemes: true,
  },
  {
    title: "Play it",
    text: "Press Play and the map opens in Woof, a real Doom engine.",
    name: "fight",
    width: 960,
    alt: "Fighting on the island in Cinder Chapel",
    isWide: false,
    hasThemes: false,
  },
  {
    title: "Fix what went wrong",
    text: "Back in the editor, the map shows where you walked, got hit and died.",
    name: "trail",
    width: 1048,
    alt: "A playtest drawn over the map",
    isWide: false,
    hasThemes: true,
  },
  {
    title: "Build together",
    text: "Send a link. Everyone who opens it edits the same map live.",
    name: "together",
    width: 1476,
    alt: "Two people editing one map",
    isWide: true,
    hasThemes: true,
  },
];

const moreMaps = [
  {
    entry: findMap("first-light"),
    text: "A courtyard, one door, one switch and a hidden room.",
    action: "Play",
    href: "/maps/first-light/play",
  },
  {
    entry: findMap("slag-channel"),
    text: "Walkways run along a channel of acid. The blue key opens the way out.",
    action: "Play",
    href: "/maps/slag-channel/play",
  },
  {
    entry: findMap("furnace-ring"),
    text: "A ring of walkways around a lava pit, made for co-op.",
    action: "Play together",
    href: "/maps/furnace-ring?together",
  },
];

// Hides the buttons before the first paint, only in a browser that has used
// the editor, until the page knows which ones to show.
const checkScript = `(async()=>{const root=document.documentElement;root.dataset.savedMap="checking";try{const list=await indexedDB.databases();if(!list.some((item)=>item.name===${JSON.stringify(databaseName)}))root.dataset.savedMap="none"}catch{}})()`;

const wrap = "mx-auto w-full max-w-[1360px] px-4 md:px-10";
const headingFont =
  "font-display font-[640] tracking-[-0.022em] text-balance [font-stretch:108%]";
const h2 = `${headingFont} text-[32px] leading-[1.08] md:text-[48px]`;
const h3 = `m-0 ${headingFont}`;
const footLink =
  "text-foreground underline decoration-line-strong/50 underline-offset-[5px] hover:decoration-current";

export function LandingPage() {
  return (
    <MapPlayerProvider id={heroMap.id} title={heroMap.title}>
      <div
        className={`landing ${display.variable} min-h-full bg-page text-[17px] leading-[1.5] text-foreground`}
      >
        <div className="overflow-hidden bg-paper">
          <header
            className={`${wrap} flex h-16 items-center justify-between md:h-20`}
          >
            <Brand />
            <nav aria-label="Site" className="flex md:gap-8">
              <NavLink href="/maps">Maps</NavLink>
              <NavLink href="/source" className="max-md:hidden">
                Source
              </NavLink>
            </nav>
          </header>
          <div
            className={`${wrap} pb-4 lg:grid lg:min-h-[640px] lg:grid-cols-[minmax(0,500px)_minmax(0,1fr)] lg:items-center lg:gap-5 lg:pb-12`}
          >
            <div className="pt-5 pb-6 lg:py-0">
              <h1
                className={`m-0 ${headingFont} max-w-[400px] text-[42px] leading-[1.02] lg:max-w-none lg:[font-size:clamp(48px,4.75vw,68px)]`}
              >
                Draw a Doom map, then play it
              </h1>
              <p className="mt-4 mb-6 max-w-[300px] text-[18px] leading-[1.45] text-balance md:max-w-[440px] md:text-[21px] lg:mt-6 lg:mb-8">
                Wadsmith is a Doom map editor that runs in your browser.
              </p>
              <script dangerouslySetInnerHTML={{ __html: checkScript }} />
              <HeroActions />
            </div>
            <HeroMap
              map={heroMap.map}
              className="mx-auto block w-full max-w-[560px] lg:h-[clamp(520px,calc(100svh-128px),772px)] lg:max-w-none"
            />
          </div>
        </div>
        <main>
          <section
            aria-labelledby="play-title"
            className={`${wrap} pt-16 md:pt-28`}
          >
            <h2 id="play-title" className={`${h2} mb-5 md:mb-8`}>
              <PlayerHeading />
            </h2>
            <MapPlayer />
          </section>
          <section
            aria-labelledby="standing-title"
            className={`${wrap} grid items-center gap-8 pt-16 md:pt-28 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:gap-20`}
          >
            <div>
              <h2 id="standing-title" className={h2}>
                You were standing here
              </h2>
              <p className="mt-4 mb-6 max-w-[400px] text-[18px] leading-[1.45] md:text-[21px] lg:mt-6 lg:mb-8">
                This is the map from that screen. Move a wall, press Play, and
                you&apos;re back in it.
              </p>
              <Link
                prefetch={false}
                href={`/editor?copy=${heroMap.id}`}
                className={landingButton({ className: "max-md:w-full" })}
              >
                Open this map in the editor
              </Link>
            </div>
            <ViewMap
              map={heroMap.map}
              className="block w-full bg-map-bg p-4 md:h-[560px] md:p-8"
            />
          </section>
          <section
            aria-label="What you can do"
            className={`${wrap} grid gap-12 pt-[72px] md:pt-[120px] lg:grid-cols-12 lg:gap-x-6 lg:gap-y-[72px]`}
          >
            {clips.map((clip) => (
              <article
                key={clip.name}
                className={`flex min-w-0 flex-col ${clip.isWide ? "lg:col-span-7" : "lg:col-span-5"}`}
              >
                <div className="pb-4 lg:min-h-[104px] lg:pb-0">
                  <h3
                    className={`${h3} mb-2 text-[25px] leading-[1.15] md:text-[30px]`}
                  >
                    {clip.title}
                  </h3>
                  <p className="max-w-[460px] text-balance text-muted-foreground">
                    {clip.text}
                  </p>
                </div>
                {clip.hasThemes ? (
                  <>
                    <Clip
                      name={`${clip.name}-light`}
                      alt={clip.alt}
                      width={clip.width}
                      height={880}
                      position={clip.position}
                      className="dark:hidden"
                    />
                    <Clip
                      name={`${clip.name}-dark`}
                      alt={clip.alt}
                      width={clip.width}
                      height={880}
                      position={clip.position}
                      className="hidden dark:block"
                    />
                  </>
                ) : (
                  <Clip
                    name={clip.name}
                    alt={clip.alt}
                    width={clip.width}
                    height={540}
                  />
                )}
              </article>
            ))}
          </section>
          <section
            aria-labelledby="more-title"
            className={`${wrap} py-[72px] md:pt-32 md:pb-28`}
          >
            <h2 id="more-title" className={`${h2} mb-5 md:mb-8`}>
              More maps to play
            </h2>
            <div className="grid gap-10 md:grid-cols-3 md:gap-6">
              {moreMaps.map(({ entry, text, action, href }) => (
                <article
                  key={entry.id}
                  className="flex min-w-0 flex-col items-start"
                >
                  <MapPlan
                    map={entry.map}
                    label={`Plan of ${entry.title}`}
                    className="h-[220px] w-full bg-card p-7 md:h-[300px]"
                  />
                  <h3 className={`${h3} mt-5 mb-1 text-[24px] leading-[1.15]`}>
                    {entry.title}
                  </h3>
                  <p className="mb-4 text-muted-foreground">{text}</p>
                  <Link
                    prefetch={false}
                    href={href}
                    aria-label={`${action}: ${entry.title}`}
                    className={landingButton({
                      variant: "outlined",
                      size: "small",
                      className: "mt-auto max-md:w-full",
                    })}
                  >
                    <PlayIcon />
                    {action}
                  </Link>
                </article>
              ))}
            </div>
          </section>
        </main>
        <footer className="border-t border-line-strong/50">
          <div
            className={`${wrap} grid gap-5 pt-9 pb-11 md:grid-cols-[auto_1fr_auto] md:items-center md:gap-12 md:py-10`}
          >
            <Brand />
            <p className="text-pretty text-muted-foreground">
              Wadsmith plays maps with the Woof engine and Freedoom&apos;s art
              and sound.
            </p>
            <nav aria-label="More" className="flex flex-wrap gap-x-7 gap-y-3.5">
              <Link prefetch={false} href="/maps" className={footLink}>
                All maps
              </Link>
              <a
                href="https://github.com/sadmann7/wadsmith"
                className={footLink}
              >
                Source on GitHub
              </a>
              <Link prefetch={false} href="/source" className={footLink}>
                Licenses
              </Link>
            </nav>
          </div>
        </footer>
      </div>
    </MapPlayerProvider>
  );
}

function Brand() {
  return (
    <Link
      prefetch={false}
      href="/"
      className="inline-flex items-center gap-2 justify-self-start text-[21px] font-bold text-foreground no-underline"
    >
      <LogoMark className="size-[30px]" />
      Wadsmith
    </Link>
  );
}

interface NavLinkProps {
  href: string;
  className?: string;
  children: React.ReactNode;
}

function NavLink({ href, className, children }: NavLinkProps) {
  return (
    <Link
      prefetch={false}
      href={href}
      className={cn(
        "text-foreground no-underline hover:underline hover:underline-offset-[5px]",
        className,
      )}
    >
      {children}
    </Link>
  );
}

function findMap(id: string) {
  return defined(featuredMaps.find((entry) => entry.id === id));
}
