// Guard (spec 0104 ticket 2; GLOSSARY: Derived Metric, Offered Metric): who may read the offered inputs of a calculated Metric, store which Offers
// it rests on, and judge a Share of it. A new caller needs a decision about its audience and a test of its own; never widen a list to make it pass.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "../../..");
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|js|mjs)$/.test(name) && !/\.test\.(tsx?|m?js)$/.test(name)) out.push(p);
  }
  return out;
}
const files = () => [...walk(join(root, "packages")), ...walk(join(root, "apps"))];
const using = (re: RegExp) => files().filter((f) => re.test(readFileSync(f, "utf8"))).map((f) => relative(root, f));

describe("calculated Metrics over offered inputs", () => {
  it("only making and changing a Derived Metric resolves offered inputs", () => {
    expect(using(/\bresolveOfferedInputs\(/).sort()).toEqual(["packages/core/src/derived-metrics.ts", "packages/core/src/derived-offered.ts"]);
  });

  it("only the derived-metric writers store which Offers a calculation rests on", () => {
    expect(using(/\buses_offered_inputs\s*:|offeredColumns\(/).sort()).toEqual(["packages/core/src/derived-metrics.ts", "packages/core/src/derived-offered.ts"]);
  });

  it("every path to people outside the members of a Workspace asks the audience rule first", () => {
    // A Share to a Guest or a Group, a View Link. A new outside path (a key, a webhook, a Deck share) is added here with its why.
    // assistant-figures: a Figures Message puts values in a mail to an outside address (spec 0134).
    expect(using(/\bassertOutsidersMayReceive\(/).sort()).toEqual(["packages/core/src/assistant-figures.ts", "packages/core/src/derived-offered.ts", "packages/core/src/sharing.ts", "packages/core/src/view-links.ts"]);
  });

  it("an Offer is never made on, or served for, a Metric that uses offered inputs", () => {
    expect(readFileSync(join(root, "packages/core/src/offers.ts"), "utf8")).toMatch(/carriesInOffer\(metric\)/);
    expect(readFileSync(join(root, "packages/core/src/offered-metrics.ts"), "utf8")).toMatch(/m\.uses_offered_inputs/);
  });
});
