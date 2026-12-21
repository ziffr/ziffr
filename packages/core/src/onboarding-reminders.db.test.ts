// Setup Reminders against the database (GLOSSARY: Setup Reminder, Setup Guide): the line and toast in the app (from day 2,
// at most three, "Don't remind me") and the two emails (after 2 and 7 days, once each however many runs go at once, never
// to a Guest, a Contact or a made-up person, stopped by the steps being done or the stop link). No mail leaves: every run
// gets a transport that only collects.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import type { OutgoingMail } from "./mail";
import { erasePerson } from "./erase-person";
import { noteReminderShown, setupReminderFor, setupReminderMailJob, setupReminderMail, signSetupReminderStop, stopSetupReminders, stopSetupRemindersByToken } from "./onboarding-reminders";
import { workspace } from "./test/db-fixtures";

const ENV = { ZIFFR_WELCOME_MAIL: "true", ZIFFR_SMTP_URL: "smtp://mail.invalid:25", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const saved = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));
const made: (() => Promise<unknown>)[] = [];
const setEnv = () => Object.assign(process.env, ENV);
beforeAll(() => { process.env.ZIFFR_SECRETS_KEY ??= Buffer.alloc(32, 62).toString("base64"); setEnv(); });
afterEach(setEnv);
afterAll(async () => {
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  for (const undo of made.reverse()) await undo();
});

const DAY = 86_400_000;
async function joins(w: Awaited<ReturnType<typeof workspace>>, role: "owner" | "admin" | "member" | "guest") {
  const id = await w.person(role);
  const email = `setup-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await db().auth.admin.createUser({ email, password: randomUUID(), email_confirm: true });
  if (error) throw error;
  made.push(() => db().auth.admin.deleteUser(data.user!.id));
  await db().from("profiles").update({ auth_user_id: data.user!.id, email }).eq("id", id).throwOnError();
  return { id, email, actor: w.actor(id, role) };
}
function outbox() {
  const mails: OutgoingMail[] = [];
  return { mails, transport: async (m: OutgoingMail) => { mails.push(m); return { messageId: randomUUID() }; } };
}
const ws = async () => { const w = await workspace("Reminder Space"); made.push(w.cleanup); return w; };

describe("the reminder in the app", () => {
  it("comes from day 2, counts at most three times, comes once a day and never before", async () => {
    const w = await ws();
    const m = await joins(w, "member");
    const now = Date.now();
    expect(await setupReminderFor(m.actor, new Date(now + 1 * DAY))).toBeNull();
    const day2 = new Date(now + 2.5 * DAY);
    expect(await setupReminderFor(m.actor, day2)).toMatchObject({ left: 3, next: "about", isNew: true });
    expect(await noteReminderShown(m.actor, day2)).toBe(true);
    // The same visit: the line stays, nothing more is counted.
    const later = new Date(day2.getTime() + 10 * 60_000);
    expect(await setupReminderFor(m.actor, later)).toMatchObject({ isNew: false });
    expect(await noteReminderShown(m.actor, later)).toBe(false);
    // Not again the same day.
    expect(await setupReminderFor(m.actor, new Date(day2.getTime() + 3 * 3_600_000))).toBeNull();
    expect(await noteReminderShown(m.actor, new Date(day2.getTime() + 25 * 3_600_000))).toBe(true);
    expect(await noteReminderShown(m.actor, new Date(day2.getTime() + 50 * 3_600_000))).toBe(true);
    expect(await setupReminderFor(m.actor, new Date(day2.getTime() + 75 * 3_600_000))).toBeNull();
    expect((await db().from("onboarding_reminders").select("shown").eq("person_id", m.id).single()).data!.shown).toBe(3);
  });

  it("stops for good with Don't remind me, and is never offered to a Guest", async () => {
    const w = await ws();
    const m = await joins(w, "member");
    const g = await joins(w, "guest");
    const day3 = new Date(Date.now() + 3 * DAY);
    expect(await setupReminderFor(g.actor, day3)).toBeNull();
    expect(await setupReminderFor(m.actor, day3)).not.toBeNull();
    await stopSetupReminders(m.actor);
    expect(await setupReminderFor(m.actor, day3)).toBeNull();
    expect(await noteReminderShown(m.actor, day3)).toBe(false);
  });

  it("is not made for someone whose sign-in is older than the reminders", async () => {
    const w = await ws();
    const m = await joins(w, "member");
    await db().from("onboarding_reminders_since").update({ since: new Date(Date.now() + DAY).toISOString() }).eq("one", true);
    try { expect(await setupReminderFor(m.actor, new Date(Date.now() + 3 * DAY))).toBeNull(); }
    finally { await db().from("onboarding_reminders_since").update({ since: new Date(Date.now() - 365 * DAY).toISOString() }).eq("one", true); }
  });
});

describe("the reminder emails", () => {
  it("go once after 2 days and once after 7, however many runs go at once, and carry a one-click stop link", async () => {
    const w = await ws();
    const people = [await joins(w, "owner"), await joins(w, "admin"), await joins(w, "member")];
    const only = people.map((p) => p.id);
    const o = outbox();
    const at = (days: number) => new Date(Date.now() + days * DAY);
    expect((await setupReminderMailJob({ now: at(1), only, transport: o.transport })).sent).toBe(0);
    const runs = await Promise.all([1, 2, 3].map(() => setupReminderMailJob({ now: at(2.5), only, transport: o.transport })));
    expect(runs.reduce((n, r) => n + r.sent, 0)).toBe(3);
    expect(o.mails.map((m) => m.to).sort()).toEqual(people.map((p) => p.email).sort());
    for (const m of o.mails) {
      expect(m.subject).toBe("A few steps left to set up Ziffr");
      expect(m.unsubscribe).toMatch(/\/api\/unsubscribe\/setup-reminders\//);
      expect(m.text).toContain("Tell us what you do");
    }
    expect((await setupReminderMailJob({ now: at(3), only, transport: o.transport })).sent).toBe(0);
    expect((await setupReminderMailJob({ now: at(7.5), only, transport: o.transport })).sent).toBe(3);
    expect(o.mails.at(-1)!.subject).toBe("Still want to finish setting up Ziffr?");
    expect((await setupReminderMailJob({ now: at(9), only, transport: o.transport })).sent).toBe(0);
    expect(o.mails).toHaveLength(6);
  });

  it("never go to a Guest, a made-up person or the demo, nor to someone who said stop or finished the steps", async () => {
    const w = await ws();
    const guest = await joins(w, "guest");
    const practice = await workspace("Practice Space", { practice: true });
    made.push(practice.cleanup);
    const madeId = await practice.madeUp("member");
    // A made-up person can never have a sign-in or an address (the database refuses), so nothing could reach them.
    const madeUp = { id: madeId };
    const stopped = await joins(w, "member");
    const tokenStop = await joins(w, "member");
    const done = await joins(w, "member");
    await stopSetupReminders(stopped.actor);
    expect(await stopSetupRemindersByToken(signSetupReminderStop(tokenStop.id))).toBe(true);
    expect(await stopSetupRemindersByToken("not-a-token")).toBe(false);
    await db().from("business_functions").insert({ workspace_id: w.id, person_id: done.id, function: "sales" });
    await db().from("telegram_links").insert({ workspace_id: w.id, person_id: done.id, telegram_user_id: 777001, chat_id: 777001 });
    await db().from("setup_guide_people").upsert({ workspace_id: w.id, person_id: done.id, skipped: ["ways"] }, { onConflict: "workspace_id,person_id" });
    const o = outbox();
    const only = [guest, madeUp, stopped, tokenStop, done].map((p) => p.id);
    expect((await setupReminderMailJob({ now: new Date(Date.now() + 2.5 * DAY), only, transport: o.transport })).sent).toBe(0);
    expect(o.mails).toEqual([]);
    // The steps being done ends the series: no second email later either.
    expect((await setupReminderMailJob({ now: new Date(Date.now() + 8 * DAY), only, transport: o.transport })).sent).toBe(0);
  });

  it("never go to a person an Organisation Admin has paused, and the stop link of an erased person does nothing", async () => {
    const w = await ws();
    const paused = await joins(w, "member");
    const gone = await joins(w, "member");
    const { data: space } = await db().from("workspaces").select("organisation_id").eq("id", w.id).single();
    const boss = await w.person("owner");
    await db().from("organisation_blocks").insert({ organisation_id: space!.organisation_id, person_id: paused.id, blocked_by: boss }).throwOnError();
    made.push(async () => { await db().from("organisation_blocks").delete().eq("person_id", paused.id); });
    const o = outbox();
    expect((await setupReminderMailJob({ now: new Date(Date.now() + 2.5 * DAY), only: [paused.id], transport: o.transport })).sent).toBe(0);
    expect(o.mails).toEqual([]);
    const token = signSetupReminderStop(gone.id);
    await w.dropMember(gone.id);
    await erasePerson({ personId: gone.id });
    expect(await stopSetupRemindersByToken(token)).toBe(false);
    expect((await db().from("onboarding_reminders").select("person_id").eq("person_id", gone.id)).data).toEqual([]);
  });

  it("send nothing while the Installation has no working mail, or the switch is off", async () => {
    const w = await ws();
    const m = await joins(w, "member");
    const o = outbox();
    const now = new Date(Date.now() + 2.5 * DAY);
    delete process.env.ZIFFR_WELCOME_MAIL;
    expect((await setupReminderMailJob({ now, only: [m.id], transport: o.transport })).sent).toBe(0);
    setEnv();
    delete process.env.ZIFFR_SMTP_URL;
    expect((await setupReminderMailJob({ now, only: [m.id], transport: o.transport })).sent).toBe(0);
    expect(o.mails).toEqual([]);
  });
});

describe("the wording", () => {
  it("is short and plain, names no person or Workspace and offers the stop link", () => {
    const mail = setupReminderMail({ to: "a@example.test", site: "https://ziffr.example.test/", number: 1, left: ["about", "chat"], stopToken: "tok" });
    expect(mail.text).toMatch(/Hi there/);
    expect(mail.text).toContain("- Connect a chat app");
    expect(mail.text).toContain("https://ziffr.example.test/api/unsubscribe/setup-reminders/tok");
    expect(mail.html).toContain("Stop these reminders");
    expect(mail.text).not.toContain("Email preferences");
  });
});
