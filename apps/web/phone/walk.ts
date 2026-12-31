// How the phone check walks each Phone-first page on the demo's data (spec 0055; GLOSSARY: Route Tier, Demo Mode), or why
// it does not. route-tiers.test.ts fails when a Phone-first page is missing here. Pure data, so that test can read it.

/** Something pressed on the way, by its role and name; `to` is the address it leads to, when it leads to one. `missing` says
 * why your own demo may not have it: outside CI the page is then skipped, in CI it fails. */
export type Press = { role: "link" | "button" | "menuitem"; name: RegExp; to?: RegExp; missing?: string };

/** One page of the walk, from a fixed address, with words that show it is the right screen. From there it may `press` what a
 * person would, `follow` the first link (by address) that matches, and add `then` to the address it got to. */
export type Walk =
  | { open: string; press?: Press[]; follow?: RegExp; then?: string; sees: string | RegExp; signedOut?: boolean }
  | { skip: string };

const SIGNED_IN = "A demo visit is sent home from it: it needs a signed-in account, which the check does not make.";
const REDIRECT = "It has no screen of its own: it only sends the person on to another page.";
// The list itself: Sara has a Main dashboard in the demo, which plain /dashboards opens instead.
const LIST = "/dashboards?all=1";
const MONTHLY: Press = { role: "link", name: /^Monthly overview/, to: /^\/dashboards\/\d+$/ };

/** Every Phone-first route and its walk. */
export const WALK: Record<string, Walk> = {
  "/": { open: "/", sees: "Monthly overview" },
  "/dashboards": { open: LIST, sees: "Monthly overview" },
  "/dashboards/[id]": { open: LIST, press: [MONTHLY], sees: "Monthly overview" },
  "/dashboards/[id]/present": { open: LIST, press: [MONTHLY], then: "/present", sees: "Monthly overview" },
  "/dashboards/[id]/snapshots/[sid]": {
    open: LIST,
    press: [
      { role: "link", name: /^Weekly numbers/, to: /^\/dashboards\/\d+$/ },
      { role: "button", name: /^More for this dashboard$/ },
      // On a phone the More sheet lists each Snapshot as its own row, "Snapshots: <date>" (object-toolbar.tsx), not as a submenu.
      { role: "button", name: /^Snapshots: .*20\d\d/, to: /^\/dashboards\/\d+\/snapshots\/\d+$/, missing: "This demo has no Snapshot: the demo's reset job takes them, the seed alone does not." },
    ],
    sees: "Weekly numbers",
  },
  "/dashboards/[id]/snapshots/[sid]/present": {
    open: LIST,
    press: [
      { role: "link", name: /^Weekly numbers/, to: /^\/dashboards\/\d+$/ },
      { role: "button", name: /^More for this dashboard$/ },
      { role: "button", name: /^Snapshots: .*20\d\d/, to: /^\/dashboards\/\d+\/snapshots\/\d+$/, missing: "This demo has no Snapshot: the demo's reset job takes them, the seed alone does not." },
    ],
    then: "/present",
    sees: "Weekly numbers",
  },
  // A View Link is made by a person, so the demo's seed has none: the page a dead link shows is walked.
  "/v/open/[key]": { open: "/v/open/gone", sees: "This link does not work", signedOut: true },
  "/gallery": { open: "/gallery", sees: "Gallery" },
  "/stories": { skip: REDIRECT },
  "/stories/[id]": { skip: REDIRECT },
  "/metrics": { open: "/metrics", sees: "Metrics" },
  "/metrics/new": { open: "/metrics/new", sees: "New metric" },
  // The old address of the Rating form: "New metric" with the Format chosen (spec 0150), so the Scale's words show.
  "/metrics/new/rating": { open: "/metrics/new/rating", sees: "A higher Step" },
  "/metrics/[slug]": { open: "/metrics/gross-margin", sees: /gross margin/i },
  "/metrics/[slug]/connect": { skip: "The demo connects nothing, and the page is not found there." },
  "/metrics/[slug]/[period]": { open: "/metrics/gross-margin?tab=history", follow: /^\/metrics\/gross-margin\/\d{4}-\d{2}-\d{2}$/, sees: /gross margin/i },
  "/metrics/offered/[id]": { skip: "The demo has no Offer (no second Workspace), and the page is not found there." },
  "/submit/[code]": { open: "/submit/tk-mia-gross-margin", sees: "please report" },
  "/showcase": { skip: "The front page of a Showcase Installation: it is not found unless ZIFFR_SHOWCASES is on, which the demo is not." },
  "/act": { open: "/act#" + "A".repeat(43), sees: "This link no longer works", signedOut: true },
  "/r": { open: "/r", sees: "Numbers shared with you", signedOut: true },
  "/r/in": { open: "/r/in#" + "A".repeat(43), sees: "This link does not work in this browser", signedOut: true },
  // A link is made only when a message goes, and the demo sends none: the page a dead link shows is walked.
  "/submit/all/[code]": { open: "/submit/all/gone", sees: "This link does not work", signedOut: true },
  "/schedule/submit/[slug]": { skip: REDIRECT },
  "/send": { open: "/send", sees: "Send a value" },
  "/schedule": { open: "/schedule", sees: "Schedule" },
  "/actions": { skip: REDIRECT },
  "/actions/[id]": { open: "/schedule?show=asked", follow: /^\/actions\/\d+$/, sees: "Actions" },
  "/actions/deck/[id]": { skip: "The demo's seed has no Deck Mail." },
  "/actions/feed/[id]": { skip: "The demo has no Feed Proposal: nothing can be proposed there." },
  "/actions/share/[id]": { skip: "The demo's seed has no Share Proposal." },
  "/login": { open: "/login", sees: "Sign in", signedOut: true },
  // Any other token shows the same page; a real Invitation is only made by a signed-in person.
  "/invite/[token]": { open: "/invite/no-such-invitation", sees: "This invitation does not work" },
  "/welcome": { skip: SIGNED_IN },
  "/closed": { skip: "A demo visit is sent home from it: it shows only for a person whose Workspace an Installation Admin closed, and the demo can be closed by no one." },
  "/paused": { skip: "A demo visit is sent home from it: it shows only for a person an Organisation blocked, and nobody can block the demo." },
  "/paused/delete-account": { skip: "As /paused: a demo visit is sent home from it, and nobody can block the demo." },
  "/first-steps": { skip: "switched off until every screen is built (spec 0067)" },
  "/setup": { skip: SIGNED_IN },
  "/try": { skip: SIGNED_IN },
  "/try/start": { skip: SIGNED_IN },
  "/use-pack/[ref]": { skip: "switched off until every entry point switches over (spec 0068)" },
  "/use-pack/[ref]/[task]": { skip: "switched off until every entry point switches over (spec 0068)" },
  "/connect-github": { skip: "A demo visit finds no such page: the demo can connect no repository, and the check makes no signed-in account." },
  "/connect-google-sheet": { skip: "A demo visit finds no such page: the demo can connect no sheet, and the check makes no signed-in account." },
  "/connect-excel": { skip: "A demo visit finds no such page: the demo can connect no workbook, and the check makes no signed-in account." },
  "/demo/confirm": { open: "/demo/confirm", sees: "Open the demo?" },
  "/oauth/authorize": { skip: "Needs an assistant's own request and a signed-in account." },
  "/phone-notice": { skip: "Reached only by the phone block's rewrite (off by default); its words are tested in phone-block.test.ts." },
};
