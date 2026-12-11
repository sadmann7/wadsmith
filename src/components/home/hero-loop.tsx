"use client";

import * as React from "react";

// Phones and reduced motion keep the poster, so the recording is never fetched.
const playsQuery =
  "(min-width: 640px) and (prefers-reduced-motion: no-preference)";

interface HeroLoopProps {
  src: string;
  poster: string;
  label: string;
}

export function HeroLoop({ src, poster, label }: HeroLoopProps) {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = React.useState(false);
  const [hasStarted, setHasStarted] = React.useState(false);

  React.useEffect(() => {
    const video = videoRef.current;
    if (!video || !matchMedia(playsQuery).matches) return;
    video.src = src;
    video.play().catch(() => {});
  }, [src]);

  return (
    <>
      <div className="ly-piece home-window" role="img" aria-label={label}>
        <div className="home-window__bar" aria-hidden="true">
          <span className="home-window__dots">
            <i />
            <i />
            <i />
          </span>
          <span className="home-window__address">wadsmith.com</span>
        </div>
        <video
          ref={videoRef}
          poster={poster}
          muted
          loop
          playsInline
          preload="none"
          aria-hidden="true"
          tabIndex={-1}
          onPlay={() => {
            setIsPlaying(true);
            setHasStarted(true);
          }}
          onPause={() => setIsPlaying(false)}
        />
      </div>
      <button
        type="button"
        className="loop-pause"
        hidden={!hasStarted}
        aria-label={isPlaying ? "Pause the recording" : "Play the recording"}
        onClick={() => {
          const video = videoRef.current;
          if (!video) return;
          if (video.paused) void video.play();
          else video.pause();
        }}
      >
        <svg viewBox="0 0 14 14" aria-hidden="true">
          {isPlaying ? (
            <path d="M3 2h3v10H3zM8 2h3v10H8z" />
          ) : (
            <path d="M3.5 2 12 7l-8.5 5z" />
          )}
        </svg>
      </button>
    </>
  );
}
