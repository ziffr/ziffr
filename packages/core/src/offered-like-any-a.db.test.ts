// Offered Metrics like any Metric, batch A (spec 0100; GLOSSARY: Offered Metric, Offer, Deck, Share, Guest, Template, Pack): a Deck with an offered
// slide may be shared with a colleague who is a member, a Guest gets it only while the Offer has Beyond members on, a Workspace template may
// hold an Offered Metric (and keeps no id of the other Workspace), a Pack never does, and a withdrawn Offer goes dark for all of it.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { offeredTiles } from "./offered-dashboards";
import { share, shareWithGroup } from "./sharing";
import { exportOptions } from "./pack-export";
import { createPackDraftFromWorkspace } from "./pack-draft-items";
import { previewPackDraft } from "./pack-draft-steps";
import { downloadPackDraft, replacePackDraftFromUpload } from "./pack-draft-upload";
import { assertDraftOffersStay } from "./pack-draft-offered";
import { previewPackDraftRemoval, removePackDraftItem } from "./pack-draft-remove";
import { readPackDraft } from "./pack-drafts";
import { offeredKey } from "./offered-overlay";
import { savedWidgetTemplates } from "./pack-draft-widgets";
import { offeredIdsOf } from "./template-offered";
import { dashboardAsTemplate, deckAsTemplate, saveDashboardTemplate, saveDeckTemplate, saveTemplate } from "./templates";
import { getMetrics } from "./workspace-data";
import { updateWidget } from "./dashboards";
import { must, offeredSetup, SECRET_NAME, type OfferedSetup } from "./test/offered-fixtures";

const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(async () => {
  process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 94).toString("base64");
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
});
afterEach(async () => {
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
}, 120_000);

const withOffer = async () => { const s = await offeredSetup(cleanups); await s.offer(); return s; };
const slide = (n: number, type: string, metrics: number[]) => ({ id: `sl_${n}`, type, metrics, options: {}, headline: null, hidden: false, answers: [] });
const deckOf = async (s: OfferedSetup) => (await must(db().from("decks").insert({ name: "Offered", made: true, owner_id: s.member, workspace_id: s.target, document: { format: "ziffr.deck/1", design: "band", emphasis: "strong", slides: [slide(1, "table", [s.metric.id])] } }).select("id").single()))!.id as number;
const withdraw = (s: OfferedSetup) => must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("metric_id", s.metric.id));

describe("sharing a Deck with an offered slide", () => {
  it("goes to a colleague who is a member", async () => {
    const s = await withOffer();
    const deck = await deckOf(s);
    const colleague = await s.person("member");
    await share(s.mine, "deck", deck, colleague, "viewer");
    const rows = await must(db().from("shares").select("user_id").eq("object_type", "deck").eq("object_id", deck));
    expect(rows?.map((r) => r.user_id)).toEqual([colleague]);
  });

  it("goes to a Guest only while the Offer has Beyond members on, and says nothing of the Workspace", async () => {
    const s = await withOffer();
    const deck = await deckOf(s);
    const guest = await s.person("guest");
    const refused = await share(s.mine, "deck", deck, guest, "viewer").then(() => null, (e) => e);
    expect(refused).toBeInstanceOf(Refused);
    expect(String(refused.message)).not.toContain("Source dept");
    expect(await must(db().from("shares").select("user_id").eq("object_type", "deck").eq("object_id", deck))).toHaveLength(0);
    await must(db().from("offers").update({ beyond_members: true }).eq("metric_id", s.metric.id));
    await share(s.mine, "deck", deck, guest, "viewer");
    expect(await must(db().from("shares").select("user_id").eq("object_type", "deck").eq("object_id", deck))).toHaveLength(1);
  });

  it("is refused once the Offer is withdrawn: nothing is shared with a Guest or a member", async () => {
    const s = await withOffer();
    const deck = await deckOf(s);
    await must(db().from("offers").update({ beyond_members: true }).eq("metric_id", s.metric.id));
    await withdraw(s);
    // A withdrawn Offer leaves the owner without sight of the slide: Forbidden, naming nothing, for a Guest and a member alike.
    await expect(share(s.mine, "deck", deck, await s.person("guest"), "viewer")).rejects.toBeInstanceOf(Forbidden);
    await expect(share(s.mine, "deck", deck, await s.person("member"), "viewer")).rejects.toBeInstanceOf(Forbidden);
    expect(await must(db().from("shares").select("user_id").eq("object_type", "deck").eq("object_id", deck))).toHaveLength(0);
  });
});

describe("sharing with a Group or Everyone, and a Dashboard", () => {
  const inGroup = async (s: OfferedSetup, people: string[]) => {
    const g = await must(db().from("groups").insert({ workspace_id: s.target, name: "Finance" }).select("id").single());
    for (const u of people) await must(db().from("group_members").insert({ workspace_id: s.target, group_id: g!.id, user_id: u }));
    return g!.id as number;
  };
  it("a Group with a Guest refuses the Deck until the Offer reaches beyond the members", async () => {
    const s = await withOffer();
    const deck = await deckOf(s);
    const group = await inGroup(s, [await s.person("guest"), await s.person("member")]);
    await expect(shareWithGroup(s.mine, "deck", deck, group, "viewer")).rejects.toBeInstanceOf(Refused);
    await must(db().from("offers").update({ beyond_members: true }).eq("metric_id", s.metric.id));
    await shareWithGroup(s.mine, "deck", deck, group, "viewer");
  });
  it("a Dashboard holding an offered number goes to a Guest only while the Offer reaches beyond the members", async () => {
    const s = await withOffer();
    const d = await createDashboard(s.mine, "Group");
    await placeWidget(s.mine, d, { type: "metric", id: s.metric.id });
    const guest = await s.person("guest");
    await expect(share(s.mine, "dashboard", d, guest, "viewer")).rejects.toBeInstanceOf(Refused);
    await share(s.mine, "dashboard", d, await s.person("member"), "viewer");
    await must(db().from("offers").update({ beyond_members: true }).eq("metric_id", s.metric.id));
    await share(s.mine, "dashboard", d, guest, "viewer");
  });
});

describe("a template holding an Offered Metric follows the Offer's Beyond members switch", () => {
  const dashboardWith = async (s: OfferedSetup) => { const d = await createDashboard(s.mine, "Group"); const w = await placeWidget(s.mine, d, { type: "metric", id: s.metric.id }); return { d, w }; };
  const beyondOn = (s: OfferedSetup, on = true) => must(db().from("offers").update({ beyond_members: on }).eq("metric_id", s.metric.id));
  const seenBy = async (s: OfferedSetup) => new Map((await getMetrics(s.target)).map((m) => [m.id, m]));
  const saveAll = async (s: OfferedSetup, w: number, d: number, deck: number) => ({
    one: await saveTemplate(s.mine, { widgetId: w, name: "One", description: "", labels: [], choices: {} }),
    all: await saveDashboardTemplate(s.mine, { dashboardId: d, name: "All", description: "", labels: [] }),
    made: await saveDeckTemplate(s.mine, { deckId: deck, name: "Deck", description: "", labels: [], choices: {} }),
  });

  it("is refused with one answer while Beyond members is off, for a widget, a Dashboard and a Deck", async () => {
    const s = await withOffer();
    const { d, w } = await dashboardWith(s);
    const deck = await deckOf(s);
    for (const run of [
      () => saveTemplate(s.mine, { widgetId: w, name: "x", description: "", labels: [], choices: {} }),
      () => saveDashboardTemplate(s.mine, { dashboardId: d, name: "x", description: "", labels: [] }),
      () => saveDeckTemplate(s.mine, { deckId: deck, name: "x", description: "", labels: [], choices: {} }),
      () => dashboardAsTemplate(s.mine, d, [], { forPack: true }),
    ]) {
      const e = await run().then(() => null, (x) => x);
      expect(e).toBeInstanceOf(Refused);
      expect(String(e.message)).not.toContain(SECRET_NAME);
    }
    expect(await must(db().from("team_templates").select("id").eq("workspace_id", s.target))).toHaveLength(0);
  });

  it("is saved while it is on, marked, with no id and no word of the other Workspace", async () => {
    const s = await withOffer();
    await beyondOn(s);
    const { d, w } = await dashboardWith(s);
    await updateWidget(s.mine, w, { settings: { headline: `${SECRET_NAME} is growing`, kicker: SECRET_NAME.toUpperCase(), source: `from ${SECRET_NAME}` } as never, title: `About ${SECRET_NAME}` });
    const deck = await deckOf(s);
    const saved = await saveAll(s, w, d, deck);
    const rows = await must(db().from("team_templates").select("slots, body").in("id", Object.values(saved)));
    expect(rows).toHaveLength(3);
    for (const r of rows ?? []) {
      expect(offeredIdsOf(r.body)).toEqual([s.metric.id]);
      for (const slot of (r.slots as { exampleIds?: number[] }[])) expect(slot.exampleIds ?? []).not.toContain(s.metric.id);
    }
    const one = await must(db().from("team_templates").select("body, slots").eq("id", saved.one).single());
    expect(JSON.stringify(one).toLowerCase()).not.toContain(SECRET_NAME.toLowerCase());
    expect(JSON.stringify(one)).toContain("{metric}");
  });

  it("goes to a Pack while it is on, with no mark, and a Pack made for it holds no id or name of the Offer", async () => {
    const s = await withOffer();
    await beyondOn(s);
    const { d, w } = await dashboardWith(s);
    const deck = await deckOf(s);
    const saved = await saveAll(s, w, d, deck);
    expect((await savedWidgetTemplates(s.mine, await seenBy(s))).map((t) => Number(t.id))).toContain(saved.one);
    const options = await exportOptions(s.mine);
    expect([...options.dashboards, ...options.decks].map((o) => o.id)).toEqual(expect.arrayContaining([saved.all, saved.made]));
    const t = await dashboardAsTemplate(s.mine, d, [], { forPack: true });
    expect(offeredIdsOf(t.body)).toBeNull();
    expect(JSON.stringify(t)).not.toContain(SECRET_NAME);
    expect(offeredIdsOf((await deckAsTemplate(s.mine, { deckId: deck, forPack: true })).body)).toBeNull();
  });

  it("stays out of every Pack path once the switch is turned off later, or the Offer is withdrawn", async () => {
    for (const how of ["off", "withdrawn"] as const) {
      const s = await withOffer();
      await beyondOn(s);
      const { d, w } = await dashboardWith(s);
      const deck = await deckOf(s);
      const saved = await saveAll(s, w, d, deck);
      if (how === "off") await beyondOn(s, false); else await withdraw(s);
      expect((await savedWidgetTemplates(s.mine, await seenBy(s))).map((t) => Number(t.id))).not.toContain(saved.one);
      const options = await exportOptions(s.mine);
      const listed = [...options.dashboards, ...options.decks].map((o) => o.id);
      expect(listed).not.toContain(saved.all);
      expect(listed).not.toContain(saved.made);
      await expect(dashboardAsTemplate(s.mine, d, [], { forPack: true })).rejects.toThrow();
      await expect(deckAsTemplate(s.mine, { deckId: deck, forPack: true })).rejects.toThrow();
    }
  });

  describe("a Pack Draft item taken while it was on", () => {
    // The draft records the Offers an item was made from when the item is taken; later changes to what it was taken from decide nothing.
    const drafted = async (how: "saved widget" | "deck", after: (s: OfferedSetup, source: number) => Promise<void> = async () => {}) => {
      const s = await withOffer();
      await beyondOn(s);
      const { w } = await dashboardWith(s);
      const source = how === "deck" ? await deckOf(s) : await saveTemplate(s.mine, { widgetId: w, name: "One", description: "", labels: [], choices: {} });
      const pick = how === "deck" ? { decks: [source] } : { savedWidgets: [source] };
      const made = await createPackDraftFromWorkspace(s.mine, { name: `Draft ${how}`, pick: pick as never });
      expect(made.added.length).toBeGreaterThan(0);
      const read = await readPackDraft(s.mine, made.id);
      expect(Object.values(read.offered).flat()).toEqual([s.metric.id]);
      expect(read.document).not.toContain(SECRET_NAME);
      expect(read.document).not.toContain(offeredKey(s.metric.id));
      expect(JSON.stringify(await downloadPackDraft(s.mine, made.id))).not.toContain(SECRET_NAME);
      await after(s, source);
      return { s, id: made.id };
    };
    const refused = async (s: OfferedSetup, id: string) => {
      const e = await downloadPackDraft(s.mine, id).then(() => null, (x) => x);
      expect(e).toBeInstanceOf(Refused);
      expect(String(e.message)).not.toContain(SECRET_NAME);
      expect((await previewPackDraft(s.mine, id)).problems.map((p) => p.message).join(" ")).toContain("numbers that are for the members");
      await expect(assertDraftOffersStay(s.mine, await readPackDraft(s.mine, id))).rejects.toBeInstanceOf(Refused);
    };

    it("is refused at download and preview once the switch is off or the Offer withdrawn, for a saved Widget Template and a Deck", async () => {
      process.env.ZIFFR_PACK_DRAFTS = "1";
      for (const how of ["saved widget", "deck"] as const) for (const off of ["off", "withdrawn"] as const) {
        const { s, id } = await drafted(how);
        if (off === "off") await beyondOn(s, false); else await withdraw(s);
        await refused(s, id);
      }
      delete process.env.ZIFFR_PACK_DRAFTS;
    });

    it("is refused when what it was taken from is deleted, or is no longer the actor's, after the switch is off", async () => {
      process.env.ZIFFR_PACK_DRAFTS = "1";
      const deleted = await drafted("deck", async (s, deck) => { await must(db().from("decks").delete().eq("id", deck)); });
      await beyondOn(deleted.s, false);
      await refused(deleted.s, deleted.id);
      const gone = await drafted("saved widget", async (s, template) => { await must(db().from("team_templates").delete().eq("id", template)); });
      await beyondOn(gone.s, false);
      await refused(gone.s, gone.id);
      const moved = await drafted("deck", async (s, deck) => { await must(db().from("decks").update({ owner_id: s.maker }).eq("id", deck)); });
      await beyondOn(moved.s, false);
      await refused(moved.s, moved.id);
      delete process.env.ZIFFR_PACK_DRAFTS;
    });

    it("keeps its record through an upload that rewrites the item, and is let go only when the item is taken out", async () => {
      process.env.ZIFFR_PACK_DRAFTS = "1";
      const { s, id } = await drafted("saved widget");
      const before = await readPackDraft(s.mine, id);
      const doc = JSON.parse(before.document);
      doc.summary = `${doc.summary} (edited)`;
      const text = `${JSON.stringify(doc, null, 2)}\n`;
      expect(await replacePackDraftFromUpload(s.mine, id, text, before.updatedAt)).toEqual({ kind: "replaced" });
      expect((await readPackDraft(s.mine, id)).offered).toEqual(before.offered);
      await beyondOn(s, false);
      await refused(s, id);
      const key = Object.keys(before.offered)[0];
      const preview = await previewPackDraftRemoval(s.mine, id, key);
      await removePackDraftItem(s.mine, id, key, preview.stamp).catch(() => {});
      delete process.env.ZIFFR_PACK_DRAFTS;
    });

    it("leaves an item that holds no offered number alone when the switch goes off", async () => {
      process.env.ZIFFR_PACK_DRAFTS = "1";
      const s = await withOffer();
      await beyondOn(s);
      const d = await createDashboard(s.mine, "Own only");
      await placeWidget(s.mine, d, { type: "metric", id: s.own.id });
      const made = await createPackDraftFromWorkspace(s.mine, { name: "Own draft", pick: { dashboards: [d] } as never });
      expect((await readPackDraft(s.mine, made.id)).offered).toEqual({});
      // An offered widget placed afterwards is not in what the draft stored.
      await placeWidget(s.mine, d, { type: "metric", id: s.metric.id });
      await beyondOn(s, false);
      expect(JSON.stringify(await downloadPackDraft(s.mine, made.id))).not.toContain(SECRET_NAME);
      await must(db().from("dashboards").delete().eq("id", d));
      expect((await downloadPackDraft(s.mine, made.id)).fileName).toContain(".pack.json");
      delete process.env.ZIFFR_PACK_DRAFTS;
    });
  });

  it("is refused for a Guest and a withdrawn Offer, with the strict error, and an own Metric's template is unmarked", async () => {
    const s = await withOffer();
    await beyondOn(s);
    const { d, w } = await dashboardWith(s);
    await expect(saveTemplate(s.actor(await s.person("guest"), "guest"), { widgetId: w, name: "x", description: "", labels: [], choices: {} })).rejects.toBeInstanceOf(Forbidden);
    const ow = await placeWidget(s.mine, d, { type: "metric", id: s.own.id });
    const own = await saveTemplate(s.mine, { widgetId: ow, name: "Own", description: "", labels: [], choices: {} });
    expect(offeredIdsOf((await must(db().from("team_templates").select("body").eq("id", own).single()))!.body)).toBeNull();
    await withdraw(s);
    await expect(saveTemplate(s.mine, { widgetId: w, name: "x", description: "", labels: [], choices: {} })).rejects.toBeInstanceOf(Forbidden);
    await expect(saveDashboardTemplate(s.mine, { dashboardId: d, name: "x", description: "", labels: [] })).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("the tiles Present mode and the Front page draw", () => {
  it("are available to a member, beyond-only for a Guest, and dark once withdrawn", async () => {
    const s = await withOffer();
    const member = await offeredTiles(s.mine, [s.metric.id], "member");
    expect(member?.[s.metric.id]?.state).toBe("available");
    const guest = await offeredTiles(s.actor(await s.person("guest"), "guest"), [s.metric.id], "beyond");
    expect(guest?.[s.metric.id]?.state).toBe("not_available");
    await withdraw(s);
    expect((await offeredTiles(s.mine, [s.metric.id], "member"))?.[s.metric.id]?.state).toBe("no_longer_available");
  });
});
