// A Stand-in is asked in the absent person's place whatever Tokens they already hold, against the real database (ticket
// #3652; GLOSSARY: Stand-in, Token, Prompt, Submitter, Escalation).
import { afterEach, describe, expect, it, vi } from "vitest";
import { submitCombinedForm } from "./combined-form";
import { db } from "./db";
import * as deliveries from "./deliveries";
import { deliverPrompt } from "./deliveries";
import { CONNECTORS } from "./connectors";
import { formLinkExtras } from "./form-link-extras";
import { withFormLink } from "./internal/delivery-send";
import { firstName } from "./metric-list-words";
import { addSubmitters, removeSubmitters } from "./metrics";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { recordingOffers, recordOwnValue } from "./record-own-value";
import { routeReply, type RepliedDelivery } from "./reply-routing";
import { calendarEntries, ownFormCode, schedule } from "./schedule";
import { submissionEffects, submitValue, type SubmissionEffects } from "./submissions";
import { opened, workspace } from "./test/db-fixtures";
import { runWorkflows } from "./workflow-engine";
import { saveWorkflow, setAway, setStandIn } from "./workflows";
import type { WorkflowConfig } from "./types";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: submissionEffects.afterValue });
const thisMonth = () => periodStart(new Date(), "month", JANUARY);
const ago = (n: number) => shiftPeriod(thisMonth(), "month", -n);
const mail = (who: string) => `${who}-${Math.random().toString(36).slice(2, 8)}@example.test`;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** Ben owns the Metric, Sara and Uma may submit it, Tom is Sara's Stand-in (and Uma's where a test says so). */
async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const ben = await w.person("member"); const mia = await w.person("member");
  const sara = await w.person("member", { email: mail("sara") }); const tom = await w.person("member", { email: mail("tom") });
  const uma = await w.person("member", { email: mail("uma") });
  const m = await w.metric(ben, { name: "Cost" });
  for (const p of [mia, sara, tom, uma]) await w.share(m.id, p);
  // A Workflow gives a Due Date: a Stand-in may answer for a period that is overdue (spec 0046).
  const wf = await saveWorkflow(w.actor(mia, "member"), null, "Close", { dueWorkingDays: 2, steps: [{ type: "publish", lock: false }] });
  await w.patchMetric(m.id, { workflow_id: wf, created_at: new Date(Date.now() - 200 * 86_400_000).toISOString() });
  const saraCode = await w.token(m.id, sara);
  await standIn(m.id, sara, tom);
  return { w, ben, mia, sara, tom, uma, m, saraCode, as: (p: string) => w.actor(p, "member") };
}
const standIn = async (metricId: number, submitter: string, who: string | null) => { await db().from("tokens").update({ stand_in_id: who }).eq("metric_id", metricId).eq("submitter_id", submitter).is("stands_in_for", null); };
const tokensOf = async (metricId: number, person: string) => (await db().from("tokens").select("id, code, stands_in_for, expires_at").eq("metric_id", metricId).eq("submitter_id", person).order("id")).data ?? [];
const tokenFor = async (metricId: number, person: string, standsInFor: string | null) => (await tokensOf(metricId, person)).find((t) => t.stands_in_for === standsInFor)!;
const rowsOf = async (metricId: number) => (await db().from("observations").select("submitter_id, entered_by").eq("metric_id", metricId).order("id")).data ?? [];
const promptsOf = async (metricId: number) => (await db().from("prompts").select("id, submitter_id, stands_in_for").eq("metric_id", metricId).order("id")).data ?? [];
const sentTo = async (ws: string, person: string) => (await db().from("deliveries").select("*").eq("workspace_id", ws).eq("recipient_id", person).eq("kind", "prompt").order("id")).data ?? [];
const ask = (metricId: number, tom: string, sara: string, back = 2) => deliverPrompt({ metricId, submitterId: tom, standingInFor: sara, period: ago(back), queue: true });
const byMail = (d: unknown, text: string, who: string) => routeReply(d as RepliedDelivery, text, { source: "mail", sender: "x@example.test", provenPersonId: who, answer: async () => {} }, quiet());
const byLink = async (ws: string, code: string, text: string, promptId?: number) => {
  return submitValue({ source: "web_form", sender: code, text, promptId, workspaceId: ws }, quiet());
};

afterEach(() => { vi.useRealTimers(); });
describe("asking a Stand-in (ticket #3652)", () => {
  it("asks a Stand-in who holds nothing else, and their answer is the absent person's", async () => {
    const { w, sara, tom, m } = await setup();
    const sent = await ask(m.id, tom, sara);
    expect(sent && sent.state).not.toBe("failed");
    const [p] = await promptsOf(m.id);
    expect(p).toMatchObject({ submitter_id: tom, stands_in_for: sara });
    expect(await byLink(w.id, (await tokenFor(m.id, tom, sara)).code, "42", p.id)).toMatchObject({ ok: true });
    expect(await rowsOf(m.id)).toEqual([{ submitter_id: sara, entered_by: tom }]);
  });

  it("asks a Stand-in who also submits the Metric, by a second Token; their own link records their own value", async () => {
    const { w, sara, tom, m } = await setup();
    const own = await w.token(m.id, tom);
    await ask(m.id, tom, sara);
    await deliverPrompt({ metricId: m.id, submitterId: tom, queue: true });
    const held = await tokensOf(m.id, tom);
    expect(held).toHaveLength(2);
    expect(held[0]).toMatchObject({ code: own, stands_in_for: null, expires_at: null });
    expect((await promptsOf(m.id)).map((p) => p.stands_in_for)).toEqual([sara, null]);
    expect(new Set((await sentTo(w.id, tom)).map((d) => d.form_token_id))).toEqual(new Set(held.map((t) => t.id)));
    expect(await byLink(w.id, own, "1")).toMatchObject({ ok: true });
    expect(await rowsOf(m.id)).toEqual([{ submitter_id: tom, entered_by: null }]);
  });

  it("answers for the absent person by the Stand-in link while holding an own one", async () => {
    const { w, sara, tom, m } = await setup();
    await w.token(m.id, tom);
    await ask(m.id, tom, sara);
    const [p] = await promptsOf(m.id);
    expect(await byLink(w.id, (await tokenFor(m.id, tom, sara)).code, "7", p.id)).toMatchObject({ ok: true });
    expect(await rowsOf(m.id)).toEqual([{ submitter_id: sara, entered_by: tom }]);
  });

  it("takes a mail reply to the request as the absent person's", async () => {
    const { w, sara, tom, m } = await setup();
    await w.token(m.id, tom);
    await ask(m.id, tom, sara);
    const [d] = await sentTo(w.id, tom);
    expect(await byMail(d, "11", tom)).toBe("recorded");
    expect(await rowsOf(m.id)).toEqual([{ submitter_id: sara, entered_by: tom }]);
  });

  it("takes a mail reply to their own request as their own", async () => {
    const { w, tom, m } = await setup();
    await w.token(m.id, tom);
    await deliverPrompt({ metricId: m.id, submitterId: tom, queue: true });
    const [d] = await sentTo(w.id, tom);
    expect(await byMail(d, "12", tom)).toBe("recorded");
    expect(await rowsOf(m.id)).toEqual([{ submitter_id: tom, entered_by: null }]);
  });

  it("asks a Stand-in of two over a leftover expired Token, and each answer lands under its person", async () => {
    const { w, sara, tom, uma, m } = await setup();
    await w.token(m.id, uma);
    await standIn(m.id, uma, tom);
    await w.token(m.id, tom, { stands_in_for: uma, expires_at: day(-3) });
    await ask(m.id, tom, sara);
    const [first] = await promptsOf(m.id);
    expect(first).toMatchObject({ submitter_id: tom, stands_in_for: sara });
    // Nothing of Uma's is renewed by asking for Sara.
    expect((await tokenFor(m.id, tom, uma)).expires_at).toBe(day(-3));
    expect(await byLink(w.id, (await tokenFor(m.id, tom, sara)).code, "3", first.id)).toMatchObject({ ok: true });
    // Another period: Sara's number is in for the first.
    await ask(m.id, tom, uma, 3);
    const second = (await promptsOf(m.id)).at(-1)!;
    expect(second).toMatchObject({ stands_in_for: uma });
    const forUma = await tokenFor(m.id, tom, uma);
    expect(forUma.expires_at! > day(0)).toBe(true);
    await byLink(w.id, forUma.code, "4", second.id);
    expect((await rowsOf(m.id)).map((r) => r.submitter_id)).toContain(sara);
    expect((await rowsOf(m.id)).at(-1)).toEqual({ submitter_id: uma, entered_by: tom });
    expect(await tokensOf(m.id, tom)).toHaveLength(2);
  });

  it("never guesses for whom when a Stand-in of two records in the app", async () => {
    const { w, sara, tom, uma, m, as } = await setup();
    await w.token(m.id, uma);
    await standIn(m.id, uma, tom);
    await ask(m.id, tom, sara);
    await ask(m.id, tom, uma);
    const refused = await recordOwnValue(as(tom), m.id, { value: "5" }, quiet()).then((r) => r.ok, () => false);
    expect(refused).toBe(false);
    expect(await rowsOf(m.id)).toEqual([]);
  });

  it("asks, reminds and escalates to a Stand-in who also submits, in a scheduled run", async () => {
    const { w, mia, sara, tom, m } = await setup();
    await w.token(m.id, tom);
    const wf = await saveWorkflow(w.actor(mia, "member"), null, "Chase", { dueWorkingDays: 1, steps: [{ type: "remind", daysBefore: 0 }, { type: "escalate", daysAfter: 1, to: "stand-in" }, { type: "publish", lock: false }] });
    await w.patchMetric(m.id, { workflow_id: wf });
    // A second Metric that is Tom's own, in the same run.
    const visits = await w.metric(mia, { name: "Visits" });
    await w.share(visits.id, tom);
    await w.token(visits.id, tom);
    await w.patchMetric(visits.id, { workflow_id: wf, created_at: new Date(Date.now() - 200 * 86_400_000).toISOString() });
    // The run's day and the day Tom fills in are the same one, past the Due Date: a Stand-in may not fill in before it.
    const runDay = shiftPeriod(thisMonth(), "day", 25);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${runDay}T12:00:00Z`));
    const log = await runWorkflows(w.id, runDay, mia, { queue: true });
    expect(log.join("\n")).toMatch(/asked the stand-in/);
    expect((await promptsOf(m.id)).filter((p) => p.submitter_id === tom && p.stands_in_for === sara)).toHaveLength(1);
    // The run asks Tom for everything in one Combined Prompt, each figure with its own Token.
    const [d] = await sentTo(w.id, tom);
    expect(d.combined).toBe(true);
    const figures = (await db().from("delivery_prompts").select("position, prompt_id, token_id").eq("delivery_id", d.id).order("position")).data ?? [];
    const t = await tokenFor(m.id, tom, sara);
    const own = await tokenFor(m.id, tom, null);
    const visit = await tokenFor(visits.id, tom, null);
    expect(figures.map((f) => f.token_id).sort()).toEqual([own.id, t.id, visit.id].sort());
    const position = (tokenId: number) => figures.find((f) => f.token_id === tokenId)!.position as number;
    const stored = (await opened("deliveries", w.id, [d as { id: number; body: unknown }]))[0];
    const text = await withFormLink(String(stored.body), { id: d.id, workspace_id: w.id, form_token_id: null, combined: true }, "https://ziffr.example.test");
    const code = /\/submit\/all\/([A-Za-z0-9_-]{43})/.exec(text)![1];
    const sent = await submitCombinedForm(code, [{ position: position(t.id), value: "9" }, { position: position(visit.id), value: "8" }], quiet());
    expect(Object.values(sent.rows).map((r) => (r.ok ? true : r.detail))).toEqual([true, true]);
    expect(await rowsOf(m.id)).toEqual([{ submitter_id: sara, entered_by: tom }]);
    expect(await rowsOf(visits.id)).toEqual([{ submitter_id: tom, entered_by: null }]);
    // The Combined Prompt says for whom.
    expect(String(stored.body)).toContain(`for ${await nameOf(sara)}`);
  });

  it("asks the Stand-in of an Away Submitter in the run", async () => {
    const { w, mia, sara, tom, m, as } = await setup();
    await w.token(m.id, tom);
    await setAway(as(sara), sara, day(-1), day(40));
    await runWorkflows(w.id, day(0), mia, { queue: true });
    expect((await promptsOf(m.id)).some((p) => p.submitter_id === tom && p.stands_in_for === sara)).toBe(true);
  });

  it("never logs or records as sent what could not be sent, and tries again", async () => {
    const { w, mia, sara, tom, m, as } = await setup();
    await setAway(as(sara), sara, day(-1), day(40));
    const failing = vi.spyOn(deliveries, "deliverPrompt").mockRejectedValue(new Error("boom"));
    const log = (await runWorkflows(w.id, day(0), mia, { queue: true })).join("\n");
    failing.mockRestore();
    expect(log).toContain(`could not ask ${tom}`);
    expect(log).not.toMatch(/: asked /);
    expect((await db().from("period_states").select("state").eq("metric_id", m.id)).data).toEqual([]);
    await runWorkflows(w.id, day(0), mia, { queue: true });
    expect((await promptsOf(m.id)).some((p) => p.submitter_id === tom && p.stands_in_for === sara)).toBe(true);
  });

  it("takes the access away when the Stand-in changes or the Submitter is removed", async () => {
    const { w, ben, sara, tom, uma, m, as } = await setup();
    await w.token(m.id, tom);
    await ask(m.id, tom, sara);
    const code = (await tokenFor(m.id, tom, sara)).code;
    const [p] = await promptsOf(m.id);
    await setStandIn(as(ben), m.id, sara, uma);
    expect(await tokensOf(m.id, tom)).toEqual([expect.objectContaining({ stands_in_for: null })]);
    expect((await byLink(w.id, code, "5", p.id)).ok).toBe(false);
    await setStandIn(as(ben), m.id, sara, tom);
    await ask(m.id, tom, sara);
    const again = (await tokenFor(m.id, tom, sara)).code;
    await removeSubmitters(as(ben), m.id, [sara]);
    expect(await tokensOf(m.id, tom)).toEqual([expect.objectContaining({ stands_in_for: null })]);
    expect((await byLink(w.id, again, "5", p.id)).ok).toBe(false);
    expect(await rowsOf(m.id)).toEqual([]);
  });

  it("keeps a Stand-in Token temporary when the Stand-in is named a Submitter later", async () => {
    const { ben, sara, tom, m, as } = await setup();
    await ask(m.id, tom, sara);
    await addSubmitters(as(ben), m.id, [tom]);
    const held = await tokensOf(m.id, tom);
    expect(held).toHaveLength(2);
    expect(held.find((t) => t.stands_in_for === sara)!.expires_at).not.toBeNull();
    expect(held.find((t) => !t.stands_in_for)!.expires_at).toBeNull();
  });
});

const nameOf = async (person: string) => firstName(String((await db().from("profiles").select("name").eq("id", person).single()).data!.name));
/** The words of every request sent to a person, subject and body, oldest first. */
const wordsTo = async (ws: string, person: string) => (await opened("deliveries", ws, await sentTo(ws, person) as { id: number; subject: unknown; body: unknown }[])).map((d) => `${String(d.subject)}\n${String(d.body)}`);
/** Tom stands in for Sara and for Uma, holds no Token of his own, and was asked for both. */
async function standsInForTwo() {
  const s = await setup();
  await s.w.token(s.m.id, s.uma);
  await standIn(s.m.id, s.uma, s.tom);
  await ask(s.m.id, s.tom, s.sara);
  await ask(s.m.id, s.tom, s.uma, 3);
  return s;
}

describe("what a request says, what waits, and what is retried (ticket #3652)", () => {
  it("names the absent person in the first ask, the reminder and the Escalation", async () => {
    const { w, sara, tom, m } = await setup();
    await ask(m.id, tom, sara);
    await deliverPrompt({ metricId: m.id, submitterId: tom, standingInFor: sara, period: ago(2), queue: true, note: "Reminder, due soon.", reminder: true });
    await deliverPrompt({ metricId: m.id, submitterId: tom, standingInFor: sara, period: ago(2), queue: true, note: "The value was due and is still missing; you are the stand-in." });
    const words = await wordsTo(w.id, tom);
    expect(words).toHaveLength(3);
    for (const t of words) expect(t).toContain(`for ${await nameOf(sara)}`);
  });

  it("never names the absent person to a Guest or a Contact; a Guest, who answers as themself, is told of no colleague", async () => {
    const { w, sara, m } = await setup();
    const guest = await w.person("guest", { email: mail("guest") });
    const contact = await w.contact({ email: mail("contact") });
    for (const who of [guest, contact]) {
      await w.share(m.id, who).catch(() => {});
      await standIn(m.id, sara, who);
      await ask(m.id, who, sara);
      const [words] = await wordsTo(w.id, who);
      if (who === guest) expect(words).not.toContain("for a colleague");
      else expect(words).toContain("for a colleague");
      expect(words).not.toContain(await nameOf(sara));
    }
  });

  it("leaves no Prompt behind when no message could be made, so it is asked again", async () => {
    const { sara, tom, m } = await setup();
    const spies = Object.values(CONNECTORS).filter((c) => c.renderPrompt).map((c) => vi.spyOn(c as unknown as { renderPrompt: () => never }, "renderPrompt").mockImplementation(() => { throw new Error("boom"); }));
    await expect(ask(m.id, tom, sara)).rejects.toThrow("boom");
    for (const spy of spies) spy.mockRestore();
    expect(await promptsOf(m.id)).toEqual([]);
  });

  it("saves a named period under the link's own person when a Stand-in holds both Tokens", async () => {
    const { w, sara, tom, m, as } = await setup();
    const own = await w.token(m.id, tom);
    await ask(m.id, tom, sara);
    const standing = (await tokenFor(m.id, tom, sara)).code;
    expect((await formLinkExtras(as(tom), standing, ago(1)))!.named).toBeNull();
    expect((await formLinkExtras(as(tom), own, ago(1)))!.named).toMatchObject({ start: ago(1) });
  });

  it("opens the Stand-in form from a standing-in entry, never the person's own", async () => {
    const { w, sara, tom, m, as } = await setup();
    const own = await w.token(m.id, tom);
    // Sara has owed this for months; Tom's own Token is new, so the older periods are his only as her Stand-in.
    await db().from("tokens").update({ created_at: new Date(Date.now() - 150 * 86_400_000).toISOString() }).eq("metric_id", m.id).eq("submitter_id", sara);
    await setAway(as(sara), sara, day(-150), day(40));
    const entry = (await calendarEntries(as(tom))).entries.find((e) => e.kind === "value_due" && e.standingInFor?.id === sara)!;
    const forToken = new URLSearchParams(entry.path.split("?")[1]).get("for");
    expect(Number(forToken)).toBe((await tokenFor(m.id, sara, null)).id);
    // Not asked yet: nothing to open, rather than the wrong form.
    expect(await ownFormCode(as(tom), "cost", forToken)).toBeNull();
    await ask(m.id, tom, sara);
    const slug = entry.metric!.slug;
    expect(await ownFormCode(as(tom), slug, forToken)).toBe((await tokenFor(m.id, tom, sara)).code);
    expect(await ownFormCode(as(tom), slug)).toBe(own);
    expect(await ownFormCode(as(sara), slug, forToken)).toBeNull();
  });

  it("offers a Stand-in of two one record each, and saves each under that person", async () => {
    const { sara, tom, uma, m, as } = await standsInForTwo();
    const offer = (await recordingOffers(as(tom), [m.id]))[m.id];
    const both = [offer, ...offer.also!];
    const fullName = async (p: string) => (await db().from("profiles").select("name").eq("id", p).single()).data!.name as string;
    expect(both.map((o) => o.forWhom!.name)).toEqual([await fullName(sara), await fullName(uma)]);
    const tokenIds = (await tokensOf(m.id, tom)).map((t) => t.id);
    expect(both.map((o) => o.forWhom!.token)).toEqual(tokenIds);
    // A number that is not one of his own Tokens is refused.
    const foreign = (await tokenFor(m.id, sara, null)).id;
    await expect(recordOwnValue(as(tom), m.id, { value: "1", forToken: foreign }, quiet())).rejects.toThrow();
    expect(await recordOwnValue(as(tom), m.id, { value: "5", period: ago(2), forToken: tokenIds[0] }, quiet())).toMatchObject({ ok: true });
    expect(await recordOwnValue(as(tom), m.id, { value: "6", period: ago(3), forToken: tokenIds[1] }, quiet())).toMatchObject({ ok: true });
    expect(await rowsOf(m.id)).toEqual([{ submitter_id: sara, entered_by: tom }, { submitter_id: uma, entered_by: tom }]);
  });

  it("asks again only those nothing could be sent to", async () => {
    const { w, mia, sara, tom, uma, m, as } = await setup();
    await w.token(m.id, uma);
    await setAway(as(sara), sara, day(-1), day(40));
    const real = deliveries.deliverPrompt;
    const failing = vi.spyOn(deliveries, "deliverPrompt").mockImplementation(async (input) => { if (input.submitterId === tom) throw new Error("boom"); return real(input); });
    const log = (await runWorkflows(w.id, day(0), mia, { queue: true })).join("\n");
    failing.mockRestore();
    expect(log).toContain(`could not ask ${tom}`);
    expect((await promptsOf(m.id)).map((p) => p.submitter_id)).toEqual([uma]);
    await runWorkflows(w.id, day(0), mia, { queue: true });
    await runWorkflows(w.id, day(0), mia, { queue: true });
    expect((await promptsOf(m.id)).map((p) => p.submitter_id)).toEqual([uma, tom]);
  });

  it("reminds again only those a reminder could not be sent to", async () => {
    const { w, mia, sara, uma, m } = await setup();
    await w.token(m.id, uma);
    const wf = await saveWorkflow(w.actor(mia, "member"), null, "Remind", { dueWorkingDays: 10, steps: [{ type: "remind", daysBefore: 2 }, { type: "publish", lock: false }] });
    await w.patchMetric(m.id, { workflow_id: wf });
    // Who is asked first of the two follows their ids, which differ from run to run: compared as sorted lists.
    const asked = async () => (await promptsOf(m.id)).map((p) => p.submitter_id).sort();
    await runWorkflows(w.id, thisMonth(), mia, { queue: true });
    expect(await asked()).toEqual([sara, uma].sort());
    const late = shiftPeriod(thisMonth(), "day", 25);
    const real = deliveries.deliverPrompt;
    const failing = vi.spyOn(deliveries, "deliverPrompt").mockImplementation(async (input) => { if (input.submitterId === uma) throw new Error("boom"); return real(input); });
    await runWorkflows(w.id, late, mia, { queue: true });
    failing.mockRestore();
    expect(await asked()).toEqual([sara, uma, sara].sort());
    await runWorkflows(w.id, late, mia, { queue: true });
    await runWorkflows(w.id, late, mia, { queue: true });
    expect(await asked()).toEqual([sara, uma, sara, uma].sort());
  });

  it("shows a Stand-in what they were asked for from before the Away days, while the person is Away", async () => {
    const { sara, tom, m, as } = await setup();
    await db().from("tokens").update({ created_at: new Date(Date.now() - 150 * 86_400_000).toISOString() }).eq("metric_id", m.id).eq("submitter_id", sara);
    const inPlace = async () => (await schedule(as(tom))).overdue.filter((e) => e.standingInFor?.id === sara).map((e) => e.period.start);
    await setAway(as(sara), sara, day(0), day(10));
    // Due before the Away days and never asked of Tom: nothing he could record.
    expect(await inPlace()).not.toContain(ago(3));
    await ask(m.id, tom, sara, 3);
    expect(await inPlace()).toContain(ago(3));
    const slug = (await db().from("metrics").select("slug").eq("id", m.id).single()).data!.slug as string;
    expect(await ownFormCode(as(tom), slug, String((await tokenFor(m.id, sara, null)).id))).toBe((await tokenFor(m.id, tom, sara)).code);
    await setAway(as(sara), sara, day(5), day(10));
    expect(await inPlace()).not.toContain(ago(3));
  });

  it("tells the owner when every send fails, once, and still asks later", async () => {
    const { w, mia, sara, tom, m, as } = await setup();
    const wf = await saveWorkflow(w.actor(mia, "member"), null, "Tell", { dueWorkingDays: 1, steps: [{ type: "escalate", daysAfter: 1, to: "owner" }, { type: "publish", lock: false }] });
    await w.patchMetric(m.id, { workflow_id: wf });
    // From before the 26th the run below counts as of, whatever day it is today.
    await setAway(as(sara), sara, day(-40), day(70));
    const late = shiftPeriod(thisMonth(), "day", 25);
    const escalations = async () => (await db().from("actions").select("id").eq("metric_id", m.id).eq("purpose", "escalation")).data!.length;
    const failing = vi.spyOn(deliveries, "deliverPrompt").mockRejectedValue(new Error("boom"));
    await runWorkflows(w.id, late, mia, { queue: true });
    await runWorkflows(w.id, late, mia, { queue: true });
    failing.mockRestore();
    expect(await escalations()).toBe(1);
    await runWorkflows(w.id, late, mia, { queue: true });
    expect((await promptsOf(m.id)).some((p) => p.submitter_id === tom && p.stands_in_for === sara)).toBe(true);
    expect(await escalations()).toBe(1);
  });
});

describe("merging a Contact who is a Stand-in (ticket #3652)", () => {
  const rows = async (metricId: number) => (await db().from("tokens").select("submitter_id, stands_in_for, stand_in_id").eq("metric_id", metricId).order("id")).data ?? [];

  it("leaves nobody standing in for themself", async () => {
    const { w, sara, tom, m } = await setup();
    const contact = await w.contact({ email: mail("c") });
    await standIn(m.id, sara, contact);
    const other = await w.metric(sara, { name: "Other" });
    await w.token(other.id, contact);
    await w.token(other.id, sara, { stands_in_for: contact });
    // Both stand in for Tom on the Metric: the person's Token stays, once.
    await w.token(m.id, sara, { stands_in_for: tom });
    await w.token(m.id, contact, { stands_in_for: tom });
    await w.token(m.id, contact, { stands_in_for: sara });
    expect((await db().rpc("merge_contact", { ws: w.id, contact, person: sara })).error).toBeNull();
    expect(await rows(m.id)).toEqual([
      { submitter_id: sara, stands_in_for: null, stand_in_id: null },
      { submitter_id: sara, stands_in_for: tom, stand_in_id: null },
    ]);
    expect(await rows(other.id)).toEqual([{ submitter_id: sara, stands_in_for: null, stand_in_id: null }]);
  });
});

describe("a run that could not make every message (ticket #3652)", () => {
  const late = () => shiftPeriod(thisMonth(), "day", 25);
  const states = async (metricId: number) => (await db().from("period_states").select("state, done_steps").eq("metric_id", metricId)).data ?? [];
  const failFor = (person: string) => {
    const real = CONNECTORS.email.renderPrompt!;
    return vi.spyOn(CONNECTORS.email as unknown as { renderPrompt: typeof real }, "renderPrompt").mockImplementation((e) => { if (e.recipient.id === person) throw new Error("boom"); return real(e); });
  };
  const chase = async (w: Awaited<ReturnType<typeof setup>>["w"], mia: string, metricId: number, steps: WorkflowConfig["steps"]) => {
    const wf = await saveWorkflow(w.actor(mia, "member"), null, "Chase", { dueWorkingDays: 1, steps });
    await w.patchMetric(metricId, { workflow_id: wf });
  };

  it.each([["the first ask", [{ type: "publish", lock: false }]], ["a reminder", [{ type: "remind", daysBefore: 0 }, { type: "publish", lock: false }]]] as [string, WorkflowConfig["steps"]][])("asks only those it failed for again: %s", async (_, steps) => {
    const { w, mia, sara, uma, m } = await setup();
    await chase(w, mia, m.id, steps);
    await w.token(m.id, uma);
    const spy = failFor(uma);
    await expect(runWorkflows(w.id, late(), mia, { queue: true })).rejects.toThrow("boom");
    spy.mockRestore();
    await runWorkflows(w.id, late(), mia, { queue: true });
    await runWorkflows(w.id, late(), mia, { queue: true });
    expect(await sentTo(w.id, sara)).toHaveLength(1);
    expect(await sentTo(w.id, uma)).toHaveLength(1);
  });

  it("keeps the period as asked where a later reminder of the same run reached someone", async () => {
    const { w, mia, sara, uma, m } = await setup();
    await chase(w, mia, m.id, [{ type: "remind", daysBefore: 0 }, { type: "publish", lock: false }]);
    await w.token(m.id, uma);
    const real = deliverPrompt;
    const spy = vi.spyOn(deliveries, "deliverPrompt").mockImplementation((input) => (input.reminder && input.submitterId === sara ? real(input) : Promise.reject(new Error("boom"))));
    await runWorkflows(w.id, late(), mia, { queue: true });
    spy.mockRestore();
    expect((await states(m.id))[0]).toMatchObject({ state: "asked" });
    await runWorkflows(w.id, late(), mia, { queue: true });
    expect(await sentTo(w.id, sara)).toHaveLength(1);
    expect(await sentTo(w.id, uma)).toHaveLength(1);
  });
});

describe("Record a value for a Guest who stands in for others (ticket #3652)", () => {
  it("offers one plain button: their value is recorded as their own", async () => {
    const { w, sara, uma, m } = await setup();
    const guest = await w.person("guest", { email: mail("guest") });
    await w.share(m.id, guest).catch(() => {});
    await w.token(m.id, guest, { stands_in_for: sara });
    await w.token(m.id, guest, { stands_in_for: uma });
    await standIn(m.id, sara, guest);
    await w.token(m.id, uma);
    await standIn(m.id, uma, guest);
    const actor = w.actor(guest, "guest");
    const offer = (await recordingOffers(actor, [m.id]))[m.id];
    expect(offer).toBeDefined();
    expect(offer.forWhom).toBeUndefined();
    expect(offer.also).toBeUndefined();
    expect(await recordOwnValue(actor, m.id, { value: "5" }, quiet())).toMatchObject({ ok: true });
    expect(await rowsOf(m.id)).toEqual([{ submitter_id: guest, entered_by: null }]);
  });
});
