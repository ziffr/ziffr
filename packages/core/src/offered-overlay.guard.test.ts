// Guard (spec 0100 ticket 1; GLOSSARY: Offered Metric): the overlay record `offered:<id>` exists only where an Offered Metric is drawn or
// computed from, on a copy of the data scoped to that Widget, slide or Analysis. These are the ONLY files that may import it:
//   - the Widget body (a Widget draws it on a copy of the data),
//   - the Deck draw (offered-copies.ts, which deck-read.ts reaches through `offeredForDeck`),
//   - the Analysis input (offered-canvas.ts).
// Any other importer would put an offered Metric where the Metric list, search, pickers, links to /metrics/<slug>, Alerts and the
// callers of `visibleMetricIds` read: add a file here only with a decision about its audience and a test of its own. Never widen
// this list to make it pass.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "../../..");
const ALLOWED = new Set([
  "packages/core/src/offered-overlay.ts",
  "packages/core/src/offered-copies.ts", // the Deck draw
  "packages/core/src/offered-canvas.ts", // the Analysis input adapter
  "apps/web/src/views/widget-body.tsx", // the Widget body
  "apps/web/src/views/analysis-body.tsx", // the Widget body of a pinned Analysis: overlays the same scoped copy
  "packages/core/src/calculated-values.ts", // computes a calculated Metric from offered inputs, on the job and on a correction (spec 0104 ticket 3): values only, stored for the target
  "packages/core/src/derived-offered.ts", // a calculated Metric reads an offered input by its key (spec 0104): values only
  "packages/core/src/derived-metrics.ts", // finds the offered input a formula names, by the same key
  "packages/core/src/showcase-runner.ts", // writes the key of an offered input into a calculated Metric's formula (spec 0104 ticket 8): a key only, no values
  "packages/core/src/pinned-analysis.ts", // runs a pinned Analysis on that copy; only tells an offered key from an own one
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
const files = () => [...walk(join(root, "packages")), ...walk(join(root, "apps"))].map((f) => ({ f: relative(root, f), text: readFileSync(f, "utf8") }));

describe("where the overlay of an Offered Metric may be used", () => {
  it("only the Widget body, the Deck draw and the Analysis input import it", () => {
    const users = files().filter(({ text }) => /offered-overlay/.test(text)).map(({ f }) => f);
    expect(users.filter((f) => !ALLOWED.has(f))).toEqual([]);
  });

  it("no other file builds the reserved key by hand", () => {
    const users = files().filter(({ text }) => /["'`]offered:/.test(text)).map(({ f }) => f);
    expect(users.filter((f) => f !== "packages/core/src/offered-overlay.ts")).toEqual([]);
  });

  it("the Workspace's own readers never import the overlay: the loaders and the Metric lists stay clean", () => {
    const loaders = ["workspace-data.ts", "access.ts", "metrics.ts", "search.ts"].map((n) => join(root, "packages/core/src", n));
    for (const f of loaders) {
      // A name that no longer exists must fail the test, not be skipped.
      expect(readFileSync(f, "utf8")).not.toMatch(/offered-overlay/);
    }
  });

  it("only these files call the Deck's offered readers, whose result carries the overlay Metrics", () => {
    const CALLERS = new Set(["offered-beyond.ts", "offered-copies.ts", "deck-read.ts", "snapshots.ts", "offered-deck.ts"].map((n) => `packages/core/src/${n}`));
    const users = files().filter(({ text }) => /\b(offeredForDeck|offeredToKeep)\b/.test(text)).map(({ f }) => f);
    expect(users.filter((f) => !CALLERS.has(f))).toEqual([]);
  });
});
