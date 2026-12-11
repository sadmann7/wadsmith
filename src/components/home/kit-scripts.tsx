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
  return null;
}
