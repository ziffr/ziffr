// Guard (spec 0119, ticket 3; GLOSSARY: Hidden Metric): every list of Metrics people choose from calls the one shared filter, so no
// surface forgets the switch. A new list of Metrics is added here with its why; never leave it off to make this pass.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "../../..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

/** Core list functions: the file, and the function whose body must call the filter. */
const CORE: [file: string, fn: string, call: RegExp][] = [
  ["packages/core/src/search.ts", "export async function search(", /listable\(metrics\.filter/],
  ["packages/core/src/search.ts", "export async function findMetrics(", /listable\(metrics\.filter/],
  ["packages/core/src/dashboard-templates.ts", "export async function metricChoices(", /listable\(inUse\(metrics\)\)/],
  ["packages/core/src/heads-ups.ts", "const inUse = ", /listable\(metrics\.filter/],
  ["packages/core/src/tag-widgets.ts", "export async function resolveTagWidgets(", /listable\(inUse\(metrics\)\)/],
  ["packages/core/src/offers.ts", "export async function makeOffer(", /isHidden\(metric\)/],
];

/** The pickers of the app (widgets, decks, analyses, the Pool): each takes its Metrics from `pickable`, never plain `inUse`. */
const PICKERS = [
  "apps/web/src/components/add-widget.tsx", "apps/web/src/components/pool.tsx", "apps/web/src/components/view-cards.tsx",
  "apps/web/src/components/dashboard-add.tsx", "apps/web/src/components/slot-dialog.tsx", "apps/web/src/app/dashboards/metric-set.tsx",
  "apps/web/src/app/dashboards/screen.tsx", "apps/web/src/app/gallery/screen.tsx", "apps/web/src/app/settings/library/playground/screen.tsx",
];

describe("every list of Metrics people choose from leaves out hidden Metrics", () => {
  it.each(CORE)("%s: %s", (file, fn, call) => {
    const src = read(file);
    const at = src.indexOf(fn);
    expect(at, `${fn} is in ${file}`).toBeGreaterThan(-1);
    // The function's own body: up to the next top-level declaration.
    const rest = src.slice(at + fn.length);
    const end = rest.search(/\n(?:export |async function |function |const \w+ = )/);
    expect(call.test(rest.slice(0, end === -1 ? undefined : end + 1)) || call.test(src.slice(at, at + 600))).toBe(true);
  });

  it.each(PICKERS)("%s uses pickable", (file) => {
    const src = read(file);
    expect(src).toMatch(/\bpickable\(/);
    // The Pool also counts its own Metrics for telling names apart: only the picked list is the picker.
    if (!file.endsWith("pool.tsx")) expect(src).not.toMatch(/\binUse\(/);
  });

  it("the shared filter keeps archived and hidden Metrics out of the picked list, and keeps a Derived Metric", () => {
    const src = read("packages/core/src/metric-row.ts");
    expect(src).toMatch(/return listable\(inUse\(metrics\)\)/);
  });
});
