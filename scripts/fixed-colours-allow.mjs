// The files in apps/web/src that may keep a fixed colour, read by scripts/fixed-colours.mjs (spec 0121, ticket #3227). Every
// screen takes its colours from the variables of the App Look or the Theme (bg-card, text-foreground, bg-primary, chart-1 and so
// on); a fixed colour is allowed only here, with the reason written beside it. A new entry needs a reason a reviewer can check.
// An entry whose file no longer holds a fixed colour fails the check, so this list cannot go stale.

export const ALLOWED = [
  // The Goals heatmap writes a Step on a cell filled in the tone of that Step; the owner-approved look pairs white ink with the green and red fills and dark ink
  // with the amber one, a pair that must stay readable in every look.
  { path: "apps/web/src/views/goals-heatmap.tsx", why: "ink on a Step cell is paired with its tone fill for contrast in every look" },

  // The four Appearance swatches (Light, Dark, System, High contrast) are drawn in fixed colours on purpose: each must show
  // its own look whatever look the page is drawn in.
  { path: "apps/web/src/app/settings/appearance/form.tsx", why: "the Appearance swatches show each look in its own fixed colours" },

  // The Slack mark on the Add to Slack button is Slack's own four-colour logo; its brand rules fix its colours, in every look.
  { path: "apps/web/src/app/connectors/slack-panel.tsx", why: "the Slack logo keeps Slack's own four brand colours" },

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

  // Packages. A package holds the colours as data: the values of a look, a person's own colour, an email's frame. None of them
  // draws a screen of the app; each is read by the app, the mail or a file, and the reason is beside it.
  { path: "apps/web/src/lib/app-content-draft.ts", why: "moves a colour toward white or black to make text read: the two ends are pure white and black, not styling" },
  { path: "apps/web/src/lib/app-look-draft.ts", why: "snaps a colour to pure white or black when the editor needs text to read: the two ends, not styling" },
  { path: "apps/web/src/lib/app-look-palettes.test-data.ts", why: "a corpus of palette colours the contrast tests run against: colour values are its data" },
  { path: "packages/core/src/app-look.ts", why: "the App Look's own defaults and the notations it reads and refuses: colour values are its data" },
  { path: "packages/core/src/themes.ts", why: "a Pack Theme names no warning colour, so the Theme takes Ziffr's own orange (the Design Tokens warn, light and dark)" },
  { path: "packages/core/src/standard-themes.ts", why: "the standard Themes are lists of colour values, one per Theme and scheme" },
  { path: "packages/core/src/theme-look.ts", why: "works out a Theme's colours from its inputs, with the fixed greys it falls back on" },
  { path: "packages/core/src/branded-email.ts", why: "a mail is drawn on white or black as a mail client shows it; these test which the Theme's surface is nearer to" },
  { path: "packages/core/src/workspace-brand.ts", why: "the white and black grounds a Workspace logo is checked against" },
  { path: "packages/core/src/deck-drawing/slides/art.ts", why: "slide artwork drawn into a deck file, which has the colours of its own Theme and takes no App Look" },
  { path: "packages/core/src/profile.ts", why: "the colours a person picks for their own avatar" },
  { path: "packages/core/src/feeds.ts", why: "the avatar colour of a Feed's person row" },
  { path: "packages/core/src/practice-copy.ts", why: "the avatar colour kept for a made-up person" },
  { path: "packages/core/src/showcase-operator.ts", why: "the avatar colour of a new person row" },
  { path: "packages/core/src/showcase-runner-actor.ts", why: "the avatar colour of the Runner person row" },
  { path: "packages/core/src/showcase-runner.ts", why: "the avatar colour of a made-up person row" },
  { path: "packages/core/src/team.ts", why: "the avatar colour of a Contact's person row" },
  { path: "packages/core/src/teams-connection.ts", why: "the accent colour of a card sent into Teams, drawn by Teams" },
  { path: "packages/mcp/src/views-app.ts", why: "an MCP app is a page of its own inside the chat client, which has no App Look to read" },
  { path: "packages/mcp/src/share-proposal-app.ts", why: "an MCP app is a page of its own inside the chat client, which has no App Look to read" },
  { path: "packages/pack/src/theme-dark.ts", why: "works out the dark values of a Pack's Theme from its light ones" },
  { path: "packages/pack/src/theme-file.ts", why: "the pattern a Theme file's colour must match, quoted as an example" },
  { path: "packages/showcase/src/format.ts", why: "the pattern a Showcase colour must match, quoted as an example" },
  { path: "packages/showcase/src/brief-questions.ts", why: "example colours quoted in the questions of the brief" },
  { path: "packages/showcase/src/handover-html.ts", why: "the handover page is a document opened on its own, outside the app" },
];
