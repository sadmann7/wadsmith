/* oxlint-disable nextjs/no-html-link-for-pages -- The kit's styles and scripts load with this document, so links in and out are full page loads. */
import Image from "next/image";

import editorSplit from "@/assets/home/editor-split.png";
import featBuild from "@/assets/home/feat-build.png";
import featDoors from "@/assets/home/feat-doors.png";
import featThings from "@/assets/home/feat-things.png";
import featTrail from "@/assets/home/feat-trail.png";
import heroPoster from "@/assets/home/hero-poster.jpg";
import play1 from "@/assets/home/play-1.jpg";
import play2 from "@/assets/home/play-2.jpg";
import play3 from "@/assets/home/play-3.jpg";
import playPoster from "@/assets/home/play-poster.jpg";
import { LogoMark } from "@/components/logo";
import { MapPlan } from "@/components/map-plan";
import { formatPar } from "@/lib/episodes/episode-data";
import { homePath } from "@/lib/episodes/routes";
import { type FeaturedMap, featuredMaps } from "@/lib/map/featured";
import { freedoomFlats, freedoomWalls } from "@/lib/map/freedoom-textures";

import { fontHomeMono, fontHomeSans } from "./fonts";
import { HeroLoop } from "./hero-loop";
import { KitScripts } from "./kit-scripts";

const repository = "https://github.com/sadmann7/wadsmith";
const editorGuide = `${repository}/blob/main/docs/editor.md`;
const agentsGuide = `${repository}/blob/main/docs/agents.md`;

// The kit reads these from <html> before the first paint. The root layout is
// shared with the editor, so the home page sets them itself.
const kitSetup = `(function(){var r=document.documentElement,d=r.dataset;d.type="software";d.radius="sharp";d.ground="sand";d.buttons="solid";d.motion="";r.classList.add("m-enter","mo-js");setTimeout(function(){r.classList.add("m-enter-done")},700);setTimeout(function(){r.classList.add("mo-safe")},2500)})()`;

const fontTokens = `:root{--font-home-sans:${fontHomeSans.style.fontFamily};--font-home-mono:${fontHomeMono.style.fontFamily}}`;

const stylesheets = [
  "/assets/system.css",
  "/assets/ui/cards.css",
  "/assets/motion/motion.css",
  "/assets/layout/layout.css",
  "/home/home.css",
];

const sections = [
  { href: "#editor", label: "Editor" },
  { href: "#play", label: "Play" },
  { href: "#tools", label: "Tools" },
  { href: "#questions", label: "Questions" },
  { href: "#maps", label: "Maps" },
];

const tools = [
  {
    title: "Place monsters and pickups",
    body: "Pick enemies, weapons, keys and decor from the thing library and click inside a room.",
    image: featThings,
    alt: "The thing library open on Enemies beside the map, with an imp selected",
  },
  {
    title: "See where a playtest went",
    body: "Back in the editor, the map shows where you walked, took damage and died, with your time, deaths and pickups.",
    image: featTrail,
    alt: "A playtest trail drawn over the map, with the run's time, deaths, damage and pickups in the side panel",
  },
  {
    title: "Wire switches to doors",
    body: "Click a wall to add a switch, then drag from it to the door, lift or bridge it moves.",
    image: featDoors,
    alt: "A switch wall selected in the control room, with a dashed line running to the bridge it raises",
  },
  {
    title: "Build a WAD for other engines",
    body: "Download a WAD for Vanilla, Boom, MBF or MBF21. The map check warns where the original game's limits would break.",
    image: featBuild,
    alt: "The Build WAD dialog with ten passed map checks and a Download WAD button",
  },
];

const figures = [
  { value: "60", label: "frames a second in the game" },
  { value: "4", label: "players in one co-op game" },
  { value: "32", label: "maps in one episode" },
  {
    value: String(freedoomWalls.length + freedoomFlats.length),
    label: "Freedoom textures to paint walls and floors",
  },
];

const stills = [
  {
    image: play1,
    alt: "The game in First Light's hall, firing at two zombiemen",
  },
  { image: play2, alt: "The game in Furnace Ring, firing across the lava" },
  {
    image: play3,
    alt: "The game on Slag Channel's north walk, facing an imp beside the acid",
  },
];

const questions = [
  {
    question: "Do I need to own Doom?",
    answer:
      "No. Wadsmith comes with Freedoom, a free set of textures, monsters and sounds. Your own doom.wad or doom2.wad works too, and stays in your browser.",
  },
  {
    question: "Where are my maps saved?",
    answer:
      "In this browser, as you edit. Back up an episode to a file, or share a map to keep a copy online and open it on another device.",
  },
  {
    question: "Does Wadsmith work on a phone?",
    answer:
      "You can look around on a phone, but building and playing maps need a keyboard and mouse.",
  },
  {
    question: "Can friends play without the editor?",
    answer:
      "Yes. A co-op invite link lets up to four players join without the map, and Publish puts a frozen copy behind a link that opens the game with no editor.",
  },
  {
    question: "Can an agent build a map?",
    answer:
      "Yes. The wadsmith MCP server gives an agent the editor's actions as tools, and it can edit a shared map live while you watch.",
  },
];

export function HomePage() {
  const [leadMap, ...otherMaps] = featuredMaps;
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: kitSetup }} />
      <style dangerouslySetInnerHTML={{ __html: fontTokens }} />
      {stylesheets.map((href) => (
        <link key={href} rel="stylesheet" href={href} precedence="kit" />
      ))}
      <header className="nav nav--centre">
        <div className="wrap nav__bar">
          <a className="skip-link" href="#top">
            Skip to content
          </a>
          <Logo />
          <nav className="nav__links" aria-label="Main">
            {sections.map((section) => (
              <div key={section.href} className="nav__item">
                <a className="nav__link" href={section.href}>
                  {section.label}
                </a>
              </div>
            ))}
          </nav>
          <div className="nav__actions">
            <a className="nav__link" href="/source">
              Source
            </a>
            <a className="btn btn--primary" href={homePath}>
              Open the editor
            </a>
          </div>
          <button
            className="nav__toggle"
            type="button"
            aria-expanded="false"
            aria-label="Menu"
          >
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path
                d="M2 5h14M2 13h14"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      </header>
      <main id="top">
        <section
          className="hero hero--centred"
          data-enter=""
          aria-labelledby="hero-h"
        >
          <div className="wrap">
            <div className="hero-text">
              <div className="hero__c">
                <h1 id="hero-h">Doom map editor in your browser</h1>
                <p className="hero__lead">
                  Draw rooms from above, then press Play to fight through them
                  in a real Doom engine at 60 frames a second.
                </p>
                <div className="btn-row">
                  <a className="btn btn--primary" href={homePath}>
                    Open the editor
                    <Arrow />
                  </a>
                  <a className="btn btn--secondary" href="/maps">
                    Play a featured map
                  </a>
                </div>
              </div>
              <div className="hero__window">
                <HeroLoop
                  src="/home/hero-loop.mp4"
                  poster={heroPoster.src}
                  label="The Wadsmith editor: a room is drawn on the map, Play is pressed and the game starts in that room"
                />
              </div>
            </div>
          </div>
        </section>

        <section className="section" id="editor" aria-labelledby="editor-h">
          <div className="wrap group">
            <div className="grid--top home-head grid">
              <h2 id="editor-h" className="span-5">
                Draw the map from above
              </h2>
              <div className="span-6 stack-4 start-7">
                <p className="t-lead">
                  Click corners to make a room. A room drawn against another
                  connects to it, and the 3D view beside the map shows its
                  floor, ceiling, light and textures as you change them.
                </p>
                <a className="link" href={editorGuide}>
                  Read the editor guide
                </a>
              </div>
            </div>
            <div className="home-shot fill">
              <Image
                src={editorSplit}
                alt="The editor in Split view: the Slag Channel map on the left, its 3D view on the right and the selected room's heights, textures and light in the side panel"
                sizes="(min-width: 1024px) 100vw, 200vw"
              />
            </div>
          </div>
        </section>

        <section
          className="section ground-inverse"
          id="play"
          aria-labelledby="play-h"
          data-moment="iris-opens"
          data-moment-opts='{"from": "base"}'
        >
          <div className="wrap grid">
            <div className="span-5 stack-4 home-split-text">
              <h2 id="play-h">Play it in a real Doom engine</h2>
              <p className="t-lead">
                Play builds a WAD and starts it in Woof, a Doom engine compiled
                to WebAssembly, with sound and music. Freedoom&apos;s monsters
                and weapons come with it, and your own doom2.wad works too.
              </p>
              <a className="link" href="/maps">
                Play a featured map
              </a>
            </div>
            <div className="span-6 home-film start-7">
              <video
                controls
                playsInline
                preload="metadata"
                poster={playPoster.src}
                aria-label="A playtest of First Light, a map made in Wadsmith"
              >
                <source src="/home/play-loop.mp4" type="video/mp4" />
              </video>
            </div>
          </div>
        </section>

        <section className="section g2" id="tools" aria-labelledby="tools-h">
          <div className="wrap">
            <div className="group">
              <div className="section-head">
                <h2 id="tools-h">
                  Editor tools for every part of a level.{" "}
                  <span className="muted">Each takes a few clicks.</span>
                </h2>
              </div>
              <div className="grid">
                {tools.slice(0, 2).map((tool) => (
                  <ToolCard key={tool.title} {...tool} />
                ))}
              </div>
            </div>
            <div className="grid">
              {tools.slice(2).map((tool) => (
                <ToolCard key={tool.title} {...tool} />
              ))}
            </div>
          </div>
        </section>

        <section className="section" id="numbers" aria-labelledby="numbers-h">
          <div className="wrap group">
            <div className="grid--top home-head grid">
              <div className="span-6">
                <h2 id="numbers-h" className="home-statement">
                  The editor, the engine and the game data load in one tab.{" "}
                  <span className="muted">
                    Nothing to install, and no account.
                  </span>
                </h2>
              </div>
              <div
                className="span-6 stats home-stats start-7"
                data-moment="counter-rolls"
              >
                {figures.map((figure) => (
                  <div key={figure.label} className="stat">
                    <p className="t-small muted">{figure.label}</p>
                    <p className="t-stat">{figure.value}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="home-stills fill grid">
              {stills.map((still) => (
                <div key={still.alt} className="frame frame--photo span-4">
                  <Image
                    className="frame__img"
                    src={still.image}
                    alt={still.alt}
                    sizes="(min-width: 1024px) 60vw, 180vw"
                  />
                </div>
              ))}
            </div>
          </div>
        </section>

        <section
          className="section"
          id="questions"
          aria-labelledby="questions-h"
        >
          <div className="wrap grid--top grid">
            <div className="span-5 stack-4 home-split-text">
              <h2 id="questions-h">Questions</h2>
              <p className="t-lead">
                The source page lists the engine, the game data and every
                license.
              </p>
              <a className="link" href="/source">
                See the source and licenses
              </a>
            </div>
            <div className="span-6 faq start-7">
              {questions.map((item) => (
                <div key={item.question} className="faq__item">
                  <h3>{item.question}</h3>
                  <p>{item.answer}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
        <section className="section" id="maps" aria-labelledby="maps-h">
          <div className="wrap group">
            <div className="section-head">
              <h2 id="maps-h">
                {featuredMaps.length} maps to play or take apart
              </h2>
              <p>
                Each one was made in Wadsmith. Play it, bring friends for co-op
                or deathmatch, or open a copy to see how it&apos;s built.
              </p>
            </div>
            <div className="home-maps fill grid">
              <MapCard entry={leadMap} lead />
              {otherMaps.map((entry) => (
                <MapCard key={entry.id} entry={entry} />
              ))}
            </div>
          </div>
        </section>
      </main>
      <footer
        className="footer closing footer--dark ground-inverse"
        id="contact"
        aria-labelledby="close-h"
      >
        <div className="wrap">
          <div className="closing__cta close--type">
            <div className="section-head">
              <h2 id="close-h">Draw your first room</h2>
              <p>Your first episode has a starter map you can play at once.</p>
            </div>
            <a className="btn btn--primary btn--xl btn--wide" href={homePath}>
              Open the editor
              <Arrow />
            </a>
          </div>
          <div className="closing__links">
            <div className="grid">
              <div className="span-4 stack-4">
                <a className="footer__mark" href="#top">
                  <LogoMark />
                  Wadsmith
                </a>
                <p className="footer__lede">
                  A Doom map editor for the browser.
                </p>
              </div>
              <div className="span-2 footer__col">
                <h3>Wadsmith</h3>
                <ul>
                  <li>
                    <a href={homePath}>Your episodes</a>
                  </li>
                  <li>
                    <a href="/maps">Featured maps</a>
                  </li>
                </ul>
              </div>
              <div className="span-2 footer__col home-footer-page">
                <h3>This page</h3>
                <ul>
                  {sections.slice(0, 3).map((section) => (
                    <li key={section.href}>
                      <a href={section.href}>{section.label}</a>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="span-2 footer__col">
                <h3>Guides</h3>
                <ul>
                  <li>
                    <a href={editorGuide}>Using the editor</a>
                  </li>
                  <li>
                    <a href={agentsGuide}>Building with agents</a>
                  </li>
                </ul>
              </div>
              <div className="span-2 footer__col">
                <h3>Source</h3>
                <ul>
                  <li>
                    <a href="/source">Source and licenses</a>
                  </li>
                  <li>
                    <a href={repository}>GitHub</a>
                  </li>
                </ul>
              </div>
            </div>
            <div className="footer__legal">
              <span>
                The code is MIT licensed, and the editor served here is under
                the GPL. It runs Woof with Freedoom&apos;s game data.
              </span>
            </div>
          </div>
        </div>
      </footer>
      <KitScripts />
    </>
  );
}

function Arrow() {
  return (
    <svg className="m-arrow" viewBox="0 0 12 12" aria-hidden="true">
      <path className="m-arrow__stem" d="M1 6h8" />
      <path className="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5" />
    </svg>
  );
}

function Logo() {
  return (
    <a className="nav__logo" href="#top">
      <LogoMark />
      Wadsmith
    </a>
  );
}

function ToolCard({ title, body, image, alt }: (typeof tools)[number]) {
  return (
    <article className="card card--row span-6">
      <h3>{title}</h3>
      <p>{body}</p>
      <div className="panel panel--flush">
        <Image
          className="frame__img"
          src={image}
          alt={alt}
          sizes="(min-width: 1024px) 75vw, 100vw"
        />
      </div>
    </article>
  );
}

interface MapCardProps {
  entry: FeaturedMap;
  lead?: boolean;
}

function MapCard({ entry, lead = false }: MapCardProps) {
  return (
    <a
      className={
        lead
          ? "card card--row home-map span-6"
          : "card card--row home-map span-3"
      }
      href={`/maps/${entry.id}`}
    >
      <div className="panel panel--flush panel--top">
        <MapPlan map={entry.map} className="home-map__plan" />
      </div>
      <h3>{entry.title}</h3>
      <p className="t-label muted home-map__meta">
        {mapMeta(entry).map((part) => (
          <span key={part}>{part}</span>
        ))}
      </p>
    </a>
  );
}

function mapMeta(entry: FeaturedMap) {
  const mode =
    entry.mode === "single"
      ? "Solo"
      : entry.mode === "coop"
        ? "Co-op"
        : "Deathmatch";
  return entry.par === null
    ? [entry.slot, mode]
    : [entry.slot, mode, `Par ${formatPar(entry.par)}`];
}
