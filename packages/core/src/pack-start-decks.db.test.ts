// Pack set-up making the decks Ziffr makes, against the real database (specs 0068 and 0069; GLOSSARY: Pack, Deck
// Template, Slot, Deck Description, Slide Type): the Sales forecast and Board meeting Packs set up whole and every
// slide of their ziffr.deck-template/4 deck filled, and who is refused. The switch is on for this file.
// ZIFFR_DECK_DRAWINGS=<folder> also writes each deck's drawing there, filled with Sample Data, to picture it from.
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { drawDeck } from "./deck-drawing/draw-deck";
import { SLIDE_TYPES } from "./deck-drawing/slides/index";
import { readDeck } from "./deck-read";
import { listDeckTemplates } from "./deck-templates";
import { makeDeckFromTemplate } from "./deck-write";
import { packSample } from "./pack-sample";
import { saveSeriesRows } from "./metrics";
import { startDrawing, startOptions, startPackStep } from "./pack-start";
import { defaultChoices, startSteps, type StartChoices } from "./pack-start-steps";
import { periodLabel } from "./periods";
import { workspace } from "./test/db-fixtures";
import { themeFor } from "./themes";
import { getMetrics } from "./workspace-data";

vi.mock("./made-decks-on", () => ({ MADE_DECKS_ON: true }));
const noSlides = vi.hoisted(() => ({ on: false }));
vi.mock("./deck-template-slides", async (original) => {
  const real = await original<typeof import("./deck-template-slides")>();
  return {
    ...real,
    describeFromTemplate: (...args: Parameters<typeof real.describeFromTemplate>) => {
      if (noSlides.on) throw new real.NoSlide();
      return real.describeFromTemplate(...args);
    },
  };
});
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const DRAWINGS = process.env.ZIFFR_DECK_DRAWINGS;
const PEOPLE = ["Sara Lind", "Tom Berger", "Mina Okafor"];
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

/** A Pack set up whole in a new Workspace, with three lines of each Repeat. */
async function setUp(packId: string) {
  const w = await workspace("Decks");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner", { email: `owner-${randomUUID().slice(0, 8)}@example.test` });
  const by = w.actor(owner);
  const options = await startOptions(by, { included: packId });
  const steps = startSteps(options.declarations, options.room);
  const lines = steps.flatMap((s) => (s.step === "lines" ? PEOPLE.map((name) => ({ repeat: s.repeat, person: { who: "new" as const, name, email: `p-${randomUUID().slice(0, 8)}@example.test` } })) : []));
  const choices: StartChoices = { ...defaultChoices(steps), lines, confirmed: { assistantTexts: true } };
  let step = await startPackStep(by, { included: packId }, choices);
  for (let i = 0; !step.done && i < 20; i++) step = await startPackStep(by, { included: packId }, choices, step.run);
  if (!step.done) throw new Error("The Pack was not set up.");
  return { w, by, result: step.result };
}

/** Records the Sample Data of the Pack's own preview for every Metric that takes values: each takes the series of the
 * entry its name holds, and the lines of a Repeat the Sample lines A, B and C in turn. */
async function fillWithSamples(w: Awaited<ReturnType<typeof workspace>>, by: Actor, packId: string) {
  const { pack, metrics: entries } = (await startDrawing(by, { included: packId })).sample;
  const sample = packSample(pack, entries).data;
  const metrics = await getMetrics(w.id);
  const lines = new Map<string, number>();
  for (const m of metrics) {
    if (m.formula) continue;
    const entry = entries.filter((e) => m.name.toLowerCase().includes(e.name.toLowerCase())).sort((a, b) => b.name.length - a.name.length)[0];
    if (!entry) continue;
    const line = lines.get(entry.key) ?? 0;
    lines.set(entry.key, line + 1);
    const name = entry.repeat === null ? entry.name : `${entry.name}, ${entry.repeat} ${"ABC"[line % 3]}`;
    const from = sample.metrics.find((s) => s.name === name)!;
    for (const p of (sample.series[from.slug] ?? []).slice(-14)) await w.value(m.id, p.period, p.value);
    const targets = (sample.targets[from.id] ?? []).slice(-14);
    if (targets.length) await saveSeriesRows(by, m.id, "target", targets.map((t) => ({ period: t.period, value: t.value })), "Sample targets");
  }
}

describe.each([
  ["ziffr/sales-forecast", "Weekly forecast meeting", 11],
  ["ziffr/board-meeting", "Quarterly board meeting", 9],
])("%s with decks Ziffr makes", (packId, name, slides) => {
  it("is set up with its one made deck, every slide filled", async () => {
    const { w, by } = await setUp(packId);
    const decks = (await db().from("decks").select("id, name, made").eq("workspace_id", w.id)).data!;
    expect(decks.map((d) => [d.name, d.made])).toEqual([[name, true]]);
    // Both templates of the Pack are offered, and the one that lists Slide Types says so.
    expect((await listDeckTemplates(by)).map((t) => [t.name, t.made]).sort((a, b) => Number(a[1]) - Number(b[1]))).toEqual([[name, false], [name, true]]);
    await fillWithSamples(w, by, packId);
    const read = await readDeck(by, decks[0]!.id as number);
    const { description } = read.deck;
    expect(read.leftOut).toBe(0);
    expect(description.slides).toHaveLength(slides);
    expect(description.slides.at(-1)!.type).toBe("about");
    const theme = themeFor(read.data.themes, read.deck.themeId)!;
    const latest = Object.values(read.data.series).flatMap((s) => s.map((p) => p.period)).sort().at(-1)!;
    const input = {
      name: read.deck.name, design: description.design, emphasis: description.emphasis, slides: description.slides, data: read.data,
      theme: { tokens: theme.tokens, slides: theme.slides }, footer: read.deck.footer,
      period: periodLabel(latest, read.data.metrics[0]!.period, read.data.yearStart), date: "30 November 2026", today: new Date().toISOString().slice(0, 10),
    };
    const facts = { ...input, footer: "", agenda: [], listed: read.data.metrics.map((m) => m.id), address: null };
    const cannot = description.slides.flatMap((s) => {
      const filled = SLIDE_TYPES[s.type]!.fill(s, read.data, facts as never);
      return "cannot" in filled ? [`${s.id} ${s.type}: ${filled.cannot}`] : [];
    });
    expect(cannot).toEqual([]);
    const drawing = drawDeck(input);
    if (DRAWINGS) {
      mkdirSync(DRAWINGS, { recursive: true });
      writeFileSync(path.join(DRAWINGS, `${packId.split("/")[1]}.json`), JSON.stringify(drawing));
    }
  });

  it("is set up without a deck of which no slide can be made, and says so", async () => {
    noSlides.on = true;
    try {
      const { w, result } = await setUp(packId);
      expect(result.decks).toEqual([]);
      expect(result.leftOut).toContainEqual({ name, why: "None of its slides can be made from these numbers." });
      expect((await db().from("decks").select("id").eq("workspace_id", w.id)).data).toEqual([]);
    } finally {
      noSlides.on = false;
    }
  });

  it("makes no deck for a person who does not see a Metric that fills a Slot", async () => {
    const { w, by } = await setUp(packId);
    const template = (await db().from("team_templates").select("id, slots").eq("workspace_id", w.id).eq("kind", "deck").not("body->made", "is", null).single()).data!;
    // A member who joins afterwards has been shared nothing.
    const member = w.actor(await w.person("member"));
    const metrics = await getMetrics(w.id);
    const fills = (template.slots as { suggests: string }[]).map(() => [metrics[0]!.id]);
    const before = (await db().from("decks").select("id").eq("workspace_id", w.id)).data!.length;
    await expect(makeDeckFromTemplate(member, { template: template.id as number, fills })).rejects.toThrow(Forbidden);
    await expect(makeDeckFromTemplate(by, { template: template.id as number, fills: [] })).rejects.toThrow(Forbidden);
    expect((await db().from("decks").select("id").eq("workspace_id", w.id)).data!.length).toBe(before);
  });
});
