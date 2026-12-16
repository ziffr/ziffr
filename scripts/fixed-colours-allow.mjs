// The files in apps/web/src that may keep a fixed colour, read by scripts/fixed-colours.mjs (spec 0121, ticket #3227). Every
// screen takes its colours from the variables of the App Look or the Theme (bg-card, text-foreground, bg-primary, chart-1 and so
// on); a fixed colour is allowed only here, with the reason written beside it. A new entry needs a reason a reviewer can check.
// An entry whose file no longer holds a fixed colour fails the check, so this list cannot go stale.

export const ALLOWED = [
  // The four Appearance swatches (Light, Dark, System, High contrast) are drawn in fixed colours on purpose: each must show
  // its own look whatever look the page is drawn in.
  { path: "apps/web/src/app/settings/appearance/form.tsx", why: "the Appearance swatches show each look in its own fixed colours" },

  // The Ziffr wordmark is artwork. Its stroke and edge colours are fixed so the logo reads the same in every look.
  { path: "apps/web/src/components/wordmark.tsx", why: "the Ziffr wordmark is artwork and keeps its own colours" },

  // The installed app's manifest and the browser's bar around the page need plain hex values (not every browser reads oklch
  // in a manifest). installable.test.ts keeps them equal to @ziffr/design-tokens.
  { path: "apps/web/src/lib/app-colours.ts", why: "the manifest and browser bar need hex; kept equal to @ziffr/design-tokens by a test" },

  // The #000 here is an opaque black used as an alpha mask for the edge fade of a tab row. Only its transparency is used.
  { path: "apps/web/src/app/metrics/[slug]/metric-tabs.tsx", why: "#000 is an alpha mask for the fade at the tab row edge, not a colour shown" },

  // Text on an avatar or sender colour: the colour belongs to the person or sender, and white text reads on each of them.
  { path: "apps/web/src/app/connectors/sources/simulator.tsx", why: "white text on a sender's own avatar colour" },
  { path: "apps/web/src/app/settings/profile/form.tsx", why: "white initials on a person's own avatar colour" },

  // A Pack's logo is drawn on white as its maker made it, so its own colours read in every look.
  { path: "apps/web/src/app/settings/starter-kits/pack-logo.tsx", why: "a Pack logo keeps the white ground its maker drew it on" },

  // An email preview is drawn in an iframe on white, as a mail client shows it, and the mail draws its own colours.
  { path: "apps/web/src/app/themes/email-preview.tsx", why: "an email is drawn on white in its own colours, as a mail client shows it" },
];
