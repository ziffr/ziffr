// View Links of made decks against the real database (spec 0069, ticket #1369; GLOSSARY: View Link, Deck, Slide): what
// someone with the link is sent, live and frozen, who may make one, and that nothing else of the deck leaves with it.
import { hashToken } from "./link-token";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { readDeck } from "./deck-read";
import { makeDeckFromDashboard, saveMadeDeck } from "./deck-write";
import { share } from "./sharing";
import { workspace } from "./test/db-fixtures";
import { createViewLink, openViewLink } from "./view-links";
import type { DeckDescription, SlideDescription } from "@ziffr/pack/deck-description";

const made = vi.hoisted(() => ({ on: true }));
vi.mock("./made-decks-on", () => ({ get MADE_DECKS_ON() { return made.on; } }));

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { made.on = true; for (const c of cleanups.splice(0)) await c(); vi.unstubAllEnvs(); });

const day = (from: number) => new Date(Date.now() + from * 86400000).toISOString().slice(0, 10);
const input = (frozen: boolean, showNames = false) => ({ label: "Board", expires: day(7), frozen, showNames });

/** Sara's deck about her own Metric and one of Ben's, which he shares with her, with words on the chart of each. */
async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member");
  await db().from("profiles").update({ name: "Quentin Zephyr" }).eq("id", ben);
  const own = await w.metric(sara, { name: "Open visits", description: "Inside description", calculation_note: "Inside note" });
  const lent = await w.metric(ben, { name: "Lent churn" });
  for (const [m, v] of [[own, 10], [lent, 99]] as const) await w.value(m.id, "2026-01-01", v);
  await w.share(lent.id, sara);
  const dashboard = await createDashboard(w.actor(sara), "Board");
  for (const m of [own, lent]) await placeWidget(w.actor(sara), dashboard, { type: "metric", id: m.id });
  const deck = await makeDeckFromDashboard(w.actor(sara), dashboard);
  const slides = (await readDeck(w.actor(sara), deck)).deck.description.slides;
  const chartOf = (metricId: number) => slides.find((s) => s.type === "chart" && s.metrics[0] === metricId)!.id;
  const ownSlide = chartOf(own.id), lentSlide = chartOf(lent.id);
  await saveMadeDeck(w.actor(sara), deck, { slides: [
    { id: ownSlide, headline: "Visits held by Quentin", answers: [{ question: "Why?", text: "Quentin Zephyr kept the team." }] },
    { id: lentSlide, headline: "Lent headline", answers: [{ question: "Lent question", text: "Lent answer" }] },
  ] });
  const stored = async () => (await db().from("decks").select("document").eq("id", deck).single()).data!.document as DeckDescription;
  /** Writes a description straight into the row, for what no operation does yet: adding a slide to a made deck. */
  const store = async (document: unknown, extra: Record<string, unknown> = {}) => {
    const { error } = await db().from("decks").update({ document, ...extra }).eq("id", deck);
    if (error) throw new Error(error.message);
  };
  const link = (frozen = false, showNames = false) => createViewLink(w.actor(sara), "deck", deck, input(frozen, showNames));
  const row = async (token: string) => (await db().from("view_links").select("*").eq("token_hash", hashToken(token)).single()).data!;
  return { w, sara, ben, own, lent, dashboard, deck, ownSlide, lentSlide, slides, stored, store, link, row };
}

const slidesOf = (view: Awaited<ReturnType<typeof openViewLink>>) => (view!.document as DeckDescription).slides;
const idsOf = (view: Awaited<ReturnType<typeof openViewLink>>) => slidesOf(view).map((s) => s.id);

describe("a live View Link of a made deck", () => {
  it("shows the deck's slides and their Metrics only, and keeps which were agreed", async () => {
    const t = await setup();
    await t.w.metric(t.sara, { name: "Elsewhere" });
    const token = await t.link();
    const view = (await openViewLink(token))!;
    expect(idsOf(view)).toEqual(t.slides.map((s) => s.id));
    expect(view.data.metrics.map((m) => m.id).sort()).toEqual([t.own.id, t.lent.id].sort());
    expect(view.data.people).toEqual([]);
    expect(JSON.stringify(view)).not.toContain("Elsewhere");
    const kept = await t.row(token);
    expect(kept.shape_ids).toEqual(t.slides.map((s) => s.id));
    expect([...kept.metric_ids].sort()).toEqual([t.own.id, t.lent.id].sort());
  });

  it("sends no description and no Calculation Note", async () => {
    const t = await setup();
    for (const frozen of [false, true]) {
      const view = await openViewLink(await t.link(frozen, true));
      expect(JSON.stringify(view)).not.toContain("Inside");
    }
  });

  it("sends a Breakdown chart the parts of shown Metrics only, the same whatever the chart's form", async () => {
    const t = await setup();
    for (const [metricId, label] of [[t.own.id, "Own region"], [t.lent.id, "Unshown region"]] as const) {
      const value = await t.w.value(metricId, "2026-02-01", 20);
      const { error } = await db().from("breakdown_rows").insert({ observation_id: value, label, value: 20, position: 0 });
      if (error) throw new Error(error.message);
    }
    // The other Metric stands on no slide that shows, so its parts must not go out.
    const document = (form: "columns" | "ranked") => ({ ...stored, slides: stored.slides.filter((s) => !s.metrics.includes(t.lent.id)).map((s) => (s.id === t.ownSlide ? { ...s, options: { ...s.options, form } } : s)) });
    const stored = await t.stored();
    for (const frozen of [false, true]) {
      await t.store(document("columns"));
      const plain = (await openViewLink(await t.link(frozen)))!;
      await t.store(document("ranked"));
      const ranked = (await openViewLink(await t.link(frozen)))!;
      expect(ranked.data.breakdowns).toEqual(plain.data.breakdowns);
      expect(JSON.stringify(ranked)).toContain("Own region");
      expect(JSON.stringify(ranked)).not.toContain("Unshown region");
    }
  });

  it("leaves a slide added after the link was made out, also one about an agreed Metric", async () => {
    const t = await setup();
    const token = await t.link();
    const other = await t.w.metric(t.sara, { name: "Added later" });
    const now = await t.stored();
    const about = now.slides.at(-1)!;
    const chart = now.slides.find((s) => s.id === t.ownSlide)!;
    const added: SlideDescription[] = [{ ...chart, id: "sl_agreed", headline: "Added words" }, { ...chart, id: "sl_other", metrics: [other.id], headline: null, answers: [] }];
    await t.store({ ...now, slides: [...now.slides.slice(0, -1), ...added, about] });
    const view = await openViewLink(token);
    expect(idsOf(view)).toEqual(t.slides.map((s) => s.id));
    expect(JSON.stringify(view)).not.toMatch(/Added (later|words)/);
  });

  it("leaves a slide out that names a Metric since which was not agreed", async () => {
    const t = await setup();
    const token = await t.link();
    const other = await t.w.metric(t.sara, { name: "Added later" });
    const now = await t.stored();
    await t.store({ ...now, slides: now.slides.map((s) => (s.id === t.ownSlide ? { ...s, metrics: [t.own.id, other.id] } : s)) });
    const view = await openViewLink(token);
    expect(idsOf(view)).not.toContain(t.ownSlide);
    expect(JSON.stringify(view)).not.toMatch(/Added later|Visits held/);
  });

  it("never shows a slide hidden when it was made, also once shown, and drops one hidden since", async () => {
    const t = await setup();
    await saveMadeDeck(t.w.actor(t.sara), t.deck, { slides: [{ id: t.lentSlide, hidden: true }] });
    const token = await t.link();
    const first = await openViewLink(token);
    expect(idsOf(first)).not.toContain(t.lentSlide);
    expect(JSON.stringify(first)).not.toContain("Lent headline");
    await saveMadeDeck(t.w.actor(t.sara), t.deck, { slides: [{ id: t.lentSlide, hidden: false }, { id: t.ownSlide, hidden: true }] });
    const second = await openViewLink(token);
    expect(idsOf(second)).not.toContain(t.lentSlide);
    expect(idsOf(second)).not.toContain(t.ownSlide);
    expect(JSON.stringify(second)).not.toMatch(/Lent headline|Visits held/);
  });

  // The maker owns the deck, and an owner sees every Metric on it (#2949): losing the Share of a Metric on it changes nothing for the link.
  it("keeps every slide of a Metric on the deck whose Share its maker has lost, as the owner still sees it", async () => {
    const t = await setup();
    const token = await t.link();
    await t.w.unshare(t.lent.id, t.sara);
    const view = (await openViewLink(token))!;
    expect(idsOf(view)).toContain(t.ownSlide);
    expect(idsOf(view)).toContain(t.lentSlide);
    expect(view.data.metrics.map((m) => m.id).sort()).toEqual([t.own.id, t.lent.id].sort());
  });

  it("is made with what its maker sees on the deck, a lost Share included", async () => {
    const t = await setup();
    await t.w.unshare(t.lent.id, t.sara);
    const token = await t.link();
    const view = await openViewLink(token);
    expect(idsOf(view)).toContain(t.lentSlide);
    expect((await t.row(token)).metric_ids.slice().sort()).toEqual([t.own.id, t.lent.id].sort());
  });
});

describe("a frozen View Link of a made deck", () => {
  it("keeps what it showed, with its data and the deck's description sealed", async () => {
    // Sealing needs the Installation's key (spec 0028); set before the Workspace first uses it.
    vi.stubEnv("ZIFFR_SECRETS_KEY", Buffer.alloc(32, 71).toString("base64"));
    const t = await setup();
    const token = await t.link(true);
    const kept = await t.row(token);
    // The whole stored copy: no Metric name, nothing somebody typed, nobody's name.
    expect(Object.keys(kept.frozen.data)).toEqual(["sealed"]);
    expect(kept.frozen).not.toHaveProperty("document");
    expect(JSON.stringify(kept.frozen)).not.toMatch(/Lent churn|Open visits|Visits held|Lent headline|Lent question|Lent answer|Why\?|kept the team|Quentin|Zephyr|Inside/i);
    await t.w.unshare(t.lent.id, t.sara);
    await saveMadeDeck(t.w.actor(t.sara), t.deck, { slides: [{ id: t.ownSlide, headline: "Changed since" }] });
    await t.w.value(t.own.id, "2026-02-01", 12345);
    const view = (await openViewLink(token))!;
    expect(idsOf(view)).toEqual(t.slides.map((s) => s.id));
    expect(view.data.series[t.own.slug]).toHaveLength(1);
    expect(JSON.stringify(view)).toContain("Lent answer");
    // The description goes out once, as the deck's document, never as part of the data.
    expect(view.data).not.toHaveProperty("document");
    expect(JSON.stringify(view)).not.toMatch(/Changed since|12345/);
  });

  it("opens nothing once its kept description is in a form no reader knows", async () => {
    // No key here, so the copy is kept readable and can be changed.
    vi.stubEnv("ZIFFR_SECRETS_KEY", "");
    const t = await setup();
    const token = await t.link(true);
    const { frozen } = await t.row(token);
    expect(await openViewLink(token)).not.toBeNull();
    const document = { ...frozen.data.document, format: "ziffr.deck/9" };
    const { error } = await db().from("view_links").update({ frozen: { ...frozen, data: { ...frozen.data, document } } }).eq("token_hash", hashToken(token));
    expect(error).toBeNull();
    expect(await openViewLink(token)).toBeNull();
  });

  it("holds nothing of a hidden slide", async () => {
    const t = await setup();
    await saveMadeDeck(t.w.actor(t.sara), t.deck, { slides: [{ id: t.lentSlide, hidden: true }] });
    const kept = await t.row(await t.link(true));
    expect(JSON.stringify(kept.frozen)).not.toMatch(/Lent headline|Lent question|Lent answer/);
  });
});

describe("names on a made deck's View Link", () => {
  it("reads Someone in headlines, answers and a formula, unless Show names", async () => {
    const t = await setup();
    // A formula that names a person goes, and the Metric still counts as calculated.
    await t.w.patchMetric(t.own.id, { formula: "{quentin}" });
    for (const frozen of [false, true]) {
      const hidden = (await openViewLink(await t.link(frozen)))!;
      expect(JSON.stringify(hidden)).not.toMatch(/quentin|zephyr/i);
      const slide = slidesOf(hidden).find((s) => s.id === t.ownSlide)!;
      expect(slide.headline).toBe("Visits held by Someone");
      expect(slide.answers[0]!.text).toBe("Someone kept the team.");
      expect(slide.type).toBe("chart");
      expect(hidden.data.metrics.find((m) => m.id === t.own.id)!.formula).toBeTruthy();
      expect(hidden.data.metrics.every((m) => m.owner_id === "")).toBe(true);
      const shown = (await openViewLink(await t.link(frozen, true)))!;
      expect(slidesOf(shown).find((s) => s.id === t.ownSlide)!.answers[0]!.text).toBe("Quentin Zephyr kept the team.");
      expect(shown.data.people.every((p) => !p.email && !p.slack_handle)).toBe(true);
    }
  });

  it("never reads a slide's type or the design as a name", async () => {
    const t = await setup();
    await db().from("profiles").update({ name: "chart band" }).eq("id", t.ben);
    const view = (await openViewLink(await t.link()))!;
    expect(slidesOf(view).map((s) => s.type)).toEqual(t.slides.map((s) => s.type));
    expect((view.document as DeckDescription).design).toBe((await t.stored()).design);
  });
});

describe("who gets a View Link of a made deck", () => {
  it("only the owner makes one, and not as a Guest", async () => {
    const t = await setup();
    for (const [role, deckRole] of [["member", "editor"], ["member", "viewer"], ["admin", "editor"]] as const) {
      const person = await t.w.person(role);
      await share(t.w.actor(t.sara), "deck", t.deck, person, deckRole);
      await expect(createViewLink(t.w.actor(person, role), "deck", t.deck, input(false))).rejects.toThrow(Forbidden);
    }
    await expect(createViewLink(t.w.actor(t.sara, "guest"), "deck", t.deck, input(false))).rejects.toThrow(Forbidden);
    const other = await workspace(); cleanups.push(other.cleanup);
    const stranger = await other.person("owner");
    await expect(createViewLink(other.actor(stranger), "deck", t.deck, input(false))).rejects.toThrow(Forbidden);
  });

  it("opens nothing once revoked or expired", async () => {
    const t = await setup();
    for (const change of [{ revoked_at: new Date().toISOString() }, { expires_at: day(-1) }]) {
      const token = await t.link();
      const { error } = await db().from("view_links").update(change).eq("token_hash", hashToken(token));
      expect(error).toBeNull();
      expect(await openViewLink(token)).toBeNull();
    }
  });

  it("opens nothing and makes none while made decks are switched off", async () => {
    const t = await setup();
    const live = await t.link(), frozen = await t.link(true);
    made.on = false;
    expect(await openViewLink(live)).toBeNull();
    expect(await openViewLink(frozen)).toBeNull();
    await expect(t.link()).rejects.toThrow(Forbidden);
    await expect(t.link(true)).rejects.toThrow(Forbidden);
  });

  it("opens nothing of a deck Ziffr did not make, or in a form no reader knows", async () => {
    const t = await setup();
    const token = await t.link();
    const now = await t.stored();
    for (const [document, extra] of [[now, { made: false }], [{ ...now, format: "ziffr.deck/9" }, { made: true }], [{ ...now, extra: "x" }, { made: true }]] as const) {
      await t.store(document, extra);
      expect(await openViewLink(token)).toBeNull();
      await expect(t.link()).rejects.toThrow(Forbidden);
    }
  });

  it("fails closed for a link that kept no list of slides", async () => {
    const t = await setup();
    const token = await t.link();
    await db().from("view_links").update({ shape_ids: null }).eq("token_hash", hashToken(token));
    expect(await openViewLink(token)).toBeNull();
  });
});

describe("the View Links of a deleted deck", () => {
  it("stop opening, and their maker can still list and revoke them", async () => {
    const { deleteDeck } = await import("./decks");
    const { listViewLinks, revokeViewLink } = await import("./view-links");
    const t = await setup();
    const live = await t.link(false), frozen = await t.link(true);
    expect(await openViewLink(live)).not.toBeNull();
    expect(await openViewLink(frozen)).not.toBeNull();
    await deleteDeck(t.w.actor(t.sara), t.deck);
    expect(await openViewLink(live)).toBeNull();
    expect(await openViewLink(frozen)).toBeNull();
    const listed = await listViewLinks(t.w.actor(t.sara), "deck", t.deck);
    expect(listed).toHaveLength(2);
    expect(listed.every((l) => l.revoked)).toBe(true);
    await revokeViewLink(t.w.actor(t.sara), (await t.row(frozen)).id);
    // Someone else sees nothing of them and may not revoke.
    await expect(listViewLinks(t.w.actor(t.ben), "deck", t.deck)).rejects.toBeInstanceOf(Forbidden);
    await expect(revokeViewLink(t.w.actor(t.ben), (await t.row(live)).id)).rejects.toBeInstanceOf(Forbidden);
  });

  it("is not deleted when its links cannot be revoked, and writes an Audit Log line per link when it is", async () => {
    const { deleteDeck } = await import("./decks");
    const { listViewLinks } = await import("./view-links");
    const t = await setup();
    await t.link(false); await t.link(true);
    const revoked = async () => (await db().from("view_links").select("revoked_at").eq("object_type", "deck").eq("object_id", t.deck)).data!.map((l) => l.revoked_at);
    // The database refuses the revoking: the deck and its links stay, so the person can try again.
    const client = db(); const real = client.from.bind(client);
    const fail = { update: () => ({ eq: function self() { return Object.assign({ select: async () => ({ data: null, error: { message: "down" } }) }, { eq: self, is: self }); } }) };
    const spy = vi.spyOn(client, "from").mockImplementation(((table: string) => (table === "view_links" ? fail : real(table))) as never);
    await expect(deleteDeck(t.w.actor(t.sara), t.deck)).rejects.toThrow();
    spy.mockRestore();
    expect((await db().from("decks").select("id").eq("id", t.deck)).data).toHaveLength(1);
    expect(await revoked()).toEqual([null, null]);
    await deleteDeck(t.w.actor(t.sara), t.deck);
    expect((await revoked()).every(Boolean)).toBe(true);
    const { data: events } = await db().from("audit_events").select("kind").eq("workspace_id", t.w.id).eq("kind", "view_link.revoked");
    expect(events).toHaveLength(2);
    // Someone who made no link to the gone deck learns nothing of it, as for a deck they may not see; its maker still lists.
    await expect(listViewLinks(t.w.actor(t.ben), "deck", t.deck)).rejects.toBeInstanceOf(Forbidden);
    expect(await listViewLinks(t.w.actor(t.sara), "deck", t.deck)).toHaveLength(2);
  });
});
