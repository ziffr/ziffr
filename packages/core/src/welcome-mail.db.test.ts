// The Welcome Email against the database (GLOSSARY: Welcome Email; ticket #2301): only people who sign up after the
// switch went on, once however many runs go at once, never the demo's, Guests or Contacts, and no names in the mail.
// No mail leaves: every run gets a transport that only collects.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { erasePerson } from "./erase-person";
import type { OutgoingMail } from "./mail";
import { workspace } from "./test/db-fixtures";
import { welcomeMail, welcomeMailJob } from "./welcome-mail";

const ENV = { ZIFFR_WELCOME_MAIL: "true", ZIFFR_SMTP_URL: "smtp://mail.invalid:25", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const saved = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));
const made: (() => Promise<unknown>)[] = [];
const setEnv = () => Object.assign(process.env, ENV);
beforeAll(() => { process.env.ZIFFR_SECRETS_KEY ??= Buffer.alloc(32, 61).toString("base64"); setEnv(); });
afterEach(setEnv);
afterAll(async () => {
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  await db().from("welcome_mail_since").delete().eq("one", true);
  for (const undo of made.reverse()) await undo();
});

async function space(options: { practice?: boolean } = {}) {
  const w = await workspace("Secret Project", options);
  made.push(w.cleanup);
  return w;
}
type Space = Awaited<ReturnType<typeof space>>;

/** A person of `w` who signs up now. */
async function joins(w: Space, role: "owner" | "admin" | "member" | "guest", over: { id?: string } = {}) {
  const id = await w.person(role, over);
  const email = `welcome-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await db().auth.admin.createUser({ email, password: randomUUID(), email_confirm: true });
  if (error) throw error;
  made.push(() => db().auth.admin.deleteUser(data.user!.id));
  await db().from("profiles").update({ auth_user_id: data.user!.id, email, name: "Visit evil.example" }).eq("id", id).throwOnError();
  return { id, email };
}

function outbox() {
  const mails: OutgoingMail[] = [];
  const transport = async (m: OutgoingMail) => { mails.push(m); return { messageId: randomUUID() }; };
  return { mails, transport };
}
const run = (only: string[], o: ReturnType<typeof outbox>) => welcomeMailJob({ only, transport: o.transport });
/** As an Installation does: the switch is on and the job has run once, a little before anyone below signs up. */
const switchedOn = async () => {
  await db().from("welcome_mail_since").upsert({ one: true, since: new Date(Date.now() - 60_000).toISOString() }).throwOnError();
};

describe("the Welcome Email", () => {
  it("never goes to people who were there when it was switched on, also after off and on again", async () => {
    const w = await space();
    const early = await joins(w, "owner");
    const o = outbox();
    await db().from("welcome_mail_since").delete().eq("one", true);
    await new Promise((r) => setTimeout(r, 1100));
    expect((await run([early.id], o)).sent).toBe(0);
    delete process.env.ZIFFR_WELCOME_MAIL;
    expect((await run([early.id], o)).sent).toBe(0);
    expect((await db().from("welcome_mail_since").select("since").throwOnError()).data).toEqual([]);
    const meanwhile = await joins(w, "member");
    setEnv();
    await new Promise((r) => setTimeout(r, 1100));
    expect((await run([early.id, meanwhile.id], o)).sent).toBe(0);
    expect(o.mails).toEqual([]);
  });

  it("goes once to each new Owner, Admin and Member, however many runs go at once", async () => {
    await switchedOn();
    const w = await space();
    const people = [await joins(w, "owner"), await joins(w, "admin"), await joins(w, "member")];
    const o = outbox();
    const runs = await Promise.all(Array.from({ length: 4 }, () => run(people.map((p) => p.id), o)));
    expect(runs.reduce((n, r) => n + r.sent, 0)).toBe(3);
    expect((await run(people.map((p) => p.id), o)).sent).toBe(0);
    expect(o.mails.map((m) => m.to).sort()).toEqual(people.map((p) => p.email).sort());
    for (const m of o.mails) for (const part of [m.text, m.html!]) expect(part).not.toMatch(/Secret Project|evil\.example|free trial/);
    expect(o.mails.find((m) => m.to === people[0]!.email)!.text).toContain("add the first number");
    expect(o.mails.find((m) => m.to === people[2]!.email)!.text).toContain("waiting for you");
    await w.dropMember(people[2]!.id);
    await erasePerson({ personId: people[2]!.id });
    expect((await db().from("welcome_mails").select("person_id").eq("person_id", people[2]!.id).throwOnError()).data).toEqual([]);
  });

  it("goes only to the address Ziffr kept, never to one the sign-in alone claims", async () => {
    await switchedOn();
    const w = await space();
    const claimed = await joins(w, "owner");
    await db().from("profiles").update({ email: null }).eq("id", claimed.id).throwOnError();
    const o = outbox();
    expect((await run([claimed.id], o)).sent).toBe(0);
    expect(o.mails).toEqual([]);
  });

  it("goes to no Guest, Contact or person of a Practice Workspace", async () => {
    await switchedOn();
    const w = await space();
    const guest = await joins(w, "guest");
    const contact = await w.contact({ email: "someone@example.test" });
    const practice = await space({ practice: true });
    const o = outbox();
    expect((await run([guest.id, contact], o)).sent).toBe(0);
    const { data: p } = await db().from("workspaces").select("practice_for").eq("id", practice.id).single().throwOnError();
    const practising = await joins(practice, "owner", { id: p!.practice_for as string });
    expect((await run([practising.id], o)).sent).toBe(0);
    expect(o.mails).toEqual([]);
  });

  it("finds a new trial's Owner and puts the terms in their mail", async () => {
    await switchedOn();
    const w = await space();
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 86_400_000).toISOString() }).eq("id", w.id).throwOnError();
    const owner = await joins(w, "owner");
    const o = outbox();
    const key = process.env.ZIFFR_CLOUD_KEY;
    process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
    try {
      expect((await run([owner.id], o)).sent).toBe(1);
    } finally {
      if (key === undefined) delete process.env.ZIFFR_CLOUD_KEY; else process.env.ZIFFR_CLOUD_KEY = key;
    }
    expect(o.mails[0]!.text).toContain("Your free trial lasts");
  });

  it("tells the Owner of a trial its terms, from the settings in effect", async () => {
    const trial = { days: 21, metrics: 25, people: 5, messagesPerDay: 50, releaseRecipients: 10, graceDays: 14, keeps: false };
    const own = welcomeMail({ to: "a@example.test", site: "https://z.example.test/", owns: true, trial });
    expect(own.text).toContain("lasts 21 days");
    expect(own.text).toContain("14 days to download");
    const kept = welcomeMail({ to: "a@example.test", site: "https://z.example.test", owns: true, trial: { ...trial, keeps: true }, afterwards: { workspaces: 1, metrics: 10, people: 2 } }).text;
    expect(kept).toContain("moves to the free plan, which holds 1 Workspace, 10 Metrics and 2 people.");
    const colleague = welcomeMail({ to: "a@example.test", site: "https://z.example.test", owns: false, trial });
    expect(colleague.text).not.toContain("trial");
    for (const link of ["https://z.example.test/settings/deliveries", "https://z.example.test/settings/emails", "https://docs.ziffr.net", "https://www.youtube.com/@Ziffr-app"]) {
      expect(colleague.text).toContain(link);
      expect(colleague.html).toContain(link);
    }
  });
});
