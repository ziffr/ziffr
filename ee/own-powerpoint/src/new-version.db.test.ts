// A new version of an Own PowerPoint (spec 0118, ticket 9; GLOSSARY: Fill Spot): a choice follows only to a place that is
// certainly the same number, the rest is said, and only the uploader may replace. The last test uses the real database.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "@ziffr/core/actor";
import { listPptx } from "@ziffr/core/pptx/list";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { barChart, chart, chartFrame, deck, paragraph, run, series, table, textBox } from "@ziffr/core/test/pptx-deck";
import { forgetWorkspaceKey } from "@ziffr/core/workspace-keys";
import { type FillSpot, getFillSpots, listOwnPowerpointPlaces, mappingScreen, saveFillSpots } from "./fill-spots";
import { carryOver, replaceOwnPowerpoint } from "./new-version";
import { uploadOwnPowerpoint } from "./own-powerpoint";

const box = (id: number, text: string) => textBox(id, paragraph(run(text)));

/** Every place of a file mapped to Metric 1, then carried to another file. */
function carry(old: Uint8Array, next: Uint8Array) {
  const before = listPptx(old);
  const spots = before.flatMap((s) => s.places.map((p): FillSpot => {
    if (p.holds === "chart") return { holds: "chart", ref: p.ref, series: p.series.map((x) => ({ index: x.index, metric: 1 })) };
    return p.holds === "number" ? { holds: "number", ref: p.ref, metric: 1, rule: "chosen" } : { holds: "period", ref: p.ref, rule: "chosen" };
  }));
  return carryOver(before, spots, listPptx(next));
}

describe("carrying choices to a new version", () => {
  const slide = (label: string, value: string, date = "October 2026") => deck(box(2, `${label} ${date}`) + box(3, value));

  it("keeps a place whose words and old text are the same, and drops a changed number", () => {
    expect(carry(slide("Revenue", "41"), slide("Revenue", "41")).report).toMatchObject({ kept: 2, droppedCount: 0, addedCount: 0 });
    // The month moves on: the number stays, the date word is another one now.
    const moved = carry(slide("Revenue", "41"), slide("Revenue", "41", "November 2026"));
    expect(moved.spots.map((s) => s.holds)).toEqual(["number"]);
    expect(moved.report.dropped).toEqual(["Slide 1, Text box 1: October 2026"]);
    expect(moved.report.added).toEqual(["Slide 1, Text box 1: November 2026"]);
    expect(carry(slide("Revenue", "41"), slide("Revenue", "42")).report.dropped).toEqual(["Slide 1, Text box 2: 41"]);
  });

  it("drops everything on a slide whose words changed, also when the numbers did not", () => {
    expect(carry(slide("Revenue", "41"), slide("Costs", "41")).report).toMatchObject({ kept: 0, droppedCount: 2, addedCount: 2 });
    // Two labels swapped between their boxes.
    const two = (a: string, b: string) => deck(box(2, a) + box(3, "5") + box(4, b) + box(5, "5"));
    expect(carry(two("Revenue", "Costs"), two("Costs", "Revenue")).spots).toEqual([]);
    // Another unit on a number beside it.
    expect(carry(deck(box(2, "Sales 5 of 7 %")), deck(box(2, "Sales 5 of 7 €"))).spots).toHaveLength(0);
  });

  it("tells apart two of the same old text by their order", () => {
    const made = carry(deck(box(2, "Both 5 and 5")), deck(box(2, "Both 5 and 5")));
    expect(made.spots.map((s) => s.ref.kind !== "chart" && s.ref.start)).toEqual([5, 11]);
  });

  it("does not follow a table whose headings moved", () => {
    const sheet = (rows: string[][]) => deck(table(2, rows));
    expect(carry(sheet([["", "2025", "2026"], ["Staff", "10", "10"]]), sheet([["", "2026", "2025"], ["Staff", "10", "10"]])).spots).toEqual([]);
    expect(carry(sheet([["", "2025"], ["Staff", "10"]]), sheet([["", "2025"], ["Teams", "10"]])).spots).toEqual([]);
  });

  it("does not follow headings below a merged title that changed places", () => {
    const titled = (a: string, b: string) => deck(table(2, [["Results", "", ""], ["", a, b], ["Staff", "10", "10"]]));
    expect(carry(titled("2025", "2026"), titled("2026", "2025")).spots).toEqual([]);
    expect(carry(titled("1", "2"), titled("2", "1")).spots).toEqual([]);
    const cornered = (a: string, b: string) => deck(table(2, [["Results", "", ""], ["Unit", a, b], ["Staff", "10", "10"]]));
    expect(carry(cornered("1", "2"), cornered("2", "1")).spots).toEqual([]);
  });

  it("does not follow year headings in loose text boxes that changed places", () => {
    const boxes = (a: string, b: string) => deck(box(2, "Staff") + box(3, a) + box(4, b) + box(5, "10") + box(6, "10"));
    expect(carry(boxes("2025", "2026"), boxes("2026", "2025")).spots).toEqual([]);
    expect(carry(boxes("Q4 2025", "Q1 2026"), boxes("Q1 2026", "Q4 2025")).spots).toEqual([]);
  });

  it("keeps every number with the same old text when all dates move on together", () => {
    const year = (a: number, b: number, other: string) => deck(
      box(2, `Plan ${b}`) + table(3, [["Results", "", ""], ["", `${a}`, `${b}`], ["Staff", "10", "12"]]) + box(4, other),
    );
    const next = carry(year(2025, 2026, "7"), year(2026, 2027, "7"));
    expect(next.spots.map((s) => s.ref.kind !== "chart" && s.ref.old)).toEqual(expect.arrayContaining(["10", "12", "7"]));
    expect(next.spots.every((s) => s.holds === "number")).toBe(true);
    expect(next.spots).toHaveLength(3);
  });

  it("does not follow headings or names that differ only in a number", () => {
    const sheet = (head: string[]) => deck(table(2, [["", ...head], ["Staff", "10", "10"]]));
    expect(carry(sheet(["Plant 1", "Plant 2"]), sheet(["Plant 2", "Plant 1"])).spots).toEqual([]);
    expect(carry(sheet(["1", "2"]), sheet(["2", "1"])).spots).toEqual([]);
    const rows = (a: string, b: string) => deck(table(2, [["", "Sales"], [a, "10"], [b, "10"]]));
    expect(carry(rows("Store 12", "Store 13"), rows("Store 15", "Store 13")).spots).toEqual([]);
    const store = (name: string) => deck(box(2, name) + box(3, "41"));
    expect(carry(store("Store 12"), store("Store 15")).report).toMatchObject({ kept: 0, droppedCount: 2 });
    expect(carry(deck(box(2, "Store 12 sold 41")), deck(box(2, "Store 15 sold 41"))).spots).toEqual([]);
    const titled = (name: string) => deck(box(2, "Sales") + chartFrame(3, "c1"), { charts: [{ xml: chart(barChart(series(0, "B", [1], `<c:tx><c:v>${name}</c:v></c:tx>`))) }] });
    expect(carry(titled("Plant 1"), titled("Plant 2")).spots).toEqual([]);
  });

  it("does not carry a chart whose series changed, or unnamed series with other data", () => {
    const drawn = (name: string, values: number[]) => deck(box(2, "Sales") + chartFrame(3, "c1"), { charts: [{ xml: chart(barChart(series(0, "B", values, name ? `<c:tx><c:v>${name}</c:v></c:tx>` : ""))) }] });
    expect(carry(drawn("Europe", [1, 2, 3]), drawn("Europe", [2, 3, 4])).spots).toHaveLength(1);
    expect(carry(drawn("Europe", [1, 2, 3]), drawn("Asia", [1, 2, 3])).spots).toEqual([]);
    expect(carry(drawn("", [1, 2, 3]), drawn("", [1, 2, 3])).spots).toHaveLength(1);
    expect(carry(drawn("", [1, 2, 3]), drawn("", [2, 3, 4])).spots).toEqual([]);
  });
});

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c().catch(() => {});
}, 120_000);

describe("replacing a stored file", () => {
  it("is its uploader's alone, keeps the choices and refuses choices from the old screen", async () => {
    const w = await workspace("New versions");
    cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
    const owner = await w.person("owner");
    const personId = await w.person("member");
    const me = w.actor(personId, "member");
    const metric = await w.metric(owner);
    await w.share(metric.id, personId);
    const id = await uploadOwnPowerpoint(me, { name: "Board.pptx", bytes: deck(box(2, "Revenue 41") + box(3, "7 %")) });
    const [first] = await listOwnPowerpointPlaces(me, id);
    await saveFillSpots(me, id, first.places.map((p) => ({ holds: "number", ref: p.ref, metric: metric.id, rule: "chosen" })));
    const stale = (await mappingScreen(me, id)).version;
    const next = { name: "Board 2.pptx", bytes: deck(box(2, "Revenue 41") + box(3, "8 %")) };

    await expect(replaceOwnPowerpoint(w.actor(owner), id, next)).rejects.toThrow("not there");
    await expect(replaceOwnPowerpoint(w.actor(personId, "guest"), id, next)).rejects.toThrow(Forbidden);
    await expect(replaceOwnPowerpoint(me, id, { name: "x.pptx", bytes: new TextEncoder().encode("no zip") })).rejects.toThrow();
    expect(await getFillSpots(me, id)).toHaveLength(2);

    expect(await replaceOwnPowerpoint(me, id, next)).toMatchObject({ kept: 1, droppedCount: 1, addedCount: 1 });
    expect(await getFillSpots(me, id)).toMatchObject([{ metric: metric.id, ref: { old: "41" } }]);
    await expect(saveFillSpots(me, id, [], stale)).rejects.toThrow("new version");
  });
});
