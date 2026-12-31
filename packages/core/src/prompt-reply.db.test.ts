// Replies to requests against the real database (spec 0064, ticket #1311; GLOSSARY: Prompt, Combined Prompt, Value
// Note, In-period Aggregation): each row of the later reply table, each rule of the offer, numbered answers for several
// figures, and what becomes of waiting messages when a figure stops being asked. No message leaves: with no email set
// up here, Deliveries stay in the Outbox, and the answers are collected.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { archiveMetric } from "./archived-metrics";
import { db } from "./db";
import { deliverPrompt } from "./deliveries";
import { holdCombined, METRIC_DELETED_SINCE } from "./internal/combined-delivery";
import { deleteMetric, removeSubmitters } from "./metrics";
import { JANUARY, periodStart } from "./periods";
import { repliesAllowed } from "./prompt-reply";
import { askForMissingValues } from "./questions";
import { routeReply, type RepliedDelivery } from "./reply-routing";
import { submitValue, type SubmissionEffects } from "./submissions";
import { undoValue } from "./undo-value";
import { opened, rowsOf, valuesOf, workspace } from "./test/db-fixtures";
import { reencryptionJob } from "./workspace-key-job";
import { periodValueNotes, removeValueNote, writeValueNote } from "./value-notes";
import type { SubmissionRule } from "./types";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const NOW = periodStart(new Date(), "month", JANUARY);
const quiet: SubmissionEffects = { notifyCorrection: async () => {}, afterValue: async () => [] };
const COLUMNS = "id, workspace_id, recipient_id, kind, action_id, prompt_id, combined";

type Answer = { subject: string; text: string; invites: boolean };

/** Replies as the person by email (the text is cleaned as an email's is) and collects what Ziffr answers. */
function replier(deliveryId: number, address: string) {
  return async (text: string, offerTag?: string | null) => {
    const { data: d } = await db().from("deliveries").select(COLUMNS).eq("id", deliveryId).single();
    const answers: Answer[] = [];
    const tags: (string | undefined)[] = [];
    const outcome = await routeReply(d as RepliedDelivery, text, { source: "mail", sender: address, offerTag, answer: async (subject, said, _link, how) => { tags.push(how?.offerTag); answers.push({ subject, text: said, invites: Boolean(how?.invites) }); } }, quiet);
    // What each answer is about stands in front of it; the tests below read the words behind it, and `named` keeps it.
    const named = answers.map((a) => ({ subject: a.subject, about: /^Revenue, \w+ \d{4}(?=\n\n)/.exec(a.text)?.[0] ?? "" }));
    const plain = answers.map((a) => ({ ...a, subject: a.subject.replace(/: Revenue, \w+ \d{4}$/, ""), text: a.text.replace(/^Revenue, \w+ \d{4}\n\n/, "") }));
    return { outcome, tags, named, answers: plain, said: plain.map((a) => a.text).join("\n") };
  };
}

async function setup(rule: SubmissionRule = "overwrite") {
  const w = await workspace(); cleanups.push(w.cleanup);
  const mark = randomUUID().slice(0, 8);
  const address = `ann-${mark}@example.test`;
  const sara = await w.person("owner", { email: `sara-${mark}@example.test` });
  const ann = await w.person("member", { email: address });
  const ben = await w.person("member", { email: `ben-${mark}@example.test` });
  const m = await w.metric(sara, { name: "Revenue", sources: ["web_form", "mail"], submission_rule: rule });
  await w.share(m.id, ann);
  const code = await w.token(m.id, ann);
  await deliverPrompt({ metricId: m.id, submitterId: ann, senderId: sara });
  const [d] = (await rowsOf("deliveries", { workspace_id: w.id, recipient_id: ann })) as { id: number }[];
  const values = async () => (await valuesOf(m.id)).map((v) => v.value);
  const notes = async () => (await periodValueNotes(w.actor(sara), m.id, NOW))?.current.map((n) => n.words) ?? [];
  const history = async () => (await periodValueNotes(w.actor(sara), m.id, NOW))?.history ?? [];
  const offers = async () => rowsOf("reply_offers", { delivery_id: d!.id });
  const form = (value: number) => submitValue({ source: "web_form", sender: code, text: String(value), workspaceId: w.id }, quiet);
  return { w, sara, ann, ben, m, code, address, deliveryId: d!.id, reply: replier(d!.id, address), values, notes, history, offers, form };
}

/** The same, with 45 sent by reply. */
async function sent(rule: SubmissionRule = "overwrite") {
  const s = await setup(rule);
  expect((await s.reply("45")).outcome).toBe("recorded");
  return s;
}

describe("the first reply", () => {
  it("records the number and saves the lines under it as the note, which the intake log never holds", async () => {
    const s = await setup();
    const r = await s.reply("45\r\nThree deals slipped.");
    expect(r.outcome).toBe("recorded");
    expect(r.answers).toEqual([expect.objectContaining({ subject: "Recorded", text: expect.stringContaining("Your note was saved: “Three deals slipped.”") })]);
    expect(await s.values()).toEqual([45]);
    expect(await s.notes()).toEqual(["Three deals slipped."]);
    const log = await opened("intake_log", s.w.id, await rowsOf("intake_log", { workspace_id: s.w.id }));
    expect(JSON.stringify(log)).not.toContain("slipped");
  });

  it("keeps a note said on the value line out of the intake log too", async () => {
    const s = await setup();
    expect((await s.reply("45. Note: three deals slipped")).outcome).toBe("recorded");
    expect(await s.values()).toEqual([45]);
    expect(await s.notes()).toEqual(["three deals slipped"]);
    const log = await opened("intake_log", s.w.id, await rowsOf("intake_log", { workspace_id: s.w.id }));
    expect(JSON.stringify(log)).not.toContain("slipped");
  });

  it("takes words alone as no note, as before, and a number refused saves none", async () => {
    const s = await setup("reject");
    expect(await s.reply("Next week, sorry")).toMatchObject({ outcome: "refused", said: expect.stringContaining("find a number in your reply") });
    expect((await s.reply("45")).outcome).toBe("recorded");
    expect((await s.reply("46\r\nA second try")).outcome).toBe("refused");
    expect(await s.notes()).toEqual([]);
  });

  it("keeps no form link that the reply quotes", async () => {
    const s = await sent();
    const code = "A".repeat(43);
    await s.reply(`See https://ziffr.example.test/submit/all/${code} and /submit/tk-${"b".repeat(24)}`);
    const [note] = await s.notes();
    expect(note).toContain("/submit/…");
    expect(note).not.toContain(code);
    expect(note).not.toContain("tk-bbbb");
  });
});

describe("a later reply", () => {
  it("is a new value when it is a number alone, also after 1: or Correction:, or a Breakdown", async () => {
    const s = await sent();
    for (const [text, value] of [["47", 47], ["1: 48", 48], ["Correction: 49", 49], ["North 20\r\nSouth 30", 50]] as const) {
      expect((await s.reply(text)).outcome).toBe("recorded");
      expect(await s.values()).toEqual([value]);
    }
    expect((await s.reply("51\r\nCounted again.")).outcome).toBe("recorded");
    expect(await s.notes()).toEqual(["Counted again."]);
  });

  it("closes without saving for thanks or a refusal alone, with no answer", async () => {
    const s = await sent();
    for (const text of ["thanks", "no", "-"]) expect(await s.reply(text)).toMatchObject({ outcome: "closed", answers: [] });
    expect(await s.values()).toEqual([45]);
    expect(await s.notes()).toEqual([]);
  });

  it("is the note for any other words and quotes it back; a second one takes its place and says so", async () => {
    const s = await sent();
    const first = await s.reply("The big deal moved to next month.");
    expect(first).toMatchObject({ outcome: "noted", answers: [{ subject: "Your note", text: "Saved as your note: “The big deal moved to next month.”", invites: false }] });
    expect(first.named).toEqual([{ subject: expect.stringMatching(/^Your note: Revenue, \w+ \d{4}$/), about: expect.stringMatching(/^Revenue, /) }]);
    expect(await s.notes()).toEqual(["The big deal moved to next month."]);
    expect((await s.reply("It moved to January.")).said).toBe("Saved as your note, in place of your earlier one: “It moved to January.”");
    expect(await s.notes()).toEqual(["It moved to January."]);
    expect((await s.history()).map((e) => [e.kind, e.words])).toEqual([["written", "The big deal moved to next month."], ["corrected", "It moved to January."]]);
    expect(await s.values()).toEqual([45]);
  });

  it("says so in the chat when the second note takes the first one's place", async () => {
    const s = await sent();
    await s.reply("One");
    const { data: d } = await db().from("deliveries").select(COLUMNS).eq("id", s.deliveryId).single();
    await db().from("deliveries").update({ answer_source: "slack" }).eq("id", s.deliveryId);
    await db().from("metrics").update({ sources: ["web_form", "mail", "slack"] }).eq("id", s.m.id);
    const said: string[] = [];
    await routeReply(d as RepliedDelivery, "Two", { source: "slack", sender: "slack:U1", provenPersonId: s.ann, answer: async (_s, text) => { said.push(text); } }, quiet);
    expect(said).toEqual(["Saved as your note, in place of your earlier one: “Two”."]);
  });

  it("is not saved once the person is no longer asked, nor on an Archived Metric", async () => {
    const s = await sent();
    await db().from("tokens").delete().eq("metric_id", s.m.id);
    expect(await s.reply("Late words")).toMatchObject({ outcome: "refused", said: expect.stringContaining("no longer yours") });
    await s.w.token(s.m.id, s.ann);
    await archiveMetric(s.w.actor(s.sara), s.m.id);
    expect(await s.reply("Later words")).toMatchObject({ outcome: "refused", said: expect.stringContaining("archived") });
    expect(await s.notes()).toEqual([]);
  });

  it("files the note under the person's own earlier value once someone else replaced it, and offers nothing", async () => {
    const s = await sent();
    await s.w.token(s.m.id, s.ben);
    const [o] = await rowsOf("observations", { metric_id: s.m.id });
    await db().from("observations").update({ value: 60, value_sealed: null, submitter_id: s.ben }).eq("id", o!.id);
    const r = await s.reply("It was 47 by my count");
    expect(r.outcome).toBe("noted");
    expect(r.said).toContain("filed under your earlier value");
    expect(r.said).not.toContain("reply yes");
    expect(await s.offers()).toEqual([]);
    expect(await s.notes()).toEqual([]);
    expect(await s.history()).toEqual([expect.objectContaining({ words: "It was 47 by my count", saidOf: 45 })]);
  });
});

describe("the offer", () => {
  it("is made for one other number, and yes records it with the words as its note", async () => {
    const s = await sent();
    const r = await s.reply("Actually 47, one order came in late.");
    expect(r.outcome).toBe("noted");
    expect(r.answers).toEqual([{ subject: "Your note", text: "Saved as your note: “Actually 47, one order came in late.” Your value is still 45. To change it to 47, reply yes.", invites: true }]);
    expect(await s.values()).toEqual([45]);
    const [kept] = await s.offers();
    expect(JSON.stringify(kept)).not.toContain("order");
    const yes = await s.reply("Yes\r\n\r\nBest regards\r\nAnn");
    expect(yes.outcome).toBe("recorded");
    expect(await s.values()).toEqual([47]);
    expect(await s.notes()).toEqual(["Actually 47, one order came in late."]);
    expect(await s.offers()).toEqual([]);
    expect((await s.reply("yes")).said).toContain("no open offer");
    expect(await s.values()).toEqual([47]);
  });

  it.each([
    ["add", "To add 3, reply yes.", [48]],
    ["keep_both", "Your value is still 45. To record 3 as well, reply yes.", [45, 3]],
  ] as const)("follows the In-period Aggregation %s", async (rule, words, after) => {
    const s = await sent(rule);
    expect((await s.reply("3 more came in")).said).toContain(words);
    expect((await s.reply("yes")).outcome).toBe("recorded");
    expect(await s.values()).toEqual([...after]);
    // The words show once, with the value they brought.
    expect(await s.notes()).toEqual(["3 more came in"]);
  });

  it("is not made where a second value is refused, nor for several numbers or the same number", async () => {
    const rejecting = await sent("reject");
    expect((await rejecting.reply("3 more came in")).said).toBe("Saved as your note: “3 more came in”.");
    expect(await rejecting.offers()).toEqual([]);
    const s = await sent();
    expect((await s.reply("3 of the 7 deals slipped")).said).toBe("Saved as your note: “3 of the 7 deals slipped”. To change the value, send the number alone.");
    expect((await s.reply("still 45, checked")).said).toBe("Saved as your note, in place of your earlier one: “still 45, checked”.");
    expect(await s.offers()).toEqual([]);
    expect((await s.reply("yes")).said).toContain("no open offer");
    expect(await s.values()).toEqual([45]);
  });

  it("proposes the Correction in a locked period, changing nothing", async () => {
    const s = await sent();
    await s.w.lock(s.m.id, NOW);
    expect((await s.reply("It should be 47")).said).toContain("To propose 47 as a correction, reply yes.");
    const r = await s.reply("yes");
    expect(r.said).toContain("proposed correction");
    expect(await s.values()).toEqual([45]);
    const messages = await rowsOf("thread_messages", {});
    expect(messages.length).toBeGreaterThan(0);
  });

  it("is closed by any other reply, and ok is no yes", async () => {
    const s = await sent();
    await s.reply("Could be 47");
    expect((await s.reply("ok")).outcome).toBe("noted");
    expect(await s.offers()).toEqual([]);
    expect((await s.reply("yes")).said).toContain("no open offer");
    await s.reply("Could be 47");
    await s.reply("thanks");
    await s.reply("yes");
    expect(await s.values()).toEqual([45]);
  });

  it("is closed by a change of the value or of the rule by any way, and by removing the note", async () => {
    const s = await sent();
    await s.reply("Could be 47");
    expect((await s.form(46)).ok).toBe(true);
    expect((await s.reply("yes")).said).toContain("no open offer");
    expect(await s.values()).toEqual([46]);
    await s.reply("Or rather 48");
    await db().from("metrics").update({ submission_rule: "add" }).eq("id", s.m.id);
    await s.reply("yes");
    expect(await s.values()).toEqual([46]);
    await db().from("metrics").update({ submission_rule: "overwrite" }).eq("id", s.m.id);
    await s.reply("Or even 49");
    const id = (await periodValueNotes(s.w.actor(s.sara), s.m.id, NOW))!.current[0]!.id;
    await removeValueNote(s.w.actor(s.sara), id);
    await s.reply("yes");
    expect(await s.values()).toEqual([46]);
  });

  it("is closed by a Lock set or lifted, so yes never does more than was asked", async () => {
    const s = await sent("add");
    await s.w.lock(s.m.id, NOW);
    expect((await s.reply("It should be 47")).said).toContain("To propose 47 as a correction, reply yes.");
    await db().from("period_states").update({ state: "submitted" }).eq("metric_id", s.m.id).eq("period_start", NOW);
    expect((await s.reply("yes")).said).toContain("no open offer");
    expect(await s.values()).toEqual([45]);
  });

  it("is not taken once the person is no longer asked", async () => {
    const s = await sent();
    await s.reply("Could be 47");
    await db().from("tokens").delete().eq("metric_id", s.m.id);
    await s.reply("yes");
    expect(await s.values()).toEqual([45]);
  });

  it("takes the place of a note written in the app, which the history keeps", async () => {
    const s = await sent();
    await writeValueNote(s.w.actor(s.ann, "member"), { metricId: s.m.id, period: NOW, words: "From the app" });
    expect((await s.reply("From the email")).said).toBe("Saved as your note, in place of your earlier one: “From the email”.");
    expect(await s.notes()).toEqual(["From the email"]);
  });
});

describe("a request of someone who now only stands in", () => {
  it("records nothing as the colleague's, and saves no note", async () => {
    const s = await setup();
    // Ben submits too and is asked for his own value; then he is no Submitter any more and stands in for Ann, which
    // gives him a Token for her value (a person holds one Token for a Metric).
    await s.w.token(s.m.id, s.ben);
    await deliverPrompt({ metricId: s.m.id, submitterId: s.ben, senderId: s.sara });
    const [own] = (await rowsOf("deliveries", { workspace_id: s.w.id, recipient_id: s.ben })) as { id: number }[];
    await removeSubmitters(s.w.actor(s.sara), s.m.id, [s.ben]);
    await db().from("tokens").update({ stand_in_id: s.ben }).eq("metric_id", s.m.id).eq("submitter_id", s.ann);
    const today = new Date().toISOString().slice(0, 10);
    await db().from("away").insert({ user_id: s.ann, starts: today, ends: today, set_by: s.ann });
    await deliverPrompt({ metricId: s.m.id, submitterId: s.ben, standingInFor: s.ann, senderId: s.sara });
    expect(await rowsOf("tokens", { metric_id: s.m.id, submitter_id: s.ben, stands_in_for: s.ann })).toHaveLength(1);
    const [ben] = await rowsOf("profiles", { id: s.ben });
    const reply = replier(own!.id, String(ben!.email));
    expect(await reply("45")).toMatchObject({ outcome: "refused", said: expect.stringContaining("no longer yours") });
    expect(await s.values()).toEqual([]);
    expect(await s.notes()).toEqual([]);
  });
});

describe("a Stand-in's reply", () => {
  /** Ben stands in for Ann, who is Away, and is asked for her value. */
  async function standingIn() {
    const s = await setup();
    await db().from("tokens").update({ stand_in_id: s.ben }).eq("metric_id", s.m.id).eq("submitter_id", s.ann);
    const today = new Date().toISOString().slice(0, 10);
    await db().from("away").insert({ user_id: s.ann, starts: today, ends: today, set_by: s.ann });
    await deliverPrompt({ metricId: s.m.id, submitterId: s.ben, standingInFor: s.ann, senderId: s.sara });
    const [d] = (await rowsOf("deliveries", { workspace_id: s.w.id, recipient_id: s.ben })) as { id: number }[];
    const [ben] = await rowsOf("profiles", { id: s.ben });
    return { ...s, asBen: replier(d!.id, String(ben!.email)) };
  }

  it("is the note of the value they entered, with nothing offered that would be refused", async () => {
    const s = await standingIn();
    expect((await s.asBen("45")).outcome).toBe("recorded");
    const r = await s.asBen("Her count was 47 last week");
    expect(r).toMatchObject({ outcome: "noted", said: "Saved as your note: “Her count was 47 last week”." });
    expect(await s.values()).toEqual([45]);
    expect(await s.notes()).toEqual(["Her count was 47 last week"]);
  });

  it("is read as a first answer while no value of theirs is in, also once the person answered themself", async () => {
    const s = await standingIn();
    expect((await s.form(45)).ok).toBe(true);
    expect((await s.asBen("Nothing from me")).outcome).toBe("refused");
    expect(await s.notes()).toEqual([]);
    expect(await s.values()).toEqual([45]);
  });
});

/** Ann is asked for three Metrics in one message. */
async function several() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const mark = randomUUID().slice(0, 8);
  const address = `ann-${mark}@example.test`;
  const sara = await w.person("owner", { email: `sara-${mark}@example.test` });
  const ann = await w.person("member", { email: address });
  const made = async (name: string, sources = ["web_form", "mail"]) => {
    const m = await w.metric(sara, { name, sources });
    await w.share(m.id, ann); await w.token(m.id, ann);
    return m;
  };
  const metrics = [await made("Revenue"), await made("Costs"), await made("Visits", ["web_form"])];
  const more = await made("Leads");
  await askForMissingValues(w.actor(sara));
  const [d] = (await rowsOf("deliveries", { workspace_id: w.id, recipient_id: ann })) as { id: number }[];
  const at = async (metricId: number) => Number((await rowsOf("delivery_prompts", { delivery_id: d!.id, metric_id: metricId }))[0]!.position);
  const positions = { revenue: await at(metrics[0]!.id), costs: await at(metrics[1]!.id), visits: await at(metrics[2]!.id), leads: await at(more.id) };
  const values = async (i: number) => (await valuesOf(metrics[i]!.id)).map((v) => v.value);
  const row = async () => (await opened("deliveries", w.id, await rowsOf("deliveries", { id: d!.id })))[0]!;
  return { w, sara, ann, metrics, leads: more, deliveryId: d!.id, positions, reply: replier(d!.id, address), values, row };
}

describe("a reply to a message with several figures", () => {
  it("records each numbered line with its note and lists what is still open", async () => {
    const s = await several();
    const p = s.positions;
    const r = await s.reply(`${p.revenue}: 45\r\nTwo deals moved.\r\n${p.costs}: 7\r\n${p.visits}: 3`);
    expect(r.outcome).toBe("recorded");
    expect(r.said).toContain("Your note was saved: “Two deals moved.”");
    expect(r.said).toContain(`${p.visits}. Not recorded: Visits takes values only on the form.`);
    expect(r.said).toContain(`Still open: ${p.leads}. Leads`);
    expect([await s.values(0), await s.values(1), await s.values(2)]).toEqual([[45], [7], []]);
    expect((await s.row()).status).toBe("sent");
  });

  it("takes numbers alone in order only when there is one for each figure the message numbered", async () => {
    const s = await several();
    // Four figures are numbered, the form-only one included: three numbers, and one, are asked back.
    for (const text of ["45\r\n7\r\n9", "45"]) expect(await s.reply(text)).toMatchObject({ outcome: "refused", said: expect.stringContaining("which figure is each number for") });
    expect([await s.values(0), await s.values(1)]).toEqual([[], []]);
    const r = await s.reply("1\r\n2\r\n3\r\n4");
    expect(r.outcome).toBe("recorded");
    expect(r.said).toContain("takes values only on the form");
    const p = s.positions;
    expect([await s.values(0), await s.values(1), await s.values(2), (await valuesOf(s.leads.id)).map((v) => v.value)]).toEqual([[p.revenue], [p.costs], [], [p.leads]]);
  });

  it("never gives a number meant for an answered figure to the next one", async () => {
    const s = await several();
    const p = s.positions;
    await s.reply(`${p.revenue}: 45\r\n${p.costs}: 7`);
    // One figure is still open for replies: a lone number is not taken for it.
    expect((await s.reply("60")).said).toContain("which figure is each number for");
    const lines = Array.from({ length: 4 }, (_, i) => String(100 + i + 1));
    const r = await s.reply(lines.join("\r\n"));
    expect(r.said).toContain("your value is in already");
    expect([await s.values(0), await s.values(1)]).toEqual([[45], [7]]);
    expect((await valuesOf(s.leads.id)).map((v) => v.value)).toEqual([100 + p.leads]);
  });

  it("counts a figure whose Metric was deleted since, also the last one", async () => {
    const s = await several();
    await db().from("deliveries").update({ mail_state: "sent" }).eq("id", s.deliveryId);
    const last = Object.entries(s.positions).sort((a, b) => b[1] - a[1])[0]![0];
    const gone = { revenue: s.metrics[0]!, costs: s.metrics[1]!, visits: s.metrics[2]!, leads: s.leads }[last as keyof typeof s.positions];
    const name = { revenue: "Revenue", costs: "Costs", visits: "Visits", leads: "Leads" }[last as keyof typeof s.positions];
    await deleteMetric(s.w.actor(s.sara), gone.id, name);
    expect((await s.reply("1\r\n2\r\n3")).said).toContain("which figure is each number for");
    expect(await rowsOf("observations", { workspace_id: s.w.id })).toEqual([]);
  });

  it("asks which figure words are about, and takes them with a number in front", async () => {
    const s = await several();
    const p = s.positions;
    await s.reply(`${p.revenue}: 45\r\n${p.costs}: 7`);
    const r = await s.reply("A slow month.");
    expect(r.said).toContain("which number are your words about?");
    expect(r.answers[0]!.invites).toBe(true);
    expect(await rowsOf("value_notes", { workspace_id: s.w.id })).toEqual([]);
    expect((await s.reply(`${p.costs}: A slow month.`)).outcome).toBe("noted");
    expect(await rowsOf("value_notes", { metric_id: s.metrics[1]!.id })).toHaveLength(1);
    // An offer in such a message takes the number for that figure alone.
    expect((await s.reply(`${p.costs}: it was 8`)).said).toContain("To change it to 8, reply yes.");
    expect((await s.reply("yes")).outcome).toBe("recorded");
    expect([await s.values(0), await s.values(1)]).toEqual([[45], [8]]);
  });

  it("names nothing of a figure no longer asked of the person", async () => {
    const s = await several();
    const p = s.positions;
    await db().from("tokens").delete().eq("metric_id", s.metrics[0]!.id);
    const r = await s.reply(`${p.revenue}: 45`);
    expect(r.said).toContain("no longer asked of you");
    expect(r.said).not.toContain("Revenue");
    expect(await s.values(0)).toEqual([]);
  });

  it("takes an undone addition for no answer: the number left is another person's", async () => {
    const s = await several();
    const metric = s.metrics[0]!;
    await db().from("metrics").update({ submission_rule: "add" }).eq("id", metric.id);
    const ben = await s.w.person("member");
    await submitValue({ source: "web_form", sender: await s.w.token(metric.id, ben), text: "9", workspaceId: s.w.id }, quiet);
    const hers = String((await rowsOf("tokens", { metric_id: metric.id, submitter_id: s.ann }))[0]!.code);
    await submitValue({ source: "web_form", sender: hers, text: "4", workspaceId: s.w.id }, quiet);
    await undoValue(s.w.actor(s.ann, "member"), { metric: metric.slug, period: NOW });
    expect(await s.values(0)).toEqual([9]);
    const r = await s.reply(`${s.positions.revenue}: A slow month.`);
    expect(r.outcome).not.toBe("noted");
    expect(JSON.stringify(r)).not.toMatch(/\b9\b/);
    expect(await rowsOf("value_notes", { metric_id: metric.id })).toEqual([]);
  });

  it("takes a Prompt another person's number closed for no answer: that number is not the sender's", async () => {
    const s = await several();
    const metricId = s.metrics[0]!.id;
    // Only a Metric that adds up shows one person the value others made.
    await db().from("metrics").update({ submission_rule: "add" }).eq("id", metricId);
    const ben = await s.w.person("member");
    await submitValue({ source: "web_form", sender: await s.w.token(metricId, ben), text: "9", workspaceId: s.w.id }, quiet);
    // Words alone are filed as a note under a number that is in: nothing is in for this person.
    const r = await s.reply(`${s.positions.revenue}: A slow month.`);
    expect(r.outcome).not.toBe("noted");
    expect(JSON.stringify(r)).not.toMatch(/\b9\b/);
    expect(await rowsOf("value_notes", { metric_id: metricId })).toEqual([]);
  });

  it("takes 2 more replies for each figure, at most 60", async () => {
    const s = await several();
    expect(await repliesAllowed(s.deliveryId, 20)).toBe(28);
    expect(await repliesAllowed(-1, 20)).toBe(20);
  });
});

describe("figures that stop being asked", () => {
  it("leave an unsent message when a Submitter is removed, and it is not sent once nothing is left", async () => {
    const s = await several();
    await removeSubmitters(s.w.actor(s.sara), s.metrics[0]!.id, [s.ann]);
    expect((await s.row()).body).not.toContain("Revenue");
    expect((await s.row()).body).toContain("Costs");
    for (const m of [s.metrics[1]!, s.metrics[2]!, s.leads]) await removeSubmitters(s.w.actor(s.sara), m.id, [s.ann]);
    expect((await s.row()).mail_state).toBe("failed");
  });

  it("leave an unsent message when a Metric is archived", async () => {
    const s = await several();
    await archiveMetric(s.w.actor(s.sara), s.metrics[1]!.id);
    expect((await s.row()).body).not.toContain("Costs");
    for (const m of [s.metrics[0]!, s.metrics[2]!, s.leads]) await archiveMetric(s.w.actor(s.sara), m.id);
    expect(await s.row()).toMatchObject({ mail_state: "failed", last_error: expect.stringContaining("archived") });
  });

  it("change nothing about the words of a message already sent; a deleted Metric only marks it", async () => {
    const s = await several();
    await db().from("deliveries").update({ mail_state: "sent" }).eq("id", s.deliveryId);
    const before = (await s.row()).body;
    const promptIds = (await rowsOf("delivery_prompts", { delivery_id: s.deliveryId })).map((r) => Number(r.prompt_id));
    await holdCombined(s.w.id, promptIds, ["queued", "outbox"], "Not sent.");
    await deleteMetric(s.w.actor(s.sara), s.metrics[0]!.id, "Revenue");
    expect(await s.row()).toMatchObject({ body: before, mail_state: "sent", last_error: METRIC_DELETED_SINCE });
    // The number it had stays where it was sent: the others answer to theirs.
    expect((await s.reply(`${s.positions.costs}: 7`)).outcome).toBe("recorded");
    expect(await s.values(1)).toEqual([7]);
  });
});

describe("a number the first reply does not clearly give", () => {
  it("is not recorded but asked back, and yes records it", async () => {
    const s = await setup();
    const r = await s.reply("Room 42 is booked for the review");
    expect(r).toMatchObject({ outcome: "refused", said: "Nothing was recorded. Did you mean 42? Reply yes, or send the number alone." });
    expect(await s.values()).toEqual([]);
    const [kept] = (await s.offers()) as { note_id: number | null; value_mark: string }[];
    expect(kept!.note_id).toBeNull();
    expect((await s.reply("yes")).outcome).toBe("recorded");
    expect(await s.values()).toEqual([42]);
    expect(await s.offers()).toEqual([]);
  });

  it("has its offer deleted by the re-encryption job when its number is not under the current key", async () => {
    const s = await setup();
    await s.reply("Room 42 is booked for the review");
    // As an offer made before the Workspace had its current key.
    await db().from("reply_offers").update({ value_mark: "42" }).eq("delivery_id", s.deliveryId);
    const saved = process.env.ZIFFR_SECRETS_KEY;
    process.env.ZIFFR_SECRETS_KEY ??= Buffer.alloc(32, 71).toString("base64");
    try { await reencryptionJob({ only: [s.w.id] }); } finally { if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; }
    expect(await s.offers()).toEqual([]);
  });

  it("is dropped by any other reply", async () => {
    const s = await setup();
    await s.reply("Ask me again in 2 weeks");
    await s.reply("No, sorry");
    expect(await s.offers()).toEqual([]);
    expect((await s.reply("yes")).said).toContain("no open offer");
    expect(await s.values()).toEqual([]);
  });
});

describe("an offered duration", () => {
  it("is taken by yes for a Metric counted in that unit", async () => {
    const s = await sent();
    await db().from("metrics").update({ unit: "days" }).eq("id", s.m.id);
    expect((await s.reply("Closed after 14 days")).said).toContain("reply yes");
    expect((await s.reply("yes")).outcome).toBe("recorded");
    expect(await s.values()).toEqual([14]);
  });
});

describe("replies that are not a firm number", () => {
  it("names the Metric and Period in the answer's subject and words", async () => {
    const s = await setup();
    const r = await s.reply("45");
    expect(r.named).toEqual([{ about: expect.stringMatching(/^Revenue, \w+ \d{4}$/), subject: expect.stringMatching(/^Recorded: Revenue, \w+ \d{4}$/) }]);
  });

  it("asks before a correction in words replaces the value, saving no note", async () => {
    const s = await setup();
    await s.reply("45");
    const asked = await s.reply("Oh sorry, correction: it's 47, not 45.");
    expect(asked.said).toBe("Nothing was changed yet. Your value is still 45. To change it to 47, reply yes.");
    expect(await s.values()).toEqual([45]);
    expect(await s.notes()).toEqual([]);
    await s.reply("Yes, that's right.");
    expect(await s.values()).toEqual([47]);
  });

  it("takes a mailed yes only for the offer of the mail it answers", async () => {
    const s = await setup();
    await s.reply("45");
    const older = (await s.reply("correction: it's 47, not 45.")).tags[0];
    const newer = (await s.reply("correction: it's 48, not 45.")).tags[0];
    expect(older).toMatch(/^[0-9a-f]{10}$/);
    expect(newer).not.toBe(older);
    expect((await s.reply("yes", older)).said).toBe("Nothing was changed: that offer is out of date. To give a value, send the number alone.");
    expect(await s.values()).toEqual([45]);
    expect(await s.offers()).toHaveLength(1);
    expect((await s.reply("yes", null)).outcome).toBe("refused");
    await s.reply("yes", newer);
    expect(await s.values()).toEqual([48]);
  });

  it("shows the very number a yes records, however many decimals the Metric writes", async () => {
    const s = await setup();
    await db().from("metrics").update({ decimals: 0 }).eq("id", s.m.id);
    expect((await s.reply("circa 50.5, I'll only know Friday")).said).toContain("Did you mean 50.5?");
    await s.reply("yes");
    expect(await s.values()).toEqual([50.5]);
  });

  it("names the one figure of a Combined Prompt that an offer is about", async () => {
    const s = await several();
    const n = s.positions.costs;
    await s.reply(`${s.positions.revenue}: 45\r\n${n}: 7`);
    const r = await s.reply(`${n}: correction: it's 8, not 7.`);
    expect(r.answers[0]!.subject).toMatch(/: Costs, \w+ \d{4}$/);
    expect(r.said).toContain(`${n}. Costs`);
    expect(r.said).not.toContain("Revenue");
  });

  it("answers a question without saving it or replacing the note", async () => {
    const s = await setup();
    await s.reply("45\nTwo deals moved.");
    const r = await s.reply("What was it last month?");
    expect(r.said).toContain("I can’t answer questions here");
    expect(await s.notes()).toEqual(["Two deals moved."]);
  });

  it("records a hedged number only after a yes", async () => {
    const s = await setup();
    expect((await s.reply("circa 50, I'll only know Friday")).said).toBe("Nothing was recorded. Did you mean 50? Reply yes, or send the number alone.");
    expect(await s.values()).toEqual([]);
    await s.reply("yes");
    expect(await s.values()).toEqual([50]);
  });
});

describe("a reply after the Token is revoked", () => {
  it("is told nothing of the Metric, in subject or body", async () => {
    const s = await setup();
    await db().from("tokens").delete().eq("metric_id", s.m.id);
    for (const text of ["45", "What was it last month?", "it's 47, not 45"]) {
      const r = await s.reply(text);
      expect(r.answers.length).toBeGreaterThan(0);
      expect(JSON.stringify([r.answers, r.named])).not.toContain("Revenue");
    }
    expect((await s.reply("What was it last month?")).answers).toEqual([{ subject: "Your question", text: "Nothing was saved or changed. This request is no longer yours.", invites: false }]);
    expect(await s.values()).toEqual([]);
  });
});

describe("a reply after one of two Tokens is revoked", () => {
  it("records nothing and names neither Metric", async () => {
    const s = await setup();
    const other = await s.w.metric(s.sara, { name: "Headcount", sources: ["web_form", "mail"] });
    await s.w.token(other.id, s.ann);
    await db().from("tokens").delete().eq("metric_id", s.m.id);
    for (const text of ["45", "about 45", "45 and 46", "What was it?"]) {
      const r = await s.reply(text);
      expect(r.answers.length).toBeGreaterThan(0);
      expect(JSON.stringify([r.answers, r.named])).not.toMatch(/Revenue|Headcount/);
    }
    expect(await s.values()).toEqual([]);
    expect((await valuesOf(other.id)).length).toBe(0);
  });
});
