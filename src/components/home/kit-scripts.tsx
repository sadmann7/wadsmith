"use client";

import * as React from "react";

const scripts = [
  "/assets/system.js",
  "/assets/motion/motion.js",
  "/assets/layout/layout.js",
];

// The kit's scripts rewrite classes and styles on the page's markup, so they
// load only after React has hydrated it.
export function KitScripts() {
  React.useEffect(() => {
    for (const src of scripts) {
      if (document.querySelector(`script[src="${src}"]`)) continue;
      const script = document.createElement("script");
      script.type = "module";
      script.src = src;
      document.body.append(script);
    }
  }, []);

  React.useEffect(() => {
    const nav = document.querySelector(".nav");
    if (!nav) return;
    const rest = document.querySelectorAll<HTMLElement>("main, footer");
    // The kit's phone menu covers the page without taking it out of the tab order.
    const observer = new MutationObserver(() => {
      const isOpen = nav.classList.contains("is-open");
      for (const element of rest) element.inert = isOpen;
    });
    observer.observe(nav, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  return null;
}
