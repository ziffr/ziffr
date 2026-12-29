// What a key or an assistant reaches of numbers offered by another Workspace (ticket #3809; GLOSSARY: Deck, Offered Metric,
// Access Key): neither the Offered Metric nor a calculation over it that programs may not read, although the creator sees both.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import type { KeyActor } from "./actor";
import { createDeckWithKey, deckDefinitionWithKey } from "./api-deck-write";
import { readDeckWithKey } from "./api-decks";
import { createDerivedMetric } from "./derived-metrics";
import { recomputeCalculatedMetric } from "./calculated-values";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { makeDeckAgain, makeMadeDeckFromSnapshot } from "./deck-write";
import { readDeck } from "./deck-read";
import { assertSeesForCopy } from "./offered-copies";
import { showSnapshot, takeSnapshot } from "./snapshots";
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
    const { secret } = await createAccessKey(s.mine, { name: "Assistant", scopes: ["decks:write", "decks:read"], expiresOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) });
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
});
