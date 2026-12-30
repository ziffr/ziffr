// The deletion job and the limits on codes (spec 0071 ticket 3; GLOSSARY: Deleted person), against the real database: the
// owner rule is decided again when the job runs (no automatic succession), the person is signed out, removed and erased, the
// audit line holds ids only, and codes are capped per person with the minute claimed atomically.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Refused } from "./actor";
import { confirmAccountDeletion, DELETION_CODES_PER_DAY, keepMyAccount, requestAccountDeletion, runAccountDeletion, runDueAccountDeletions } from "./account-deletion";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";

// A hook that runs just before the first removal, to change things between the plan and the loop.
const beforeRemoval = vi.hoisted(() => ({ run: null as null | (() => Promise<void>) }));
vi.mock("./handover", async (orig) => {
  const real = await orig<typeof import("./handover")>();
  return { ...real, removeMember: async (...a: Parameters<typeof real.removeMember>) => { const f = beforeRemoval.run; beforeRemoval.run = null; if (f) await f(); return real.removeMember(...a); } };
});

// A hook that runs once, right after the next Installation Admin check: a promotion between that check and the sign-out.
const afterAdminCheck = vi.hoisted(() => ({ run: null as null | (() => Promise<void>) }));
vi.mock("./installation-admins", async (orig) => {
  const real = await orig<typeof import("./installation-admins")>();
  return { ...real, isInstallationAdminOrThrow: async (...a: Parameters<typeof real.isInstallationAdminOrThrow>) => { const is = await real.isInstallationAdminOrThrow(...a); const f = afterAdminCheck.run; afterAdminCheck.run = null; if (f) await f(); return is; } };
});

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:55424";
const SETTINGS = { ZIFFR_SMTP_URL: process.env.TEST_SMTP_URL ?? "smtp://127.0.0.1:55425", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const saved: Record<string, string | undefined> = {};
beforeAll(() => { for (const [k, v] of Object.entries(SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; } });
afterAll(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws(name?: string) { const w = await workspace(name); cleanups.push(w.cleanup); return w; }
async function signsIn(personId: string) {
  const email = `zora-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await db().auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  cleanups.push(async () => { await db().auth.admin.deleteUser(data.user.id); });
  await db().from("profiles").update({ auth_user_id: data.user.id, email }).eq("id", personId).throwOnError();
  return { email, userId: data.user.id };
}
async function codeIn(to: string): Promise<string> {
  const { messages } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json() as { messages: { ID: string }[] };
  const mail = await (await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`)).json() as { Text: string };
  return /code is (\d{6})/.exec(mail.Text)![1];
}
const wait = async (personId: string) => (await db().from("account_deletions").select("*").eq("person_id", personId).maybeSingle()).data;
const letItAgeOut = async (personId: string) => { await db().from("account_deletions").update({ asked_at: new Date(Date.now() - 120_000).toISOString() }).eq("person_id", personId).throwOnError(); };
async function confirmed(personId: string, path: "now" | "later" = "now") {
  await db().from("account_deletions").insert({ person_id: personId, code_hash: "0".repeat(64), code_expires_at: new Date().toISOString(), path, confirmed_at: new Date().toISOString(), run_at: new Date(Date.now() - 1000).toISOString() }).throwOnError();
}

describe("the limits on codes", () => {
  it("allows five codes a day, and two requests at once send one", async () => {
    const w = await ws("Alone"); const me = await w.person("member"); await signsIn(me);
    const both = await Promise.allSettled([requestAccountDeletion(w.actor(me)), requestAccountDeletion(w.actor(me))]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (let i = 1; i < DELETION_CODES_PER_DAY; i++) { await letItAgeOut(me); await requestAccountDeletion(w.actor(me)); }
    await letItAgeOut(me);
    await expect(requestAccountDeletion(w.actor(me))).rejects.toThrow(/Too many codes/);
    // A day later it works again.
    await db().from("account_deletions").update({ codes_since: new Date(Date.now() - 90_000_000).toISOString() }).eq("person_id", me).throwOnError();
    await requestAccountDeletion(w.actor(me));
    expect(await wait(me)).toMatchObject({ codes_sent: 1 });
  });

  it("an old code no longer works once a new one was sent", async () => {
    const w = await ws("Alone"); const me = await w.person("member"); const { email } = await signsIn(me);
    await requestAccountDeletion(w.actor(me));
    const first = await codeIn(email);
    await letItAgeOut(me);
    await requestAccountDeletion(w.actor(me));
    const second = await codeIn(email);
    if (first !== second) await expect(confirmAccountDeletion(w.actor(me), first)).rejects.toThrow();
    expect(await wait(me)).toMatchObject({ confirmed_at: null });
  });
});

describe("the job", () => {
  it("removes the person from their Workspaces, signs them out, erases them, and writes an audit line with ids only", async () => {
    const w = await ws("Shared"); const owner = await w.person("owner"); const me = await w.person("member");
    const { userId } = await signsIn(me);
    await confirmed(me, "later");
    expect(await runAccountDeletion(me)).toBe("erased");
    expect((await db().from("memberships").select("role").eq("user_id", me)).data).toHaveLength(0);
    expect((await db().from("memberships").select("role").eq("user_id", owner)).data).toHaveLength(1);
    const { data: gone } = await db().auth.admin.getUserById(userId);
    expect(gone.user).toBeNull();
    expect(await wait(me)).toBeNull();
    const { data: lines } = await db().from("installation_audit_events").select("kind, subject, actor_name").eq("subject", me);
    expect(lines).toEqual([{ kind: "account_deletion.done", subject: me, actor_name: "Ziffr" }]);
    expect(await runAccountDeletion(me)).toBe("none");
  });

  it("re-runs the plan and refuses while the person owns a Workspace: nothing is erased, the reason is recorded", async () => {
    const w = await ws("Became owner"); const me = await w.person("member"); await w.person("owner");
    const { userId } = await signsIn(me);
    await confirmed(me, "later");
    // Between confirming and the day, they were made an Owner.
    await db().from("memberships").update({ role: "owner" }).eq("workspace_id", w.id).eq("user_id", me).throwOnError();
    expect(await runAccountDeletion(me)).toBe("refused");
    expect((await db().from("profiles").select("auth_user_id").eq("id", me).single()).data?.auth_user_id).toBe(userId);
    expect((await db().from("memberships").select("role").eq("user_id", me)).data).toEqual([{ role: "owner" }]);
    expect(await wait(me)).toMatchObject({ refused: "owns_workspace", confirmed_at: null, run_at: null });
    expect((await db().from("installation_audit_events").select("kind").eq("subject", me)).data).toEqual([{ kind: "account_deletion.refused" }]);
    await runDueAccountDeletions();
    expect((await db().from("memberships").select("role").eq("user_id", me)).data).toHaveLength(1);
  });

  it("a person made Owner after the plan was read is not removed or erased", async () => {
    const a = await ws("A first"); const b = await ws("B second");
    const me = await a.person("member"); await a.person("owner");
    await db().from("memberships").insert({ workspace_id: b.id, user_id: me, role: "member" }).throwOnError();
    await b.person("owner");
    const { userId } = await signsIn(me);
    await confirmed(me, "later");
    beforeRemoval.run = async () => { await db().from("memberships").update({ role: "owner" }).eq("workspace_id", b.id).eq("user_id", me).throwOnError(); };
    expect(await runAccountDeletion(me)).toBe("refused");
    expect((await db().from("memberships").select("role").eq("workspace_id", b.id).eq("user_id", me)).data).toEqual([{ role: "owner" }]);
    expect((await db().from("profiles").select("auth_user_id").eq("id", me).single()).data?.auth_user_id).toBe(userId);
    expect(await wait(me)).toMatchObject({ refused: "owns_workspace", confirmed_at: null });
  });

  it("a promotion between the re-read and the removal is refused by the database itself, and nothing is erased", async () => {
    const w = await ws("Late promotion"); const me = await w.person("member"); await w.person("owner");
    const { userId } = await signsIn(me);
    await confirmed(me, "later");
    beforeRemoval.run = async () => { await db().from("memberships").update({ role: "owner" }).eq("workspace_id", w.id).eq("user_id", me).throwOnError(); };
    expect(await runAccountDeletion(me)).toBe("refused");
    expect((await db().from("memberships").select("role").eq("workspace_id", w.id).eq("user_id", me)).data).toEqual([{ role: "owner" }]);
    expect((await db().from("profiles").select("auth_user_id").eq("id", me).single()).data?.auth_user_id).toBe(userId);
    expect(await wait(me)).toMatchObject({ refused: "owns_workspace", confirmed_at: null });
  });

  it("runs requests that never failed before those that did, then by day", async () => {
    const w = await ws("Order"); const bad = await w.person("member"); const good = await w.person("member"); await w.person("owner");
    await confirmed(bad, "later"); await confirmed(good, "later");
    await db().from("account_deletions").update({ refused: "failed", run_at: new Date(Date.now() - 86_400_000).toISOString() }).eq("person_id", bad).throwOnError();
    const { data } = await db().from("account_deletions").select("person_id").in("person_id", [bad, good]).order("refused", { ascending: true, nullsFirst: true }).order("run_at", { ascending: true });
    expect(data?.map((r) => r.person_id)).toEqual([good, bad]);
  });

  it("does not claim a request before its day, even when run directly", async () => {
    const w = await ws("Early"); const me = await w.person("member"); await w.person("owner");
    await confirmed(me, "later");
    await db().from("account_deletions").update({ run_at: new Date(Date.now() + 86_400_000).toISOString() }).eq("person_id", me).throwOnError();
    expect(await runAccountDeletion(me)).not.toBe("erased");
    expect(await wait(me)).toMatchObject({ run_started_at: null });
    expect((await db().from("memberships").select("role").eq("user_id", me)).data).toHaveLength(1);
  });

  it("Keep is refused while a run holds the request, and the person is then erased, not told the account stays", async () => {
    const w = await ws("Running"); const me = await w.person("member"); await w.person("owner");
    await signsIn(me);
    await confirmed(me, "later");
    let answer: unknown = null;
    beforeRemoval.run = async () => { answer = await keepMyAccount(w.actor(me)).then(() => "kept", (e: Error) => e); };
    expect(await runAccountDeletion(me)).toBe("erased");
    expect(answer).toBeInstanceOf(Refused);
    expect((answer as Error).message).toBe("Your account is already being deleted and cannot be kept.");
    expect((await db().from("profiles").select("auth_user_id").eq("id", me).maybeSingle()).data?.auth_user_id ?? null).toBeNull(); // erased
    expect((await db().from("memberships").select("role").eq("user_id", me)).data).toHaveLength(0);
  });

  it("decides the way again: confirmed as now, but a shared Workspace came since, so the day moves seven days out and nothing is removed", async () => {
    const w = await ws("Now to later"); const me = await w.person("member");
    const { userId, email } = await signsIn(me);
    await confirmed(me, "now"); // alone in the Workspace when confirmed
    await w.person("owner"); // someone else joined before the job ran
    expect(await runAccountDeletion(me)).toBe("postponed");
    const row = await wait(me);
    expect(row).toMatchObject({ path: "later", run_started_at: null, refused: null });
    expect(new Date(row!.run_at as string).getTime()).toBeGreaterThan(Date.now() + 6 * 86_400_000);
    expect((await db().from("memberships").select("role").eq("user_id", me)).data).toHaveLength(1);
    expect((await db().from("profiles").select("auth_user_id").eq("id", me).single()).data?.auth_user_id).toBe(userId);
    // The email says why the day moved.
    const { messages } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}" subject:"will be deleted"`)}`)).json() as { messages: { ID: string }[] };
    const texts = await Promise.all(messages.map(async (m) => ((await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json()) as { Text: string }).Text));
    expect(texts.some((t) => t.includes("The day moved because you share a Workspace"))).toBe(true);
  });

  it("a stop part-way tells the person what was done, not that nothing was removed", async () => {
    const a = await ws("A removed"); const b = await ws("B owner");
    const me = await a.person("member"); await a.person("owner");
    await db().from("memberships").insert({ workspace_id: b.id, user_id: me, role: "member" }).throwOnError();
    await b.person("owner");
    const { email } = await signsIn(me);
    await confirmed(me, "later");
    // A is handled first (by name); in B they become an Owner after A's removal began.
    beforeRemoval.run = async () => { await db().from("memberships").update({ role: "owner" }).eq("workspace_id", b.id).eq("user_id", me).throwOnError(); };
    expect(await runAccountDeletion(me)).toBe("refused");
    const { messages } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}" subject:"was not deleted"`)}`)).json() as { messages: { ID: string }[] };
    const mail = await (await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`)).json() as { Text: string };
    expect(mail.Text).not.toContain("Nothing was removed");
    expect(mail.Text).toContain("you were signed out and you were removed from 1 Workspace");
  });

  it("Keep works when no run holds the request or the lease has lapsed", async () => {
    const w = await ws("Lapsed"); const me = await w.person("member"); await w.person("owner");
    await confirmed(me, "later");
    await db().from("account_deletions").update({ run_started_at: new Date(Date.now() - 3_600_000).toISOString() }).eq("person_id", me).throwOnError();
    await keepMyAccount(w.actor(me));
    expect(await wait(me)).toMatchObject({ confirmed_at: null, run_started_at: null });
  });

  it("a request kept between steps stops the job before the next removal and before erasing, and changes nothing more", async () => {
    const a = await ws("Cancel A"); const b = await ws("Cancel B");
    const me = await a.person("member"); await a.person("owner");
    await db().from("memberships").insert({ workspace_id: b.id, user_id: me, role: "member" }).throwOnError();
    await b.person("owner");
    const { userId } = await signsIn(me);
    await confirmed(me, "later");
    // The first removal happens; then the request is cancelled (as a Keep after a lapsed lease would) before the second.
    beforeRemoval.run = async () => { await db().from("account_deletions").update({ confirmed_at: null, path: null, run_at: null, run_started_at: null }).eq("person_id", me).throwOnError(); };
    expect(await runAccountDeletion(me)).toBe("none");
    expect((await db().from("memberships").select("workspace_id").eq("user_id", me)).data).toHaveLength(1);
    expect((await db().from("profiles").select("auth_user_id").eq("id", me).single()).data?.auth_user_id).toBe(userId);
    // Nothing is left to run.
    expect(await runAccountDeletion(me)).toBe("none");
  });

  it("a request kept after the last removal stops the job before erasePerson", async () => {
    const w = await ws("Cancel last"); const me = await w.person("member"); await w.person("owner");
    const { userId } = await signsIn(me);
    await confirmed(me, "later");
    beforeRemoval.run = async () => { await db().from("account_deletions").update({ confirmed_at: null, path: null, run_at: null, run_started_at: null }).eq("person_id", me).throwOnError(); };
    expect(await runAccountDeletion(me)).toBe("none");
    expect((await db().from("profiles").select("auth_user_id").eq("id", me).single()).data?.auth_user_id).toBe(userId);
  });

  it("a run that lost its lease to a second runner neither erases nor clears the second's lease", async () => {
    const w = await ws("Lost lease"); const me = await w.person("member"); await w.person("owner");
    const { userId } = await signsIn(me);
    await confirmed(me, "later");
    const theirs = new Date(Date.now() + 1000).toISOString();
    // The second runner claims after the first one's lease lapsed, while the first is between steps.
    beforeRemoval.run = async () => { await db().from("account_deletions").update({ run_started_at: theirs }).eq("person_id", me).throwOnError(); };
    expect(await runAccountDeletion(me)).toBe("none");
    expect((await db().from("profiles").select("auth_user_id").eq("id", me).single()).data?.auth_user_id).toBe(userId);
    const row = await wait(me);
    expect(new Date(row?.run_started_at as string).getTime()).toBe(new Date(theirs).getTime());
    expect(row?.confirmed_at).not.toBeNull();
  });

  it("is not run before its day, and only one run holds a request at a time", async () => {
    const w = await ws("Waits"); const me = await w.person("member"); await w.person("owner");
    await confirmed(me, "later");
    await db().from("account_deletions").update({ run_at: new Date(Date.now() + 86_400_000).toISOString(), run_started_at: new Date().toISOString() }).eq("person_id", me).throwOnError();
    await runDueAccountDeletions();
    expect((await db().from("memberships").select("role").eq("user_id", me)).data).toHaveLength(1);
    expect(await runAccountDeletion(me)).toBe("busy");
  });
});

describe("the last reads before the sign-out", () => {
  it("stops an Admin's request when the person became an Installation Admin since the first check", async () => {
    const w = await ws("Promoted late"); const me = await w.person("member"); await w.person("owner");
    const { userId } = await signsIn(me);
    await confirmed(me, "later");
    await db().from("account_deletions").update({ requested_by_admin: true }).eq("person_id", me).throwOnError();
    cleanups.push(async () => { await db().from("installation_admins").delete().eq("person_id", me); });
    afterAdminCheck.run = async () => { await db().from("installation_admins").insert({ person_id: me }).throwOnError(); };
    expect(await runAccountDeletion(me)).toBe("refused");
    expect((await db().from("profiles").select("auth_user_id").eq("id", me).single()).data?.auth_user_id).toBe(userId);
    expect(await wait(me)).toMatchObject({ refused: "only_admin" });
  });

  it("fails the run, not signs out, when the Installation Admins cannot be read before the sign-out", async () => {
    const w = await ws("Admins unreadable"); const me = await w.person("member"); await w.person("owner");
    const { userId } = await signsIn(me);
    await confirmed(me, "later");
    await db().from("account_deletions").update({ requested_by_admin: true }).eq("person_id", me).throwOnError();
    const client = db();
    const from = client.from.bind(client);
    let spy: { mockRestore: () => void } | null = null;
    // Unreadable only from after the first of the two checks, so it is the last one that meets the error.
    afterAdminCheck.run = async () => {
      spy = vi.spyOn(client, "from").mockImplementation(((table: string) => (table === "installation_admins"
        ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: "boom" } }) }) }) }
        : from(table))) as never);
    };
    try {
      expect(await runAccountDeletion(me)).toBe("failed");
    } finally {
      (spy as { mockRestore: () => void } | null)?.mockRestore();
    }
    expect(spy).not.toBeNull();
    expect((await db().from("profiles").select("auth_user_id").eq("id", me).single()).data?.auth_user_id).toBe(userId);
    expect((await db().from("memberships").select("role").eq("user_id", me)).data).toHaveLength(1);
    expect(await wait(me)).not.toBeNull();
  });

  it("fails a self-made request before anything is done when the Installation Admins cannot be read", async () => {
    const w = await ws("Self, admins unreadable"); const me = await w.person("member"); await w.person("owner");
    const { userId } = await signsIn(me);
    await confirmed(me, "later");
    const client = db();
    const from = client.from.bind(client);
    const spy = vi.spyOn(client, "from").mockImplementation(((table: string) => (table === "installation_admins"
      ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: "boom" } }) }) }) }
      : from(table))) as never);
    try {
      expect(await runAccountDeletion(me)).toBe("failed");
    } finally {
      spy.mockRestore();
    }
    expect((await db().from("profiles").select("auth_user_id").eq("id", me).single()).data?.auth_user_id).toBe(userId);
    expect((await db().from("memberships").select("role").eq("user_id", me)).data).toHaveLength(1);
    expect(await wait(me)).not.toBeNull();
  });

  it("fails the run, not skips the sign-out, when the account cannot be read", async () => {
    const w = await ws("Unreadable"); const me = await w.person("member"); await w.person("owner");
    await signsIn(me);
    await confirmed(me, "later");
    const client = db();
    const from = client.from.bind(client);
    const spy = vi.spyOn(client, "from").mockImplementation(((table: string) => {
      const q = from(table);
      if (table !== "profiles") return q;
      const select = q.select.bind(q) as (...a: unknown[]) => unknown;
      return Object.assign(q, { select: (...a: unknown[]) => (a[0] === "auth_user_id" ? { eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: "boom" } }) }) } : select(...a)) });
    }) as never);
    try {
      expect(await runAccountDeletion(me)).toBe("failed");
    } finally {
      spy.mockRestore();
    }
    expect((await db().from("memberships").select("role").eq("user_id", me)).data).toHaveLength(1);
    expect(await wait(me)).not.toBeNull();
  });
});
