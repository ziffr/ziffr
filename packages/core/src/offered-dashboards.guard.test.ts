// Guard (spec 0088 ticket 5; GLOSSARY: Offered Metric): only these files may read Offered Metrics or build the offered block. A
// View Link, Snapshot, Deck, Access Key, API or MCP builder that imported them would hand an offered value to someone beyond the
// target; adding one here needs a decision about audience `beyond` and a test of its own. Never widen this list to make it pass.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "../../..");
const ALLOWED = new Set([
  "packages/core/src/offered-metrics.ts",
  "packages/core/src/offered-notes.ts", // notes and Threads on an Offered Metric (issue #2524): audience member, a person for themselves only
  "packages/core/src/offered-canvas.ts", // the canvas on an Offered Metric (spec 0088 ticket 9): audience member, a person for themselves only
  "packages/core/src/alerts.ts", // Alerts on an Offered Metric (spec 0088 ticket 8): the list name and the creation read
  "packages/core/src/alert-firing.ts", // their fan-out reads the value
  "packages/core/src/offered-served.ts", // the fire-time and send-time check
  "packages/core/src/webhook-offered-alert.ts", // what a Personal Webhook hears of an offered Alert (spec 0088 ticket 11): read as `beyond`, after the member check
  "packages/core/src/offered-dashboards.ts",
  "packages/core/src/scheduled-exports.ts", // choosing an Offered Metric for files that leave the Workspace (spec 0132): read as `beyond` only, ids kept, no values; scheduled-exports.db.test.ts
  "packages/core/src/export-choices.ts", // what the Scheduled Export screens list (spec 0132): Offers beyond members by name only, no values, Owners and Admins
  "packages/core/src/analyses-save.ts", // the pin check asks the same one question as the dashboards (spec 0116): a hidden id answers as a missing one
  "packages/core/src/offered-overlay.ts", // type of an Offered Metric only (spec 0100); the overlay has its own guard
  "packages/core/src/calculated-values.ts", // reads the offered inputs as a member of the target to store the calculated values (spec 0104 ticket 3); the only writer of them
  "packages/core/src/derived-offered.ts", // calculations over offered inputs (spec 0104 ticket 2): the acting person first, `member` only, only ids kept; no values yet
  "packages/core/src/offered-metric-page.ts", // the page of one Offered Metric (spec 0100 ticket 12): acting person first, `member` only, one refusal
  "packages/core/src/peer-standing-views.ts", // the fund Owner's publish step (spec 0097 ticket 7): the acting person first, `member` only, checks each peer is offered to this Workspace; publishes from names, and reads values only for the reduced result of ee/peer-standing (the one importer), as `member`, never past rounding and bands
  "packages/core/src/offered-picker.ts", // the picker list (spec 0100 ticket 3): the acting person first, `member` only, a cut list of names and ids
  "packages/core/src/templates.ts", // saving a template that holds an Offered Metric (spec 0100): member read, Beyond members must be on
  "packages/core/src/template-offered.ts", // the Beyond members check of templates and Pack paths, read as `beyond` (spec 0100)
  "packages/core/src/sharing.ts", // sharing a Deck with a member uses the twin; a Guest recipient is read as `beyond` (spec 0100)
  "packages/core/src/dashboards.ts", // placing a Widget (edit rights checked first)
  "packages/core/src/offered-beyond.ts", // beyond members (spec 0088 ticket 7): links and Deck shares read as `beyond` only, through the switch
  "packages/core/src/heads-up-offered.ts", // Heads-ups (spec 0088 ticket 10): the target's scan and lists read offered Metrics as `member` or `beyond` only
  "packages/core/src/heads-ups.ts", // the scan and list ask heads-up-offered; the type of an offered Metric only
  "packages/core/src/heads-up-state.ts", // Not useful and Mute (spec 0100): names only, for the person as themselves, never a Guest
  "packages/core/src/offered-copies.ts", // copies (spec 0088 ticket 6): who keeps offered numbers in a Snapshot, how a Deck reads them live
  "packages/core/src/snapshots.ts", // type of a kept tile only; the readers of a person alone put offered numbers back (offeredKeptFor)
  "packages/core/src/offered-deck.ts", // Deck rules (spec 0100 ticket 4): tells offered ids from own ones and reads the fills as `member` only
  "packages/core/src/deck-write.ts", // making a Deck from a template or Dashboard: offered ids go through offered-deck.ts, members only
  "packages/core/src/metric-flow.ts", // Where used (spec 0120): readOfferedNames only, names of offered inputs as the existing member rule gives them
  "packages/core/src/export-runs.ts", // Export Runs (spec 0132): nobody's run, so `offeredBeyondMembers` only, through the Beyond members switch, judged at each run and read
  "packages/core/src/types.ts", // the type of the block only
  "packages/core/src/dashboard-status.ts", // the Dashboard status list: the reader of a person's own Dashboard page, audience member (Guest: beyond), name and period only, never a value; dashboard-status.db.test.ts
  "apps/web/src/components/dashboard-view.tsx", // a person's own Dashboard page: audience member
  "apps/web/src/views/offered-tile.tsx", // draws a tile, type only
  "apps/web/src/app/dashboards/[id]/present/page.tsx", // Present mode of a person's own Dashboard: audience member (Guest: beyond)
  "apps/web/src/app/dashboards/[id]/page.tsx", // renders DashboardView: a person's own page, audience member
]);
// Files that may name the readers by their exact path, not by a pattern on their file names: the Offers screens and logic.
const EXEMPT = new Set([
  "packages/core/src/offers.ts",
  "packages/core/src/workspace-export-offers.ts", // the Workspace Export lists received Offers by name only, gated, no values
  "packages/core/src/accepts-offers.ts",
  "packages/core/src/calculated-sources.ts", // names of the Workspaces a calculation reads from, for target members only: the ordinary-Workspace helper, no Offered Metric value
  "packages/core/src/calculated-stop.ts", // the stop of a calculated Metric: only the ordinary-Workspace helpers, no Offered Metric value is read
  "apps/web/src/app/offer-actions.ts",
  // The Sales Agent (spec 0099) is a separate service that imports nothing from the core; its digest builder only lists the user-guide page
  // docs/user-guide/16-offered-metrics.md by name, as text to read, so the file name matches the pattern without any reader involved.
  "apps/agent/src/digest.ts",
]);
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|js|mjs)$/.test(name) && !/\.test\.(tsx?|m?js)$/.test(name)) out.push(p);
  }
  return out;
}

describe("who may read Offered Metrics", () => {
  it("only the listed files import the offered readers", () => {
    const users = [...walk(join(root, "packages")), ...walk(join(root, "apps"))]
      .filter((f) => /offered-dashboards|offered-metrics|readOfferedMetrics|offeredTiles|\bDashboardView\b/.test(readFileSync(f, "utf8")))
      .map((f) => relative(root, f)).filter((f) => !EXEMPT.has(f));
    expect(users.filter((f) => !ALLOWED.has(f))).toEqual([]);
  });

  it("only Snapshots, Decks (read and make) and the beyond-members readers import the copy rules; no other link or share builder does", () => {
    const users = [...walk(join(root, "packages")), ...walk(join(root, "apps"))]
      .filter((f) => /offered-copies/.test(readFileSync(f, "utf8")))
      .map((f) => relative(root, f));
    expect(users.filter((f) => !["packages/core/src/snapshots.ts", "packages/core/src/deck-read.ts", "packages/core/src/deck-write.ts", "packages/core/src/offered-copies.ts", "packages/core/src/offered-deck.ts",
      // Spec 0088 ticket 7: a link reads copies and Decks only as `beyond` (switch on at copy time and now), through these two.
      "packages/core/src/offered-beyond.ts", "packages/core/src/view-links.ts"].includes(f))).toEqual([]);
  });

  // Spec 0100 ticket 5: a Deck read for a person carries live offered numbers (audience member, or beyond for a Guest). A file that sends or
  // schedules a Deck on someone's behalf must not read one this way; there is none today, and a new reader needs a line here with its why.
  it("only a person's own screens and saved files read or draw a made Deck", () => {
    const users = [...walk(join(root, "packages")), ...walk(join(root, "apps"))]
      .filter((f) => /\breadDeck\(|\bdrawMadeDeck\(/.test(readFileSync(f, "utf8")))
      .map((f) => relative(root, f));
    expect(users.filter((f) => ![
      "packages/core/src/deck-read.ts", // the read itself
      "packages/core/src/deck-pdf.ts", // ticket #2732: the server-made PDF is a file that leaves Ziffr, so the same `forFile` read, as the person themselves
      "packages/core/src/api-decks.ts", // ticket #2732: a key's read, always `forFile` (beyond: the Offer's switch, no source named)
      "packages/core/src/deck-mails.ts", // ticket #2934: a mailed Deck leaves Ziffr, so the same `forFile` read as a key's file (beyond: the Offer's switch, no source named)
      "packages/core/src/demo-role-packs.ts", // reads a demo Deck as the demo's own lead, to check it, never sent
      "apps/web/src/decks/slides/made-drawing.ts", // the drawing and the link drawing (no offered block on a link)
      "apps/web/src/app/deck-file-actions.ts", // the member's own PPTX download: names no source, audited
      "apps/web/src/app/decks/[id]/print/page.tsx", // the member's own PDF print page: names no source
      "apps/web/src/app/decks/[id]/present/made-present.tsx", // the member's own presentation, on screen
      "apps/web/src/app/decks/[id]/slides/page.tsx", // the member's own deck page, on screen
    ].includes(f))).toEqual([]);
  });

  it("every saved file of a Deck is read as beyond members and drawn without the source Workspace's name (owner decision 2026-12-10)", () => {
    for (const f of ["apps/web/src/app/deck-file-actions.ts", "apps/web/src/app/decks/[id]/print/page.tsx"]) {
      const code = readFileSync(join(root, f), "utf8");
      expect(code).toMatch(/drawMadeDeckFile\(/);
      expect(code).toMatch(/readDeck\(.*forFile: true/); // a file is read as beyond members
      expect(code).not.toMatch(/drawMadeDeck\(/);
    }
  });

  it("only the link and share builders import the beyond-members readers", () => {
    const users = [...walk(join(root, "packages")), ...walk(join(root, "apps"))]
      .filter((f) => /offered-beyond/.test(readFileSync(f, "utf8")))
      .map((f) => relative(root, f));
    expect(users.filter((f) => !["packages/core/src/offered-beyond.ts", "packages/core/src/view-links.ts"].includes(f))).toEqual([]);
  });
});
