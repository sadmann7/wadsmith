import type { NextConfig } from "next";

import { engineVersion } from "./scripts/engine-version.mjs";

const nextConfig: NextConfig = {
  agentRules: false,
  devIndicators: false,
  reactCompiler: true,
  experimental: {
    turbopackRustReactCompiler: true,
  },
  env: {
    // Co-op players must run the same build, so rooms compare this.
    NEXT_PUBLIC_APP_VERSION:
      process.env.GITHUB_SHA ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "dev",
    NEXT_PUBLIC_ENGINE_VERSION: engineVersion("public/engine"),
  },
  headers() {
    return [
      {
        // Network games share memory between the page and the game worker,
        // which browsers only allow on a cross-origin isolated page.
        source: "/:path*",
        headers: [
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
        ],
      },
      {
        // A new deploy's worker must be seen on the next page load.
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
      {
        // The Freedoom version is in the file name, so its contents never change.
        source: "/engine/:file(freedoom-.+\\.wad\\.gz)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        // The page asks for the engine by its version, so a copy never changes.
        source: "/engine/:file(woof\\..+)",
        has: [{ type: "query", key: "v" }],
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
