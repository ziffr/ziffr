// What pages read, through the core, against the real database (ticket #42): nothing a person may not see.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { actionThread, activityView, closedDashboardOwner, connectorsView, dashboardWidgets, deckView, metricExtras, sourcesView, submissionForm, workflowsView } from "./page-data";
import { createDashboard, placeWidget } from "./dashboards";
import { share } from "./sharing";
import { createDeck } from "./decks";
import { ask } from "./questions";
import { deliverPrompt } from "./deliveries";
import { workspace } from "./test/db-fixtures";
import { JANUARY, periodStart } from "./periods";
import { addFeedToMetric, createFeed } from "./feeds";
import { correctValueNote, deleteValueNoteForGood, lastCheckInNote, writeValueNote } from "./value-notes";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws(name?: string) { const w = await workspace(name); cleanups.push(w.cleanup); return w; }
const forbidden = expect.any(Forbidden);
const month = periodStart(new Date(), "month", JANUARY);

describe("page loaders", () => {
  it("show each person only their own Token codes and Prompts", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const ann = await w.person("member");
    const m = await w.metric(sara); await w.token(m.id, ben); await w.token(m.id, ann); await w.share(m.id, ben);
    await deliverPrompt({ metricId: m.id, submitterId: ben, senderId: sara });
    await ask(w.actor(sara), { metricId: m.id, period: month, assigneeId: ben, text: "Private?" });
    const forAnn = await connectorsView(w.actor(ann, "member"));
    expect(forAnn.tokens.map((t) => t.submitter_id)).toEqual([ann]);
    // Ben's Prompt is his alone; the question to him is in a Thread everyone in the workspace may read (GLOSSARY: Thread).
    expect(forAnn.deliveries.filter((d) => d.recipient_id === ben && !d.action_id)).toEqual([]);
    expect(forAnn.deliveries.some((d) => d.recipient_id === ben && d.action_id)).toBe(true);
    expect((await sourcesView(w.actor(ann, "member"))).tokens.map((t) => t.submitter_id)).toEqual([ann]);
    expect((await sourcesView(w.actor(ann, "member"))).prompts).toEqual([]);
    expect((await sourcesView(w.actor(ben, "member"))).prompts.map((p) => p.submitter_id)).toEqual([ben]);
    expect((await connectorsView(w.actor(ben, "member"))).deliveries.length).toBeGreaterThan(0);
  });
  it("show each person only the incoming messages they sent, with only their own Token codes", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const ann = await w.person("member");
    const m = await w.metric(sara); const benCode = await w.token(m.id, ben); const annCode = await w.token(m.id, ann);
    const entry = (sender_id: string, token_code: string, raw: string) => ({ workspace_id: w.id, source: "web_form", sender: token_code, sender_id, raw, metric_id: m.id, token_code, outcome: "accepted", detail: "" });
    expect((await db().from("intake_log").insert([entry(ben, benCode, "Ben's 42"), entry(ann, annCode, "Ann's 7"), entry(ann, benCode, "Ann used Ben's link")])).error).toBeNull();
    const log = async (who: string, role: "owner" | "member") => (await sourcesView(w.actor(who, role))).log.map((l) => [l.raw, l.token_code]);
    expect(await log(ben, "member")).toEqual([["Ben's 42", benCode]]);
    expect(await log(ann, "member")).toEqual([["Ann's 7", annCode], ["Ann used Ben's link", null]]);
    expect(JSON.stringify(await sourcesView(w.actor(ann, "member")))).not.toContain(benCode);
    expect(await log(sara, "owner")).toEqual([]);
  });
  it("name only the Metrics the person sees, never the Workspace's whole list", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    await w.metric(sara, { name: "Salaries" });
    const bens = await w.metric(ben, { name: "Ben's visits" });
    const forBen = await sourcesView(w.actor(ben, "member"));
    expect(forBen.metrics.map((m) => m.name)).toEqual(["Ben's visits"]);
    expect(forBen.metrics[0].id).toBe(bens.id);
    expect(JSON.stringify(forBen.metrics)).not.toContain("Salaries");
    // Nobody sees another's Metric by role alone, an Owner included: each sees theirs.
    expect((await sourcesView(w.actor(sara))).metrics.map((m) => m.name)).toEqual(["Salaries"]);
  });
  it("give a Metric's Token codes only to their submitter, its owner and admins", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const ann = await w.person("member");
    const m = await w.metric(ben); const benCode = await w.token(m.id, ben); const annCode = await w.token(m.id, ann);
    await share(w.actor(ben, "member"), "metric", m.id, ann, "viewer");
    const codes = async (who: string, role: "owner" | "member") => Object.fromEntries((await metricExtras(w.actor(who, role), m.id, "month")).tokens.map((t) => [t.submitter_id, t.code]));
    expect(await codes(ann, "member")).toEqual({ [ben]: null, [ann]: annCode });
    expect(await codes(ben, "member")).toEqual({ [ben]: benCode, [ann]: annCode });
    await share(w.actor(ben, "member"), "metric", m.id, sara, "viewer");
    expect(await codes(sara, "owner")).toEqual({ [ben]: benCode, [ann]: annCode });
  });
  it("keep Metrics, Workflows and history to what the person sees", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const secret = await w.metric(sara, { name: "Secret" }); const open = await w.metric(ben, { name: "Open" });
    expect((await workflowsView(w.actor(ben, "member"))).metrics.map((m) => m.id)).toEqual([open.id]);
    await expect(metricExtras(w.actor(ben, "member"), secret.id, "month")).rejects.toEqual(forbidden);
    await db().from("versions").insert({ object_type: "metric", object_id: secret.id, version: 1, snapshot: {}, author_id: sara, workspace_id: w.id });
    expect((await activityView(w.actor(ben, "member"))).versions.map((v) => v.object_id)).not.toContain(secret.id);
  });
  it("tell the Metric's page every period whose value waits for Approval", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const m = await w.metric(sara);
    await db().from("period_states").insert([
      { workspace_id: w.id, metric_id: m.id, period_start: "2026-09-01", state: "approval" },
      { workspace_id: w.id, metric_id: m.id, period_start: "2026-08-01", state: "published" },
    ]);
    expect((await metricExtras(w.actor(sara), m.id, "month")).pending).toEqual(["2026-09-01"]);
  });
  it("name a Feed among a Metric's submitters on the Workflows page, never by its id", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const m = await w.metric(sara);
    const { id: feedId } = await createFeed(w.actor(sara), "CRM export");
    await addFeedToMetric(w.actor(sara), m.id, feedId);
    // A Feed that submits nothing on a Metric shown here stays out.
    await createFeed(w.actor(sara), "Unrelated");
    const view = await workflowsView(w.actor(sara));
    expect(view.tokens.map((t) => t.submitter_id)).toContain(feedId);
    expect(view.feeds).toEqual([{ id: feedId, name: "CRM export" }]);
  });
  it("give nothing of a dashboard, deck or thread one may not see, nor of another workspace", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara); const d = await createDashboard(w.actor(sara), "Board");
    await placeWidget(w.actor(sara), d, { type: "metric", id: m.id });
    await expect(dashboardWidgets(w.actor(ben, "member"), d)).rejects.toEqual(forbidden);
    expect(await closedDashboardOwner(w.actor(ben, "member"), d)).toBeTruthy();
    const deck = await createDeck(w.actor(sara), "Plan");
    expect(await deckView(w.actor(ben, "member"), deck)).toMatchObject({ role: null, deck: null });
    await w.share(m.id, ben);
    const thread = await ask(w.actor(sara), { metricId: m.id, period: month, assigneeId: ben, text: "Q" });
    const other = await ws("Other"); const zoe = await other.person("owner");
    expect(await closedDashboardOwner(other.actor(zoe), d)).toBeNull();
    expect(await deckView(other.actor(zoe), deck)).toBeNull();
    expect(await actionThread(other.actor(zoe), thread)).toBeNull();
    expect(await actionThread(w.actor(ben, "member"), thread)).not.toBeNull();
  });
  it("show a form-link holder only their own earlier answer, never another Submitter's or a held period's", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const ann = await w.person("member");
    const m = await w.metric(sara, { kind: "rating", unit: "", scale: [{ label: "No", value: 1 }, { label: "Yes", value: 2 }] });
    const code = await w.token(m.id, ben); await w.token(m.id, ann);
    const back = (n: number) => { const d = new Date(`${month}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 10); };
    await w.value(m.id, back(3), 1, ben);
    await w.value(m.id, back(2), 2, ann);
    await w.value(m.id, back(1), 2, ben);
    // Ben's newest answer waits for approval: it must not come back as "last", the one before it does.
    const held = await db().from("period_states").insert({ metric_id: m.id, period_start: back(1), state: "approval", workspace_id: w.id }); expect(held.error).toBeNull();
    expect((await submissionForm(code))?.last).toEqual({ period: back(3), value: 1, note: null });
    // Ann's answer in between is never shown to Ben.
    expect(JSON.stringify((await submissionForm(code))?.last)).not.toContain(back(2));
  });
  // The note beside a link holder's last check-in (Rating form): every case puts the note on the period that IS the holder's latest check-in, so a guard that does nothing fails it.
  const noteSetup = async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const ann = await w.person("member"); const gus = await w.person("guest");
    const m = await w.metric(sara, { kind: "rating", unit: "", scale: [{ label: "No", value: 1 }, { label: "Yes", value: 2 }] });
    const benCode = await w.token(m.id, ben);
    for (const who of [ben, ann, gus]) await w.share(m.id, who);
    const back = (n: number) => { const d = new Date(`${month}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 10); };
    const send = async (who: string, value: number, period: string, words?: string) => { await w.value(m.id, period, value, who); if (words) await writeValueNote(w.actor(who, "member"), { metricId: m.id, period, words }); };
    return { w, sara, ben, ann, gus, m, benCode, back, send };
  };
  it("show a form-link holder the note of their own last check-in, one sentence, and never another Submitter's", async () => {
    const { w, ben, ann, m, benCode, back, send } = await noteSetup(); const annCode = await w.token(m.id, ann);
    await send(ben, 1, back(2), "Waiting on legal. More words follow that are not shown.");
    expect((await submissionForm(benCode))?.last).toEqual({ period: back(2), value: 1, note: "Waiting on legal." });
    // Ann's note on the same period never reaches Ben's link, while Ben's own words stay his.
    await send(ann, 2, back(2), "Ann's private words");
    expect(JSON.stringify((await submissionForm(benCode))?.last)).not.toContain("Ann's");
    expect((await submissionForm(annCode))?.last?.note).toBe("Ann's private words");
  });
  it("show no note of a last check-in that the Metric Owner or another Submitter corrected", async () => {
    const { w, sara, ben, ann, m, benCode, back, send } = await noteSetup();
    await send(ben, 1, back(1), "Ben's own words");
    expect((await submissionForm(benCode))?.last?.note).toBe("Ben's own words");
    // Sara corrects the note on Ben's very last check-in: the newest words are hers, not his, so Ben's link shows none.
    const noteId = async (metric: number, period: string) => Number((await db().from("value_notes").select("id").eq("metric_id", metric).eq("period_start", period).is("note_id", null)).data![0]!.id);
    await correctValueNote(w.actor(sara, "owner"), await noteId(m.id, back(1)), "Sara corrected this");
    const corrected = (await submissionForm(benCode))?.last;
    expect(corrected).toEqual({ period: back(1), value: 1, note: null });
    expect(JSON.stringify(corrected)).not.toContain("Sara");
    // The same when another Submitter with the right to correct (an Editor of the Metric) writes the newest words.
    const b = await noteSetup(); await b.send(b.ben, 1, b.back(1), "Ben again");
    expect((await submissionForm(b.benCode))?.last?.note).toBe("Ben again");
    expect((await db().from("shares").update({ role: "editor" }).eq("object_id", b.m.id).eq("user_id", b.ann)).error).toBeNull();
    await correctValueNote(b.w.actor(b.ann, "member"), await noteId(b.m.id, b.back(1)), "Ann corrected this");
    const after = (await submissionForm(b.benCode))?.last;
    expect(after?.note).toBeNull(); expect(JSON.stringify(after)).not.toContain("Ann corrected");
    expect(ann).toBeTruthy();
  });
  it("show no note of an erased one: the check-in that IS the latest comes back without its words", async () => {
    const { w, sara, ben, m, benCode, back, send } = await noteSetup();
    await send(ben, 2, back(1), "Erased words");
    expect((await submissionForm(benCode))?.last?.note).toBe("Erased words");
    const { data: rows } = await db().from("value_notes").select("id").eq("metric_id", m.id).eq("period_start", back(1));
    await deleteValueNoteForGood(w.actor(sara, "owner"), rows![0]!.id as number);
    expect((await submissionForm(benCode))?.last).toEqual({ period: back(1), value: 2, note: null });
  });
  it("show no note of a value the holder has since replaced: the note was about the earlier value", async () => {
    const { ben, benCode, back, send } = await noteSetup();
    await send(ben, 1, back(1), "About the first value");
    expect((await submissionForm(benCode))?.last?.note).toBe("About the first value");
    await send(ben, 2, back(1)); // a new value on the same period, without a note
    expect((await submissionForm(benCode))?.last).toEqual({ period: back(1), value: 2, note: null });
  });
  it("leave out a held period's value and note: the latest period carrying a note waits for Approval, the earlier check-in comes back with its own", async () => {
    const { w, ben, gus, m, benCode, back, send } = await noteSetup();
    await send(ben, 1, back(2), "Older words");
    await send(ben, 2, back(1), "Held words");
    expect((await submissionForm(benCode))?.last).toEqual({ period: back(1), value: 2, note: "Held words" });
    expect((await db().from("period_states").insert({ metric_id: m.id, period_start: back(1), state: "approval", workspace_id: w.id })).error).toBeNull();
    const held = (await submissionForm(benCode))?.last;
    expect(held).toEqual({ period: back(2), value: 1, note: "Older words" });
    expect(JSON.stringify(held)).not.toContain("Held words");
    // A Guest signed in reads no note of a held period either.
    expect(await lastCheckInNote(w.actor(gus, "guest"), m.id, back(1))).toBeNull();
  });
  it("never tell a Stand-in the note of the person they stand in for", async () => {
    const { w, sara, ben, m, back } = await noteSetup(); const tom = await w.person("member"); await w.share(m.id, tom);
    const saraCode = await w.token(m.id, sara);
    await db().from("tokens").update({ stand_in_id: tom }).eq("metric_id", m.id).eq("submitter_id", sara);
    const tomCode = await w.token(m.id, tom, { stands_in_for: sara, expires_at: new Date(Date.now() + 86_400_000 * 10).toISOString().slice(0, 10) });
    await w.value(m.id, back(1), 1, sara); await writeValueNote(w.actor(sara, "owner"), { metricId: m.id, period: back(1), words: "Sara's absent words" });
    expect((await submissionForm(saraCode))?.last?.note).toBe("Sara's absent words");
    const forTom = (await submissionForm(tomCode))?.last;
    expect(JSON.stringify(forTom ?? null)).not.toContain("Sara's");
    expect(forTom?.note ?? null).toBeNull();
    expect(ben).toBeTruthy();
  });
  it("open a form only for a known code", async () => {
    const w = await ws(); const sara = await w.person("owner"); const m = await w.metric(sara); const code = await w.token(m.id, sara);
    expect((await submissionForm(code))?.metric.id).toBe(m.id);
    expect(await submissionForm("tk-unknown-code-000")).toBeNull();
    expect(await submissionForm("not a code; drop table")).toBeNull();
  });
});
