// What a key or an assistant reaches of numbers offered by another Workspace (ticket #3809; GLOSSARY: Deck, Offered Metric,
// Access Key): neither the Offered Metric nor a calculation over it that programs may not read, although the creator sees both.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import { Forbidden, type KeyActor } from "./actor";
import { createDeckWithKey, deckDefinitionWithKey } from "./api-deck-write";
import { readDeckWithKey } from "./api-decks";
import { createDerivedMetric } from "./derived-metrics";
import { recomputeCalculatedMetric } from "./calculated-values";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { makeDeckAgain, makeDeckFromDashboard, makeMadeDeckFromSnapshot } from "./deck-write";
import { readDeck } from "./deck-read";
import { assertSeesForCopy } from "./offered-copies";
import { showSnapshot, takeSnapshot } from "./snapshots";
import { listSavedAnalysesWithKey, saveAnalysisWithKey } from "./api-saved-analyses";
import { saveToPool } from "./dashboards";
import { saveDeckTemplate } from "./templates";
import { must, offeredSetup } from "./test/offered-fixtures";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(async () => {
  process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 95).toString("base64");
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
});
afterEach(async () => {
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
}, 120_000);

describe("decks and numbers closed to programs", () => {
  it("gives a key no slide of a calculation over offered numbers, and writes none", async () => {
    const s = await offeredSetup(cleanups);
    await s.offer({ allow_calculations: true, beyond_members: false });
    const made = await createDerivedMetric(s.mine, { name: "Doubled", formula: `{offered:${s.metric.id}} * 2` });
    const records = [s.own.id, made.id].flatMap((m, i) => [
      { id: `shape:${i}`, typeName: "shape", type: "frame", parentId: "page:page", x: i * 100, y: 0, props: { name: `S${i}` }, meta: {} },
      { id: `shape:${i}w`, typeName: "shape", type: "ziffr-widget", parentId: `shape:${i}`, x: 0, y: 1, props: { metricIds: [m], settings: "{}", template: "line" }, meta: {} },
    ]);
    const old = (await must(db().from("decks").insert({ name: "Old", owner_id: s.member, workspace_id: s.target, document: { store: Object.fromEntries(records.map((r) => [r.id, r])) } }).select("id").single()))!.id as number;
    const { secret } = await createAccessKey(s.mine, { name: "Assistant", scopes: ["decks:write", "decks:read", "metrics:read"], expiresOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) });
    const key = (await actorForSecret(secret)) as KeyActor;

    // The person's own deck holds both.
    await expect(assertSeesForCopy({ ...s.mine, viaKey: true }, [s.metric.id])).rejects.toThrow();
    const full = await makeDeckAgain(s.mine, old);
    const slideIds = async () => (await readDeck(s.mine, full)).deck.description.slides.flatMap((x) => x.metrics);
    expect(await slideIds()).toContain(made.id);

    const definition = await deckDefinitionWithKey(key, full);
    expect(definition.slides.flatMap((x) => x.metrics)).not.toContain(made.slug);
    const { read } = await readDeckWithKey(key, full);
    expect(read.deck.description.slides.flatMap((x) => x.metrics)).not.toContain(made.id);
    expect(read.data.metrics.map((m) => m.id)).not.toContain(made.id);

    const { id } = await createDeckWithKey(key, { from: "deck", deck_id: old });
    const stored = (await must(db().from("decks").select("document").eq("id", id).single()))!.document;
    expect(JSON.stringify(stored)).not.toContain(`[${made.id}]`);
    expect((stored as { slides: { metrics: number[] }[] }).slides.flatMap((x) => x.metrics)).not.toContain(made.id);
  });

  it("cuts such a calculation from a Snapshot slide for a key, and leaves it for the person", async () => {
    const s = await offeredSetup(cleanups);
    await s.offer({ allow_calculations: true, beyond_members: false });
    const made = await createDerivedMetric(s.mine, { name: "Doubled", formula: `{offered:${s.metric.id}} * 2` });
    await recomputeCalculatedMetric(made.id);
    const board = await createDashboard(s.mine, "Numbers");
    await placeWidget(s.mine, board, { type: "spec", template: "number", metricIds: [s.own.id] });
    await placeWidget(s.mine, board, { type: "spec", template: "number", metricIds: [made.id] });
    const snap = await takeSnapshot(s.mine, board, { kind: "month", start: "2026-01-01" });
    await showSnapshot(s.mine, snap);
    const deck = await makeMadeDeckFromSnapshot(s.mine, snap);
    const { secret } = await createAccessKey(s.mine, { name: "Assistant", scopes: ["decks:read"], expiresOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) });
    const key = (await actorForSecret(secret)) as KeyActor;

    expect(JSON.stringify((await readDeck(s.mine, deck, { forFile: true })).kept)).toContain(made.slug);
    const { read } = await readDeckWithKey(key, deck);
    expect(JSON.stringify(read)).not.toContain(made.slug);
    expect(JSON.stringify(read)).not.toContain("Doubled");
    expect(Object.keys(read.kept ?? {})).toHaveLength(1);
  });

  it("makes no slides for a key from a dashboard, a widget or a template that would hold one, and saves no analysis of it", async () => {
    const s = await offeredSetup(cleanups);
    await s.offer({ allow_calculations: true, beyond_members: false });
    const made = await createDerivedMetric(s.mine, { name: "Doubled", formula: `{offered:${s.metric.id}} * 2` });
    await recomputeCalculatedMetric(made.id);
    const board = await createDashboard(s.mine, "Numbers");
    const widget = await placeWidget(s.mine, board, { type: "spec", template: "number", metricIds: [made.id] });
    const { secret } = await createAccessKey(s.mine, { name: "Assistant", scopes: ["decks:write", "decks:read", "dashboards:read", "dashboards:write", "metrics:read"], expiresOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) });
    const key = (await actorForSecret(secret)) as KeyActor;
    const count = async () => (await must(db().from("decks").select("id").eq("workspace_id", s.target)))!.length;

    // The person may make a deck of it; their key may not.
    await makeDeckFromDashboard(s.mine, board);
    const plain = await makeDeckFromDashboard(s.mine, await (async () => {
      const b = await createDashboard(s.mine, "Own");
      await placeWidget(s.mine, b, { type: "spec", template: "number", metricIds: [s.own.id] });
      return b;
    })());
    const template = await saveDeckTemplate(s.mine, { deckId: plain, name: "One number", description: "", labels: [], choices: {} });
    const before = await count();
    await expect(createDeckWithKey(key, { from: "dashboard", dashboard_id: board })).rejects.toThrow("you cannot see");
    await expect(createDeckWithKey(key, { from: "widget", widget_id: widget })).rejects.toBeInstanceOf(Forbidden);
    await expect(createDeckWithKey(key, { from: "template", template_id: template, fills: [[made.slug]] })).rejects.toBeInstanceOf(Forbidden);
    expect(await count()).toBe(before);
    // The same key and template with a number programs may read: the refusals above are about the Metric, not the key.
    await createDeckWithKey(key, { from: "template", template_id: template, fills: [[s.own.slug]] });

    await saveToPool(s.mine, { type: "spec", template: "line", metricIds: [made.id] }, "Mine");
    await expect(saveAnalysisWithKey(key, { name: "x", method: "forecast", slots: { metric: [made.slug] } })).rejects.toBeInstanceOf(Forbidden);
    expect(JSON.stringify(await listSavedAnalysesWithKey(key))).not.toContain(made.slug);
  });
});
