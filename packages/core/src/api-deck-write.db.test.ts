// Making, changing and deleting decks for a key against the real database (ticket #3809; GLOSSARY: Deck, Access Key): only
// "decks:write" does it, a deck others see is refused to an assistant and needs "shares:write" from a program, and nothing
// of another person or Workspace is reached.
import { afterEach, describe, expect, it, vi } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import { Forbidden, type Actor, type KeyActor, type Scope } from "./actor";
import { changeDeckWithKey, createDeckWithKey, deckDefinitionWithKey, deleteDeckWithKey } from "./api-deck-write";
import { db } from "./db";
import { saveMadeDeck } from "./deck-write";
import { workspace } from "./test/db-fixtures";
import { must } from "./test/offered-fixtures";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
});

async function keyOf(actor: Actor, scopes: Scope[]): Promise<KeyActor> {
  const { secret } = await createAccessKey(actor, { name: "Assistant", scopes, expiresOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) });
  return (await actorForSecret(secret)) as KeyActor;
}
const slide = (n: number, type: string, metrics: number[]) => ({ id: `sl_${n}`, type, metrics, options: {}, headline: null, hidden: false, answers: [] });

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member");
  const orders = await w.metric(ben, { name: "Orders" });
  await w.value(orders.id, "2026-01-01", 3);
  const deck = (await must(db().from("decks").insert({ name: "Quarter", made: true, owner_id: ben, workspace_id: w.id, document: { format: "ziffr.deck/1", design: "band", emphasis: "strong", slides: [slide(1, "cover", []), slide(2, "table", [orders.id])] } }).select("id").single()))!.id as number;
  const key = await keyOf(w.actor(ben, "member"), ["decks:write", "decks:read", "metrics:read", "dashboards:read"]);
  return { w, sara, ben, orders, deck, key };
}
/** An older deck of `owner` with one slide about one Metric. */
async function oldDeck(ws: string, owner: string, metric: number): Promise<number> {
  const records = [
    { id: "shape:a", typeName: "shape", type: "frame", parentId: "page:page", x: 0, y: 0, props: { name: "Orders" }, meta: {} },
    { id: "shape:aw", typeName: "shape", type: "ziffr-widget", parentId: "shape:a", x: 0, y: 1, props: { metricIds: [metric], settings: "{}", template: "line" }, meta: {} },
  ];
  const document = { store: Object.fromEntries(records.map((r) => [r.id, r])) };
  return (await must(db().from("decks").insert({ name: "Old", owner_id: owner, workspace_id: ws, document }).select("id").single()))!.id as number;
}
const nameOf = async (id: number) => (await db().from("decks").select("name").eq("id", id).maybeSingle()).data?.name ?? null;

describe("changing decks for a key", () => {
  it("makes a deck from another, changes it, reads its slides and deletes it", async () => {
    const { w, ben, key, deck, orders } = await setup();
    const { id } = await createDeckWithKey(key, { from: "deck", deck_id: await oldDeck(w.id, ben, orders.id) });
    await changeDeckWithKey(key, id, { name: "Renamed" }, { assistant: true });
    expect(await nameOf(id)).toBe("Renamed");
    const read = await deckDefinitionWithKey(key, deck);
    expect(read.slides.flatMap((s) => s.metrics)).toContain(orders.slug);
    await changeDeckWithKey(key, deck, { slides: [{ id: "sl_2", hidden: true }] }, { assistant: true });
    expect((await deckDefinitionWithKey(key, deck)).slides.find((s) => s.id === "sl_2")?.hidden).toBe(true);
    await deleteDeckWithKey(key, id, { assistant: true });
    expect(await nameOf(id)).toBeNull();
  });

  it("refuses two kinds of change in one call, a missing scope, a Guest and another person", async () => {
    const { w, sara, deck, key } = await setup();
    await expect(changeDeckWithKey(key, deck, { name: "A", footer: "B" })).rejects.toThrow(/one thing/);
    const reader = await keyOf(w.actor(sara, "owner"), ["decks:read"]);
    await expect(changeDeckWithKey(reader, deck, { name: "A" })).rejects.toThrow(/decks:write/);
    await expect(createDeckWithKey({ ...key, role: "guest" }, { from: "deck", deck_id: deck })).rejects.toBeInstanceOf(Forbidden);
    const stranger = await keyOf(w.actor(await w.person("member"), "member"), ["decks:write"]);
    await expect(changeDeckWithKey(stranger, deck, { name: "A" })).rejects.toBeInstanceOf(Forbidden);
    await expect(deleteDeckWithKey(stranger, deck)).rejects.toBeInstanceOf(Forbidden);
    await expect(deckDefinitionWithKey(stranger, deck)).rejects.toBeInstanceOf(Forbidden);
    const other = await setup();
    await expect(changeDeckWithKey(other.key, deck, { name: "A" })).rejects.toBeInstanceOf(Forbidden);
    expect(await nameOf(deck)).toBe("Quarter");
  });

  it("asks for the scope that reads what a call copies or answers", async () => {
    const { w, ben, deck } = await setup();
    const writer = await keyOf(w.actor(ben, "member"), ["decks:write"]);
    for (const input of [{ from: "dashboard", dashboard_id: 1 }, { from: "widget", widget_id: 1 }, { from: "snapshot", snapshot_id: 1 }] as const) {
      await expect(createDeckWithKey(writer, input)).rejects.toThrow(/dashboards:read/);
    }
    await expect(createDeckWithKey(writer, { from: "deck", deck_id: deck })).rejects.toThrow(/metrics:read/);
    await expect(createDeckWithKey(writer, { from: "template", template_id: 1, fills: [] })).rejects.toThrow(/metrics:read/);
    await expect(changeDeckWithKey(writer, deck, { add_widget_id: 1 })).rejects.toThrow(/dashboards:read/);
    await expect(changeDeckWithKey(writer, deck, { add_snapshot_id: 1 })).rejects.toThrow(/dashboards:read/);
    await expect(changeDeckWithKey(writer, deck, { slides: [{ id: "sl_2", notes: true }] })).rejects.toThrow(/metrics:read/);
    await expect(deckDefinitionWithKey(writer, deck)).rejects.toThrow(/decks:read/);
  });

  it("names a Section's Metrics by slug", async () => {
    const { key, deck, orders } = await setup();
    const options = { name: "Orders", cards: [{ form: "number", metrics: [orders.id], x: 0, y: 0, w: 3, h: 2 }], line: { show: "metrics", metrics: [orders.id] } };
    await must(db().from("decks").update({ document: { format: "ziffr.deck/1", design: "band", emphasis: "strong", slides: [slide(1, "cover", []), { ...slide(2, "section", [orders.id]), options }] } }).eq("id", deck));
    const read = (await deckDefinitionWithKey(key, deck)).slides[1].options as { cards: { metrics: string[] }[]; line: { metrics: string[] } };
    expect([read.cards[0].metrics, read.line.metrics]).toEqual([[orders.slug], [orders.slug]]);
  });

  it("marks a deck a key made or changed, until the person saves it", async () => {
    const { w, ben, key, deck, orders } = await setup();
    const marked = async (id: number) => (await db().from("decks").select("written_by_key").eq("id", id).single()).data?.written_by_key;
    expect(await marked(deck)).toBe(false);
    const { id } = await createDeckWithKey(key, { from: "deck", deck_id: await oldDeck(w.id, ben, orders.id) });
    expect(await marked(id)).toBe(true);
    await changeDeckWithKey(key, deck, { footer: "Mine" });
    expect(await marked(deck)).toBe(true);
    const seen = (await db().from("decks").select("updated_at").eq("id", deck).single()).data!.updated_at as string;
    await saveMadeDeck(w.actor(ben, "member"), deck, { design: "band" }, { seen });
    expect(await marked(deck)).toBe(false);
  });

  it("keeps the mark when the person saves a page opened before the key's write", async () => {
    const { w, ben, key, deck } = await setup();
    const person = w.actor(ben, "member");
    const read = async () => (await db().from("decks").select("written_by_key, updated_at").eq("id", deck).single()).data!;
    const before = (await read()).updated_at as string;
    await changeDeckWithKey(key, deck, { footer: "Unseen" });
    await saveMadeDeck(person, deck, { design: "band" }, { seen: before });
    expect((await read()).written_by_key).toBe(true);
    await saveMadeDeck(person, deck, { design: "band" });
    expect((await read()).written_by_key).toBe(true);
    await saveMadeDeck(person, deck, { design: "band" }, { seen: (await read()).updated_at as string });
    expect((await read()).written_by_key).toBe(false);
  });

  it("refuses a Viewer's key and leaves the deck unmarked", async () => {
    const { w, deck } = await setup();
    const anna = await w.person("member");
    await must(db().from("shares").insert({ workspace_id: w.id, object_type: "deck", object_id: deck, user_id: anna, role: "viewer" }));
    const viewer = await keyOf(w.actor(anna, "member"), ["decks:write", "decks:read", "shares:write"]);
    await expect(changeDeckWithKey(viewer, deck, { footer: "Theirs" })).rejects.toBeInstanceOf(Forbidden);
    expect((await db().from("decks").select("written_by_key").eq("id", deck).single()).data?.written_by_key).toBe(false);
  });

  it("keeps an assistant off a shared deck, and asks a program for shares:write", async () => {
    const { w, sara, ben, deck, key } = await setup();
    await must(db().from("shares").insert({ workspace_id: w.id, object_type: "deck", object_id: deck, user_id: sara, role: "viewer" }));
    await expect(changeDeckWithKey(key, deck, { name: "A" }, { assistant: true })).rejects.toThrow(/Other people can see/);
    await expect(deleteDeckWithKey(key, deck, { assistant: true })).rejects.toThrow(/Other people can see/);
    await expect(changeDeckWithKey(key, deck, { name: "A" })).rejects.toThrow(/shares:write/);
    expect(await nameOf(deck)).toBe("Quarter");
    const sharer = await keyOf(w.actor(ben, "member"), ["decks:write", "shares:write"]);
    await changeDeckWithKey(sharer, deck, { name: "A" });
    expect(await nameOf(deck)).toBe("A");
  });

  it("counts a View Link as shown to others, until it is revoked", async () => {
    const { w, ben, deck, key } = await setup();
    const link = await must(db().from("view_links").insert({ workspace_id: w.id, object_type: "deck", object_id: deck, token_hash: `h${deck}`, created_by: ben, expires_at: new Date(Date.now() + 86400000).toISOString() }).select("id").single());
    await expect(changeDeckWithKey(key, deck, { name: "A" }, { assistant: true })).rejects.toThrow(/Other people can see/);
    await must(db().from("view_links").update({ revoked_at: new Date().toISOString() }).eq("id", link!.id));
    await changeDeckWithKey(key, deck, { name: "A" }, { assistant: true });
    expect(await nameOf(deck)).toBe("A");
  });
});

describe("removing a slide and clearing answers for a key", () => {
  it("removes one slide and clears the answers, and tells nothing of an unknown id", async () => {
    const { w, sara, deck, key } = await setup();
    await saveMadeDeck(w.actor(sara, "owner"), deck, {}).catch(() => {});
    await expect(changeDeckWithKey(key, deck, { remove_slide_id: "sl_9" }, { assistant: true })).rejects.toBeInstanceOf(Forbidden);
    await expect(changeDeckWithKey(key, deck, { remove_slide_id: "sl_1" }, { assistant: true })).rejects.toThrow(/cover/);
    await changeDeckWithKey(key, deck, { slides: [{ id: "sl_2", answers: [{ question: "Why?", text: "Rain" }] }] });
    await changeDeckWithKey(key, deck, { clear_answers: true }, { assistant: true });
    expect((await deckDefinitionWithKey(key, deck)).slides.find((s) => s.id === "sl_2")?.answers.map((a) => a.text).join("")).toBe("");
    await changeDeckWithKey(key, deck, { remove_slide_id: "sl_2" }, { assistant: true });
    expect((await deckDefinitionWithKey(key, deck)).slides.map((s) => s.id)).toEqual(["sl_1"]);
  });
});
