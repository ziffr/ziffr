// Sending Tips against the database (GLOSSARY: Tip; spec 0091, ticket #2191): the rhythm, one mail however many runs go at
// once, nothing without the switch and a yes that still stands, the stop link, and what the mail does and does not carry.
// No mail leaves: every run gets a transport that only collects.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { smtpMessage, type OutgoingMail } from "./mail";
import { workspace } from "./test/db-fixtures";
import { setTipChoice } from "./tips";
import { TIPS } from "./tips-list";
import { tipMail, tipsJob, tipsSender } from "./tips-send";
import { signTipsStopToken, stopTipsByToken } from "./tips-stop";

const ENV = { ZIFFR_TIPS: "true", ZIFFR_SMTP_URL: "smtp://mail.invalid:25", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test", ZIFFR_TIPS_MAIL_FROM: "" };
const saved = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));
const made: (() => Promise<unknown>)[] = [];
beforeAll(() => { process.env.ZIFFR_SECRETS_KEY ??= Buffer.alloc(32, 61).toString("base64"); });
const setEnv = () => Object.assign(process.env, ENV);
beforeAll(setEnv);
afterEach(setEnv);
afterAll(async () => {
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  for (const undo of made.reverse()) await undo();
});

const DAY = 86_400_000;
const T0 = new Date();
const after = (days: number) => new Date(T0.getTime() + days * DAY);

/** A Member with a sign-in who said yes at T0, in a Workspace with a name and a Metric that no mail may show. */
async function member(name = "Sara Example") {
  const w = await workspace("Secret Project");
  made.push(w.cleanup);
  const other = await w.person("owner");
  await db().from("profiles").update({ name: "Olive Other" }).eq("id", other).throwOnError();
  await w.metric(other);
  const id = await w.person("member");
  const email = `tip-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await db().auth.admin.createUser({ email, password: randomUUID(), email_confirm: true });
  if (error) throw error;
  made.push(() => db().auth.admin.deleteUser(data.user!.id));
  await db().from("profiles").update({ auth_user_id: data.user!.id, email, name }).eq("id", id).throwOnError();
  await db().from("tip_choices").insert({ person_id: id, wants: true, chosen_at: T0.toISOString(), chosen_where: "home" }).throwOnError();
  return { w, id, email };
}

function outbox() {
  const mails: OutgoingMail[] = [];
  const transport = async (m: OutgoingMail) => { mails.push(m); return { messageId: randomUUID() }; };
  return { mails, transport };
}
const sentRows = async (id: string) => (await db().from("tips_sent").select("tip").eq("person_id", id).throwOnError()).data!.length;

describe("the Tips job", () => {
  it("keeps the rhythm: nothing on the day of the yes, one the day after, the next three days later", async () => {
    const p = await member();
    const o = outbox();
    const run = (days: number) => tipsJob({ now: after(days), transport: o.transport, only: [p.id] });
    expect((await run(0.5)).sent).toBe(0);
    expect((await run(1.1)).sent).toBe(1);
    expect((await run(1.5)).sent).toBe(0);
    expect((await run(3.9)).sent).toBe(0);
    expect((await run(4.4)).sent).toBe(1);
    expect(o.mails.map((m) => m.to)).toEqual([p.email, p.email]);
    expect(o.mails[0]!.subject).not.toBe(o.mails[1]!.subject);
    expect(await sentRows(p.id)).toBe(2);
  });

  it("sends one mail when runs go at once", async () => {
    const people = [await member(), await member(), await member()];
    const o = outbox();
    const runs = await Promise.all(Array.from({ length: 5 }, () => tipsJob({ now: after(2), transport: o.transport, only: people.map((p) => p.id) })));
    expect(runs.reduce((n, r) => n + r.sent, 0)).toBe(3);
    expect(o.mails.map((m) => m.to).sort()).toEqual(people.map((p) => p.email).sort());
    for (const p of people) expect(await sentRows(p.id)).toBe(1);
  });

  it("claims nothing for a yes that was taken back or given anew since it was read", async () => {
    const p = await member();
    const claim = async (chosenAt: Date, before = 0) => (await db().rpc("claim_tip", { p_person: p.id, p_tip: "reply", p_chosen_at: chosenAt.toISOString(), p_sent_before: before, p_now: after(2).toISOString() }).throwOnError()).data;
    expect(await claim(after(-1))).toBe(false);
    expect(await claim(T0, 1)).toBe(false);
    await setTipChoice(p.w.actor(p.id, "member"), false, "settings", T0);
    expect(await claim(T0)).toBe(false);
    expect(await sentRows(p.id)).toBe(0);
  });

  it("sends nothing while the switch is off or email is not set up, and uses no Tip up", async () => {
    const p = await member();
    const o = outbox();
    process.env.ZIFFR_TIPS = "";
    await tipsJob({ now: after(2), transport: o.transport, only: [p.id] });
    setEnv();
    process.env.ZIFFR_SMTP_URL = "";
    await tipsJob({ now: after(3), transport: o.transport, only: [p.id] });
    expect(o.mails).toEqual([]);
    expect(await sentRows(p.id)).toBe(0);
  });

  it("keeps a Tip for later when the mail server was never reached, not when the message may be on its way", async () => {
    const p = await member();
    const fail = (more: object) => async () => { throw Object.assign(new Error("no"), more); };
    expect(await tipsJob({ now: after(2), transport: fail({ code: "ESOCKET", syscall: "connect" }), only: [p.id] })).toEqual({ sent: 0, failed: 1 });
    expect(await sentRows(p.id)).toBe(0);
    expect(await tipsJob({ now: after(3), transport: fail({ code: "ETIMEDOUT" }), only: [p.id] })).toEqual({ sent: 0, failed: 1 });
    expect(await sentRows(p.id)).toBe(1);
    const o = outbox();
    await tipsJob({ now: after(3.5), transport: o.transport, only: [p.id] });
    expect(o.mails).toEqual([]);
  });

  it("carries the person's own name and links only, and can be stopped with one click", async () => {
    const p = await member("Sara Example");
    // Quiet hours of their own, so that the next Tip is one that has its picture already.
    await db().from("quiet_hours").insert({ workspace_id: p.w.id, person_id: p.id, from_hour: 22, to_hour: 7 }).throwOnError();
    const o = outbox();
    await tipsJob({ now: after(2), transport: o.transport, only: [p.id] });
    const mail = o.mails[0]!;
    const all = `${mail.subject}\n${mail.text}\n${mail.html}`;
    expect(all).toContain("Sara Example");
    expect(all).not.toMatch(/Secret Project|Olive Other/);
    expect(all).not.toContain(p.w.id);
    // The one picture is a file of this Ziffr, at an address that is the same for everyone.
    const pictures = [...mail.html!.matchAll(/<img [^>]*src="(http[^"]*)"/g)].map((m) => m[1]);
    expect(pictures).toEqual([expect.stringMatching(/^https:\/\/ziffr\.example\.test\/tips\/[a-z-]+\.gif$/)]);
    const token = signTipsStopToken(p.id)!;
    expect(mail.unsubscribe).toBe(`https://ziffr.example.test/api/unsubscribe/tips/${token}`);
    const headers = smtpMessage(mail, ENV).headers as Record<string, string>;
    expect(headers["List-Unsubscribe"]).toBe(`<${mail.unsubscribe}>`);
    expect(headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(smtpMessage(mail, ENV).from).toEqual({ name: "Ziffr", address: "ziffr@example.test" });

    expect(await stopTipsByToken(token, after(2))).toBe(true);
    expect(await stopTipsByToken(token, after(3))).toBe(true);
    const { data } = await db().from("tip_choices").select("wants, chosen_where, chosen_at").eq("person_id", p.id).single().throwOnError();
    expect([data!.wants, data!.chosen_where, new Date(data!.chosen_at as string).getTime()]).toEqual([false, "stop_link", after(2).getTime()]);
    expect((await db().from("email_opt_outs").select("person_id").eq("person_id", p.id)).data).toEqual([]);
    await tipsJob({ now: after(30), transport: o.transport, only: [p.id] });
    expect(o.mails).toHaveLength(1);
  });

  it("uses the sender of Tips where one is set, else the usual one", async () => {
    const p = await member();
    process.env.ZIFFR_TIPS_MAIL_FROM = "Ziffr Tips <tips@example.test>";
    const o = outbox();
    await tipsJob({ now: after(2), transport: o.transport, only: [p.id] });
    expect(smtpMessage(o.mails[0]!, ENV).from).toEqual({ name: "Ziffr Tips", address: "tips@example.test" });
    expect(tipsSender({ ZIFFR_TIPS_MAIL_FROM: "a@example.test, b@example.test" })).toBeNull();
    expect(tipsSender({})).toBeNull();
  });
});

describe("on by default in trials", () => {
  afterEach(() => { delete process.env.ZIFFR_TIPS_DEFAULT_FOR_TRIALS; });

  it("records the default as such, sends a day later, says why, and stays stopped", async () => {
    await db().from("tip_default_since").upsert({ one: true }, { onConflict: "one", ignoreDuplicates: true }).throwOnError();
    const p = await member();
    await db().from("tip_choices").delete().eq("person_id", p.id).throwOnError();
    await db().from("workspaces").update({ trial_ends_at: after(30).toISOString() }).eq("id", p.w.id).throwOnError();
    const o = outbox();
    const run = (days: number) => tipsJob({ now: after(days), transport: o.transport, only: [p.id] });
    await run(2);
    expect((await db().from("tip_choices").select("person_id").eq("person_id", p.id).throwOnError()).data).toEqual([]);

    process.env.ZIFFR_TIPS_DEFAULT_FOR_TRIALS = "true";
    expect((await run(2)).sent).toBe(0);
    expect((await run(3.5)).sent).toBe(1);
    expect(JSON.stringify(o.mails[0])).toContain("because tips are on for people who try Ziffr");
    expect(JSON.stringify(o.mails[0])).not.toContain("you said yes");
    expect((await db().from("tip_choices").select("chosen_where").eq("person_id", p.id).single().throwOnError()).data!.chosen_where).toBe("trial_default");

    expect(await stopTipsByToken(signTipsStopToken(p.id)!)).toBeTruthy();
    expect((await run(20)).sent).toBe(0);
  });
});

describe("the mail", () => {
  it("has room for a picture this Ziffr serves and a film link", () => {
    const mail = tipMail({ tip: { ...TIPS[0]!, picture: { path: "/tips/reply.gif", alt: "A reply being written" }, film: "https://films.example.test/reply" }, to: "a@example.test", name: null, site: "https://ziffr.example.test/", stopToken: "t" });
    expect(mail.html).toContain('src="https://ziffr.example.test/tips/reply.gif"');
    expect(mail.html).toContain('alt="A reply being written"');
    expect(mail.html).toContain("Watch the video on YouTube");
    expect(mail.text).toContain("https://films.example.test/reply");
    expect(mail.text.startsWith("Hi,")).toBe(true);
  });

  it("links the film and the instructions for a report beside the button, and loads nothing from there", () => {
    const mail = tipMail({ tip: TIPS.find((t) => t.id === "report")!, to: "a@example.test", name: null, site: "https://ziffr.example.test", stopToken: "t" });
    expect(mail.html).toContain('href="https://docs.ziffr.net/packs-and-themes/powerpoint-to-pack/"');
    expect(mail.html).toContain("Read the instructions");
    expect(mail.text).toContain("Watch the video on YouTube: https://www.youtube.com/watch?v=p9R7xDtNkoo");
    expect(mail.text).toContain("Read the instructions: https://docs.ziffr.net/packs-and-themes/powerpoint-to-pack/");
    expect(mail.action!.url).toBe("https://ziffr.example.test/settings/starter-kits");
    expect(mail.html).not.toMatch(/src="https:\/\/docs\./);
  });
});
