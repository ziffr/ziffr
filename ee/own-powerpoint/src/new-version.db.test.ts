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

/** A file of two slides. */
function twoSlides(first: string, second: string) {
  const ns = `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"`;
  const link = (n: number) => `<Relationship Id="rId${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${n}.xml"/>`;
  return deck(first, { extra: {
    "ppt/presentation.xml": `<p:presentation ${ns}><p:sldIdLst><p:sldId id="256" r:id="rId1"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst></p:presentation>`,
    "ppt/_rels/presentation.xml.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${link(1)}${link(2)}</Relationships>`,
    "ppt/slides/slide2.xml": `<p:sld ${ns}><p:cSld><p:spTree>${second}</p:spTree></p:cSld></p:sld>`,
  } });
}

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

  it("keeps a place whose words and old text are the same, and one whose number alone changed", () => {
    expect(carry(slide("Revenue", "41"), slide("Revenue", "41")).report).toMatchObject({ kept: 2, droppedCount: 0, addedCount: 0 });
    // The month moves on: the number stays, the date word is another one now.
    const moved = carry(slide("Revenue", "41"), slide("Revenue", "41", "November 2026"));
    expect(moved.spots.map((s) => s.holds)).toEqual(["number"]);
    expect(moved.report.dropped).toEqual(["Slide 1, Text box 1: October 2026"]);
    expect(moved.report.added).toEqual(["Slide 1, Text box 1: November 2026"]);
    expect(carry(slide("Revenue", "41"), slide("Revenue", "42")).report).toMatchObject({ kept: 2, changed: ["Slide 1, Text box 2: 41 → 42"], changedCount: 1, droppedCount: 0 });
  });

  it("drops everything on a slide whose words changed, also when the numbers did not", () => {
    expect(carry(slide("Revenue", "41"), slide("Costs", "41")).report).toMatchObject({ kept: 0, droppedCount: 2, addedCount: 2 });
    // Two labels swapped between their boxes.
    const two = (a: string, b: string) => deck(box(2, a) + box(3, "5") + box(4, b) + box(5, "5"));
    expect(carry(two("Revenue", "Costs"), two("Costs", "Revenue")).spots).toEqual([]);
    // Another unit on a number beside it.
    expect(carry(deck(box(2, "Sales 5 of 7 %")), deck(box(2, "Sales 5 of 7 €"))).spots).toHaveLength(0);
  });

  it("keeps a choice where only the number changed inside a sentence or a table", () => {
    const said = (text: string) => deck(box(2, text));
    const next = carry(said("Revenue grew to 41 M, up +5 % with 7 new clients"), said("Revenue grew to 45 M, up -2 % with 9 new clients"));
    expect(next.spots.map((s) => s.ref.kind !== "chart" && s.ref.old)).toEqual(["45 M", "-2 %", "9"]);
    expect(next.report).toMatchObject({ kept: 3, changedCount: 3, droppedCount: 0, addedCount: 0 });
    // Numbers that change places in one sentence are followed by their order.
    expect(carry(said("from 41 M to 45 M"), said("from 45 M to 41 M")).spots.map((s) => s.ref.kind !== "chart" && s.ref.old)).toEqual(["45 M", "41 M"]);
    const sheet = (a: string, b: string) => deck(table(2, [["", "Plan", "Actual"], ["Staff", a, "10"], ["Teams", "3", b]]));
    expect(carry(sheet("10", "4"), sheet("12", "5")).report).toMatchObject({ kept: 4, changedCount: 2, droppedCount: 0 });
  });

  it("drops a changed number where the words changed, it may be a name, or another unit stands by it", () => {
    const said = (text: string) => deck(box(2, text));
    const none = (a: string, b: string) => expect(carry(said(a), said(b)).spots).toEqual([]);
    none("We sold 41 units", "We shipped 45 units");
    none("Store 12 is open", "Store 15 is open");
    // Numbers without a unit that change places may be what says which figure is which.
    none("phase 2 revenue 41 M, phase 3 revenue 50 M", "phase 3 revenue 41 M, phase 2 revenue 50 M");
    none("Stand at Gate No. 7", "Stand at Gate No. 8");
    none("about 900 k visits", "about 1.1 M visits");
    none("Founded in 2025 with 41 staff", "Founded in 2026 with 41 people");
  });

  it("drops a changed number that could be another place's, and keeps the unchanged one beside it", () => {
    const lines = (a: string, b: string) => deck(textBox(2, paragraph(run(a)) + paragraph(run(b))) + box(3, "Sales"));
    expect(carry(lines("10 %", "20 %"), lines("20 %", "10 %")).spots).toEqual([]);
    expect(carry(lines("10 %", "20 %"), lines("10 %", "25 %")).spots).toHaveLength(1);
    const rows = (a: string) => deck(table(2, [["Team", "Sales"], ["Staff", a], ["Staff", "20"]]));
    expect(carry(rows("10"), rows("11")).report).toMatchObject({ kept: 1, changedCount: 0, droppedCount: 1 });
    const columns = (a: string) => deck(table(2, [["", "Plan", "Plan"], ["Staff", a, "20"]]));
    expect(carry(columns("10"), columns("11")).report).toMatchObject({ kept: 1, changedCount: 0, droppedCount: 1 });
    // Two slides that read alike carry nothing for the one that changed.
    const twice = (a: string) => twoSlides(box(2, "Sales") + box(3, a), box(2, "Sales") + box(3, "7"));
    expect(carry(twice("5"), twice("9")).report).toMatchObject({ kept: 1, changedCount: 0, droppedCount: 1 });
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

    expect(await replaceOwnPowerpoint(me, id, next)).toMatchObject({ kept: 2, changedCount: 1, droppedCount: 0, addedCount: 0 });
    expect(await getFillSpots(me, id)).toMatchObject([{ metric: metric.id, ref: { old: "41" } }, { metric: metric.id, ref: { old: "8 %" } }]);
    await expect(saveFillSpots(me, id, [], stale)).rejects.toThrow("new version");
  });
});
