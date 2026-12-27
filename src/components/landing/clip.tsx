"use client";

import { Pause, Play } from "lucide-react";
import Image from "next/image";
import * as React from "react";

interface ClipProps {
  name: string;
  alt: string;
  width: number;
  height: number;
  position?: string;
  className?: string;
}

export function Clip({
  name,
  alt,
  width,
  height,
  position,
  className,
}: ClipProps) {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const [isNear, setIsNear] = React.useState(false);
  const [isPlaying, setIsPlaying] = React.useState(false);
  const isPausedByHand = React.useRef(false);

  React.useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    // A clip hidden for the other theme or for reduced motion never comes
    // near, so it never loads.
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) {
          video.pause();
          return;
        }
        setIsNear(true);
        if (!video.src) video.src = `/landing/${name}.mp4`;
        if (!isPausedByHand.current) void video.play().catch(() => {});
      },
      { rootMargin: "200px" },
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, [name]);

  const toggle = () => {
    const video = videoRef.current;
    if (!video) return;
    isPausedByHand.current = !video.paused;
    if (video.paused) void video.play().catch(() => {});
    else video.pause();
  };

  return (
    <div
      className={`relative h-[280px] overflow-hidden bg-map-bg md:h-[440px] ${className ?? ""}`}
    >
      <Image
        unoptimized
        src={`/landing/${name}.webp`}
        width={width}
        height={height}
        alt={alt}
        className={`absolute inset-0 size-full object-cover ${position ?? ""}`}
      />
      <video
        ref={videoRef}
        muted
        loop
        playsInline
        preload="none"
        aria-hidden="true"
        className={`absolute inset-0 size-full object-cover motion-reduce:hidden ${position ?? ""}`}
        onPlaying={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
      />
      <div className="pointer-events-none absolute inset-0 ring-1 ring-line-strong/50 ring-inset" />
      {isNear ? (
        <button
          type="button"
          aria-label={isPlaying ? `Pause: ${alt}` : `Play: ${alt}`}
          className="picture absolute right-3 bottom-3 grid size-9 cursor-pointer place-items-center border-0 bg-page/80 p-0 text-foreground -outline-offset-4 transition-control hover:bg-page motion-reduce:hidden"
          onClick={toggle}
        >
          {isPlaying ? (
            <Pause size={16} aria-hidden="true" />
          ) : (
            <Play size={16} aria-hidden="true" />
          )}
        </button>
      ) : null}
    </div>
  );
}
