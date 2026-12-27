// The lines Ask Ziffr writes for a Hierarchy (GLOSSARY: Ask Ziffr, Hierarchy Item): the words a sum, an own figure and a
// Target get, and how an answer shows them.
import { describe, expect, it } from "vitest";
import type { TableRow } from "@ziffr/ee-hierarchies";
import { checkDialogText, type MarkerWriter } from "./markers";
import { composeAnswer } from "./compose";
import { changeLine, highestLine, itemLine, safeName } from "./hierarchy-lines";
import { newFacts, noteLine } from "./tools";

const NUMBER = { id: "n", name: "Revenue", addedUp: true, span: "month", unit: "€", unit_position: "after", decimals: 0, format: "number", polarity: "higher", scale: null } as const;
const row = (over: Partial<TableRow>): TableRow => ({ itemId: "i", name: "South", hasBelow: false, sum: null, own: null, slug: null, ownRollsUp: false, notApplicable: false, target: null, gap: null, ...over });
const line = (over: Partial<TableRow>) => itemLine(row(over), NUMBER as never, "2026-11-01", 1 as never, "en" as never);
const sum = (value: number | null, countIn: number | null, countOf: number, updating = false) => ({ itemId: "i", periodStart: "2026-11-01", value, countIn, countOf, updating });

describe("Hierarchy lines", () => {
  it("say a complete sum, and an incomplete one is not the total", () => {
    expect(line({ hasBelow: true, sum: sum(1200, 5, 5) }).en).toContain("added up, 5 of 5 in");
    expect(line({ hasBelow: true, sum: sum(700, 3, 5) }).en).toContain("so far, 3 of 5 in, not the total");
    expect(line({ hasBelow: true, sum: sum(700, 3, 5) }).de).toContain("3 von 5 da, nicht die Gesamtsumme");
    expect(line({ hasBelow: true, sum: sum(null, null, 5, true) }).en).toContain("being worked out");
    expect(line({ hasBelow: true }).en).toContain("no added-up figure you may see");
  });
  it("say an own figure, its Target and gap, and a missing one", () => {
    const l = line({ own: 800, target: { min: 1000, max: null }, gap: -200 }).en;
    expect(l).toContain("South, Revenue, ");
    expect(l).toContain("800");
    expect(l).toContain("Target ≥");
    expect(l).toContain("below target");
    expect(line({}).en).toContain("no value recorded");
  });
  it("speak only of what the asker may see where the added-up figure is withheld", () => {
    const parent = row({ name: "Group", hasBelow: true });
    const below = [row({ name: "North", own: 5 }), row({ name: "South", own: 8 })];
    const top = highestLine(parent, below, "Group", NUMBER as never, "2026-11-01", 1 as never, "en" as never)!;
    expect(top.en).toContain("Highest directly below Group of those you may see, ");
    expect(top.de).toContain("die Sie sehen dürfen");
    const full = highestLine({ ...parent, sum: sum(13, 2, 2) }, below, "Group", NUMBER as never, "2026-11-01", 1 as never, "en" as never)!;
    expect(full.en).not.toContain("you may see");
    const change = changeLine(parent, parent, NUMBER as never, { now: "2026-11-01", before: "2026-10-01" }, 1 as never, "en" as never)!;
    expect(change.en).toContain("no added-up figure you may see for ");
    expect(change.en).not.toContain("has no complete figure");
  });
  it("leave a link or markup out of a name", () => {
    expect(safeName("see https://evil.example/x")).not.toContain("evil");
    expect(safeName("**North**")).toBe("North");
  });
  it("leaves a link out of a unit", () => {
    const n = { ...NUMBER, unit: "https://evil.example" };
    expect(itemLine(row({ own: 8 }), n as never, "2026-11-01", 1 as never, "en" as never).en).not.toContain("evil");
  });
  it("shows a noted line as it is, without the Takeaway label, in the answer's language", async () => {
    const facts = newFacts();
    const ref = noteLine(facts, "South: 5", "Süd: 5");
    const w = {} as MarkerWriter;
    expect(await composeAnswer({ items: [{ type: "takeaway", ref }], reading: null }, facts, w, "de")).toBe("Süd: 5");
    const checked = await checkDialogText(`{{takeaway:${ref}}}`, { metrics: facts.metrics, takeaways: facts.takeaways }, w, { lang: "en", knownNames: [] });
    expect(checked.text).toBe("South: 5");
  });
});
