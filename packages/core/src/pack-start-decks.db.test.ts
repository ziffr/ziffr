// Pack set-up making the decks Ziffr makes, against the real database (specs 0068 and 0069; GLOSSARY: Pack, Deck
// Template, Slot, Deck Description, Slide Type): the Sales forecast and Board meeting Packs set up whole and every
// slide of their ziffr.deck-template/4 deck filled, and who is refused. The switch is on for this file.
// ZIFFR_DECK_DRAWINGS=<folder> also writes each deck's drawing there, filled with Sample Data, to picture it from.
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { drawDeck } from "./deck-drawing/draw-deck";
import { SLIDE_TYPES } from "./deck-drawing/slides/index";
import { readDeck } from "./deck-read";
import { listDeckTemplates } from "./deck-templates";
import { makeDeckFromTemplate } from "./deck-write";
import { bundledPacks } from "./included-packs";
import { packSample, type PackSampleEntry } from "./pack-sample";
import { startOptions, startPackStep } from "./pack-start";
import { defaultChoices, startSteps, type StartChoices } from "./pack-start-steps";
import { periodLabel } from "./periods";
import { workspace } from "./test/db-fixtures";
import { themeFor } from "./themes";
import { getMetrics } from "./workspace-data";

vi.mock("./made-decks-on", () => ({ MADE_DECKS_ON: true }));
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
  expect(step.done).toBe(true);
  return { w, by };
}

/** Records Sample Data for every Metric that takes values: each takes the series of the Sample Metric whose name it
 * starts with, and a line of a Repeat its own share of it. */
async function fillWithSamples(w: Awaited<ReturnType<typeof workspace>>, packId: string) {
  const pack = bundledPacks().get(packId)!;
  const entries = (pack.contents.metrics ?? []).map((m) => ({ key: m.key, ...m.metric }) as unknown as PackSampleEntry);
  const sample = packSample(packId, entries).data;
  const metrics = await getMetrics(w.id);
  const lines = new Map<string, number>();
  for (const m of metrics) {
    if (m.formula) continue;
    const from = sample.metrics.filter((s) => m.name.toLowerCase().includes(s.name.toLowerCase())).sort((a, b) => b.name.length - a.name.length)[0];
    if (!from) continue;
    const line = lines.get(from.name) ?? 0;
    lines.set(from.name, line + 1);
    const parts = metrics.filter((x) => !x.formula && x.name.toLowerCase().includes(from.name.toLowerCase())).length;
    const points = (sample.series[from.slug] ?? []).slice(-14);
    for (const [i, p] of points.entries()) {
      const share = parts > 1 ? (1 / parts) * (1 + (line - 1) * 0.18 + ((i + line) % 3) * 0.04) : 1;
      await w.value(m.id, p.period, Math.round(p.value * share));
    }
    const targets = (sample.targets[from.id] ?? []).slice(-14);
    if (targets.length) expect((await db().from("targets").insert(targets.map((t) => ({ metric_id: m.id, period_start: t.period, value: t.value, workspace_id: w.id })))).error).toBeNull();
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
    // The template that lists Slide Types is not offered among those with drawn slides.
    expect((await listDeckTemplates(by)).map((t) => t.name)).toEqual([name]);
    await fillWithSamples(w, packId);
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
