// The Analysis Canvas on an Offered Metric against the real database (spec 0088 ticket 9, #1998; GLOSSARY: Analysis Canvas, Offer,
// Offered Metric): who may put one on a canvas, what the database itself refuses, that the read is live and stops when the Offer
// ends, that nothing is written into the source, and that anyone else is told nothing. Every refusal is paired with a call that
// succeeds, so each test can fail.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import { creatorOf, Forbidden, type Actor, type KeyActor } from "./actor";
import { listAnalysesWithKey } from "./api-analysis";
import { listPicker, MOST_PICKED, NOT_AVAILABLE, NOT_AVAILABLE_SAVED, runPicker } from "./analysis-picker";
import { canvasAdd, canvasExplain, canvasRemove, canvasSet, canvasState, createDashboard, placeWidget, saveToPool } from "./dashboards";
import { db } from "./db";
import { NO_LONGER_AVAILABLE, offeredCanvasView } from "./offered-canvas";
import { organisationIdOf, workspace } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data as NonNullable<T>; };
const gate = async (on: boolean) => { if (on) await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" })); else await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS"); };
beforeEach(async () => { await gate(true); });
afterEach(async () => { await gate(false); for (const c of cleanups.splice(0).reverse()) await c(); });

const SECRET_NAME = "Zebra pipeline 4711";
/** A source Workspace with a Metric (values 10 and 20) and a target of the same Organisation that accepts Offers, with an own Metric. */
async function setup() {
  const src = await workspace("Canvas source dept"); cleanups.push(async () => { forgetWorkspaceKey(src.id); await src.cleanup(); });
  const owner = await src.person("owner");
  await src.person("owner"); // a second Owner, so the maker can leave
  const metric = await src.metric(owner, { name: SECRET_NAME, formula: null });
  await src.value(metric.id, "2026-01-01", 10); await src.value(metric.id, "2026-02-01", 20);
  const target = randomUUID();
  await must(db().from("workspaces").insert({ id: target, name: "Company", organisation_id: await organisationIdOf(src.id), accepts_offers: true }));
  const people: string[] = [];
  cleanups.push(async () => { forgetWorkspaceKey(target); await db().from("workspaces").delete().eq("id", target); if (people.length) await db().from("profiles").delete().in("id", people); });
  const person = async (role: Actor["role"], ws = target) => {
    const id = `t-${randomUUID()}`; people.push(id);
    await must(db().from("profiles").insert({ id, name: `${role} ${id.slice(2, 6)}`, role: "", color: "#000" }));
    await must(db().from("memberships").insert({ workspace_id: ws, user_id: id, role }));
    return id;
  };
  const actor = (id: string, role: Actor["role"] = "member"): Actor => ({ personId: id, workspaceId: target, role });
  const member = await person("member");
  const sourceOnly = await person("member", src.id);
  const offer = async (m = metric.id, ws = target) => (await must(db().from("offers").insert({ source_workspace_id: src.id, target_workspace_id: ws, metric_id: m, created_by: owner }).select("id").single())).id as string;
  const ownMetric = async (name = "Own") => (await must(db().from("metrics").insert({ slug: `own-${randomUUID().slice(0, 8)}`, name, owner_id: member, workspace_id: target, unit: "", format: "number", decimals: 0, period: "month", submission_rule: "overwrite", polarity: "higher", sources: ["web_form"] }).select("id").single())) as { id: number };
  const rows = async (table: string, ws: string, who?: string) => (await must(db().from(table).select("*").eq("workspace_id", ws))).filter((r: Record<string, unknown>) => !who || r.user_id === who);
  return { src, owner, metric, target, member, sourceOnly, person, actor, offer, ownMetric, rows, mine: actor(member) };
}
type S = Awaited<ReturnType<typeof setup>>;
const live = async () => { const s = await setup(); await s.offer(); return s; };
/** The canvas ids of the offered Metric in the picker's list. */
const onList = async (s: S, who = s.mine) => (await listPicker(who, [s.metric.id])).canvas.map((c) => c.id);
const withdraw = (s: S) => must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("metric_id", s.metric.id));

describe("who may put an Offered Metric on a canvas", () => {
  it("lets a non-Guest member of the target, keeps the row in the target and writes nothing into the source", async () => {
    const s = await live();
    await canvasAdd(s.mine, [s.metric.id]);
    expect((await canvasState(s.mine)).ids).toEqual([s.metric.id]);
    const mine = await s.rows("offered_canvas", s.target, s.member);
    expect(mine.length).toBe(1);
    expect(mine[0].source_workspace_id).toBe(s.src.id);
    expect(await s.rows("analysis_canvas", s.target, s.member)).toEqual([]); // not as plain data in the target
    expect(await s.rows("analysis_canvas", s.src.id)).toEqual([]); // nothing in the source ...
    expect(await s.rows("offered_canvas", s.src.id)).toEqual([]); // ... either
    expect(await onList(s)).toEqual([s.metric.id]); // read live, with the member's own words
  });

  it("refuses a Guest, a stranger, a person of the source only and a key, naming nothing and writing nothing", async () => {
    const s = await live();
    await canvasAdd(s.mine, [s.metric.id]); // the same call works for a member
    const guest = await s.person("guest");
    const stranger = `t-${randomUUID()}`;
    await must(db().from("profiles").insert({ id: stranger, name: "Stranger", role: "", color: "#000" }));
    cleanups.push(async () => { await db().from("profiles").delete().eq("id", stranger); });
    const secret = (await createAccessKey(s.actor(s.member), { name: "K", scopes: ["metrics:read"], expiresOn: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10) })).secret;
    const key = (await actorForSecret(secret)) as KeyActor;
    for (const who of [s.actor(guest, "guest"), s.actor(stranger), s.actor(s.sourceOnly), key as unknown as Actor]) {
      await expect(canvasAdd(who, [s.metric.id])).rejects.toBeInstanceOf(Forbidden);
      await expect(canvasSet(who, [s.metric.id])).rejects.toBeInstanceOf(Forbidden);
    }
    expect((await s.rows("offered_canvas", s.target)).length).toBe(1); // only the member's
    expect(await s.rows("offered_canvas", s.src.id)).toEqual([]);
  });

  it("refuses with no live Offer, with an Offer to another target, after it ended and when the Metric is archived", async () => {
    const s = await setup();
    await expect(canvasAdd(s.mine, [s.metric.id])).rejects.toBeInstanceOf(Forbidden); // never offered
    const otherTarget = randomUUID();
    await must(db().from("workspaces").insert({ id: otherTarget, name: "Other", organisation_id: await organisationIdOf(s.src.id), accepts_offers: true }));
    cleanups.push(async () => { forgetWorkspaceKey(otherTarget); await db().from("workspaces").delete().eq("id", otherTarget); });
    const toOther = await s.offer(s.metric.id, otherTarget);
    await expect(canvasAdd(s.mine, [s.metric.id])).rejects.toBeInstanceOf(Forbidden); // offered to someone else only
    await s.offer();
    await canvasAdd(s.mine, [s.metric.id]); // now it works
    await canvasRemove(s.mine, s.metric.id);
    await withdraw(s); // both Offers end
    await expect(canvasAdd(s.mine, [s.metric.id])).rejects.toBeInstanceOf(Forbidden);
    await must(db().from("offers").insert({ source_workspace_id: s.src.id, target_workspace_id: s.target, metric_id: s.metric.id, created_by: s.owner }));
    await must(db().from("metrics").update({ archived_at: new Date().toISOString() }).eq("id", s.metric.id));
    await expect(canvasAdd(s.mine, [s.metric.id])).rejects.toBeInstanceOf(Forbidden);
    await must(db().from("metrics").update({ archived_at: null }).eq("id", s.metric.id));
    await canvasAdd(s.mine, [s.metric.id]);
    expect(toOther).toBeTruthy();
    expect((await s.rows("offered_canvas", s.target, s.member)).length).toBe(1);
  });

  it("refuses a target that stopped accepting Offers", async () => {
    const s = await live();
    await must(db().from("workspaces").update({ accepts_offers: false }).eq("id", s.target));
    await expect(canvasAdd(s.mine, [s.metric.id])).rejects.toBeInstanceOf(Forbidden);
    await must(db().from("workspaces").update({ accepts_offers: true }).eq("id", s.target));
    await canvasAdd(s.mine, [s.metric.id]);
  });
});

describe("the database guard", () => {
  it("refuses a row without a live Offer, with a Guest or in the source, and takes the source and Offer from the Offer", async () => {
    const s = await setup();
    const code = async (row: Record<string, unknown>) => (await db().from("offered_canvas").insert(row)).error?.code;
    const base = { user_id: s.member, workspace_id: s.target, source_workspace_id: s.src.id, metric_id: s.metric.id, offer_id: randomUUID() };
    expect(await code(base)).toBe("ZF497"); // no Offer at all
    const offerId = await s.offer();
    const guest = await s.person("guest");
    expect(await code({ ...base, user_id: guest })).toBe("ZF497"); // not a member who may
    const strayId = (await s.ownMetric()).id;
    expect(await code({ ...base, metric_id: strayId })).toBe("ZF497"); // an own Metric of the target has no Offer
    expect(await code({ ...base, workspace_id: s.src.id, user_id: s.sourceOnly })).toBeDefined(); // the source is no target (check: source <> workspace)
    expect(await code({ ...base, source_workspace_id: s.target })).toBeUndefined(); // the Offer decides the source, not the writer ...
    const stored = (await s.rows("offered_canvas", s.target, s.member))[0];
    expect(stored.source_workspace_id).toBe(s.src.id);
    expect(stored.offer_id).toBe(offerId); // ... and the Offer id too
    // The identity of a row is never moved.
    expect((await db().from("offered_canvas").update({ offer_id: randomUUID() }).eq("user_id", s.member).eq("metric_id", s.metric.id)).error?.code).toBe("ZF497");
    expect((await db().from("offered_canvas").update({ position: 3 }).eq("user_id", s.member).eq("metric_id", s.metric.id)).error).toBeNull();
  });

  it("leaves an own canvas as it was", async () => {
    const s = await live();
    const own = await s.ownMetric();
    await canvasAdd(s.mine, [own.id]);
    expect((await s.rows("analysis_canvas", s.target, s.member)).length).toBe(1);
    expect((await s.rows("offered_canvas", s.target, s.member)).length).toBe(0);
    await canvasAdd(s.mine, [s.metric.id, own.id]);
    expect((await canvasState(s.mine)).ids.sort()).toEqual([own.id, s.metric.id].sort());
    expect((await s.rows("analysis_canvas", s.target, s.member)).length).toBe(1);
  });
});

describe("the live read, and when it stops", () => {
  // FINAL causes (withdrawal, the target stopping Offers) end the row for good: a NEW Offer does not revive it. SKIP causes (archive,
  // the maker's lost sight) only skip it: when the cause passes under the same Offer the row works again (ticket 8's "skip" class).
  const ends: [string, (s: S) => Promise<unknown>, boolean][] = [
    ["the Offer is withdrawn", (s) => withdraw(s), true],
    ["the target stops accepting Offers", (s) => must(db().from("workspaces").update({ accepts_offers: false }).eq("id", s.target)), true],
    ["the maker loses the right (leaves the source)", async (s) => { await must(db().from("memberships").delete().eq("workspace_id", s.src.id).eq("user_id", s.owner)); }, false],
    ["the Metric is archived", (s) => must(db().from("metrics").update({ archived_at: new Date().toISOString() }).eq("id", s.metric.id)), false],
  ];
  it.each(ends)("stops when %s: nothing is read and the canvas says no longer available; afterwards the row behaves as its cause demands", async (_name, end, final) => {
    const s = await live();
    await canvasAdd(s.mine, [s.metric.id]);
    const before = await listPicker(s.mine, [s.metric.id]);
    expect(before.canvas.map((c) => c.id)).toEqual([s.metric.id]); // live read works
    const entry = before.groups.flatMap((g) => g.entries).find((e) => Object.values(e.defaults).flat().includes(s.metric.id))!;
    expect(entry).toBeDefined();
    const run = await runPicker(s.mine, { entry: entry.id, slots: entry.defaults });
    expect(run.ok).toBe(true); // the live read really works before the end
    await end(s);
    expect(await onList(s)).toEqual([]);
    const after = await runPicker(s.mine, { entry: entry.id, slots: entry.defaults });
    expect(after).toEqual({ ok: false, message: NO_LONGER_AVAILABLE }); // it is theirs, so they are told
    const view = await offeredCanvasView(s.mine);
    expect(view.onCanvas).toEqual([{ id: s.metric.id, explains: false, state: "ended" }]); // no name
    expect(JSON.stringify(view)).not.toContain(SECRET_NAME);
    // A stranger to the row is told the one plain thing.
    const other = await s.person("member");
    expect(await runPicker(s.actor(other), { entry: entry.id, slots: entry.defaults })).toEqual({ ok: false, message: NOT_AVAILABLE });
    // The cause passes: the target accepts again, the Metric is back, the maker has the right back.
    await must(db().from("workspaces").update({ accepts_offers: true }).eq("id", s.target));
    await must(db().from("metrics").update({ archived_at: null }).eq("id", s.metric.id));
    if (_name.includes("maker")) await must(db().from("memberships").insert({ workspace_id: s.src.id, user_id: s.owner, role: "owner" }));
    if (!final) {
      // A skip cause: the same Offer is still live, so the row works again without being added anew.
      expect(await onList(s)).toEqual([s.metric.id]);
      expect((await offeredCanvasView(s.mine)).onCanvas[0].state).not.toBe("ended");
      const again = await runPicker(s.mine, { entry: entry.id, slots: entry.defaults });
      expect(again.ok).toBe(true);
      return;
    }
    // A final cause: the sweep withdraws the Offer, and a NEW Offer does not revive the row; adding it again does.
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("metric_id", s.metric.id).is("withdrawn_at", null));
    await s.offer();
    expect(await onList(s)).toEqual([]); // the old row names the old Offer
    expect((await offeredCanvasView(s.mine)).onCanvas[0].state).toBe("ended");
    await canvasAdd(s.mine, [s.metric.id]);
    expect(await onList(s)).toEqual([s.metric.id]);
    expect((await s.rows("offered_canvas", s.target, s.member)).length).toBe(1); // the dead row was replaced, not kept beside it
  });

  it("lets a person take an ended Metric off, and mark the one to explain among offered rows", async () => {
    const s = await live();
    await canvasAdd(s.mine, [s.metric.id]);
    await canvasExplain(s.mine, s.metric.id);
    expect((await canvasState(s.mine)).explains).toBe(s.metric.id);
    await withdraw(s);
    await canvasRemove(s.mine, s.metric.id);
    expect(await s.rows("offered_canvas", s.target, s.member)).toEqual([]);
  });
});

describe("the picker and the Installation switch", () => {
  it("says only 'not available' to a Guest and a person outside the target, naming nothing", async () => {
    const s = await live();
    const guest = s.actor(await s.person("guest"), "guest");
    const listed = await listPicker(guest, [s.metric.id]);
    expect(listed.canvas).toEqual([]);
    const entry = (await listPicker(s.mine, [s.metric.id])).groups.flatMap((g) => g.entries).find((e) => Object.values(e.defaults).flat().includes(s.metric.id))!;
    expect(entry).toBeDefined();
    const run = await runPicker(guest, { entry: entry.id, slots: entry.defaults });
    expect(run).toEqual({ ok: false, message: NOT_AVAILABLE });
    expect(JSON.stringify([listed, run])).not.toContain(SECRET_NAME);
    expect((await offeredCanvasView(guest)).addable).toEqual([]);
  });

  it("offers a member what they may add, and nothing to anyone else", async () => {
    const s = await live();
    const view = await offeredCanvasView(s.mine);
    expect(view.addable).toEqual([{ id: s.metric.id, name: SECRET_NAME, source: expect.any(String) }]);
    expect((await offeredCanvasView(s.actor(await s.person("guest"), "guest"))).addable).toEqual([]);
  });

  it("with Offers off shows and reads nothing, and leaves an own canvas as it was", async () => {
    const s = await live();
    const own = await s.ownMetric();
    await canvasAdd(s.mine, [s.metric.id, own.id]);
    expect((await canvasState(s.mine)).ids.length).toBe(2);
    await gate(false);
    expect(await onList(s)).toEqual([]);
    expect(await offeredCanvasView(s.mine)).toEqual({ onCanvas: [], addable: [] });
    expect((await canvasState(s.mine)).ids).toEqual([own.id]); // the own canvas holds
    await expect(canvasAdd(s.mine, [s.metric.id])).rejects.toBeInstanceOf(Forbidden);
    await canvasRemove(s.mine, own.id);
    await canvasAdd(s.mine, [own.id]); // own Analysis unchanged
    expect((await canvasState(s.mine)).ids).toEqual([own.id]);
  });

  it("gives an Access Key no way to an Offered Metric by name, with the switch on or off", async () => {
    const s = await live();
    const secret = (await createAccessKey(s.actor(s.member), { name: "K", scopes: ["metrics:read"], expiresOn: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10) })).secret;
    const key = (await actorForSecret(secret)) as KeyActor;
    const slug = (await must(db().from("metrics").select("slug").eq("id", s.metric.id).single())).slug as string;
    await expect(listAnalysesWithKey(key, [slug])).rejects.toBeInstanceOf(Forbidden);
    await gate(false);
    await expect(listAnalysesWithKey(key, [slug])).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("saved Analysis widgets on an Offered Metric", () => {
  it("follow the dashboard rules: a member saves and places one, a Guest, a stranger and a gate that is off refuse, and an ended Offer refuses", async () => {
    const s = await live();
    const spec = { type: "spec" as const, template: "forecast" as const, metricIds: [s.metric.id] };
    const pool = { ...spec, template: "line" as const }; // a forecast is no longer saved over an offered id (spec 0100 decision 4), a line is
    await saveToPool(s.mine, pool, "Line"); // the same call works for a member
    expect((await s.rows("widgets", s.target)).filter((w: Record<string, unknown>) => w.saved === true).length).toBe(1);
    const board = await createDashboard(s.mine, "Board");
    await placeWidget(s.mine, board, spec);
    const stranger = `t-${randomUUID()}`;
    await must(db().from("profiles").insert({ id: stranger, name: "Stranger", role: "", color: "#000" }));
    cleanups.push(async () => { await db().from("profiles").delete().eq("id", stranger); });
    await expect(saveToPool(s.actor(stranger), pool, "X")).rejects.toBeInstanceOf(Forbidden);
    await expect(placeWidget(s.actor(await s.person("guest"), "guest"), board, spec)).rejects.toBeInstanceOf(Forbidden);
    await gate(false);
    await expect(saveToPool(s.mine, pool, "Off")).rejects.toBeInstanceOf(Forbidden);
    await gate(true);
    await withdraw(s);
    await expect(saveToPool(s.mine, pool, "Ended")).rejects.toBeInstanceOf(Forbidden);
  });
});

// PostgREST reads a table with foreign keys to two tables as a junction between them, so a key that made an existing embed
// ambiguous (once: memberships -> workspaces, "The Roles could not be read") breaks unrelated screens. Every embed between the
// tables this one points at must still resolve, from either side. (metrics <-> workspaces and metrics <-> profiles are ambiguous
// already, through other keys, and are always embedded with a hint: not listed.)
describe("the foreign keys of offered_canvas leave every other embed unambiguous", () => {
  const embeds: [string, string][] = [
    ["memberships", "workspaces!inner(practice_for)"],
    ["memberships", "profiles(id)"],
    ["workspaces", "memberships(user_id)"],
    ["profiles", "memberships(workspace_id)"],
    ["offers", "metrics(id)"],
    ["metrics", "offers(id)"],
  ];
  it.each(embeds)("%s -> %s", async (table, embed) => {
    const r = await db().from(table).select(`id:${table === "memberships" ? "user_id" : "id"}, ${embed}`).limit(1);
    expect(r.error?.message).toBeUndefined();
  });
  it("a person who leaves the Workspace takes their canvas rows with them", async () => {
    const s = await live();
    await canvasAdd(s.mine, [s.metric.id]);
    expect(await s.rows("offered_canvas", s.target, s.member)).toHaveLength(1);
    await must(db().from("memberships").delete().eq("workspace_id", s.target).eq("user_id", s.member));
    expect(await s.rows("offered_canvas", s.target, s.member)).toHaveLength(0);
  });
});

describe("analyses over an Offered Metric (spec 0100 ticket 6)", () => {
  it("reads it through one adapter: named by its source, cut to 120 values with a note, what-if refused in words that name nothing, a Guest gets nothing", async () => {
    const s = await live();
    for (let i = 0; i < 130; i++) await s.src.value(s.metric.id, new Date(Date.UTC(2015, i, 1)).toISOString().slice(0, 10), 100 + i);
    await canvasAdd(s.mine, [s.metric.id]);
    const list = await listPicker(s.mine, [s.metric.id]);
    expect(list.canvas[0].name).toContain(SECRET_NAME);
    expect(list.canvas[0].name).toContain("Canvas source dept"); // whose number it is
    expect(list.groups.flatMap((g) => g.entries).find((e) => e.id === "what-if")!.fit.ok).toBe(false);
    const run = await runPicker(s.mine, { entry: "usual", slots: { metric: [s.metric.id] } });
    expect(run.ok && run.takeaway.notes.join(" ")).toContain("latest 120 values only");
    // Refused for what-if, by words that name neither the Metric nor the Workspace.
    const own = await s.ownMetric();
    const refused = await runPicker(s.mine, { entry: "what-if", slots: { metric: [s.metric.id], others: [own.id] }, settings: { percent: 10 } });
    expect(refused.ok).toBe(false);
    expect(JSON.stringify(refused)).toContain("assumptions of its own");
    expect(JSON.stringify(refused)).not.toContain(SECRET_NAME);
    expect(JSON.stringify(refused)).not.toContain("Canvas source dept");
    // A Guest reads nothing offered, in the words for a Metric that does not exist.
    const guest = s.actor(await s.person("guest"), "guest");
    expect(await runPicker(guest, { entry: "usual", slots: { metric: [s.metric.id] } })).toEqual({ ok: false, message: NOT_AVAILABLE });
  });

  it("gives no widget to save for a run over an offered input, refuses to save one by a crafted call, and treats a key's creator as nobody for offered numbers", async () => {
    const s = await live();
    await canvasAdd(s.mine, [s.metric.id]);
    const run = await runPicker(s.mine, { entry: "forecast", slots: { metric: [s.metric.id] } });
    expect(run.ok && run.widget).toBeNull();
    const own = await s.ownMetric();
    const pair = await runPicker(s.mine, { entry: "correlation", slots: { first: [s.metric.id], second: [own.id] } });
    expect(pair.ok && pair.widget).toBeNull();
    await expect(saveToPool(s.mine, { type: "spec", template: "forecast", metricIds: [s.metric.id], settings: {} }, "Mine")).rejects.toThrow(/assumptions of its own/);
    await expect(saveToPool(s.mine, { type: "spec", template: "correlation", metricIds: [own.id, s.metric.id], settings: {} }, "Mine")).rejects.toThrow(/needs more than an offer carries/);
    // Control: an own Metric still saves, and so does an offered one in a View that may draw it.
    await saveToPool(s.mine, { type: "spec", template: "forecast", metricIds: [own.id], settings: {} }, "Own forecast");
    await saveToPool(s.mine, { type: "spec", template: "line", metricIds: [s.metric.id], settings: {} }, "Line");
    // The creator of an Access Key is marked: the adapter reads nothing offered for it.
    expect(await runPicker({ ...s.mine, viaKey: true }, { entry: "usual", slots: { metric: [s.metric.id] } })).toEqual({ ok: false, message: NOT_AVAILABLE });
  });
});

describe("a saved analysis over Offered Metrics (spec 0100 ticket 7)", () => {
  /** An own Metric to explain and two offered ones that might move it, all on the member's canvas. */
  async function saved() {
    const s = await live();
    const second = await s.src.metric(s.owner, { name: "Second offered", formula: null });
    await s.src.value(second.id, "2026-01-01", 5); await s.src.value(second.id, "2026-02-01", 7);
    await s.offer(second.id);
    const own = await s.ownMetric();
    await canvasAdd(s.mine, [s.metric.id, second.id]);
    const request = { entry: "moves", slots: { metric: [own.id], drivers: [s.metric.id, second.id] }, settings: {} };
    const withdrawOne = (id: number) => must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("metric_id", id));
    return { s, second, own, request, withdrawOne };
  }

  it("runs on every input while the Offers live, and drops a withdrawn one with a count and no name", async () => {
    const { s, request, withdrawOne } = await saved();
    const all = await runPicker(s.mine, request, { saved: true });
    expect(all.ok && all.takeaway.notes.some((n) => /inputs used/.test(n))).toBe(false); // nothing dropped, nothing said
    await withdrawOne(s.metric.id);
    const less = await runPicker(s.mine, request, { saved: true });
    expect(less.ok).toBe(true);
    if (!less.ok) return;
    expect(less.takeaway.notes[0]).toBe("2 of 3 inputs used. The others are no longer available.");
    expect(JSON.stringify(less)).not.toContain(SECRET_NAME); // the dropped one is named nowhere
    expect(less.keepRefused).toMatch(/Pin the analysis as a Widget instead/); // a result over offered inputs is not kept as a Finding
  });

  it("reads Not available once too few remain, and says No longer available only for a run that is not a saved one", async () => {
    const { s, request, second, withdrawOne } = await saved();
    await withdrawOne(s.metric.id); await withdrawOne(second.id);
    expect(await runPicker(s.mine, request, { saved: true })).toEqual({ ok: false, message: NOT_AVAILABLE_SAVED });
    expect(await runPicker(s.mine, request)).toEqual({ ok: false, message: NO_LONGER_AVAILABLE });
  });

  it("never degrades for a Guest or a key's creator, and not for an own Metric that is gone: the whole run is refused", async () => {
    const { s, request, own, withdrawOne } = await saved();
    const guest = s.actor(await s.person("guest"), "guest");
    for (const who of [guest, creatorOf(s.mine)]) expect(await runPicker(who, request, { saved: true })).toEqual({ ok: false, message: NOT_AVAILABLE_SAVED });
    await withdrawOne(s.metric.id);
    for (const who of [guest, creatorOf(s.mine)]) expect(await runPicker(who, request, { saved: true })).toEqual({ ok: false, message: NOT_AVAILABLE_SAVED });
    await must(db().from("metrics").delete().eq("id", own.id));
    expect(await runPicker(s.mine, request, { saved: true })).toEqual({ ok: false, message: NOT_AVAILABLE_SAVED });
  });

  it("looks at 50 Metrics and says so at 51", async () => {
    const s = await live();
    const ids = (n: number) => Array.from({ length: n }, (_, i) => 900_000 + i);
    expect((await listPicker(s.mine, ids(MOST_PICKED))).notice).toBeUndefined();
    expect((await listPicker(s.mine, ids(MOST_PICKED + 1))).notice).toMatch(/at a time/);
  });

  it("gives a key's creator no offered number", async () => {
    const s = await live();
    await canvasAdd(s.mine, [s.metric.id]);
    const key = creatorOf(s.mine);
    expect(key.viaKey).toBe(true);
    expect(await runPicker(key, { entry: "usual", slots: { metric: [s.metric.id] } })).toEqual({ ok: false, message: NOT_AVAILABLE });
    expect(await offeredCanvasView(key)).toEqual({ onCanvas: [], addable: [] });
  });
});
