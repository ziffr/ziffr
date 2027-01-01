// Guard for the peer-standing Method over Offered Metrics (spec 0097 ticket 4, spec 0100 ticket 8; GLOSSARY: Method, Offered Metric).
// The Method `standing` (ee/peer-standing, ticket 1) is pure: it is handed values and reads nothing. `rank` (the rank correlation)
// stands beside it for the rule every Method follows: it reads an Offered Metric only through the analysis adapter, never by a read of its own.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ENTRIES } from "./method-picker";

const read = (p: string) => readFileSync(`${__dirname}/${p}`, "utf8");
const methodFiles = readdirSync(`${__dirname}/methods`).filter((f) => f.endsWith(".ts") && !/\.test\.ts$/.test(f));
const analysisFiles = readdirSync(__dirname).filter((f) => f.endsWith(".ts") && !/\.test\.ts$/.test(f));
const OFFERED_READS = /readOfferedMetrics|offeredForPicker|offeredCanvasRows|offered_canvas|offered-metrics|offered-canvas/;

describe("a Method over Offered Metrics (rank now, the peer standing when built)", () => {
  it("is pure: no Method file reads an Offered Metric, so it can only be handed inputs by the adapter", () => {
    expect(methodFiles.filter((f) => OFFERED_READS.test(read(`methods/${f}`)))).toEqual([]);
  });
  // Reason for peer-standing-peers.ts in the two lists below (spec 0097 ticket 4): it is the standing's own input reader, the open core's half
  // of the paid Method, which cannot live in ee/. It takes offered peers from the adapter `offeredForPicker` and nothing else, and drops an
  // ended Offer with `reduceSlots` for a person's own canvas only.
  it("is reached through the Method picker, which gets its offered inputs from the adapter and from nowhere else", () => {
    expect(ENTRIES.some((e) => e.id === "rank")).toBe(true);
    expect(analysisFiles.filter((f) => f !== "offered-canvas.ts" && read(f).includes("offeredForPicker(") && !f.startsWith("offered-"))).toEqual(["analysis-picker.ts", "earlier-answers.ts", "peer-standing-peers.ts"]);
    // Earlier answers asks the adapter only which ids this person still sees; no number of another team passes through it.
    expect(read("analysis-picker.ts")).not.toContain("readOfferedMetrics(");
  });
  it("gets nothing for a Guest, a key or a link: the adapter answers only a person for themselves, and reads as a member", () => {
    const src = read("offered-canvas.ts");
    const at = src.indexOf("export async function offeredForPicker");
    expect(at).toBeGreaterThan(0);
    const body = src.slice(at, at + 1500);
    expect(body).toContain("!forThemselves(actor)");
    expect(body).toContain('"member"');
    expect(body).not.toMatch(/beyond/i);
  });
  it("has one reduced-result function, so a result is whole or \"Not available\", never the result with an input left out", () => {
    // Spec 0100 decision 13; the floor and the bands of spec 0097 Part B are the only reduction and are written once.
    // The pinned analysis (spec 0100 ticket 7b) calls the same function for a member's own pinned result; it adds no reduction of its own.
    expect(analysisFiles.filter((f) => read(f).includes("reduceSlots(")).sort()).toEqual(["analysis-picker.ts", "offered-saved-analysis.ts", "peer-standing-peers.ts", "pinned-analysis.ts"]);
  });
  it("holds for the peer standing Method too: nothing in ee/peer-standing reads an Offered Metric or reduces Slots (ticket 3 adds its caller to the list above, with a reason)", () => {
    const dir = join(__dirname, "../../../ee/peer-standing/src");
    const files = readdirSync(dir).filter((f) => f.endsWith(".ts") && !/\.test\.ts$/.test(f));
    expect(files).toContain("standing.ts");
    expect(files.filter((f) => OFFERED_READS.test(readFileSync(join(dir, f), "utf8")))).toEqual([]);
    expect(files.filter((f) => readFileSync(join(dir, f), "utf8").includes("reduceSlots("))).toEqual([]);
  });
});

describe("a pinned peer standing (spec 0097 ticket 5)", () => {
  const web = (p: string) => readFileSync(`${__dirname}/../../../apps/web/src/${p}`, "utf8");
  it("is worked out on the server for the signed-in person: any signed-in, non-read-only frame sets forPerson (dashboard, front page DashboardReader, Present without link, Themes), and the read-only frames (link, deck, slide, preview) never do", () => {
    expect(web("components/widget-frame.tsx").match(/forPerson/g)?.length).toBe(1);
    expect(web("components/widget-frame.tsx")).toContain("if (props.readOnly) return <ReadOnlyFrame");
    expect(web("components/read-only-frame.tsx")).not.toContain("forPerson");
    // The front page is signed-in only: it hands its reader no public note or link data.
    expect(web("components/front-page.tsx")).not.toMatch(/publicNote|viewLink|openViewLink/);
    expect(web("views/standing-body.tsx")).toContain("if (!forPerson) return quiet(NOT_AVAILABLE_SAVED)");
  });
  it("has no Finding path: the result is never given to anything that keeps a Finding, and an offered one carries the refusal", () => {
    const ee = readFileSync(join(__dirname, "../../../ee/peer-standing/src/ask.ts"), "utf8");
    expect(ee).toContain("keepRefused: FINDING_OFFERED_REFUSED");
    expect(readFileSync(`${__dirname}/../../../apps/web/src/app/analyze/standing-entry.tsx`, "utf8")).not.toMatch(/Finding|saveFinding|keepFinding/);
  });
});
