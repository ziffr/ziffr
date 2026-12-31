import path from "node:path";
import type { NextConfig } from "next";

// Local settings stay at the repository root, shared by every app; package.json's scripts hand them to Node.

const nextConfig: NextConfig = {
  // `pnpm ci:local` builds into its own folder, so a running `pnpm dev` keeps its own.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // The Docker image (spec 0015, docker/Dockerfile) runs a server traced with only the files it needs. Elsewhere
  // `next start` runs from the checkout, which standalone output does not support.
  ...(process.env.NEXT_OUTPUT === "standalone" ? { output: "standalone" as const, outputFileTracingRoot: path.join(__dirname, "../..") } : {}),
  // The core, the SDK and the MCP Server (served at /mcp) ship as TypeScript source inside the monorepo.
  transpilePackages: ["@ziffr/core", "@ziffr/ee-analyses", "@ziffr/ee-ask-ziffr", "@ziffr/ee-goals", "@ziffr/ee-hierarchies", "@ziffr/ee-kit-unlock", "@ziffr/ee-own-powerpoint", "@ziffr/ee-peer-standing", "@ziffr/ee-promotion", "@ziffr/ee-release-lists", "@ziffr/design-tokens", "@ziffr/extensions", "@ziffr/mcp", "@ziffr/figures", "@ziffr/pack", "@ziffr/sdk", "@ziffr/showcase"],
  // No image optimizer: Ziffr does not use next/image, and /_next/image would run sharp on request (docs/security).
  images: { unoptimized: true },
  // The SSH library of SFTP destinations (spec 0132) has optional native parts that are not bundled.
  serverExternalPackages: ["ssh2"],
  // The user guide's chapters and the glossary are read from the checkout when a page is asked for; a traced build takes them along.
  outputFileTracingIncludes: { "/guide/**": ["../../docs/user-guide/*.md", "../../GLOSSARY.md"] },
  // No framing (clickjacking), no type sniffing, and no full URLs to other sites (View Link tokens are in paths).
  // The Changes page was called Activity (#524); bookmarks and old links keep working, filter included.
  async redirects() {
    return [
      { source: "/connectors/sources", destination: "/connectors/coming-in", permanent: true },
      // Spec 0095: what connects the Workspace to other systems moved under Connectors.
      { source: "/connectors/send", destination: "/connectors/coming-in/feeds", permanent: true },
      // Sending values moved into Feeds (?feed= is kept and opens that Feed); "What arrived" is gone.
      { source: "/connectors/coming-in/send", destination: "/connectors/coming-in/feeds", permanent: true },
      { source: "/connectors/coming-in/arrived", destination: "/connectors/coming-in", permanent: true },
      { source: "/settings/feeds", destination: "/connectors/coming-in/feeds", permanent: true },
      { source: "/settings/webhooks", destination: "/connectors/going-out/webhooks", permanent: true },
      { source: "/settings/release-lists", destination: "/connectors/going-out/release-lists", permanent: true },
      { source: "/activity", destination: "/changes", permanent: true },
      // Spec 0113: Packs are called Starter Kits; old bookmarks, mails and chat links keep working, sub-pages and query included.
      // Fixed targets only: nothing from the request picks the destination host.
      { source: "/settings/packs", destination: "/settings/starter-kits", permanent: true },
      { source: "/settings/packs/:path*", destination: "/settings/starter-kits/:path*", permanent: true },
      { source: "/metrics/new/from-pack", destination: "/metrics/new/from-starter-kit", permanent: true },
      // View Designs and the Playground moved from Analyze into the Library in Workspace settings (#1030).
      { source: "/analyze/designs", destination: "/settings/library", permanent: true },
      { source: "/analyze/playground", destination: "/developer-tools/design", permanent: true },
      { source: "/settings/library/playground", destination: "/developer-tools/design", permanent: true },
      { source: "/developer-tools/connect", destination: "/developer-tools", permanent: false },
      // The Developer area is the screen Kit offers now; the offer mails sent before still link to it.
      { source: "/developer", destination: "/kit-offers", permanent: true },
    ];
  },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    }, {
      // An opened View Link answers by the cookie of whoever asks: no cache keeps it or hands it on. No Vary here:
      // Next writes its own on every page, and what is never stored needs none.
      source: "/v/open/:path*",
      headers: [{ key: "Cache-Control", value: "private, no-store" }],
    }, {
      // The combined form (spec 0064): its address opens the form, so no cache keeps the page, no search engine lists it
      // and the address is told to no other site. "same-origin" and not "no-referrer", which would send forms with no origin.
      source: "/submit/all/:path*",
      headers: [{ key: "Cache-Control", value: "private, no-store" }, { key: "Referrer-Policy", value: "same-origin" }, { key: "X-Robots-Tag", value: "noindex, nofollow" }],
    }, {
      // An Action link's page (spec 0085): `/act#<code>`, the code after the `#` that a browser never sends, so no address,
      // Referer or log of ours holds it. No cache keeps the page, no search engine lists it and no other site is told its
      // address. "same-origin", as above: "no-referrer" can make a browser send a post with Origin null; the page's links out carry no Referer themselves.
      source: "/act",
      headers: [{ key: "Cache-Control", value: "private, no-store" }, { key: "Referrer-Policy", value: "same-origin" }, { key: "X-Robots-Tag", value: "noindex, nofollow" }],
    }, {
      // The service worker (#143): always asked of the server, so a fixed worker reaches everyone at once.
      source: "/sw.js",
      headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
    }];
  },
  // preloadEntriesOnStart off: Next would otherwise load every route's code at start, about 220 MB of heap of the
  // 330 MB Node gives itself in a 640 MiB container, and a few pages at once then ran out of memory. A route now loads on
  // its first request (next.config.test.ts).
  // serverActions: master logos and backgrounds travel as data URLs in server actions (prototype; Storage later).
  experimental: { preloadEntriesOnStart: false, serverActions: { bodySizeLimit: "4mb" } },
  webpack(config, { isServer, webpack }) {
    // @ziffr/pack is written to be published as plain ES modules, so its imports name ".js" files; here its TypeScript
    // source is bundled, and "./pack.js" means "./pack.ts".
    // Only for its own modules: no dependency gets a ".ts" file in place of the ".js" it asked for.
    config.module.rules.push({ include: /packages[\\/]pack[\\/]src[\\/]/, resolve: { extensionAlias: { ".js": [".ts", ".js"] } } });
    // The MCP Server imports its own modules the way its published build needs (".js"), which webpack maps to the source.
    config.module.rules.push({ include: /packages[\\/]mcp[\\/]src[\\/]/, resolve: { extensionAlias: { ".js": [".ts", ".js"] } } });
    // The API client the same, which the MCP Server imports.
    config.module.rules.push({ include: /packages[\\/]sdk[\\/]src[\\/]/, resolve: { extensionAlias: { ".js": [".ts", ".js"] } } });
    // The Showcase kit too: the Showcase read routes reach it through the core, and it names its own modules with ".js".
    config.module.rules.push({ include: /packages[\\/]showcase[\\/]src[\\/]/, resolve: { extensionAlias: { ".js": [".ts", ".js"] } } });
    if (!isServer) {
      // pptxgenjs imports "node:fs" etc. for its Node build; its package.json `browser` field
      // maps them to false, but webpack rejects the node: scheme before reading that field.
      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(/^node:/, (resource: { request: string }) => {
          resource.request = resource.request.replace(/^node:/, "");
        }),
      );
      config.resolve.fallback = { ...config.resolve.fallback, fs: false, https: false, os: false, path: false };
      // The service-role database access must never reach a browser, however it is imported (docs/security).
      config.plugins.push({
        apply(compiler: { hooks: { compilation: { tap: (n: string, f: (c: { hooks: { finishModules: { tap: (n: string, f: (mods: Iterable<{ resource?: string }>) => void) => void } }; errors: Error[] }) => void) => void } } }) {
          compiler.hooks.compilation.tap("NoCoreDbInBrowser", (compilation) => {
            compilation.hooks.finishModules.tap("NoCoreDbInBrowser", (mods) => {
              for (const m of mods) if (m.resource && /packages[\\/]core[\\/]src[\\/]db\.ts$/.test(m.resource)) compilation.errors.push(new Error(`The core's database access was bundled for the browser via ${m.resource}.`));
            });
          });
        },
      });
    }
    return config;
  },
};

export default nextConfig;
