#!/usr/bin/env node
// Client components may import only the core's pure modules (docs/security/threat-model.md): anything that reaches
// the database with the service role must never be bundled for a browser. Type-only imports ship no code and pass.
// Run from the repository root; exits 1 and names each offending import.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const PURE = new Set([
  "appearance", "app-look", "branded-email", "mail-links", "theme-look", "theme-dark",
  "actor", "attainment-method", "built-in-designs", "compare", "design-export", "correlation", "display-periods", "exact", "export-values", "forecast", "format", "formula", "metric-row", "metric-names", "number-style", "provisional-words", "numbers", "parse", "paste-reader", "people", "periods", "placeholders", "sample-data", "pack-sample", "series-lines", "snapshot-periods", "team-templates", "theme-tokens", "standard-themes", "view-design", "json-check", "design-files", "widget-designs", "analysis-recipe", "recipe-run", "recipe-functions", "built-in-recipes", "design-analysis", "mark-figures", "basis", "suitability", "takeaways/takeaway", "takeaways/strength", "takeaways/wording", "takeaways/forecast", "methods/holt-winters", "methods/track-record", "methods/forecast-choice", "methods/reach-chance", "methods/normal-curve", "methods/before-after", "methods/change-point", "methods/look-alike", "methods/t-curve", "takeaways/sizes", "work-bound",
  "themes", "font-sets", "tokens","types", "slide-element", "slide-figures", "slide-text", "typed-words", "snapshot-parts", "pack", "pack-ranking", "pack-voucher", "metric-file", "theme-file", "dashboard-template-file", "deck-template-file", "workflow-template-file", "file-text", "assistant-words", "assistant-backfill-prompt", "visibility", "role-words", "widget-metrics", "widget-list", "widget-templates", "workflow-rules", "workspace-profile", "n8n-workflow", "units",
  "channel-test-words", "approval-question", "undo-groups", "demo-words", "sealed-labels", "retention-rules", "retention-words", "alert-rules", "alert-limits", "asking-schedule", "schedule-calendar", "quiet-rules", "prompt-route",
  "kit-browse",
  // The words for a limit that is too small for a Starter Kit: pure, given only numbers the person may see.
  "limit-words",
  "connectors/index", "connectors/types", "connectors/email", "connectors/slack", "connectors/tickets", "connectors/whatsapp", "whatsapp-cost-notice",
  "feedback-rules", "offered-export-words", "workspace-import-selection","demo-reset-line", "announcement-rules", "activating-words",
  "desktop-screens", "first-steps-screens", "calculation-note", "other-names", "ask-note", "total-rules", "pack-start-steps", "pack-start-plan", "pack-setup-who", "solution-shares", "dashboard-pack-limits",
  "canvas-roles", "chart-stretch", "free-place", "note-widget", "method-picker-names", "polar-marks", "progress-bars", "bullet-bars", "stacked-marks", "pareto", "slope-chart", "running-total", "bump-marks", "heatmap-grid", "control-words", "funnel-figures", "funnel-words", "cohort-figures", "cohort-words", "methods/control-chart", "histogram-figures", "formula-tree", "breakdown-tree",
  "deck-drawing/chart", "deck-drawing/designs", "deck-drawing/draw-deck", "deck-drawing/fonts", "deck-drawing/measure", "deck-drawing/objects", "deck-drawing/slide-type", "deck-drawing/slides/index", "deck-drawing/theme",
  "deck-template-from-deck", "takeaways/standing-words", "offered-limits", "offered-overlay", "analyses-list", "analyses-design", "pinned-analysis", "offered-saved-analysis", "offered-labels",
  // Writes a number as a slide showed it; imports only @ziffr/figures (spec 0118).
  "pptx/places",
  // The preset Scales of a Rating (spec 0122): data only, no imports.
  "rating-presets",
  // The Goal tile's pure rules and the Rating points a screen draws (spec 0122): no database, no Actor.
  "goal-tile",
  // How a Rating's Scale is drawn and the reader that leaves Not applicable out (spec 0122): pure, no database.
  "scale-view", "rating-reader",
  // A Rating's Target Step and how it is judged (spec 0122): pure, no database.
  "rating-target",
  // The kinds of widget that hold Ratings, and the roll-up of many Ratings by tone (spec 0124): pure, no database, no Actor.
  "rating-widget-kinds", "goals-rollup", "goals-below-target-rollup", "goals-changes-rollup", "check-in-words", "goals-heatmap-rollup",
  // The Then and now roll-up and the key of one Scale (spec 0124): pure, no database, no Actor.
  "goals-then-now-rollup",
  // The What changed ranking for Metrics (spec 0126): pure, no database, no Actor.
  "what-changed-rank",
  // Streak (spec 0126): pure rules, no database, no Actor.
  "streak",
  // Variance table (spec 0126): pure rules, no database, no Actor.
  "variance-table",
  // The choices of how a period's value is made: type imports only.
  "metric-choices",
  // How often a Feed runs (spec 0130): pure rules and words, no database, no Actor.
  "feed-schedule-rules",
  // The Overdue board rules (spec 0126): pure days and ordering, no database.
  "overdue-board-rules",
  // The Section rules (GLOSSARY: Section): which cards belong to a bar and what its line says; pure, no database, no Actor.
  "section-rules",
  // The Stages and their words (spec 0136): no imports at all.
  "stage",
  // Which form a slide's chart takes and whether it may be a table (spec 0069): type imports only.
  "deck-drawing/chart-form",
  // The Workflows overview and the plain summary of a Workflow's rule: imports only other pure modules.
  "workflow-overview",
  // When a Send Snapshot step goes and what a Snapshot says was missing (spec 0139): imports only other pure modules.
  "missing-rules",
  // The words about a Starter Kit's Metrics joining its Workflow: no imports at all.
  "pack-join-words",
  // The events a Webhook may take, by subject (spec 0148): data only, no imports.
  "webhook-event-list",
  // The start keys of a downloaded flow (spec 0149): Web Crypto only, no database, no Actor.
  "flow-start",
]);

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.tsx?$/.test(name)) files.push(p);
  }
})("apps/web/src");

// A module a client component imports is bundled for the browser too, with or without its own "use client": so the
// check follows relative imports from every client file (a file imported only by server code stays out of it).
const bad = [];
const clients = new Set(files.filter((f) => /^\s*["']use client["']/.test(readFileSync(f, "utf8"))));
const queue = [...clients];
while (queue.length) {
  const file = queue.pop();
  for (const m of readFileSync(file, "utf8").matchAll(/^import\s+(?:type\s+)?[^;]*?from\s+["'](\.{1,2}\/[^"']+)["']/gm)) {
    if (/^import\s+type\s/.test(m[0])) continue;
    const base = join(file, "..", m[1]);
    const next = [base + ".tsx", base + ".ts", join(base, "index.tsx"), join(base, "index.ts")].find((c) => files.includes(c));
    // A "use server" file stays on the server: a client component only gets a reference to its actions.
    if (next && !clients.has(next) && !/^\s*["']use server["']/.test(readFileSync(next, "utf8"))) { clients.add(next); queue.push(next); }
  }
}
for (const file of clients) {
  const text = readFileSync(file, "utf8");
  for (const m of text.matchAll(/^import\s+(type\s+)?[^;]*?from\s+["']@ziffr\/core\/([^"']+)["']/gm)) {
    if (m[1]) continue; // import type: no code
    if (!PURE.has(m[2])) bad.push(`${file}: imports @ziffr/core/${m[2]}`);
  }
}
if (bad.length) {
  console.error("Client components import core modules that reach the database:\n" + bad.join("\n"));
  process.exit(1);
}
console.log(`Client imports fine (${files.length} files checked).`);
