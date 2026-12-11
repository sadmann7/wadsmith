import type { Metadata } from "next";

import { ArrowUpRight, Download } from "lucide-react";
import { Figtree, Martian_Mono, Sora } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import * as React from "react";

import { LogoMark } from "@/components/logo";

import { Demo, HomeEntry, MapSection } from "./home";
import "./home.css";

const display = Sora({ subsets: ["latin"], variable: "--home-display" });
const text = Figtree({ subsets: ["latin"], variable: "--home-text" });
const mono = Martian_Mono({ subsets: ["latin"], variable: "--home-mono" });

export const metadata: Metadata = {
  title: "Doom map editor",
  other: { "page-type": "software", "site-kind": "gaming" },
};

export default function Page() {
  const landing = (
    <div
      className={`home ${display.variable} ${text.variable} ${mono.variable}`}
    >
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="wrap">
        <Link className="wordmark" href="/">
          <LogoMark />
          Wadsmith
        </Link>
        <nav aria-label="Site">
          <Link prefetch={false} href="/maps">
            Featured maps
          </Link>
          <Link prefetch={false} href="/source">
            Source
          </Link>
          <OpenEditor />
        </nav>
      </header>
      <main id="main">
        <section className="hero hero--film" data-enter="">
          <div className="wrap">
            <div className="cinema hero-text hero__media">
              <Image
                className="plan"
                src="/home/plan.webp"
                alt="Ember Keep in the overhead map editor"
                width={636}
                height={276}
                unoptimized
                preload
              />
              <Image
                className="game"
                src="/home/game.webp"
                alt="The same bridge in Doom, lined with flaming torches"
                width={930}
                height={672}
                unoptimized
                preload
              />
              <div className="pitch hero__over">
                <h1>
                  Draw a map.
                  <br />
                  <span>Play Doom.</span>
                </h1>
                <p>
                  Wadsmith is a Doom map editor for your browser. Draw rooms,
                  place enemies and hit Play to walk through your level in 3D.
                </p>
                <OpenEditor />
              </div>
              <Demo />
            </div>
          </div>
        </section>
        <MapSection>
          <div className="wrap">
            <div className="intro">
              <h2 className="mo-gt__type" data-image="/home/game.webp">
                Ember Keep
              </h2>
              <div>
                <p>
                  Move the imp off the bridge or widen the lava pit. Import this
                  map into Wadsmith and try your changes in the Doom engine.
                </p>
                <a
                  className="btn download"
                  href="/home/ember-keep.json"
                  download
                >
                  Download map <Download size={17} aria-hidden />
                </a>
              </div>
            </div>
            <Image
              src="/home/editor.webp"
              alt="Wadsmith’s split view with an imp selected on the map and highlighted on the bridge in 3D"
              width={1280}
              height={720}
              unoptimized
            />
            <footer className="credits">
              <p>
                Game art by Freedoom ·{" "}
                <Link prefetch={false} href="/source">
                  Source and licenses
                </Link>
              </p>
              <span>
                <a download href="/home/font-licenses.txt">
                  Sora, Figtree and Martian Mono
                </a>{" "}
                ·{" "}
                <a download href="/home/taste-license.txt">
                  Taste
                </a>
              </span>
            </footer>
          </div>
        </MapSection>
      </main>
    </div>
  );
  return (
    <React.Suspense fallback={landing}>
      <HomeEntry>{landing}</HomeEntry>
    </React.Suspense>
  );
}

function OpenEditor() {
  return (
    // oxlint-disable-next-line next/no-html-link-for-pages -- The editor needs its own history entry and a fresh mount.
    <a className="btn" href="?editor">
      Open editor <ArrowUpRight aria-hidden size={19} />
    </a>
  );
}
