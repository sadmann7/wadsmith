"use client";

import { usePreference } from "@ui-sdk/react/preferences";
import * as React from "react";

import { useMediaQuery } from "@/hooks/use-media-query";
import { colorScheme } from "@/lib/theme";

import { landingButton } from "./landing-button";
import { PauseIcon, PlayIcon } from "./landing-icons";

const steps = [
  "See the whole map",
  "Drag a wall to make room",
  "Play your change",
  "See where you died",
  "Let a friend help",
];

// Seconds at which each step starts in each recording.
const recordings = {
  "editor-dark": [0, 2.8, 6.6, 27.25, 32.2],
  "editor-light": [0, 2.8, 6.6, 28.65, 33.6],
  "editor-phone-dark": [0, 2.8, 6.6, 19.95, 24.9],
  "editor-phone-light": [0, 2.8, 6.6, 25.05, 30],
};

export function EditorStory() {
  const { resolved } = usePreference(colorScheme);
  const isPhone = useMediaQuery("(width < 768px)");
  const isStill = useMediaQuery("(prefers-reduced-motion: reduce)");
  const frameRef = React.useRef<HTMLDivElement>(null);
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const [isInView, setIsInView] = React.useState(false);
  const [choice, setChoice] = React.useState<"play" | "pause" | null>(null);
  const [isLoaded, setIsLoaded] = React.useState(false);
  const [isShown, setIsShown] = React.useState(false);
  const [step, setStep] = React.useState(0);
  const theme = resolved === "dark" ? "dark" : "light";
  const recording = isPhone
    ? (`editor-phone-${theme}` as const)
    : (`editor-${theme}` as const);
  const starts = recordings[recording];
  const isOn = choice ? choice === "play" : !isStill;
  const isPlaying = isOn && isInView;
  if (isPlaying && !isLoaded) setIsLoaded(true);

  React.useEffect(() => {
    if (!frameRef.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => setIsInView(entry.isIntersecting),
      { threshold: 0.4 },
    );
    observer.observe(frameRef.current);
    return () => observer.disconnect();
  }, []);

  React.useEffect(() => {
    if (isPlaying) void videoRef.current?.play().catch(() => {});
    else videoRef.current?.pause();
  }, [isPlaying]);

  const jumpTo = (index: number) => {
    setStep(index);
    setIsLoaded(true);
    if (videoRef.current) videoRef.current.currentTime = starts[index];
  };

  return (
    <>
      <div
        ref={frameRef}
        className="relative h-[496px] overflow-hidden bg-map-bg ring-1 ring-line-strong max-md:-mx-4 md:mx-px md:aspect-[8/5] md:h-auto"
      >
        <Poster scheme="light" className="dark:hidden" />
        <Poster scheme="dark" className="hidden dark:block" />
        <video
          ref={videoRef}
          src={isLoaded ? `/landing/${recording}.mp4` : undefined}
          muted
          loop
          playsInline
          aria-hidden="true"
          className={`absolute inset-0 size-full object-cover object-top ${isShown ? "" : "invisible"}`}
          onLoadedMetadata={(event) => {
            event.currentTarget.currentTime = starts[step];
            if (isPlaying) void event.currentTarget.play().catch(() => {});
          }}
          onLoadedData={() => setIsShown(true)}
          onEmptied={() => setIsShown(false)}
          onTimeUpdate={(event) => {
            const { currentTime, readyState } = event.currentTarget;
            if (readyState === 0) return;
            setStep(
              starts.findLastIndex((start) => start <= currentTime + 0.05),
            );
          }}
        />
      </div>
      <div className="relative mt-4 flex gap-6 lg:mt-6">
        <ol
          aria-label="Parts of the recording"
          className="grid flex-1 list-none p-0 lg:grid-cols-5 lg:gap-6"
        >
          {steps.map((title, index) => (
            <li key={title} className="flex">
              <button
                type="button"
                aria-current={index === step || undefined}
                className="flex-1 cursor-pointer rounded-none border-0 border-l-2 border-line-strong bg-transparent py-2 pl-4 text-left text-muted-foreground hover:text-foreground aria-[current]:border-foreground aria-[current]:font-semibold aria-[current]:text-foreground max-lg:-outline-offset-2 lg:border-t-2 lg:border-l-0 lg:pt-3.5 lg:pb-0 lg:pl-0 lg:outline-offset-4"
                onClick={() => jumpTo(index)}
              >
                {title}
              </button>
            </li>
          ))}
        </ol>
        <button
          type="button"
          aria-label={isOn ? "Pause the recording" : "Play the recording"}
          className={landingButton({
            variant: "outlined",
            size: "small",
            className:
              "size-10 px-0 max-lg:absolute max-lg:top-0 max-lg:right-0",
          })}
          onClick={() => setChoice(isOn ? "pause" : "play")}
        >
          {isOn ? <PauseIcon /> : <PlayIcon />}
        </button>
      </div>
    </>
  );
}

interface PosterProps {
  scheme: "light" | "dark";
  className: string;
}

function Poster({ scheme, className }: PosterProps) {
  return (
    <picture className={className}>
      <source
        media="(width < 768px)"
        srcSet={`/landing/editor-phone-${scheme}.webp`}
      />
      <img
        loading="lazy"
        src={`/landing/editor-${scheme}.webp`}
        width={1600}
        height={1000}
        alt="Cinder Chapel open in the editor"
        className="absolute inset-0 size-full object-cover object-top"
      />
    </picture>
  );
}
