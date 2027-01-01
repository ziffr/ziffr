// The Sections of a Dashboard on a deck Ziffr makes, against the database (GLOSSARY: Section, Deck, Snapshot Part, View Link): what is stored, what each reader's line says, that somebody
// who sees only a part gets nothing that was worded about the whole, and that a deck too long is refused before anything is made.
import type { DeckDescription, SlideDescription } from "@ziffr/pack/deck-description";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { createDashboard, placeWidget, saveLayout, updateWidget } from "./dashboards";
import { db } from "./db";
import { drawDeck } from "./deck-drawing/draw-deck";
import { readDeck, type ReadDeck } from "./deck-read";
import { DeckTooLong } from "./deck-sections";
import { addSnapshotToMadeDeck, makeDeckFromDashboard, makeMadeDeckFromSnapshot, saveMadeDeck } from "./deck-write";
import { share } from "./sharing";
import { showSnapshot, takeSnapshot } from "./snapshots";
import { STARTER_THEME } from "./standard-themes";
import { workspace } from "./test/db-fixtures";
import { saveWorkflow } from "./workflows";
import { listVersions, restoreVersion } from "./version-history";
import { createViewLink, openViewLink } from "./view-links";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); }, 120_000);

const october = { kind: "month", start: "2026-10-01" };
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const stored = async (deck: number) => (await db().from("decks").select("document").eq("id", deck).single()).data!.document as DeckDescription;
const sections = (d: DeckDescription) => d.slides.filter((s): s is SlideDescription<"section"> => s.type === "section");

/** The words on every slide, as the screen draws them for this reader. */
function drawnWords(read: ReadDeck): string {
  const { description: d } = read.deck;
  return JSON.stringify(drawDeck({
    name: read.deck.name, design: d.design, emphasis: d.emphasis, slides: d.slides, data: read.data, ...(read.kept ? { kept: Object.fromEntries(Object.entries(read.kept).map(([id, k]) => [id, { ...k, line: "", period: k.label }])) } : {}),
    theme: STARTER_THEME, footer: null, period: "October 2026", date: "1 November 2026", today: "2026-11-01",
  }).slides);
}

/** Sara's Dashboard: the Section "Sales" over Revenue and Payroll, and "Costs" over Rent alone. Ben is a Viewer of it who sees Revenue only. */
async function setUp() {
  const w = await workspace("Deck Sections"); cleanups.push(w.cleanup);
  const sara = await w.person("owner"), ben = await w.person("member");
  const owner = w.actor(sara), reader = w.actor(ben, "member");
  const revenue = await w.metric(sara, { name: "Revenue", target_min: 150 }), payroll = await w.metric(sara, { name: "Payroll", target_min: 9000 }), rent = await w.metric(sara, { name: "Rent" });
  for (const [m, v] of [[revenue, 100], [payroll, 4321], [rent, 77]] as const) await w.value(m.id, "2026-10-01", v);
  const dash = await createDashboard(owner, "Month");
  const bar = (title: string) => placeWidget(owner, dash, { type: "spec", template: "section", metricIds: [], title });
  const card = (id: number) => placeWidget(owner, dash, { type: "metric", id });
  const sales = await bar("Sales"), a = await card(revenue.id), b = await card(payroll.id), costs = await bar("Costs"), c = await card(rent.id);
  await saveLayout(owner, dash, [[sales, 0, 0, 12, 1], [a, 0, 1, 6, 5], [b, 6, 1, 6, 5], [costs, 0, 6, 12, 1], [c, 0, 7, 6, 5]].map(([i, x, y, width, h]) => ({ i: String(i), x: x!, y: y!, w: width!, h: h! })));
  return { w, sara, ben, owner, reader, revenue, payroll, rent, dash, sales, costs, card, bar };
}

/** Puts words of one's own on the Section "Sales". */
const ownWords = (t: Awaited<ReturnType<typeof setUp>>, words: string) => updateWidget(t.owner, t.sales, { settings: { sectionLine: "words", sectionWords: words } });

describe("a deck of a Dashboard with Sections", () => {
  it("stores ids and choices, never a line, and words the line for whoever reads it", async () => {
    const t = await setUp();
    const deck = await makeDeckFromDashboard(t.owner, t.dash);
    const kept = await stored(deck);
    expect(kept.slides.map((s) => s.type).slice(0, 4)).toEqual(["cover", "section-summary", "section", "section"]);
    expect(JSON.stringify(kept.slides)).not.toMatch(/Revenue|Payroll|below target|4321/);
    const read = await readDeck(t.owner, deck);
    expect(read.leftOut).toBe(0);
    expect(drawnWords(read)).toContain("2 of 2 below target");

    await t.w.value(t.revenue.id, "2026-11-01", 500);
    expect(drawnWords(await readDeck(t.owner, deck))).toContain("1 of 2 below target");
  });

  it("leaves out the Sections the person leaves out", async () => {
    const t = await setUp();
    const kept = await stored(await makeDeckFromDashboard(t.owner, t.dash, { leaveOut: [t.costs, "x", -1] }));
    expect(sections(kept).map((s) => s.options.name)).toEqual(["Sales"]);
    expect(kept.slides.some((s) => s.type === "section-summary")).toBe(false);
  });

  it("refuses more slides than a deck takes, names the Sections and makes nothing", async () => {
    const t = await setUp();
    // Each Section goes on over one slide, so 42 Sections are too many.
    const at = { x: 0, w: 12 };
    const items: { i: string; x: number; y: number; w: number; h: number }[] = [];
    for (let n = 0; n < 40; n++) {
      items.push({ i: String(await t.bar(`Part ${n + 1}`)), ...at, y: 20 + n * 6, h: 1 }, { i: String(await t.card(t.rent.id)), ...at, y: 21 + n * 6, h: 5 });
    }
    await saveLayout(t.owner, t.dash, items);
    const decks = async () => (await db().from("decks").select("id").eq("workspace_id", t.w.id)).data!.length;
    const refused = await makeDeckFromDashboard(t.owner, t.dash).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(DeckTooLong);
    const { sections: choice } = refused as DeckTooLong;
    expect(choice).toHaveLength(42);
    expect(await decks()).toBe(0);
    await makeDeckFromDashboard(t.owner, t.dash, { leaveOut: choice.slice(20).map((s) => s.id) });
    expect(await decks()).toBe(1);

    const snap = await takeSnapshot(t.owner, t.dash, october); await showSnapshot(t.owner, snap);
    await expect(makeMadeDeckFromSnapshot(t.owner, snap)).rejects.toBeInstanceOf(DeckTooLong);
    expect(await decks()).toBe(1);
  }, 120_000);
});

describe("a deck with a late value, for people outside", () => {
  // A Schedule reaches only so far back: on a later day the months before the Snapshot's would no longer count as late.
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-20T12:00:00Z")); });
  afterEach(() => { vi.useRealTimers(); });

  /** Revenue is asked from Ben and long overdue. */
  async function overdue() {
    const t = await setUp();
    const flow = await saveWorkflow(t.owner, null, "Close", { dueWorkingDays: 2, steps: [] });
    await db().from("metrics").update({ workflow_id: flow, created_at: "2020-01-06T10:00:00Z" }).throwOnError().eq("id", t.revenue.id);
    await t.w.token(t.revenue.id, t.ben, { created_at: "2020-01-06T10:00:00Z" });
    return t;
  }

  it.each([false, true])("names nothing late in a mail or a file (from a Snapshot: %s)", async (frozen) => {
    const t = await overdue();
    let deck: number;
    if (frozen) {
      const snap = await takeSnapshot(t.owner, t.dash, october); await showSnapshot(t.owner, snap);
      deck = await makeMadeDeckFromSnapshot(t.owner, snap);
    } else deck = await makeDeckFromDashboard(t.owner, t.dash);
    expect(drawnWords(await readDeck(t.owner, deck))).toContain("late");
    for (const opts of [{ forFile: true }, { forFile: true, mailTo: "x@example.com" }]) {
      const read = await readDeck(t.owner, deck, opts);
      expect(read.data.late).toBeUndefined();
      for (const k of Object.values(read.kept ?? {})) expect(k.data.late).toBeUndefined();
      expect(drawnWords(read)).not.toMatch(/\blate\b/);
    }
  });
});

describe("a deck of a Snapshot with Sections", () => {
  /** Sara's deck of the Snapshot, with her own words on the Section and a headline and an answer typed on its slide. */
  async function frozen() {
    const t = await setUp();
    await ownWords(t, "Payroll is the worry");
    const snap = await takeSnapshot(t.owner, t.dash, october); await showSnapshot(t.owner, snap);
    const deck = await makeMadeDeckFromSnapshot(t.owner, snap);
    const part = (await stored(deck)).slides.find((s) => s.type === "snapshot" && s.snapshot.part === t.sales)!;
    await saveMadeDeck(t.owner, deck, { slides: [{ id: part.id, headline: "Payroll eats the money" }] });
    // The Share of the Dashboard opens what it shows now: Ben sees less once it shows less (cutForBen).
    await share(t.owner, "dashboard", t.dash, t.ben, "viewer");
    await share(t.owner, "deck", deck, t.ben, "editor");
    return { ...t, snap, deck, part };
  }
  /** The same, but the live Dashboard no longer shows Payroll and Rent, so the Snapshot gives him Revenue only. */
  async function cutForBen() {
    const t = await frozen();
    await db().from("widgets").delete().eq("dashboard_id", t.dash).neq("template", "section").not("metric_ids", "cs", `{${t.revenue.id}}`);
    return t;
  }

  it("draws what the Snapshot kept, with the words typed on the Section, for who sees all of it", async () => {
    const t = await frozen();
    await t.w.value(t.revenue.id, "2026-10-01", 8888);
    const read = await readDeck(t.owner, t.deck);
    const words = drawnWords(read);
    expect(words).toContain("Payroll eats the money");
    expect(JSON.stringify(read.kept)).toContain("Payroll is the worry");
    expect(JSON.stringify(read.kept)).not.toContain("8888");
  });

  it("gives a reader who sees one card that card, and nothing that was typed about the whole", async () => {
    const t = await cutForBen();
    const read = await readDeck(t.reader, t.deck);
    const slide = read.deck.description.slides.find((s) => s.id === t.part.id)!;
    expect(slide).toMatchObject({ headline: null, answers: [] });
    expect(read.kept![t.part.id]).toMatchObject({ type: "section", metrics: [t.revenue.id], options: { line: { show: "problems" } } });
    expect(Object.keys(read.kept!)).toEqual([t.part.id]);
    // Neither in what is sent nor on a slide, the Summary included.
    for (const text of [JSON.stringify(read), drawnWords(read)]) expect(text).not.toMatch(/Payroll|4321|Costs|Rent|worry|eats/);
    expect(drawnWords(read)).toContain("1 of 1 below target");
    // The files are made from the same cut.
    expect(JSON.stringify(await readDeck(t.reader, t.deck, { forFile: true }))).not.toMatch(/Payroll|4321|Costs|Rent|worry|eats/);
  });

  it("does not let that reader write over, or bring back, words they are not shown", async () => {
    const t = await cutForBen();
    await expect(saveMadeDeck(t.reader, t.deck, { slides: [{ id: t.part.id, headline: "Mine" }] })).rejects.toBeInstanceOf(Forbidden);
    const { versions } = await listVersions(t.reader, "deck", t.deck);
    expect(JSON.stringify(versions)).not.toMatch(/Payroll|worry|eats/);
    await expect(restoreVersion(t.reader, versions.at(-1)!.id)).rejects.toThrow();
    expect((await stored(t.deck)).slides.find((s) => s.id === t.part.id)!.headline).toBe("Payroll eats the money");
  });

  it("cannot be added to a deck that would then be too long", async () => {
    const t = await frozen();
    const d = await stored(t.deck);
    const filler = d.slides.find((s) => s.type === "snapshot")!;
    const slides = [...d.slides.slice(0, -1), ...Array.from({ length: 39 - d.slides.length }, (_, i) => ({ ...filler, id: `sl_fill${i}` })), d.slides.at(-1)!];
    await db().from("decks").update({ document: { ...d, slides } }).eq("id", t.deck);
    await expect(addSnapshotToMadeDeck(t.owner, t.deck, t.snap)).rejects.toThrow(/40/);
    expect((await stored(t.deck)).slides).toHaveLength(39);
  });
});

describe("a View Link of a deck with Sections", () => {
  it.each([false, true])("carries no person's name from a heading, a line, a card or the cover (frozen: %s)", async (isFrozen) => {
    const t = await setUp();
    await db().from("profiles").update({ name: "Quentin Zephyr" }).eq("id", t.ben);
    const deck = await makeDeckFromDashboard(t.owner, t.dash);
    const d = await stored(deck);
    const slides = d.slides.map((s) => (s.type !== "section" ? s : {
      ...s, headline: "Quentin leads", kicker: "Of Quentin",
      options: { ...s.options, name: "Team Quentin", line: { show: "words", words: "Ask Quentin Zephyr" }, cards: s.options.cards!.map((c) => ({ ...c, title: "Quentin Zephyr sells" })) },
    }));
    const review: SlideDescription = {
      id: "sl_review", type: "review", metrics: [], options: { left: "Quentin did", right: "With Quentin", next: "Quentin next" }, headline: null, hidden: false,
      answers: [{ question: "Who?", text: "Quentin Zephyr", writtenOn: "2026-10-01" }], says: "Quentin says",
    };
    const { error } = await db().from("decks").update({ document: { ...d, topic: "Quentin", subtitle: "By Quentin Zephyr", slides: [...slides.slice(0, -1), review, slides.at(-1)!] } }).eq("id", deck);
    expect(error).toBeNull();
    const open = async (showNames: boolean) => openViewLink(await createViewLink(t.owner, "deck", deck, { label: "Board", expires: inDays(7), frozen: isFrozen, showNames }));
    const without = (await open(false))!;
    expect(sections(without.document as DeckDescription)).toHaveLength(2);
    expect(JSON.stringify(without).match(/.{40}(quentin|zephyr).{30}/gi)).toBeNull();
    const [first] = sections((await open(true))!.document as DeckDescription);
    expect(first!.options).toMatchObject({ name: "Team Quentin", line: { words: "Ask Quentin Zephyr" }, cards: [{ title: "Quentin Zephyr sells" }, { title: "Quentin Zephyr sells" }] });
  });
});
