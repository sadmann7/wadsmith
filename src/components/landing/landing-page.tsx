import { Archivo } from "next/font/google";
import Image from "next/image";
import Link from "next/link";

import { LogoMark } from "@/components/logo";
import { MapPlan } from "@/components/map-plan";
import { defined } from "@/lib/defined";
import { databaseName } from "@/lib/episodes/saved-map";
import { featuredMaps } from "@/lib/map/featured";

import { EditorStory } from "./editor-story";
import { HeroActions } from "./hero-actions";
import { HeroMap } from "./hero-map";
import { landingButton, textLink } from "./landing-button";
import { PlayIcon } from "./landing-icons";
import { MapPlayer } from "./map-player";

const display = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-display",
});

const heroMap = findMap("cinder-chapel");
const editorLink = `/editor?copy=${heroMap.id}`;

const moreMaps = [
  {
    entry: findMap("the-basics"),
    text: "Grab the blue key and get out.",
    view: "The blue key on a platform in front of a locked door",
  },
  {
    entry: findMap("slag-channel"),
    text: "Keep your feet out of the acid.",
    view: "Firing at an imp from the acid channel",
  },
  {
    entry: findMap("first-light"),
    text: "Hit the switch to open the exit.",
    view: "A zombie beside the switch in a brick room",
  },
];

// Hides the buttons before the first paint, only in a browser that has used
// the editor, until the page knows which ones to show.
const checkScript = `(async()=>{const root=document.documentElement;root.dataset.savedMap="checking";try{const list=await indexedDB.databases();if(!list.some((item)=>item.name===${JSON.stringify(databaseName)}))root.dataset.savedMap="none"}catch{}})()`;

const wrap = "mx-auto w-full max-w-[1360px] px-4 md:px-10";
const headingFont =
  "font-display font-[640] tracking-[-0.022em] text-balance [font-stretch:108%]";
const h2 = `${headingFont} text-[32px] leading-9 md:text-[44px] md:leading-[48px]`;
const section = `${wrap} pt-20 md:pt-32`;

export function LandingPage() {
  return (
    <div
      className={`landing ${display.variable} min-h-full bg-background text-[17px] leading-6 text-foreground`}
    >
      <header
        className={`${wrap} flex h-16 items-center justify-between md:h-20`}
      >
        <Brand />
        <nav aria-label="Site" className="flex gap-6 md:gap-8">
          <NavLink href="/maps">Maps</NavLink>
          <NavLink href="/source">Source</NavLink>
        </nav>
      </header>
      <main>
        <div
          className={`${wrap} pb-6 lg:grid lg:grid-cols-[minmax(0,480fr)_minmax(0,760fr)] lg:items-center lg:gap-10 lg:pb-12`}
        >
          <div className="pt-2 lg:pt-0 lg:pb-8">
            <h1
              className={`${headingFont} text-[40px] leading-[42px] md:text-[56px] md:leading-[56px] xl:text-[72px] xl:leading-[72px]`}
            >
              Draw a Doom map, then play it
            </h1>
            <p className="mt-4 text-[18px] leading-6 text-balance md:mt-6 md:text-[21px] md:leading-8">
              Wadsmith is a Doom map editor that runs in your browser.
              <span className="md:hidden"> Free, no account needed.</span>
            </p>
            <script dangerouslySetInnerHTML={{ __html: checkScript }} />
            <HeroActions />
          </div>
          <HeroMap
            map={heroMap.map}
            className="mx-auto mt-4 block aspect-[760/772] w-full max-w-80 md:max-w-[560px] lg:mt-0 lg:max-w-none"
          />
        </div>
        <section aria-label="Play" className={wrap}>
          <MapPlayer id={heroMap.id} title={heroMap.title} />
        </section>
        <section aria-labelledby="editor-title" className={section}>
          <div className="mb-6 flex items-end justify-between gap-6 md:mb-8">
            <div>
              <h2 id="editor-title" className={h2}>
                You were standing here
              </h2>
              <p className="mt-2 text-muted-foreground">
                {heroMap.title}, open in the editor.
              </p>
            </div>
            <Link
              prefetch={false}
              href={editorLink}
              className={landingButton({ className: "max-md:hidden" })}
            >
              Open this map in the editor
            </Link>
          </div>
          <EditorStory />
          <div className="mt-6 md:hidden">
            <Link
              prefetch={false}
              href={editorLink}
              className={landingButton({
                variant: "outlined",
                className: "w-full",
              })}
            >
              Open this map in the editor
            </Link>
            <p className="mt-2 text-center text-muted-foreground">
              Easiest with a keyboard and mouse.
            </p>
          </div>
        </section>
        <section aria-labelledby="more-title" className={section}>
          <div className="mb-6 flex items-end justify-between gap-6 md:mb-8">
            <h2 id="more-title" className={h2}>
              More maps to play
            </h2>
            <Link
              prefetch={false}
              href="/maps"
              className={`${textLink} max-md:hidden`}
            >
              All maps
            </Link>
          </div>
          <div className="grid gap-8 md:grid-cols-3 md:gap-6">
            {moreMaps.map(({ entry, text, view }) => (
              <article key={entry.id} className="min-w-0">
                <div className="picture relative aspect-video bg-void max-md:-mx-4">
                  <Image
                    unoptimized
                    src={`/landing/map-${entry.id}.webp`}
                    width={852}
                    height={400}
                    alt={view}
                    className="block size-full [image-rendering:pixelated]"
                  />
                  <MapPlan
                    map={entry.map}
                    label={`Plan of ${entry.title}`}
                    className="landing-plan absolute top-2 right-2 h-14 w-26 bg-background p-2 md:max-lg:h-9 md:max-lg:w-17 md:max-lg:p-1.5"
                  />
                </div>
                <div className="mt-4 flex items-center justify-between gap-2 md:max-xl:flex-col md:max-xl:items-start md:max-xl:gap-4 xl:gap-4">
                  <div>
                    <h3 className="mb-1 text-[21px] leading-6 font-semibold">
                      {entry.title}
                    </h3>
                    <p className="text-muted-foreground">{text}</p>
                  </div>
                  <Link
                    prefetch={false}
                    href={`/maps/${entry.id}/play`}
                    aria-label={`Play ${entry.title}`}
                    className={landingButton({
                      variant: "outlined",
                      size: "small",
                    })}
                  >
                    <PlayIcon />
                    Play
                  </Link>
                </div>
              </article>
            ))}
          </div>
          <Link
            prefetch={false}
            href="/maps"
            className={landingButton({
              variant: "outlined",
              className: "mt-8 w-full md:hidden",
            })}
          >
            All maps
          </Link>
        </section>
      </main>
      <footer className={`${wrap} mt-20 md:mt-32`}>
        <div className="grid gap-4 border-t border-line-strong py-8 lg:grid-cols-[auto_1fr_auto] lg:items-center lg:gap-12 lg:py-12">
          <Brand />
          <p className="text-muted-foreground">
            Maps play in the Woof engine with Freedoom&apos;s art and sound.
          </p>
          <nav aria-label="More" className="flex gap-6">
            <a href="https://github.com/sadmann7/wadsmith" className={textLink}>
              Source on GitHub
            </a>
            <Link prefetch={false} href="/source" className={textLink}>
              Licenses
            </Link>
          </nav>
        </div>
      </footer>
    </div>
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
  children: React.ReactNode;
}

function NavLink({ href, children }: NavLinkProps) {
  return (
    <Link
      prefetch={false}
      href={href}
      className="text-foreground no-underline hover:underline hover:underline-offset-[5px]"
    >
      {children}
    </Link>
  );
}

function findMap(id: string) {
  return defined(featuredMaps.find((entry) => entry.id === id));
}
