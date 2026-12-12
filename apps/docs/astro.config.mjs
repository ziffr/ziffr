// docs.ziffr.net (ticket #551): Starlight over the repository's own docs, which scripts/sync.mjs copies in before
// every build. One build per channel: the release (docs.ziffr.net) and main ("next"), told apart by DOCS_CHANNEL.
import { readFileSync } from "node:fs";
import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";
import starlightOpenAPI, { openAPISidebarGroups } from "starlight-openapi";
import starlightLinksValidator from "starlight-links-validator";
import { colours } from "../../packages/design-tokens/scripts/build.mjs";
import { appLook } from "./look.mjs";

const next = process.env.DOCS_CHANNEL === "next";
const site = process.env.DOCS_SITE ?? "https://docs.ziffr.net";
// Page views of the docs site, counted by our own Plausible (no cookie, no consent banner). Off unless the build sets
// DOCS_PLAUSIBLE_SRC (the script URL on our instance); the domain is the site's own host, so "next" is counted apart.
const plausibleSrc = process.env.DOCS_PLAUSIBLE_SRC;
const plausible = plausibleSrc
  ? [{ tag: "script", attrs: { defer: true, "data-domain": new URL(site).hostname, src: plausibleSrc } }]
  : [];

// The brand guide shows each wordmark on the ground it is drawn for, whichever way the reader's page is set, with its
// clear space around it. The grounds come from the design tokens, so no colour is typed here.
const tokens = JSON.parse(readFileSync(new URL("../../packages/design-tokens/tokens.json", import.meta.url), "utf8"));
const light = colours(tokens, "light");
const brandPictures = [
  'img[src*="ziffr-wordmark."], img[src*="ziffr-wordmark-dark."] { box-sizing: border-box; width: 18rem; height: auto; padding: 2rem; border-radius: 12px; border: 1px solid var(--sl-color-hairline); }',
  `img[src*="ziffr-wordmark."] { background: ${light.card.hex}; }`,
  `img[src*="ziffr-wordmark-dark."] { background: ${light.sidebar.hex}; }`,
  '.sl-markdown-content img[src*="ziffr-logo."] { width: 6rem; height: auto; }',
].join("\n");

export default defineConfig({
  site,
  // These pages moved; apps and mails already sent link the old addresses (chapter 19 is now Starter Kits, spec 0113).
  redirects: { "/user-guide/packs": "/user-guide/starter-kits/", "/self-hosting/slack": "/connect/slack/", "/self-hosting/telegram": "/connect/telegram/" },
  integrations: [
    starlight({
      title: next ? "Ziffr docs (next)" : "Ziffr docs",
      description: next ? "What is coming in Ziffr: the docs of the main branch." : "Docs for people who use, run and build on Ziffr.",
      // The app's mark, typefaces (served by this site, not by a font service) and colours (look.mjs).
      logo: { src: "../../packages/design-tokens/brand/ziffr-logo.svg", alt: "" },
      favicon: "/favicon.svg",
      customCss: ["@fontsource-variable/inter", "@fontsource-variable/geist-mono"],
      social: [{ icon: "github", label: "GitHub", href: "https://github.com/ziffr/ziffr" }],
      // The "next" view shows work that may change; it should not compete with the release docs in search engines.
      head: [{ tag: "style", content: brandPictures }, { tag: "style", content: appLook(tokens) }, ...(next ? [{ tag: "meta", attrs: { name: "robots", content: "noindex" } }] : []), ...plausible],
      plugins: [
        // Fails the build on a broken internal link or anchor, which is the CI check for the site.
        starlightLinksValidator({ errorOnRelativeLinks: false, errorOnLocalLinks: false }),
        // The API reference comes from the OpenAPI document the app builds (scripts/openapi.mjs), never written by hand.
        starlightOpenAPI([{ base: "api/reference", label: "API reference", schema: "./generated/openapi.json" }]),
      ],
      // Every folder the sync fills is a sidebar group, so no page can be left out of the sidebar.
      sidebar: [
        { label: "Getting started", items: [{ autogenerate: { directory: "getting-started" } }] },
        { label: "User guide", items: [{ autogenerate: { directory: "user-guide" } }] },
        { label: "Ways in and out", items: [{ autogenerate: { directory: "ways" } }] },
        { label: "Connect Slack, Teams, Telegram and WhatsApp", items: [{ autogenerate: { directory: "connect" } }] },
        { label: "Self-hosting", items: [{ autogenerate: { directory: "self-hosting" } }] },
        { label: "API", items: [{ label: "Guide", items: [{ autogenerate: { directory: "api" } }] }, ...openAPISidebarGroups] },
        { label: "SDK", items: [{ autogenerate: { directory: "sdk" } }] },
        { label: "MCP", items: [{ autogenerate: { directory: "mcp" } }] },
        { label: "Feeds", items: [{ autogenerate: { directory: "feeds" } }] },
        { label: "Webhooks and templates", items: [{ autogenerate: { directory: "webhooks" } }] },
        { label: "Starter Kits and Themes", items: [{ autogenerate: { directory: "packs-and-themes" } }] },
        { label: "Brand", items: [{ autogenerate: { directory: "brand" } }] },
        { label: "Contributing", items: [{ autogenerate: { directory: "contributing" } }] },
      ],
    }),
  ],
});
