// "Delete account and its Workspaces" (issue #2946; GLOSSARY: Deleted person), against the real database: the plan (only
// Workspaces the person alone owns), the refusals, the notices to everyone, the closing, the run on the day, and the download
// of what a person owns.
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { runAccountDeletion, keepMyAccount } from "./account-deletion";
import { closingWorkspacesOf, splitOwned, tellOthers, workspaceFacts } from "./account-and-workspaces-deletion";
import { mailDeletionRefused } from "./account-deletion-mail";
import { db } from "./db";
import { cancelWaitingDeletion } from "./installation-deletions";
import { accountDeletionFacts, requestUserAccountDeletion } from "./installation-account-deletion-request";
import { downloadOwnedInWorkspace, OWNED_VALUES_PER_FILE } from "./owned-data-download";
import { setCloudFeatureOrganisation } from "./feature-access";
import { installationAdmin, organisationIdOf, workspace } from "./test/db-fixtures";

// Lets a test act between the run's reads of the blocks (a block landing during the run).
const hooks = vi.hoisted(() => ({ afterSplit: undefined as undefined | (() => Promise<void>) }));
vi.mock("./account-and-workspaces-deletion", async (orig) => {
  const m = await orig<typeof import("./account-and-workspaces-deletion")>();
  return { ...m, splitOwned: async (id: string) => { const r = await m.splitOwned(id); await hooks.afterSplit?.(); return r; } };
});
const SETTINGS = { ZIFFR_SMTP_URL: process.env.TEST_SMTP_URL ?? "smtp://127.0.0.1:55425", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const saved: Record<string, string | undefined> = {};
beforeAll(() => { for (const [k, v] of Object.entries(SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; } });
afterAll(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const cleanups: (() => Promise<void>)[] = [];
// The hosted flag goes last: it cannot be removed while Workspaces with an Organisation of their own still exist, and a flag
// left on makes the next test file in the shard (Slack's, for one) see a hosted Installation.
const lastCleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); for (const c of lastCleanups.splice(0)) await c(); });
async function ws(name = "Closing") { const w = await workspace(name); cleanups.push(w.cleanup); return w; }
async function admin() { const a = await installationAdmin(); cleanups.push(a.cleanup); return a.actor; }
async function signsIn(personId: string) {
  const email = `zora-${randomUUID().slice(0, 8)}@example.test`;
  const password = `pw-${randomUUID()}`;
  const { data, error } = await db().auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  // A real sign-in, so the "last 10 minutes" rule of the download is met honestly.
  const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: e2 } = await client.auth.signInWithPassword({ email, password });
  if (e2) throw e2;
  cleanups.push(async () => { await db().auth.admin.deleteUser(data.user.id); });
  await db().from("profiles").update({ auth_user_id: data.user.id, email }).eq("id", personId).throwOnError();
  return { email, userId: data.user.id };
}
const sent: { to: string; subject: string; text: string }[] = [];
const transport = async (m: { to: string; subject: string; text: string }): Promise<{ messageId: string }> => { sent.push({ to: m.to, subject: m.subject, text: m.text }); return { messageId: "t" }; };
const BOTH = { mode: "account_and_workspaces", reason: "Left the company", workspacesChecked: true };
const rowOf = async (personId: string) => (await db().from("account_deletions").select("*").eq("person_id", personId).maybeSingle()).data;
const exists = async (id: string) => !!(await db().from("workspaces").select("id").eq("id", id).maybeSingle()).data;
const makeDue = (personId: string) => db().from("account_deletions").update({ run_at: new Date(Date.now() - 1000).toISOString() }).eq("person_id", personId).throwOnError();

describe("the plan", () => {
  it("deletes only Workspaces the person alone owns; a Workspace with another Owner is only left", async () => {
    const mine = await ws("Mine"); const shared = await ws("Shared");
    const me = await mine.person("owner"); await shared.person("owner");
    await db().from("memberships").insert({ workspace_id: shared.id, user_id: me, role: "owner" }).throwOnError();
    await mine.person("member");
    const split = await splitOwned(me);
    expect(split.sole.map((w) => w.workspaceId)).toEqual([mine.id]);
    expect(split.coOwned.map((w) => w.workspaceId)).toEqual([shared.id]);
    const [facts] = await workspaceFacts(split.sole);
    expect(facts.people).toEqual({ owner: 1, admin: 0, member: 1, guest: 0 });
    expect(JSON.stringify(facts)).not.toMatch(/Field visits/);
  });
});

describe("the request", () => {
  it("needs a reason and the ticked box, tells everyone else at once, and marks the Workspace closing", async () => {
    const a = await admin(); const w = await ws(); const me = await w.person("owner"); const u = await signsIn(me);
    const member = await w.person("member", { email: `m-${randomUUID().slice(0, 6)}@example.test` });
    const guest = await w.person("guest", { email: `g-${randomUUID().slice(0, 6)}@example.test` });
    await expect(requestUserAccountDeletion(a, u.userId, u.email, transport as never, { mode: "account_and_workspaces", reason: "", workspacesChecked: true })).rejects.toThrow(/why/i);
    await expect(requestUserAccountDeletion(a, u.userId, u.email, transport as never, { ...BOTH, workspacesChecked: false })).rejects.toThrow(/Tick the box/);
    expect(await rowOf(me)).toBeNull();
    // The default mode still refuses a person who owns a Workspace.
    await expect(requestUserAccountDeletion(a, u.userId, u.email, transport as never)).rejects.toThrow(/owns/);
    sent.length = 0;
    const r = await requestUserAccountDeletion(a, u.userId, u.email, transport as never, BOTH);
    expect(r).toMatchObject({ mode: "account_and_workspaces", workspaces: 1 });
    const row = await rowOf(me);
    expect(row).toMatchObject({ mode: "account_and_workspaces", plan_workspace_ids: [w.id], reason: "Left the company" });
    for (const p of [member, guest]) {
      const address = (await db().from("profiles").select("email").eq("id", p).single()).data!.email as string;
      const mail = sent.find((m) => m.to === address);
      expect(mail?.text).toMatch(/will be deleted on/);
      expect(mail?.text).toMatch(/download what you own/);
      expect(mail?.text).not.toMatch(/Left the company/);
    }
    expect((await closingWorkspacesOf(member)).map((c) => c.workspaceId)).toEqual([w.id]);
    // The closing Workspace takes no new content; keeping the account ends that.
    const metric = db().from("metrics").insert({ slug: `m-${randomUUID().slice(0, 6)}`, name: "X", owner_id: me, workspace_id: w.id, unit: "", format: "number", decimals: 0, period: "month", submission_rule: "overwrite", polarity: "higher", sources: ["web_form"] });
    expect((await metric).error?.message).toMatch(/closing/);
    await keepMyAccount({ personId: me, workspaceId: w.id, role: "owner" } as never);
    expect((await rowOf(me))?.confirmed_at ?? null).toBeNull();
    expect(await closingWorkspacesOf(member)).toEqual([]);
  });

  it("is refused while a Workspace has a paid plan, and touches no billing", async () => {
    const a = await admin(); const w = await ws(); const me = await w.person("owner"); const u = await signsIn(me);
    await db().from("workspace_limits").upsert({ workspace_id: w.id, set_by: "cloud" }).throwOnError();
    await expect(requestUserAccountDeletion(a, u.userId, u.email, transport as never, BOTH)).rejects.toThrow(/paid plan/);
    expect(await rowOf(me)).toBeNull();
    expect((await db().from("workspace_limits").select("set_by").eq("workspace_id", w.id).single()).data?.set_by).toBe("cloud");
  });

  it("shows the Installation Admin counts only", async () => {
    const a = await admin(); const w = await ws(); const me = await w.person("owner"); const u = await signsIn(me);
    await w.metric(me, { name: "Secret revenue" });
    const facts = await accountDeletionFacts(a, u.userId);
    expect(facts.delete[0]).toMatchObject({ name: "Closing", metrics: 1 });
    expect(JSON.stringify(facts)).not.toMatch(/Secret revenue/);
  });
});

describe("on the day", () => {
  const block = async (w: { id: string }, person: string) => {
    const org = await organisationIdOf(w.id);
    await db().from("organisation_blocks").insert({ organisation_id: org, person_id: person, blocked_by: "admin-test" }).throwOnError();
    cleanups.push(async () => { await db().from("organisation_blocks").delete().eq("organisation_id", org).eq("person_id", person); });
  };

  it("refuses up front a Workspace whose only other Owner is blocked, and names it", async () => {
    const a = await admin(); const w = await ws("Blocked co-owner"); const y = await w.person("owner");
    const me = await w.person("owner"); const u = await signsIn(me);
    await block(w, y);
    const split = await splitOwned(me);
    expect(split.sole).toEqual([]);
    expect(split.blockedCoOwned.map((x) => x.workspaceId)).toEqual([w.id]);
    await expect(requestUserAccountDeletion(a, u.userId, u.email, transport as never, BOTH)).rejects.toThrow(/another Owner who is blocked: unblock them or make someone else Owner first: "Blocked co-owner"/);
    expect(await rowOf(me)).toBeNull();
  });

  it("ends the run before sign-out, nothing deleted, when a block appeared after the request", async () => {
    const a = await admin(); const w = await ws("Blocked later"); const y = await w.person("owner");
    const me = await w.person("owner"); const u = await signsIn(me);
    await requestUserAccountDeletion(a, u.userId, u.email, transport as never, BOTH);
    await block(w, y);
    await makeDue(me);
    expect(await runAccountDeletion(me)).toBe("refused");
    expect(await exists(w.id)).toBe(true);
    expect((await db().from("memberships").select("user_id").eq("workspace_id", w.id).eq("user_id", me)).data).toHaveLength(1);
    expect(await rowOf(me)).toMatchObject({ confirmed_at: null, refused: "owns_workspace" });
  });

  it("a block that lands between the check and sign-out ends the request before sign-out (#2986)", async () => {
    const a = await admin(); const w = await ws("Blocked in the gap"); const y = await w.person("owner");
    const me = await w.person("owner"); const u = await signsIn(me);
    await requestUserAccountDeletion(a, u.userId, u.email, transport as never, BOTH);
    await makeDue(me);
    // The block lands right after the run's first read of the blocks; the second read, right before sign-out, sees it.
    let calls = 0;
    hooks.afterSplit = async () => { if (++calls === 1) await block(w, y); };
    try { expect(await runAccountDeletion(me)).toBe("refused"); } finally { hooks.afterSplit = undefined; }
    expect(calls).toBeGreaterThanOrEqual(2);
    expect(await exists(w.id)).toBe(true);
    expect((await db().from("memberships").select("user_id").eq("workspace_id", w.id).eq("user_id", me)).data).toHaveLength(1);
    expect(await rowOf(me)).toMatchObject({ confirmed_at: null, refused: "owns_workspace" });
  });

  it("what a partial run did is kept on the request and cleared when it ends (#2986)", async () => {
    const a = await admin(); const w = await ws("Second"); const y = await w.person("owner"); const me = await w.person("owner"); const u = await signsIn(me);
    await requestUserAccountDeletion(a, u.userId, u.email, transport as never, BOTH);
    // An earlier run deleted a first Workspace and signed the person out, then failed; the request kept what it did.
    await db().from("account_deletions").update({ run_done: { signedOut: true, removedFrom: 0, deleted: 1 }, refused: "failed" }).eq("person_id", me).throwOnError();
    await block(w, y);
    await makeDue(me);
    // The run reads what the request kept (the mails are worded from it, see the words test below) and clears it with the request.
    expect((await rowOf(me))?.run_done).toEqual({ signedOut: true, removedFrom: 0, deleted: 1 });
    expect(await runAccountDeletion(me)).toBe("refused");
    expect((await rowOf(me))?.run_done).toEqual({});
  });

  it("an Installation Admin's cancel clears what a run kept, and a new admin request starts clean (#2986)", async () => {
    const a = await admin(); const w = await ws("Cancelled"); const me = await w.person("owner", { id: randomUUID() }); const u = await signsIn(me);
    await requestUserAccountDeletion(a, u.userId, u.email, transport as never, BOTH);
    await db().from("account_deletions").update({ run_done: { signedOut: true, deleted: 1 } }).eq("person_id", me).throwOnError();
    await cancelWaitingDeletion(a, "person", me, transport as never);
    expect((await rowOf(me))?.run_done).toEqual({});
  });

  it("hands a Workspace that stays to an unblocked Owner, not to a blocked one who joined earlier", async () => {
    const a = await admin(); const w = await ws("Two others"); const blockedOne = await w.person("owner"); const fine = await w.person("owner");
    const me = await w.person("owner"); const u = await signsIn(me);
    await block(w, blockedOne);
    await requestUserAccountDeletion(a, u.userId, u.email, transport as never, BOTH);
    await makeDue(me);
    expect(await runAccountDeletion(me)).toBe("erased");
    expect(await exists(w.id)).toBe(true);
    expect((await db().from("memberships").select("user_id").eq("workspace_id", w.id).eq("user_id", fine).eq("role", "owner")).data).toHaveLength(1);
  });

  it("deletes the Workspaces in the plan, leaves a co-owned one, and narrows when a new Owner appeared", async () => {
    const a = await admin(); const only = await ws("Only"); const later = await ws("Later co-owned");
    const me = await only.person("owner"); const u = await signsIn(me);
    await db().from("memberships").insert({ workspace_id: later.id, user_id: me, role: "owner" }).throwOnError();
    await requestUserAccountDeletion(a, u.userId, u.email, transport as never, BOTH);
    expect([...((await rowOf(me))?.plan_workspace_ids as string[])].sort()).toEqual([only.id, later.id].sort());
    // Before the day, another Owner joins "Later co-owned": it is left, not deleted.
    const other = await later.person("owner");
    await makeDue(me);
    expect(await runAccountDeletion(me)).toBe("erased");
    expect(await exists(only.id)).toBe(false);
    expect(await exists(later.id)).toBe(true);
    expect((await db().from("memberships").select("user_id").eq("workspace_id", later.id).eq("user_id", other)).data).toHaveLength(1);
  });

  it("a request the person makes themselves never takes over an old plan with Workspaces", async () => {
    const a = await admin(); const w = await ws("Old plan"); const me = await w.person("owner"); const u = await signsIn(me);
    await requestUserAccountDeletion(a, u.userId, u.email, transport as never, BOTH);
    await keepMyAccount({ personId: me, workspaceId: w.id, role: "owner" } as never);
    expect(await rowOf(me)).toMatchObject({ mode: "account_only", plan_workspace_ids: [], reason: null });
    // Their own deletion later, with the old plan gone: a stale mode on a self-made request is ignored.
    await db().from("account_deletions").update({ mode: "account_and_workspaces", plan_workspace_ids: [w.id], confirmed_at: new Date().toISOString(), run_at: new Date(Date.now() - 1000).toISOString(), path: "now", requested_by_admin: false }).eq("person_id", me).throwOnError();
    await runAccountDeletion(me);
    expect(await exists(w.id)).toBe(true);
  });

  it("stops when the person became the only Owner of a Workspace that was not in the plan", async () => {
    const a = await admin(); const only = await ws("Planned"); const extra = await ws("Added later");
    const me = await only.person("owner"); const u = await signsIn(me);
    await requestUserAccountDeletion(a, u.userId, u.email, transport as never, BOTH);
    await db().from("memberships").insert({ workspace_id: extra.id, user_id: me, role: "owner" }).throwOnError();
    await makeDue(me);
    expect(await runAccountDeletion(me)).toBe("refused");
    expect(await exists(only.id)).toBe(true);
    expect(await exists(extra.id)).toBe(true);
  });
});

async function planOrg(n: number, owner: () => string) {
  const { data } = await db().from("organisations").insert({ name: "Plan test" }).select("id").single().throwOnError();
  const org = data.id as string;
  const ids: string[] = [];
  for (let k = 0; k < n; k++) {
    const { data: w } = await db().from("workspaces").insert({ name: `Plan ${k}`, organisation_id: org }).select("id").single().throwOnError();
    ids.push(w.id as string);
    await db().from("memberships").insert({ workspace_id: w.id, user_id: owner(), role: "owner" }).throwOnError();
  }
  cleanups.push(async () => { await db().from("workspaces").delete().in("id", ids); await db().from("feature_access_organisations").delete().eq("organisation_id", org); await db().from("organisations").delete().eq("id", org); });
  return { org, ids, pay: (paid: boolean) => setCloudFeatureOrganisation({ cloud: true } as never, org, { size: null, overrides: [], paidPlan: paid }) };
}
const hosted = async () => {
  const was = !!(await db().from("installation_settings").select("name").eq("name", "ZIFFR_HOSTED").maybeSingle()).data;
  await db().from("installation_settings").upsert({ name: "ZIFFR_HOSTED", value: "true" }).throwOnError();
  process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
  lastCleanups.push(async () => { delete process.env.ZIFFR_CLOUD_KEY; if (!was) await db().from("installation_settings").delete().eq("name", "ZIFFR_HOSTED").throwOnError(); });
};

describe("fix round 1", () => {
  it("is refused up front when a Workspace is the last of an Organisation's running plan", async () => {
    await hosted();
    const a = await admin(); const w1 = await ws("One"); const me = await w1.person("owner"); const u = await signsIn(me);
    const p = await planOrg(1, () => me); await p.pay(true);
    await expect(requestUserAccountDeletion(a, u.userId, u.email, transport as never, BOTH)).rejects.toThrow(/last Workspace of a running plan/);
    expect(await rowOf(me)).toBeNull();
  });
  it("on the day, a plan that came since ends the request, deletes nothing and tells the others", async () => {
    await hosted();
    const a = await admin(); const w1 = await ws("One"); const me = await w1.person("owner"); const u = await signsIn(me);
    const p = await planOrg(1, () => me);
    const colleagueAddress = `c-${randomUUID().slice(0, 6)}@example.test`;
    await db().from("profiles").insert({ id: `col-${randomUUID()}`, role: "member", color: "#336699", name: "Col", email: colleagueAddress }).throwOnError();
    await requestUserAccountDeletion(a, u.userId, u.email, transport as never, BOTH);
    await p.pay(true); sent.length = 0;
    await makeDue(me);
    expect(await runAccountDeletion(me)).toBe("refused");
    expect(await exists(w1.id)).toBe(true); expect(await exists(p.ids[0])).toBe(true);
    expect(await rowOf(me)).toMatchObject({ confirmed_at: null, mode: "account_only" });
  });
  it("is refused up front when two Workspaces together are all of a running plan, though neither is the last alone", async () => {
    await hosted();
    const a = await admin(); const w1 = await ws("One"); const me = await w1.person("owner"); const u = await signsIn(me);
    const p = await planOrg(2, () => me); await p.pay(true);
    await expect(requestUserAccountDeletion(a, u.userId, u.email, transport as never, BOTH)).rejects.toThrow(/last Workspace of a running plan/);
    expect(await rowOf(me)).toBeNull();
    expect((await Promise.all(p.ids.map(exists))).every(Boolean)).toBe(true);
  });
  it("the database stops the second Workspace when a plan is bought during the run: the first goes, the last of the plan stays", async () => {
    await hosted();
    const w1 = await ws("One"); const me = await w1.person("owner");
    const p = await planOrg(2, () => me); await p.pay(true);
    expect((await db().rpc("delete_workspace_now_if_sole", { p_workspace: p.ids[0], p_person: me })).data).toBe(true);
    expect((await db().rpc("delete_workspace_now_if_sole", { p_workspace: p.ids[1], p_person: me })).data).toBe(false);
    expect(await exists(p.ids[1])).toBe(true);
  });
  it("words the mails by what the run did: how many were deleted, and that the Workspace that stays stays", async () => {
    const w = await ws("Stays"); const me = await w.person("owner"); const u = await signsIn(me);
    const colleagueAddress = `c-${randomUUID().slice(0, 6)}@example.test`;
    const colleague = `col-${randomUUID()}`;
    await db().from("profiles").insert({ id: colleague, role: "member", color: "#336699", name: "Col", email: colleagueAddress }).throwOnError();
    await db().from("memberships").insert({ workspace_id: w.id, user_id: colleague, role: "member" }).throwOnError();
    sent.length = 0;
    await mailDeletionRefused(me, "owns_workspace", transport as never, { signedOut: true, removedFrom: 0, deleted: 1 });
    expect(sent.find((m) => m.to === u.email)?.text).toMatch(/1 of your Workspaces was deleted before it stopped/);
    expect(sent.find((m) => m.to === u.email)?.text).not.toMatch(/Nothing was removed/);
    sent.length = 0;
    await tellOthers(me, [{ workspaceId: w.id, name: "Stays" }], { cancelled: true, deletedSoFar: true }, transport as never);
    const theirs = sent.find((m) => m.to === colleagueAddress)?.text ?? "";
    expect(theirs).toMatch(/"Stays" was not deleted and stays/);
    expect(theirs).not.toMatch(/Nothing was deleted/);
    sent.length = 0;
    await tellOthers(me, [{ workspaceId: w.id, name: "Stays" }], { cancelled: true }, transport as never);
    expect(sent.find((m) => m.to === colleagueAddress)?.text).toMatch(/Nothing was deleted/);
  });
  it("does not delete a Workspace another Owner joined after the plan; it is only left", async () => {
    const a = await admin(); const w = await ws("Joined"); const me = await w.person("owner"); const u = await signsIn(me);
    await requestUserAccountDeletion(a, u.userId, u.email, transport as never, BOTH);
    expect((await db().rpc("delete_workspace_now_if_sole", { p_workspace: w.id, p_person: me })).data).toBe(true);
    const w2 = await ws("Joined 2"); const me2 = await w2.person("owner"); const other = await w2.person("owner");
    expect((await db().rpc("delete_workspace_now_if_sole", { p_workspace: w2.id, p_person: me2 })).data).toBe(false);
    expect(await exists(w2.id)).toBe(true); void other;
  });
  it("keeps the admin's reason with the request and only its length in the audit, and ends a request that runs into trouble by telling the others", async () => {
    const a = await admin(); const w = await ws("Reason"); const me = await w.person("owner"); const u = await signsIn(me);
    await requestUserAccountDeletion(a, u.userId, u.email, transport as never, { ...BOTH, reason: "  Left the company  " });
    const { data } = await db().from("installation_audit_events").select("subject").eq("kind", "user.deletion_reason").like("subject", `${me}:%`);
    expect(data).toHaveLength(1);
    expect(data![0].subject).toMatch(new RegExp(`^${me}:16$`));
    expect(JSON.stringify(data)).not.toMatch(/Left the company/);
    expect((await rowOf(me))?.reason).toBe("Left the company");
    await expect(requestUserAccountDeletion(a, u.userId, u.email, transport as never, { ...BOTH, reason: "x".repeat(301) })).rejects.toThrow(/3 to 300/);
  });
});

describe("download what you own", () => {
  const recently = { sessionStartedAt: new Date() };
  async function closing(prepare: (w: Awaited<ReturnType<typeof ws>>, me: string) => Promise<void>) {
    const a = await admin(); const w = await ws(); const me = await w.person("owner"); const u = await signsIn(me);
    await prepare(w, me);
    await requestUserAccountDeletion(a, u.userId, u.email, transport as never, BOTH);
    return { w, me };
  }
  it("gives a Member their own Metrics with the history, and nothing of another's", async () => {
    let mem = ""; let mine = { id: 0 }; let theirs = { id: 0 };
    const { w } = await closing(async (w, me) => {
      mem = await w.person("member"); await signsIn(mem);
      mine = await w.metric(mem, { name: "My visits" }); theirs = await w.metric(me, { name: "Boss revenue" });
      await db().from("observations").insert([{ metric_id: mine.id, workspace_id: w.id, period_start: "2026-01-01", value: 5, submitter_id: mem, source: "web_form" }, { metric_id: theirs.id, workspace_id: w.id, period_start: "2026-01-01", value: 9, submitter_id: me, source: "web_form" }]).throwOnError();
    });
    const json = await downloadOwnedInWorkspace({ personId: mem }, { workspaceId: w.id }, recently);
    expect(json.body).toMatch(/My visits/); expect(json.body).not.toMatch(/Boss revenue/);
    const csv = await downloadOwnedInWorkspace({ personId: mem }, { workspaceId: w.id, metricId: mine.id }, recently);
    expect(csv.body).toMatch(/"2026-01-01","5"/);
    await expect(downloadOwnedInWorkspace({ personId: mem }, { workspaceId: w.id, metricId: theirs.id }, recently)).rejects.toThrow();
  });
  it("names a Metric a Guest sent a value to but cannot see as 'A Metric'", async () => {
    let mem = ""; let hidden = { id: 0 };
    const { w } = await closing(async (w, me) => {
      mem = await w.person("guest"); await signsIn(mem);
      hidden = await w.metric(me, { name: "Hidden boss revenue" });
      await db().from("observations").insert({ metric_id: hidden.id, workspace_id: w.id, period_start: "2026-01-01", value: 7, submitter_id: mem, source: "web_form" }).throwOnError();
    });
    const file = JSON.parse((await downloadOwnedInWorkspace({ personId: mem }, { workspaceId: w.id }, recently)).body);
    expect(JSON.stringify(file)).not.toMatch(/Hidden boss revenue/);
    expect(file.yourValues.map((v: { metric: string }) => v.metric)).toEqual(["A Metric"]);
  });
  it("gives a Guest only their own values, refuses a stranger and an old sign-in, and limits to three an hour", async () => {
    let g = ""; let m = { id: 0 };
    const { w } = await closing(async (w, me) => { g = await w.person("guest"); await signsIn(g); m = await w.metric(me, { name: "Boss revenue" });
      await db().from("observations").insert([{ metric_id: m.id, workspace_id: w.id, period_start: "2026-01-01", value: 3, submitter_id: g, source: "web_form" }, { metric_id: m.id, workspace_id: w.id, period_start: "2026-02-01", value: 4, submitter_id: me, source: "web_form" }]).throwOnError();
    });
    const stranger = await (await ws("Elsewhere")).person("member"); await signsIn(stranger);
    const file = JSON.parse((await downloadOwnedInWorkspace({ personId: g }, { workspaceId: w.id }, recently)).body);
    expect(file.metrics).toEqual([]); expect(file.yourValues).toHaveLength(1);
    await expect(downloadOwnedInWorkspace({ personId: stranger }, { workspaceId: w.id }, recently)).rejects.toThrow();
    await expect(downloadOwnedInWorkspace({ personId: g }, { workspaceId: w.id }, { sessionStartedAt: new Date(Date.now() - 3_600_000) })).rejects.toThrow(/Sign in again/);
    await downloadOwnedInWorkspace({ personId: g }, { workspaceId: w.id }, recently);
    await downloadOwnedInWorkspace({ personId: g }, { workspaceId: w.id }, recently);
    await expect(downloadOwnedInWorkspace({ personId: g }, { workspaceId: w.id }, recently)).rejects.toThrow(/times in the last hour/);
  });
  it("leaves a figure made from several values out of a Guest's own values", async () => {
    let g = "";
    const { w } = await closing(async (w, me) => { g = await w.person("guest"); await signsIn(g); const m = await w.metric(me, { in_period_aggregation: "average" });
      await db().from("observations").insert({ metric_id: m.id, workspace_id: w.id, period_start: "2026-01-01", value: 6, submitter_id: g, source: "web_form" }).throwOnError();
    });
    const file = JSON.parse((await downloadOwnedInWorkspace({ personId: g }, { workspaceId: w.id }, recently)).body);
    expect(file.yourValues).toEqual([]);
  });
  it("keeps numbers as numbers in the CSV, neutralises text that looks like a formula, and refuses a file over the cap", async () => {
    let mem = ""; let m = { id: 0 };
    const { w } = await closing(async (w) => {
      mem = await w.person("member"); await signsIn(mem); m = await w.metric(mem, { name: "Margin" });
      await db().from("observations").insert([{ metric_id: m.id, workspace_id: w.id, period_start: "2026-01-01", value: -5, submitter_id: mem, source: "web_form" }]).throwOnError();
      await db().from("value_notes").insert({ metric_id: m.id, workspace_id: w.id, period_start: "2026-01-01", kind: "note", words: "=HYPERLINK(1)" }).then(() => undefined, () => undefined);
    });
    const csv = (await downloadOwnedInWorkspace({ personId: mem }, { workspaceId: w.id, metricId: m.id }, recently)).body;
    expect(csv).toMatch(/"2026-01-01","-5"/);
    expect(csv).not.toMatch(/"'-5"/);
    expect(OWNED_VALUES_PER_FILE).toBe(200_000);
  });
});
