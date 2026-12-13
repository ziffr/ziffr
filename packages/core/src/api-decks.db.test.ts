// Decks for a key against the real database (ticket #2732; GLOSSARY: Deck, Access Key, Offered Metric, Audit Log): only
// the scope "decks:read" reads them, a Guest and another Workspace get nothing, a slide with a Metric the creator does not
// see is left out, an Offered Metric is there only while its Offer reaches beyond members and names no Workspace, and
// every file is recorded with the key and counted per day.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import { Forbidden, type Actor, type KeyActor, type Scope } from "./actor";
import { claimDeckFile, DECK_FILES_PER_DAY, DeckFileLimit, listDecksWithKey, readDeckWithKey, recordDeckFileWithKey } from "./api-decks";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";
import { must, offeredSetup, SECRET_NAME } from "./test/offered-fixtures";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(async () => {
  process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 32).toString("base64");
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
});
afterEach(async () => {
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
});

async function keyOf(actor: Actor, scopes: Scope[] = ["decks:read"]): Promise<KeyActor> {
  const { secret } = await createAccessKey(actor, { name: "Assistant", scopes, expiresOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) });
  return (await actorForSecret(secret)) as KeyActor;
}
const slide = (n: number, type: string, metrics: number[]) => ({ id: `sl_${n}`, type, metrics, options: {}, headline: null, hidden: false, answers: [] });
const deckOf = async (workspaceId: string, owner: string, slides: ReturnType<typeof slide>[], name = "Quarter") =>
  (await must(db().from("decks").insert({ name, made: true, owner_id: owner, workspace_id: workspaceId, document: { format: "ziffr.deck/1", design: "band", emphasis: "strong", slides } }).select("id").single()))!.id as number;

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member");
  const orders = await w.metric(ben, { name: "Orders" });
  const hidden = await w.metric(sara, { name: "Payroll secret" });
  await w.value(orders.id, "2026-01-01", 3); await w.value(hidden.id, "2026-01-01", 91919);
  const deck = await deckOf(w.id, ben, [slide(1, "cover", []), slide(2, "table", [orders.id]), slide(3, "table", [hidden.id])]);
  const key = await keyOf(w.actor(ben, "member"));
  return { w, sara, ben, orders, hidden, deck, key };
}

describe("decks for a key", () => {
  it("lists and reads the creator's decks, with every slide of a deck they own", async () => {
    const { key, deck } = await setup();
    expect((await listDecksWithKey(key)).items).toEqual([expect.objectContaining({ id: deck, name: "Quarter", path: `/decks/${deck}` })]);
    const { read } = await readDeckWithKey(key, deck);
    // The owner of a deck sees every Metric on it (#2949): nothing is left out of the creator's own deck.
    expect(read.leftOut).toBe(0);
    expect(JSON.stringify(read)).toContain("Orders");
    expect(JSON.stringify(read)).toContain("Payroll secret");
  });

  it("gives nothing without the scope, to a Guest, or for a deck the creator has no role on", async () => {
    const { w, sara, deck, key } = await setup();
    const other = await keyOf(w.actor(sara, "owner"), ["metrics:read", "dashboards:read"]);
    await expect(listDecksWithKey(other)).rejects.toThrow(/decks:read/);
    await expect(readDeckWithKey(other, deck)).rejects.toThrow(/decks:read/);
    await expect(recordDeckFileWithKey(other, { id: deck, name: "Quarter" })).rejects.toThrow(/decks:read/);
    const guest = await w.person("guest");
    await must(db().from("shares").insert({ workspace_id: w.id, object_type: "deck", object_id: deck, user_id: guest, role: "viewer" }));
    await expect(createAccessKey(w.actor(guest, "guest"), { name: "G", scopes: ["decks:read"], expiresOn: "2099-01-01" })).rejects.toThrow();
    await expect(readDeckWithKey({ ...key, personId: guest, role: "guest" }, deck)).rejects.toBeInstanceOf(Forbidden);
    await expect(listDecksWithKey({ ...key, personId: guest, role: "guest" })).rejects.toBeInstanceOf(Forbidden);
    const stranger = await w.person("member");
    const theirs = await keyOf(w.actor(stranger, "member"));
    expect((await listDecksWithKey(theirs)).items).toEqual([]);
    await expect(readDeckWithKey(theirs, deck)).rejects.toBeInstanceOf(Forbidden);
  });

  it("does not reach a deck of another Workspace", async () => {
    const a = await setup(); const b = await setup();
    await expect(readDeckWithKey(b.key, a.deck)).rejects.toBeInstanceOf(Forbidden);
    expect((await listDecksWithKey(b.key)).items.map((d) => d.id)).toEqual([b.deck]);
  });

  it("holds an Offered Metric back while its Offer is for members only, and never names where it comes from", async () => {
    const s = await offeredSetup(cleanups); await s.offer();
    const deck = await deckOf(s.target, s.member, [slide(1, "cover", []), slide(2, "table", [s.metric.id])]);
    const key = await keyOf(s.mine);
    const closed = JSON.stringify((await readDeckWithKey(key, deck)).read);
    expect(closed).not.toContain(SECRET_NAME);
    await must(db().from("offers").update({ beyond_members: true }).eq("metric_id", s.metric.id));
    const open = JSON.stringify((await readDeckWithKey(key, deck)).read);
    expect(open).toContain(SECRET_NAME);
    expect(open).not.toContain("Source dept");
  });

  it("records each file with the key and stops at the day's limit", async () => {
    const { w, ben, deck, key } = await setup();
    await recordDeckFileWithKey(key, { id: deck, name: "Quarter" });
    const events = await must(db().from("audit_events").select("kind, actor_id, access_key_id").eq("workspace_id", w.id).eq("kind", "export.deck"));
    expect(events).toEqual([{ kind: "export.deck", actor_id: ben, access_key_id: Number(key.key.id) }]);
    // Asked at the same moment, exactly the day's number gets through.
    const tries = await Promise.allSettled(Array.from({ length: DECK_FILES_PER_DAY + 5 }, () => claimDeckFile(key)));
    expect(tries.filter((t) => t.status === "fulfilled")).toHaveLength(DECK_FILES_PER_DAY);
    // Another key of the same person shares the day.
    await expect(claimDeckFile(await keyOf(w.actor(ben, "member")))).rejects.toBeInstanceOf(DeckFileLimit);
  });
});
