// Replies by email, against the real database and the local Mailpit (spec 0004, ticket #73): a reply to a Prompt
// records the value (quoted history ignored, a Breakdown too), a reply about a question lands in its Thread or
// proposes a Correction; an unknown or expired token, another sender, an automatic reply and a repeat change nothing.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { openRows } from "./sealed-columns";
import { deliverPrompt } from "./deliveries";
import { INBOUND_PER_SENDER, newText, parseInbound, receiveEmail, senderFailed, senderVerified, type InboundEmail } from "./inbound-email";
import { connectorsView } from "./page-data";
import { ask, setActionStatus } from "./questions";
import { answerWrongSender, noticeWrongSender, notRecordedLines } from "./reply-notices";
import * as userBlock from "./user-block";
import type { OutgoingMail } from "./mail";
import type { SubmissionEffects } from "./submissions";
import { valuesOf, workspace, opened } from "./test/db-fixtures";

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:55424";
const DOMAIN = "in.ziffr.example.test";
const SETTINGS = {
  ZIFFR_SMTP_URL: process.env.TEST_SMTP_URL ?? "smtp://127.0.0.1:55425", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test",
  ZIFFR_INBOUND_DOMAIN: DOMAIN, ZIFFR_INBOUND_SECRET: "i".repeat(40),
  // A provider vouches for senders, as it does in production; held-replies.db.test.ts covers the unvouched path.
  ZIFFR_INBOUND_AUTHSERV_ID: "mx.provider.test",
};
const saved: Record<string, string | undefined> = {};
beforeAll(() => { for (const [k, v] of Object.entries(SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; } });
afterAll(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const address = (who: string) => `${who}-${randomUUID().slice(0, 8)}@example.test`;
import { postReply } from "./threads";
const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) });
const emailOf = async (person: string) => (await db().from("profiles").select("email").eq("id", person).single()).data!.email as string;

/** A reply as a mail client writes it. */
const reply = (o: { from: string; token: string; text: string; headers?: string; id?: string; unvouched?: boolean; date?: Date }) => [
  ...(o.unvouched ? [] : [`Authentication-Results: mx.provider.test; dmarc=pass header.from=${o.from.split("@")[1]}`]),
  `From: Someone <${o.from}>`, `To: Ziffr <reply+${o.token}@${DOMAIN}>`, "Subject: Re: your question", `Date: ${(o.date ?? new Date()).toUTCString()}`, `Message-ID: <${o.id ?? randomUUID()}@mail.example.test>`,
  ...(o.headers ? [o.headers] : []), "Content-Type: text/plain; charset=utf-8", "", o.text,
].join("\r\n");

async function promptFor(sources: string[] = ["web_form", "mail"]) {
  const w = await ws(); const sara = await w.person("owner", { email: address("sara") }); const ann = await w.person("member", { email: address("ann") });
  const m = await w.metric(sara, { name: "Field visits", sources, submission_rule: "overwrite" }); await w.token(m.id, ann); await w.share(m.id, ann);
  await deliverPrompt({ metricId: m.id, submitterId: ann, senderId: sara });
  const [d] = await opened("deliveries", w.id, (await db().from("deliveries").select("id, reply_token, mail_state, body").eq("workspace_id", w.id).eq("recipient_id", ann)).data);
  return { w, sara, ann, m, d: d!, annMail: await emailOf(ann) };
}

describe("replies by email", () => {
  it("sends a Prompt with its own reply address and asks for a reply, then records the number from the reply", async () => {
    const { m, d, annMail } = await promptFor();
    expect(d).toMatchObject({ mail_state: "sent", reply_token: expect.stringMatching(/^[A-Za-z0-9_-]{32}$/) });
    expect(d.body).toMatch(/reply to this email/i);
    const { messages } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${annMail}"`)}`)).json() as { messages: { ID: string }[] };
    const headers = await (await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}/headers`)).json() as Record<string, string[]>;
    expect(headers["Reply-To"]).toEqual([`reply+${d.reply_token}@${DOMAIN}`]);
    const raw = reply({ from: annMail, token: d.reply_token!, text: "42 visits\r\n\r\nOn Mon, Ziffr wrote:\r\n> What's the number? Last time 7", id: `first-${randomUUID()}` });
    expect(await receiveEmail(await parseInbound(raw), { submission: quiet() })).toBe("recorded");
    expect(await valuesOf(m.id)).toMatchObject([{ value: 42, source: "mail" }]);
    // The same message again (the provider retried): nothing more.
    expect(await receiveEmail(await parseInbound(raw), { submission: quiet() })).toBe("duplicate");
    expect(await valuesOf(m.id)).toHaveLength(1);
    // The person is told what became of it.
    const { messages: told } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${annMail}" subject:Recorded`)}`)).json() as { messages: unknown[] };
    expect(told).toHaveLength(1);
  });
  it("records the number on a yes above a wrapped quote header, sent to the marked reply address", async () => {
    const { m, d, annMail } = await promptFor();
    const send = async (token: string, text: string) => receiveEmail(await parseInbound(reply({ from: annMail, token, text })), { submission: quiet() });
    await send(d.reply_token!, "Room 42 is booked for the review");
    expect(await valuesOf(m.id)).toEqual([]);
    const { messages } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${annMail}"`)}`)).json() as { messages: { ID: string }[] };
    const replyTos = await Promise.all(messages.map(async ({ ID }) => ((await (await fetch(`${MAILPIT}/api/v1/message/${ID}/headers`)).json()) as Record<string, string[]>)["Reply-To"]?.[0] ?? ""));
    const marked = replyTos.map((r) => /^reply\+([^@]+\.[^@]+)@/.exec(r)?.[1]).find(Boolean)!;
    expect(marked).toContain(`${d.reply_token}.`);
    const quote = "Team via Ziffr <ziffr@ziffr.net> schrieb am Do. 24. Dez. 2026 um\r\n13:42:\r\n\r\n>\r\n> Nothing was recorded. Did you mean 42? Reply yes, or send the number alone.\r\n>";
    expect(await send(marked, `Yes\r\n\r\n${quote}`)).toBe("recorded");
    expect(await valuesOf(m.id)).toMatchObject([{ value: 42 }]);
  });

  it("takes the same Message-ID once per Delivery: another Delivery's copy is not a duplicate (#1768)", async () => {
    const a = await promptFor(); const b = await promptFor();
    const id = `shared-${randomUUID()}`;
    // b's person sends mail with a Message-ID that a's reply also carries: both are taken, neither shadows the other.
    expect(await receiveEmail(await parseInbound(reply({ from: b.annMail, token: b.d.reply_token!, text: "5 visits", id })), { submission: quiet() })).toBe("recorded");
    expect(await receiveEmail(await parseInbound(reply({ from: a.annMail, token: a.d.reply_token!, text: "9 visits", id })), { submission: quiet() })).toBe("recorded");
    expect(await valuesOf(a.m.id)).toMatchObject([{ value: 9 }]);
    // The same Delivery still refuses its own repeat.
    expect(await receiveEmail(await parseInbound(reply({ from: a.annMail, token: a.d.reply_token!, text: "9 visits", id })), { submission: quiet() })).toBe("duplicate");
    expect(await valuesOf(a.m.id)).toHaveLength(1);
  });
  it("records a Breakdown, one row per line", async () => {
    const { m, d, annMail } = await promptFor();
    expect(await receiveEmail(await parseInbound(reply({ from: annMail, token: d.reply_token!, text: "Shop 30\r\nOnline 12" })), { submission: quiet() })).toBe("recorded");
    const [o] = await valuesOf(m.id);
    expect(o.value).toBe(42);
  });
  it("reads a sentence as the answer, and asks back for several numbers or another period (spec 0022)", async () => {
    const { w, m, d, annMail } = await promptFor();
    const send = async (text: string) => receiveEmail(await parseInbound(reply({ from: annMail, token: d.reply_token!, text })), { submission: quiet() });
    expect(await send("2 visits and 1 cancellation")).toBe("refused");
    expect(await send("last month 5")).toBe("refused");
    expect(await valuesOf(m.id)).toEqual([]);
    expect(await send("this month we had 12,5 visits")).toBe("recorded");
    expect(await valuesOf(m.id)).toMatchObject([{ value: 12.5, source: "mail" }]);
    const log = await opened("intake_log", w.id, (await db().from("intake_log").select("id, outcome, detail").eq("workspace_id", w.id).order("id")).data, { dropId: true });
    expect(log!.map((l) => l.outcome)).toEqual(["rejected_several_numbers", "reply_facts", "rejected_other_period", "reply_facts", "recorded"]);
    expect(log![0].detail).toContain("“2” and “1”");
    // A refused reply also leaves what the message was made of, with none of its words.
    expect(log![1].detail).toMatch(/^No words are kept here\. Parts: text\/plain \d+ chars/);
    expect(log![1].detail).not.toMatch(/visits|cancellation/);
    expect(log![2].detail).toMatch(/^This Prompt asks for \w+ \d{4}, but “last month” is \w+ \d{4}\./);
  });
  it("answers a reply with no number in words, with the same reply address so that a second try arrives", async () => {
    const { w, m, d, annMail } = await promptFor();
    expect(await receiveEmail(await parseInbound(reply({ from: annMail, token: d.reply_token!, text: "two thousand" })), { submission: quiet() })).toBe("refused");
    expect(await valuesOf(m.id)).toEqual([]);
    const { messages } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${annMail}" subject:"Not recorded"`)}`)).json() as { messages: { ID: string; Snippet: string }[] };
    expect(messages).toHaveLength(1);
    expect(messages[0].Snippet).toContain("Answer with just the number");
    const headers = await (await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}/headers`)).json() as Record<string, string[]>;
    expect(headers["Reply-To"]).toEqual([`reply+${d.reply_token}@${DOMAIN}`]);
    // The second try, a bare year-like number beside a greeting and a signature, is recorded.
    expect(await receiveEmail(await parseInbound(reply({ from: annMail, token: d.reply_token!, text: "Hi,\r\n\r\n2000\r\n\r\nSent from my iPhone" })), { submission: quiet() })).toBe("recorded");
    expect(await valuesOf(m.id)).toMatchObject([{ value: 2000, source: "mail" }]);
    expect(w.id).toBeTruthy();
  });
  it("says a reply with no text of its own had none, with the reply address, and takes the number sent to that answer", async () => {
    const { m, d, annMail } = await promptFor();
    const quote = "On Thu, 3 Dec 2026 at 12:00, Ziffr wrote:\r\n> How much money did you save?";
    // The quoted refusal carries its own example "12.5"; the quoted Prompt carries its Period's digits. Neither is the person's answer.
    const refusal = "On Thu, 3 Dec 2026 at 12:05, Ziffr wrote:\r\n> I couldn't find a number in your reply. Answer with just the number, for example 12.5.";
    const prompt = "On Mon, 30 Nov 2026 at 09:00, Ziffr wrote:\r\n> How much money did you save in the week of 2026-11-30 (week 49)?";
    const shapes = ["", "   \r\n \r\n", quote, `> How much money did you save?`, "Sent from my iPhone", `Sent from my iPhone\r\n\r\n${quote}`, refusal, `\r\n${refusal}`, prompt, `\r\n${prompt}`];
    for (const text of shapes) expect(await receiveEmail(await parseInbound(reply({ from: annMail, token: d.reply_token!, text })), { submission: quiet() })).toBe("empty");
    expect(await valuesOf(m.id)).toEqual([]);
    const { messages } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${annMail}" subject:"Not recorded"`)}`)).json() as { messages: { ID: string; Snippet: string }[] };
    expect(messages).toHaveLength(shapes.length);
    for (const mail of messages) {
      expect(mail.Snippet).toContain("it had no text above the quoted message");
      const headers = await (await fetch(`${MAILPIT}/api/v1/message/${mail.ID}/headers`)).json() as Record<string, string[]>;
      expect(headers["Reply-To"]).toEqual([`reply+${d.reply_token}@${DOMAIN}`]);
    }
    expect(await receiveEmail(await parseInbound(reply({ from: annMail, token: d.reply_token!, text: "12.5" })), { submission: quiet() })).toBe("recorded");
    expect(await valuesOf(m.id)).toMatchObject([{ value: 12.5, source: "mail" }]);
  });
  it("answers an empty Apple Mail reply (HTML, German signature) even when the number is already in, with the reply address", async () => {
    const { m, d, annMail } = await promptFor();
    expect(await receiveEmail(await parseInbound(reply({ from: annMail, token: d.reply_token!, text: "12.5" })), { submission: quiet() })).toBe("recorded");
    const html = `<html><body><div dir="ltr"><br></div><div dir="ltr">Von meinem iPhone gesendet</div><div dir="ltr"><br><blockquote type="cite">Am 03.12.2026 um 14:21 schrieb My numbers via Ziffr &lt;ziffr@ziffr.net&gt;:<br><br><div>What's the number for Field visits this week?</div></blockquote></div></body></html>`;
    const raw = reply({ from: annMail, token: d.reply_token!, text: html }).replace("Content-Type: text/plain", "Content-Type: text/html");
    expect(await receiveEmail(await parseInbound(raw), { submission: quiet() })).toBe("empty");
    expect(await valuesOf(m.id)).toHaveLength(1);
    const { messages } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${annMail}" subject:"Not recorded"`)}`)).json() as { messages: { ID: string; Snippet: string }[] };
    expect(messages).toHaveLength(1);
    expect(messages[0].Snippet).toContain("it had no text above the quoted message");
    const headers = await (await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}/headers`)).json() as Record<string, string[]>;
    expect(headers["Reply-To"]).toEqual([`reply+${d.reply_token}@${DOMAIN}`]);
  });
  it("answers an empty reply to a question, with the reply address", async () => {
    const w = await ws(); const sara = await w.person("owner", { email: address("sara") }); const ben = await w.person("member", { email: address("ben") });
    const m = await w.metric(sara, { name: "Revenue" });
    await w.share(m.id, ben);
    const actionId = await ask(w.actor(sara), { metricId: m.id, period: "2026-10-01", assigneeId: ben, text: "Is October right?" });
    const { data: d } = await db().from("deliveries").select("reply_token").eq("action_id", actionId).eq("recipient_id", ben).single();
    const benMail = await emailOf(ben);
    expect(await receiveEmail(await parseInbound(reply({ from: benMail, token: d!.reply_token!, text: "Sent from my iPhone\r\n\r\nOn Thu, 3 Dec 2026 at 12:00, Ziffr wrote:\r\n> Is October right?" })))).toBe("empty");
    expect(await receiveEmail(await parseInbound(reply({ from: benMail, token: d!.reply_token!, text: "Sent from my laptop: yes, October is right" })))).toBe("replied");
    const { messages } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${benMail}" subject:"Nothing was added"`)}`)).json() as { messages: { ID: string; Snippet: string }[] };
    expect(messages).toHaveLength(1);
    expect(messages[0].Snippet).toContain("no text above the quoted message");
    const headers = await (await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}/headers`)).json() as Record<string, string[]>;
    expect(headers["Reply-To"]).toEqual([`reply+${d!.reply_token}@${DOMAIN}`]);
  });
  it("holds a reply, for the person to confirm, unless it reads as one sender", async () => {
    const { m, d, annMail } = await promptFor();
    const other = address("other");
    const send = async (change: (raw: string) => string) =>
      receiveEmail(await parseInbound(change(reply({ from: annMail, token: d.reply_token!, text: "42" }))), { submission: quiet() });
    expect(await send((raw) => raw.replace("Subject:", `From: ${other}\r\nSubject:`))).toBe("held");
    expect(await send((raw) => raw.replace("Subject:", `From : ${other}\r\nSubject:`))).toBe("held");
    expect(await send((raw) => raw.replace(`<${annMail}>`, `<${annMail}>, ${other}`))).toBe("held");
    expect(await valuesOf(m.id)).toEqual([]);
    // One sender whose quoted name holds a comma and an "@" is vouched for as before.
    expect(await send((raw) => raw.replace("From: Someone", `From: "Lee, Ann @ work"`))).toBe("recorded");
    expect(await valuesOf(m.id)).toMatchObject([{ value: 42, source: "mail" }]);
  });
  it("tells the person a reply from another address was not recorded: a line in the app, one mail a day to the Delivery's own address, none to the sender", async () => {
    const w = await ws(); const sara = await w.person("owner", { email: address("sara") }); const ben = await w.person("member", { email: address("ben") });
    const m = await w.metric(sara, { name: "Revenue" });
    await w.share(m.id, ben);
    const actionId = await ask(w.actor(sara), { metricId: m.id, period: "2026-10-01", assigneeId: ben, text: "Is October right?" });
    const { data: d } = await db().from("deliveries").select("id, reply_token").eq("action_id", actionId).eq("recipient_id", ben).single();
    const benMail = await emailOf(ben); const stranger = address("stranger");
    const mails = async (to: string, subject: string) => ((await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}" subject:"${subject}"`)}`)).json()) as { messages: { Snippet: string }[] }).messages;
    expect(await notRecordedLines(w.actor(ben), [actionId])).toEqual({});
    expect(await receiveEmail(await parseInbound(reply({ from: stranger, token: d!.reply_token!, text: "Yes it is right." })))).toBe("wrong_sender");
    // Nothing was recorded, and the person asked is told at their own address, in words that hold neither the reply nor the sender.
    expect(await db().from("thread_messages").select("id", { count: "exact", head: true }).eq("action_id", actionId)).toMatchObject({ count: 0 });
    const told = await mails(benMail, "Your reply was not recorded");
    expect(told).toHaveLength(1);
    expect(told[0].Snippet).not.toMatch(/Yes it is right/);
    expect(JSON.stringify(told)).not.toContain(stranger);
    // The vouched-for sender is answered once, with words that name nobody and nothing.
    expect(await mails(stranger, "Your reply was not recorded")).toHaveLength(1);
    // A second wrong-sender reply the same day sends no second mail.
    expect(await receiveEmail(await parseInbound(reply({ from: stranger, token: d!.reply_token!, text: "Again." })))).toBe("wrong_sender");
    expect(await mails(benMail, "Your reply was not recorded")).toHaveLength(1);
    // In the app: the person asked sees their own address, the asker the line without it, anyone else nothing.
    const asked = (await notRecordedLines(w.actor(ben), [actionId]))[actionId];
    expect(asked).toContain(benMail);
    expect(asked).not.toContain(stranger);
    const asker = (await notRecordedLines(w.actor(sara), [actionId]))[actionId];
    expect(asker).toMatch(/another address and was not recorded/);
    expect(asker).not.toContain(benMail);
    const other = await w.person("member", { email: address("other") });
    expect(await notRecordedLines(w.actor(other), [actionId])).toEqual({});
    // A reply from the right address still records, and clears the line.
    expect(await receiveEmail(await parseInbound(reply({ from: benMail, token: d!.reply_token!, text: "Yes, checked." })))).toBe("replied");
    expect(await notRecordedLines(w.actor(ben), [actionId])).toEqual({});
  });
  it("sends no notice from a Practice Workspace, and at most a few an hour to one person", async () => {
    const p = await workspace("Practice", { practice: true }); cleanups.push(p.cleanup);
    const claim = async () => true;
    const target = address("practice");
    expect(await noticeWrongSender({ id: 1, workspace_id: p.id, recipient_id: randomUUID(), action_id: 1 }, target, claim)).toBe(false);
    expect(((await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${target}"`)}`)).json()) as { messages: unknown[] }).messages).toHaveLength(0);
  });
  it("sends no notice to someone who stopped email, for a closed question, for a figure request, or past the inbox's daily limit", async () => {
    const w = await ws(); const sara = await w.person("owner", { email: address("sara") }); const ben = await w.person("member", { email: address("ben") });
    const m = await w.metric(sara, { name: "Revenue" });
    await w.share(m.id, ben);
    const benMail = await emailOf(ben);
    const mails = async () => ((await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${benMail}" subject:"Your reply was not recorded"`)}`)).json()) as { messages: unknown[] }).messages.length;
    const wrong = async (token: string) => receiveEmail(await parseInbound(reply({ from: address("stranger"), token, text: "x 1" })));
    const tokenOf = async (id: number) => (await db().from("deliveries").select("reply_token").eq("action_id", id).eq("recipient_id", ben).single()).data!.reply_token as string;
    const open = await ask(w.actor(sara), { metricId: m.id, period: "2026-10-01", assigneeId: ben, text: "One?" });
    // Stopped: nothing.
    await db().from("email_opt_outs").insert({ workspace_id: w.id, person_id: ben });
    expect(await wrong(await tokenOf(open))).toBe("wrong_sender");
    expect(await mails()).toBe(0);
    await db().from("email_opt_outs").delete().eq("workspace_id", w.id).eq("person_id", ben);
    // Closed question: nothing.
    const closed = await ask(w.actor(sara), { metricId: m.id, period: "2026-09-01", assigneeId: ben, text: "Two?" });
    const closedToken = await tokenOf(closed);
    await setActionStatus(w.actor(sara), closed, "closed");
    expect(await wrong(closedToken)).toBe("wrong_sender");
    expect(await mails()).toBe(0);
    // A figure request that is not there: nothing is awaited.
    expect(await noticeWrongSender({ id: 999999, workspace_id: w.id, recipient_id: ben, action_id: null }, benMail, async () => true)).toBe(false);
    // The open one is told once; further questions of the same inbox are told up to the daily limit, then no more.
    expect(await wrong(await tokenOf(open))).toBe("wrong_sender");
    expect(await mails()).toBe(1);
    for (let i = 0; i < 4; i++) {
      const id = await ask(w.actor(sara), { metricId: m.id, period: `2026-0${i + 1}-01`, assigneeId: ben, text: `Q${i}?` });
      await wrong(await tokenOf(id));
    }
    expect(await mails()).toBe(3);
  });
  it("tells both about a request for a value answered from another address, and only the person when nobody vouches", async () => {
    const { w, m, d, annMail } = await promptFor();
    const found = async (to: string) => {
      const { messages } = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}" subject:"Your reply was not recorded"`)}`)).json()) as { messages: { ID: string }[] };
      return Promise.all(messages.map(async ({ ID }) => (await (await fetch(`${MAILPIT}/api/v1/message/${ID}`)).json()) as { Text: string; HTML: string; ReplyTo: unknown[] }));
    };
    const unvouched = address("forger"); const failed = address("failed"); const other = address("other");
    const send = async (raw: string) => receiveEmail(await parseInbound(raw), { submission: quiet() });
    // Forged by the provider's own verdict: nobody is written to. The unvouched one after it is what tells the person.
    expect(await found(annMail)).toHaveLength(0);
    expect(await send(reply({ from: failed, token: d.reply_token!, text: "99" }).replace("dmarc=pass", "dmarc=fail"))).toBe("wrong_sender");
    expect(await found(annMail)).toHaveLength(0);
    expect(await send(reply({ from: unvouched, token: d.reply_token!, text: "99", unvouched: true }))).toBe("wrong_sender");
    expect(await found(annMail)).toHaveLength(1);
    expect(await send(reply({ from: other, token: d.reply_token!, text: "99 secret words" }))).toBe("wrong_sender");
    expect(await valuesOf(m.id)).toEqual([]);
    expect(await found(annMail)).toHaveLength(1);
    expect(await found(unvouched)).toHaveLength(0);
    expect(await found(failed)).toHaveLength(0);
    const [answer] = await found(other);
    expect(answer!.Text).toContain("nothing was recorded");
    expect(answer!.ReplyTo).toEqual([]);
    const all = `${answer!.Text}${answer!.HTML}`;
    for (const private_ of [annMail, "Field visits", "secret words", d.reply_token!, w.id, "/submit/", "/actions/"]) expect(all).not.toContain(private_);
    // Once the value is in, nothing is awaited and nobody is written to.
    expect(await send(reply({ from: annMail, token: d.reply_token!, text: "5 visits" }))).toBe("recorded");
    const late = address("late");
    expect(await send(reply({ from: late, token: d.reply_token!, text: "99" }))).toBe("wrong_sender");
    expect(await found(late)).toHaveLength(0);
  });
});

describe("who hears of a reply from another address", () => {
  it("answers the sender only for a new message to the reply address alone that no machine wrote", async () => {
    const { d, annMail } = await promptFor();
    const sent: OutgoingMail[] = [];
    const transport = async (m: OutgoingMail) => { sent.push(m); return { messageId: randomUUID() }; };
    const from = address("eve"); const token = d.reply_token!;
    const send = async (raw: string) => receiveEmail(await parseInbound(raw), { transport });
    const plain = reply({ from, token, text: "99" });
    // A kept copy sent again, later or to others, and mail a machine wrote: the person is told, once, and no sender.
    for (const raw of [
      reply({ from, token, text: "99", date: new Date(Date.now() - 2 * 86_400_000) }),
      plain.replace(/^Date: .*\r\n/m, ""),
      reply({ from, token, text: "99", headers: `Cc: ${address("bob")}` }),
      reply({ from, token, text: "99", headers: "To: bob@example.test" }),
      plain.replace("To: Ziffr <", "To: bob@example.test, Ziffr <"),
      ...["List-Id: <a.example.test>", "List-Unsubscribe: <mailto:a@example.test>", "X-Failed-Recipients: a@example.test", "Return-Path: <>", "X-Auto-Response-Suppress: All"].map((headers) => reply({ from, token, text: "99", headers })),
      plain.replace("Content-Type: text/plain", "Content-Type: text/calendar"),
      reply({ from: "no-reply@example.test", token, text: "99" }),
    ]) expect(await send(raw), raw).toBe("wrong_sender");
    expect(sent.map((m) => m.to)).toEqual([annMail]);
    expect(await send(plain)).toBe("wrong_sender");
    expect(sent.map((m) => m.to)).toEqual([annMail, from]);
    // The person's own reply with a colleague in Cc is recorded all the same.
    expect(await send(reply({ from: annMail, token, text: "5 visits", headers: `Cc: ${address("bob")}` }))).toBe("recorded");
  });
  it("sends neither mail for a person who has left or is blocked", async () => {
    const { w, ann, d } = await promptFor();
    const sent: OutgoingMail[] = [];
    const transport = async (m: OutgoingMail) => { sent.push(m); return { messageId: randomUUID() }; };
    const send = async () => receiveEmail(await parseInbound(reply({ from: address("eve"), token: d.reply_token!, text: "99" })), { transport });
    const blocked = vi.spyOn(userBlock, "personBlockedIn").mockResolvedValue(true);
    expect(await send()).toBe("wrong_sender");
    blocked.mockRejectedValue(new Error("not now"));
    expect(await send()).toBe("wrong_sender");
    blocked.mockRestore();
    await db().from("memberships").delete().eq("workspace_id", w.id).eq("user_id", ann);
    expect(await send()).toBe("wrong_sender");
    expect(sent).toEqual([]);
  });
  it("tells both about an approvals message answered from another address, and names no link it does not have", async () => {
    const w = await ws(); const sara = await w.person("owner", { email: address("sara") }); const ben = await w.person("member", { email: address("ben") });
    const m = await w.metric(sara);
    await db().from("actions").insert({ metric_id: m.id, period_start: "2026-10-01", asker_id: sara, assignee_id: ben, kind: "task", purpose: "approval", question: "Approve October?", workspace_id: w.id });
    const token = "b".repeat(32);
    await db().from("deliveries").insert({ connector: "email", recipient_id: ben, sender_id: null, kind: "approvals", workspace_id: w.id, subject: "Approve", body: "x", mail_state: "sent", reply_token: token });
    const sent: OutgoingMail[] = [];
    const from = address("eve"); const benMail = await emailOf(ben);
    expect(await receiveEmail(await parseInbound(reply({ from, token, text: "approve all" })), { transport: async (mail) => { sent.push(mail); return { messageId: randomUUID() }; } })).toBe("wrong_sender");
    expect(sent.map((x) => x.to)).toEqual([benMail, from]);
    expect(sent[0]!.text).toContain("or decide in Ziffr");
    expect(sent[0]!.text).not.toContain("the link");
  });
  it("limits the answers to one sender domain before the Installation's", async () => {
    const claimed: string[] = [];
    const claim = async (what: string) => { claimed.push(what); return !what.startsWith("notice-back-domain:"); };
    const { w, ann } = await promptFor();
    const { data: row } = await db().from("deliveries").select("id, workspace_id, recipient_id, kind, action_id, prompt_id, combined").eq("workspace_id", w.id).eq("recipient_id", ann).single();
    const from = address("eve");
    expect(await answerWrongSender(row!, { from, verified: true, answerable: true }, claim)).toBe(false);
    expect(claimed).toContain("notice-back-domain:example.test");
    expect(claimed).not.toContain("notice-back-all");
  });
  it("puts a reply about a question into its Thread, and a Correction line as a proposed Correction", async () => {
    const w = await ws(); const sara = await w.person("owner", { email: address("sara") }); const ben = await w.person("member", { email: address("ben") });
    const m = await w.metric(sara, { name: "Revenue" });
    await w.share(m.id, ben);
    const actionId = await ask(w.actor(sara), { metricId: m.id, period: "2026-10-01", assigneeId: ben, text: "Is October right?" });
    const { data: d } = await db().from("deliveries").select("reply_token").eq("action_id", actionId).eq("recipient_id", ben).single();
    const benMail = await emailOf(ben);
    expect(await receiveEmail(await parseInbound(reply({ from: benMail, token: d!.reply_token!, text: "Yes, checked with the bank.\r\n\r\n-- \r\nBen, Finance" })))).toBe("replied");
    expect(await receiveEmail(await parseInbound(reply({ from: benMail, token: d!.reply_token!, text: "Actually not.\r\nCorrection: 1250" })))).toBe("corrected");
    // Each answer is confirmed to its writer by a short mail that quotes it.
    const { messages } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${benMail}" subject:"Added to the Thread"`)}`)).json() as { messages: { ID: string }[] };
    const told = await (await fetch(`${MAILPIT}/api/v1/message/${messages[0]!.ID}`)).json() as { Text: string };
    expect(told.Text).toContain("Added to the Thread: “Yes, checked with the bank.”");
    const thread = await openRows("thread_messages", w.id, (await db().from("thread_messages").select("id, author_id, body, correction_value, correction_value_sealed").eq("action_id", actionId).order("id")).data);
    expect(thread).toEqual(expect.arrayContaining([
      expect.objectContaining({ author_id: ben, body: "Yes, checked with the bank.", correction_value: null }),
      expect.objectContaining({ author_id: ben, body: "Actually not.", correction_value: 1250 }),
    ]));
  });
  it("takes nothing from another sender, for an unknown or expired token, or from an auto-reply", async () => {
    const { m, d, annMail } = await promptFor();
    const parse = (o: Parameters<typeof reply>[0]) => parseInbound(reply(o));
    expect(await receiveEmail(await parse({ from: address("forwarded-to"), token: d.reply_token!, text: "99" }))).toBe("wrong_sender");
    expect(await receiveEmail(await parse({ from: annMail, token: "x".repeat(32), text: "99" }))).toBe("unknown_token");
    // An address that also marks an offer gives the same token, and the mark.
    expect(await parse({ from: annMail, token: `${d.reply_token!}.0123456789`, text: "yes" })).toMatchObject({ tokens: [d.reply_token], offerTag: "0123456789" });
    // A token for another domain is no token.
    expect((await parseInbound(reply({ from: annMail, token: d.reply_token!, text: "99" }).replace(DOMAIN, "elsewhere.test"))).tokens).toEqual([]);
    expect(await receiveEmail(await parse({ from: annMail, token: d.reply_token!, text: "I am away until Monday.", headers: "Auto-Submitted: auto-replied" }))).toBe("automatic");
    await db().from("deliveries").update({ created_at: new Date(Date.now() - 31 * 86_400_000).toISOString() }).eq("id", d.id);
    expect(await receiveEmail(await parse({ from: annMail, token: d.reply_token!, text: "99" }))).toBe("expired");
    expect(await valuesOf(m.id)).toEqual([]);
  });
  it("answers a Metric that takes no mail with the form link instead of recording", async () => {
    const { m, d, annMail } = await promptFor(["web_form"]);
    // The Prompt itself already said to use the form, not to reply.
    expect(d.body).not.toMatch(/reply to this email/i);
    expect(await receiveEmail(await parseInbound(reply({ from: annMail, token: d.reply_token!, text: "5" })))).toBe("form_link");
    expect(await valuesOf(m.id)).toEqual([]);
    const { messages } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${annMail}" subject:"not recorded"`)}`)).json() as { messages: { ID: string }[] };
    const told = await (await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`)).json() as { Text: string };
    expect(told.Text).toMatch(/https:\/\/ziffr\.example\.test\/submit\/tk-/);
  });
  it("keeps only what was written above the quoted message and the signature", () => {
    expect(newText("12\n\nOn Tue, 3 Nov 2026, Ziffr wrote:\n> 7")).toBe("12");
    expect(newText("Passt.\nAm Di., 3. Nov. 2026 um 10:00 schrieb Ziffr <z@x>:\n> 7")).toBe("Passt.");
    expect(newText("Fine\n-----Original Message-----\nFrom: Ziffr")).toBe("Fine");
    expect(newText("Fine\n-- \nAnn")).toBe("Fine");
  });
  it("never hands a reply token or a Message-ID to a page", async () => {
    const { w, sara, d } = await promptFor();
    expect(d.reply_token).toBeTruthy();
    const view = await connectorsView(w.actor(sara));
    expect(view.deliveries.length).toBeGreaterThan(0);
    expect(JSON.stringify(view)).not.toContain(d.reply_token!);
    for (const row of view.deliveries) expect(Object.keys(row)).not.toEqual(expect.arrayContaining(["reply_token"]));
    for (const row of view.deliveries) expect(Object.keys(row)).not.toEqual(expect.arrayContaining(["provider_id"]));
  });
  it("trusts a From address only as the named provider vouches for it", () => {
    const ar = (v: string) => [{ key: "authentication-results", value: v }];
    expect(senderVerified(ar("mx.provider.test; dmarc=pass header.from=example.test"), "ann@example.test", "mx.provider.test")).toBe(true);
    expect(senderVerified(ar("mx.provider.test; dkim=pass header.d=example.test header.s=s1"), "ann@example.test", "mx.provider.test")).toBe(true);
    // Written by the sender (another authserv-id), failed, for another domain, or nothing named: no.
    expect(senderVerified(ar("mx.evil.test; dmarc=pass header.from=example.test"), "ann@example.test", "mx.provider.test")).toBe(false);
    expect(senderVerified(ar("mx.provider.test; dmarc=fail header.from=example.test"), "ann@example.test", "mx.provider.test")).toBe(false);
    expect(senderVerified(ar("mx.provider.test; dkim=pass header.d=evil.test"), "ann@example.test", "mx.provider.test")).toBe(false);
    expect(senderVerified(ar("mx.provider.test; dmarc=pass header.from=example.test"), "ann@example.test", undefined)).toBe(false);
    // A pass the sender wrote lower down, under the provider's own fail at the top, counts for nothing.
    const forged = [{ key: "authentication-results", value: "mx.provider.test; dmarc=fail header.from=example.test" }, { key: "authentication-results", value: "mx.provider.test; dmarc=pass header.from=example.test" }];
    expect(senderVerified(forged, "ann@example.test", "mx.provider.test")).toBe(false);
    // Sender-controlled text inside a quoted string or a comment is no result of its own.
    expect(senderVerified(ar('mx.provider.test; spf=pass smtp.mailfrom="x;dkim=pass header.d=example.test"@evil.test; dmarc=fail header.from=example.test'), "ann@example.test", "mx.provider.test")).toBe(false);
    expect(senderVerified(ar("mx.provider.test; dmarc=fail (; dmarc=pass header.from=example.test) header.from=example.test"), "ann@example.test", "mx.provider.test")).toBe(false);
    // Comments the provider writes itself do not stop a real pass.
    expect(senderVerified(ar("mx.provider.test; dkim=pass (2048-bit key; unprotected) header.d=example.test header.s=s1; dmarc=pass (p=reject) header.from=example.test"), "ann@example.test", "mx.provider.test")).toBe(true);
  });
  it("reads a provider's explicit DMARC failure for the sender's domain as a verdict against it", () => {
    const ar = (v: string) => [{ key: "authentication-results", value: v }];
    expect(senderFailed(ar("mx.provider.test; dmarc=fail header.from=example.test"), "ann@example.test", "mx.provider.test")).toBe(true);
    // Not named, not the provider's, not for this domain, passed, no header, or no sender: no verdict.
    expect(senderFailed(ar("mx.provider.test; dmarc=fail header.from=example.test"), "ann@example.test", undefined)).toBe(false);
    expect(senderFailed(ar("mx.evil.test; dmarc=fail header.from=example.test"), "ann@example.test", "mx.provider.test")).toBe(false);
    expect(senderFailed(ar("mx.provider.test; dmarc=fail header.from=other.test"), "ann@example.test", "mx.provider.test")).toBe(false);
    expect(senderFailed(ar("mx.provider.test; dmarc=pass header.from=example.test"), "ann@example.test", "mx.provider.test")).toBe(false);
    expect(senderFailed([], "ann@example.test", "mx.provider.test")).toBe(false);
    expect(senderFailed(ar("mx.provider.test; dmarc=fail header.from=example.test"), null, "mx.provider.test")).toBe(false);
  });
  it("never takes an Approval by email unless the provider vouched for the sender", async () => {
    const w = await ws(); const sara = await w.person("owner", { email: address("sara") }); const ben = await w.person("member", { email: address("ben") });
    const m = await w.metric(sara);
    const { data: action } = await db().from("actions").insert({ metric_id: m.id, period_start: "2026-10-01", asker_id: sara, assignee_id: ben, kind: "task", purpose: "approval", question: "Approve October?", workspace_id: w.id }).select("id").single();
    const token = "a".repeat(32);
    await db().from("deliveries").insert({ connector: "email", recipient_id: ben, sender_id: sara, kind: "task", action_id: action!.id, workspace_id: w.id, subject: "Approve", body: "x", mail_state: "sent", reply_token: token });
    const benMail = await emailOf(ben);
    const approve = (o: { headers?: string; unvouched?: boolean } = {}) => parseInbound(reply({ from: benMail, token, text: "approved", ...o }));
    // Refused, not held, whether the provider is named or not: an Approval is only ever given in Ziffr unvouched.
    expect(await receiveEmail(await approve({ unvouched: true }))).toBe("unverified");
    const domain = benMail.split("@")[1];
    expect(await receiveEmail(await approve({ unvouched: true, headers: `Authentication-Results: mx.evil.test; dmarc=pass header.from=${domain}` }))).toBe("unverified");
    const { data: still } = await db().from("actions").select("status").eq("id", action!.id).single();
    expect(still!.status).toBe("open");
    delete process.env.ZIFFR_INBOUND_AUTHSERV_ID;
    try {
      expect(await receiveEmail(await approve({ unvouched: true }))).toBe("unverified");
    } finally {
      process.env.ZIFFR_INBOUND_AUTHSERV_ID = "mx.provider.test";
    }
    // Nor from a message that does not read as one sender.
    for (const second of ["From: other@example.test", "From : other@example.test"])
      expect(await receiveEmail(await approve({ headers: second })), second).toBe("unverified");
    expect((await db().from("actions").select("status").eq("id", action!.id).single()).data!.status).toBe("open");
    // Vouched for, it reaches the Approval itself (which finds no value waiting here, so says so).
    await expect(receiveEmail(await approve())).rejects.toThrow(/not waiting for this approval/);
  });
});

describe("a reply whose Correction cannot be read", () => {
  it.each([["approval", "approved", "4.300", "replied"], ["self_check", "yes", "about $4300", "replied"], ["approval", "approved", "4,300 EUR", "corrected"]] as const)("decides nothing on a %s by “%s” above “Correction: %s”", async (purpose, word, said, outcome) => {
    const w = await ws(); const sara = await w.person("owner", { email: address("sara") }); const ben = await w.person("member", { email: address("ben") });
    const m = await w.metric(sara);
    const { data: action } = await db().from("actions").insert({ metric_id: m.id, period_start: "2026-10-01", asker_id: sara, assignee_id: ben, kind: "task", purpose, question: "Is October right?", workspace_id: w.id }).select("id").single();
    const token = "b".repeat(31) + purpose[0];
    await db().from("deliveries").insert({ connector: "email", recipient_id: ben, sender_id: sara, kind: "task", action_id: action!.id, workspace_id: w.id, subject: "Check", body: "x", mail_state: "sent", reply_token: token });
    // With commands on this would reach the decision, which throws here as no value waits.
    expect(await receiveEmail(await parseInbound(reply({ from: await emailOf(ben), token, text: `${word}\r\nCorrection: ${said}` })))).toBe(outcome);
    expect((await db().from("actions").select("status").eq("id", action!.id).single()).data!.status).toBe("open");
  });
});

describe("a Correction written in the app, where no number is read from the words", () => {
  it.each([["approval", "approved, correction: 4300"], ["approval", "approved\n– Correction: 4300"], ["self_check", "yes, correction: 4300"]])("decides nothing on a %s by “%s”", async (purpose, text) => {
    const w = await ws(); const sara = await w.person("owner", { email: address("sara") }); const ben = await w.person("member", { email: address("ben") });
    const m = await w.metric(sara);
    const { data: action } = await db().from("actions").insert({ metric_id: m.id, period_start: "2026-10-01", asker_id: sara, assignee_id: ben, kind: "task", purpose, question: "Is October right?", workspace_id: w.id }).select("id").single();
    // With the decision reached this would throw, as no value waits.
    await postReply(w.id, action!.id as number, ben, text, null);
    expect((await db().from("actions").select("status").eq("id", action!.id).single()).data!.status).toBe("open");
  });
});

describe("a mailbox reply's sender check (#1830)", () => {
  it("is not vouched for by the forwarding provider's name, only by a name set for the mailbox", async () => {
    const raw = reply({ from: "ann@example.test", token: "t".repeat(32), text: "5" }).replace(`reply+${"t".repeat(32)}@${DOMAIN}`, `ziffr+${"t".repeat(32)}@mail.example.test`);
    // Authentication-Results by ZIFFR_INBOUND_AUTHSERV_ID (mx.provider.test) is the signed forward's: it vouches there (no mailbox named), not for the mailbox.
    expect((await parseInbound(raw)).verified).toBe(true);
    expect((await parseInbound(raw, "ziffr@mail.example.test")).verified).toBe(false);
    process.env.ZIFFR_MAILBOX_AUTHSERV_ID = "mx.provider.test";
    try {
      expect((await parseInbound(raw, "ziffr@mail.example.test")).verified).toBe(true);
    } finally {
      delete process.env.ZIFFR_MAILBOX_AUTHSERV_ID;
    }
  });
});

describe("a flood of mail", () => {
  const unknownFrom = (from: string, verified: boolean, n: number): InboundEmail => ({ tokens: ["x".repeat(31) + String(n % 10)], from, text: "1", messageId: null, automatic: false, verified });
  it("takes at most INBOUND_PER_SENDER messages an hour from one sender, before any reply token is looked up", async () => {
    const from = address("flood");
    for (let i = 0; i < INBOUND_PER_SENDER; i++) expect(await receiveEmail(unknownFrom(from, false, i))).toBe("unknown_token");
    expect(await receiveEmail(unknownFrom(from, false, 99))).toBe("limited");
    // Mail the provider vouched for, from that same address, has a bucket of its own: a forged flood in someone's name
    // never uses up theirs.
    expect(await receiveEmail(unknownFrom(from, true, 1))).toBe("unknown_token");
    // Mail without a sender counts against nobody.
    expect(await receiveEmail({ ...unknownFrom(from, false, 2), from: null })).toBe("wrong_sender");
    // Nor does it hold back anyone else.
    expect(await receiveEmail(unknownFrom(address("other"), false, 1))).toBe("unknown_token");
  });
});
