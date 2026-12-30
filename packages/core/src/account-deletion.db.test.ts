// Deleting your account: plan, ask, confirm and keep (spec 0071 ticket 2; GLOSSARY: Deleted person), against the real
// database and the local Mailpit: the table of paths, the owned-Workspace rule (no automatic succession), the code, and
// that only the person themself can ask.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { confirmAccountDeletion, keepMyAccount, myAccountDeletion, planAccountDeletion, requestAccountDeletion, DELETION_CODE_TRIES } from "./account-deletion";
import { db } from "./db";
import { transferOwnership } from "./invitations";
import { DEMO_WORKSPACE_ID } from "./team";
import { workspace } from "./test/db-fixtures";
import { blockInOrganisationOf } from "./test/organisation-admin-fixtures";

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:55424";
const SETTINGS = { ZIFFR_SMTP_URL: process.env.TEST_SMTP_URL ?? "smtp://127.0.0.1:55425", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const saved: Record<string, string | undefined> = {};
beforeAll(() => { for (const [k, v] of Object.entries(SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; } });
afterAll(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws(name?: string) { const w = await workspace(name); cleanups.push(w.cleanup); return w; }
const address = (who: string) => `${who}-${randomUUID().slice(0, 8)}@example.test`;
/** Gives a person a sign-in, as the core requires before it emails them a code. */
async function signsIn(personId: string) {
  const email = address("zora");
  const { data, error } = await db().auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  cleanups.push(async () => { await db().auth.admin.deleteUser(data.user.id); });
  await db().from("profiles").update({ auth_user_id: data.user.id, email }).eq("id", personId).throwOnError();
  return email;
}
async function codeIn(to: string): Promise<string> {
  const { messages } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json() as { messages: { ID: string }[] };
  const mail = await (await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`)).json() as { Text: string };
  return /code is (\d{6})/.exec(mail.Text)![1];
}
const wait = async (personId: string) => (await db().from("account_deletions").select("*").eq("person_id", personId).maybeSingle()).data;
const letItAgeOut = async (personId: string) => { await db().from("account_deletions").update({ asked_at: new Date(Date.now() - 120_000).toISOString() }).eq("person_id", personId).throwOnError(); };

describe("the plan", () => {
  it("is the table of paths: alone at once; shared after seven days; a Guest elsewhere does not delay; an owner is blocked", async () => {
    const a = await ws("Alone"); const solo = await a.person("member");
    expect(await planAccountDeletion(a.actor(solo))).toMatchObject({ path: "now", blocked: null, leaving: [{ name: "Alone", role: "member", shared: false }], owned: [] });

    // Alone in a Workspace with only a Guest and a Contact besides: still at once, and the Guest's Workspace elsewhere does not matter.
    const g = await a.person("guest"); await a.contact({ email: address("contact") });
    const b = await ws("Elsewhere"); await b.person("owner"); await db().from("memberships").insert({ workspace_id: b.id, user_id: solo, role: "guest" }).throwOnError();
    const plan = await planAccountDeletion(a.actor(solo));
    expect(plan.path).toBe("now");
    expect(plan.leaving.map((w) => w.name).sort()).toEqual(["Alone", "Elsewhere"]);
    expect(g).toBeTruthy();

    // Shared as a Member and as an Admin: after seven days.
    const s = await ws("Shared"); const admin = await s.person("admin"); await s.person("owner");
    expect(await planAccountDeletion(s.actor(admin))).toMatchObject({ path: "later", waitDays: 7, blocked: null });
    const m = await ws("Shared 2"); const member = await m.person("member"); await m.person("member");
    expect((await planAccountDeletion(m.actor(member))).path).toBe("later");
  });

  it("blocks an Owner, whether the Workspace is shared or not, and lists it with the choices; no automatic succession", async () => {
    const w = await ws("Mine"); const owner = await w.person("owner"); await w.person("admin");
    const plan = await planAccountDeletion(w.actor(owner));
    expect(plan.path).toBeNull();
    expect(plan.blocked).toMatch(/own a Workspace/);
    expect(plan.owned).toEqual([{ workspaceId: w.id, name: "Mine", role: "owner", shared: true }]);
    const alone = await ws("Only me"); const solo = await alone.person("owner");
    expect((await planAccountDeletion(alone.actor(solo))).path).toBeNull();
    await signsIn(owner);
    await expect(requestAccountDeletion(w.actor(owner))).rejects.toBeInstanceOf(Refused);
    expect(await wait(owner)).toBeNull();
  });

  it("opens again after the Owner hands the Workspace over", async () => {
    const w = await ws("Handed"); const owner = await w.person("owner"); const next = await w.person("admin");
    await transferOwnership(w.actor(owner), next);
    expect(await planAccountDeletion(w.actor(owner))).toMatchObject({ path: "later", owned: [] });
  });

  it("is refused in the demo and to a key", async () => {
    const w = await ws(); const p = await w.person("member");
    await expect(planAccountDeletion({ ...w.actor(p), workspaceId: DEMO_WORKSPACE_ID })).rejects.toThrow();
    await expect(planAccountDeletion({ ...w.actor(p), key: { id: "k", scopes: [] } } as never)).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("ask, confirm and keep", () => {
  it("emails a code, confirms with it, then waits for its day, and Keep my account ends it", async () => {
    const w = await ws("Shared"); const me = await w.person("member"); await w.person("owner");
    const email = await signsIn(me);
    await requestAccountDeletion(w.actor(me));
    const code = await codeIn(email);
    expect(await myAccountDeletion(w.actor(me))).toBeNull();
    await expect(confirmAccountDeletion(w.actor(me), code === "000000" ? "000001" : "000000")).rejects.toThrow(/not right/);
    const done = await confirmAccountDeletion(w.actor(me), code);
    expect(done.path).toBe("later");
    const days = (new Date(done.runAt).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9); expect(days).toBeLessThan(7.1);
    expect(await myAccountDeletion(w.actor(me))).toMatchObject({ path: "later" });
    // Nothing changed meanwhile: still a member.
    expect((await db().from("memberships").select("role").eq("user_id", me)).data).toHaveLength(1);
    await expect(confirmAccountDeletion(w.actor(me), code)).rejects.toBeInstanceOf(Refused);
    await keepMyAccount(w.actor(me));
    expect(await myAccountDeletion(w.actor(me))).toBeNull();
    // Keeping does not reset the day's count of codes.
    expect(await wait(me)).toMatchObject({ codes_sent: 1, confirmed_at: null, path: null, run_at: null });
    await keepMyAccount(w.actor(me));
  });

  it("works for a person an Organisation has paused, who has no Workspace to act in", async () => {
    const w = await ws("Paused"); const me = await w.person("member"); await w.person("owner");
    const email = await signsIn(me);
    const unblock = await blockInOrganisationOf(w.id, me);
    // What the paused page passes: the person, and no Workspace.
    const actor = { personId: me, workspaceId: "", role: "member" as const };
    await requestAccountDeletion(actor);
    expect((await confirmAccountDeletion(actor, await codeIn(email))).path).toBe("later");
    expect(await myAccountDeletion(actor)).toMatchObject({ path: "later" });
    await keepMyAccount(actor);
    expect(await myAccountDeletion(actor)).toBeNull();
    await unblock();
  });

  it("goes at once when nothing is shared; a new code replaces the old; the gap, the tries and the expiry hold", async () => {
    const w = await ws("Alone"); const me = await w.person("member");
    const email = await signsIn(me);
    await requestAccountDeletion(w.actor(me));
    await expect(requestAccountDeletion(w.actor(me))).rejects.toThrow(/Wait a minute/);
    await letItAgeOut(me);
    await requestAccountDeletion(w.actor(me));
    const row = await wait(me);
    expect(row).toMatchObject({ tries: 0, path: null });
    const wrong = "123456";
    for (let i = 0; i < DELETION_CODE_TRIES; i++) await expect(confirmAccountDeletion(w.actor(me), wrong)).rejects.toThrow();
    await expect(confirmAccountDeletion(w.actor(me), wrong)).rejects.toThrow(/ended/);
    // The row stays: it holds the day's count of codes.
    expect(await wait(me)).toMatchObject({ codes_sent: 2 });
    await letItAgeOut(me);
    await requestAccountDeletion(w.actor(me));
    // The newest code is the one in the mailbox that works; an expired one ends.
    await db().from("account_deletions").update({ code_expires_at: new Date(Date.now() - 1000).toISOString() }).eq("person_id", me).throwOnError();
    await expect(confirmAccountDeletion(w.actor(me), wrong)).rejects.toThrow(/ended/);
    await letItAgeOut(me);
    await requestAccountDeletion(w.actor(me));
    const { messages } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json() as { messages: { ID: string; Created: string }[] };
    expect(messages.length).toBeGreaterThan(1);
    const latest = (await (await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`)).json() as { Text: string }).Text;
    const done = await confirmAccountDeletion(w.actor(me), /code is (\d{6})/.exec(latest)![1]);
    expect(done.path).toBe("now");
    expect(new Date(done.runAt).getTime()).toBeLessThan(Date.now() + 5000);
  });

  it("is refused without a sign-in address and goes with the person when they are erased", async () => {
    const w = await ws("Alone"); const me = await w.person("member");
    await expect(requestAccountDeletion(w.actor(me))).rejects.toBeInstanceOf(Refused);
    await signsIn(me);
    await requestAccountDeletion(w.actor(me));
    expect(await wait(me)).not.toBeNull();
    await db().from("profiles").delete().eq("id", me);
    expect(await wait(me)).toBeNull();
  });
});
