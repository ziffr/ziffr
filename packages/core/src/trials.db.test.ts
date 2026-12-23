// Trial Workspaces through the core, against the real database (spec 0021, ticket 1; spec 0072, ticket 8): made only
// with the setting, up to three of one person ending together, never past the cap, and closed to everyone else.
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { acceptInvitation, createInviteLink, decideJoinRequest, inviteByEmail, joinableWorkspaces, setJoinDomain } from "./invitations";
import { deleteMetric } from "./metrics";
import { createWorkspace } from "./page-data";
import { endTrialNow } from "./trial-end";
import { trialUsage } from "./trial-usage";
import { trialDay } from "./trial-words";
import { createTrialWorkspace, newWorkspaceOffer, TrialRefused, trialEndsAt } from "./trials";

const made: { workspaces: string[]; people: string[] } = { workspaces: [], people: [] };
const ENV = ["ZIFFR_TRIAL_DAYS", "ZIFFR_TRIAL_MAX", "ZIFFR_CLOUD_KEY"] as const;
// Trials exist only on hosted Ziffr (spec 0040): every test but the ones about its absence runs with a Ziffr Cloud key.
beforeEach(() => { process.env.ZIFFR_CLOUD_KEY = "k".repeat(32); });
afterEach(async () => {
  for (const k of ENV) delete process.env[k];
  if (made.workspaces.length) await db().from("workspaces").delete().in("id", made.workspaces.splice(0));
  if (made.people.length) await db().from("profiles").delete().in("id", made.people.splice(0));
});

/** A person who just signed in for the first time: in no workspace. */
async function newcomer(email: string | null = null) {
  const id = `t-${randomUUID()}`;
  made.people.push(id);
  const { error } = await db().from("profiles").insert({ id, name: "Trial person", role: "", color: "#000", email });
  if (error) throw error;
  return id;
}
async function trial(personId: string, settings = { days: 7, max: 100_000 }) {
  const id = await createTrialWorkspace(personId, "My trial", settings);
  made.workspaces.push(id);
  return id;
}
/** A client with the key a browser gets (`supabase status` names it, as for the service key in test/db-env.ts). It
 * fails where there is none: a test of what the public keys cannot do never passes by not asking. */
function publicClient() {
  let key = process.env.SUPABASE_ANON_KEY;
  for (let attempt = 0; !key && attempt < 30; attempt++) {
    let out = "";
    try {
      out = execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    } catch (e) {
      out = String((e as { stdout?: string }).stdout ?? "");
    }
    try { key = JSON.parse(out.slice(out.indexOf("{"))).ANON_KEY; } catch { /* Not JSON yet: asked again. */ }
    if (!key) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000);
  }
  if (!key) throw new Error("The local Supabase names no public key.");
  return createClient(process.env.SUPABASE_URL!, key, { auth: { persistSession: false } });
}
const liveTrials = async () => (await db().from("workspaces").select("id", { count: "exact", head: true }).gt("trial_ends_at", new Date().toISOString())).count ?? 0;

describe("making a Trial Workspace", () => {
  it("is what createWorkspace makes when the Installation offers trials, ending after the set days", async () => {
    process.env.ZIFFR_TRIAL_DAYS = "7";
    process.env.ZIFFR_CLOUD_KEY = "k".repeat(32);
    const sara = await newcomer();
    const id = await createWorkspace(sara, "Sara's trial");
    made.workspaces.push(id);
    const ends = await trialEndsAt(id);
    expect(ends).not.toBeNull();
    expect(Math.abs(ends!.getTime() - (Date.now() + 7 * 86_400_000))).toBeLessThan(60_000);
    const { data: m } = await db().from("memberships").select("role").eq("workspace_id", id).eq("user_id", sara).single();
    expect(m?.role).toBe("owner");
    // What every new workspace gets comes with it too.
    const { count } = await db().from("themes").select("id", { count: "exact", head: true }).eq("workspace_id", id);
    expect(count).toBe(1);
  });

  it("is not made when the days are 0 (Ziffr Cloud's explicit off): createWorkspace makes an ordinary workspace", async () => {
    process.env.ZIFFR_TRIAL_DAYS = "0";
    const sara = await newcomer();
    const id = await createWorkspace(sara, "Ordinary");
    made.workspaces.push(id);
    expect(await trialEndsAt(id)).toBeNull();
  });

  it("is refused to someone who already belongs to a workspace", async () => {
    const sara = await newcomer();
    const other = randomUUID();
    await db().from("workspaces").insert({ id: other, name: "Elsewhere" });
    made.workspaces.push(other);
    await db().from("memberships").insert({ workspace_id: other, user_id: sara, role: "member" });
    await expect(trial(sara)).rejects.toMatchObject({ reason: "taken" });
  });

  it("stops at the Installation's cap of live trials, and counts no ended one", async () => {
    const live = await liveTrials();
    const a = await newcomer();
    await trial(a, { days: 7, max: live + 1 });
    await expect(trial(await newcomer(), { days: 7, max: live + 1 })).rejects.toMatchObject({ reason: "full" });
    // An ended trial waiting for its cleanup leaves room for a new one.
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() - 1000).toISOString() }).eq("id", made.workspaces[0]);
    await trial(await newcomer(), { days: 7, max: live + 1 });
  });

  it("refuses settings out of range in the database too", async () => {
    const { error } = await db().rpc("create_trial_workspace", { p_person: await newcomer(), p_name: "x", p_days: 365, p_max: 10 });
    expect(error).not.toBeNull();
  });
});

const DAY = 86_400_000;
const endOf = async (id: string) => (await trialEndsAt(id))!.getTime();
const setEnd = (id: string, ms: number) => db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + ms).toISOString() }).eq("id", id).throwOnError();
const join = (id: string, personId: string, role: "owner" | "member") => db().from("memberships").insert({ workspace_id: id, user_id: personId, role }).throwOnError();
const memberOf = async (personId: string) => (await db().from("memberships").select("workspace_id").eq("user_id", personId).throwOnError()).data!.map((m) => m.workspace_id as string);
/** A person whose trial holds this many Workspaces. */
async function holding(n: number) {
  const person = await newcomer();
  const ids: string[] = [];
  for (let i = 0; i < n; i++) ids.push(await trial(person));
  return { person, ids };
}

describe("a Practice Workspace and the trial rule", () => {
  it("never counts: a newcomer who holds only that one is offered a trial, makes one and still gets three", async () => {
    process.env.ZIFFR_TRIAL_DAYS = "7";
    const sara = await newcomer();
    // As offerPracticeWorkspaceAtSignIn leaves it: theirs, and they own it.
    const { data } = await db().from("workspaces").insert({ name: "Practice", practice_for: sara }).select("id").single().throwOnError();
    made.workspaces.push(data!.id as string);
    await join(data!.id as string, sara, "owner");
    expect(await newWorkspaceOffer(sara)).toMatchObject({ refused: false, words: expect.stringContaining("This is a trial.") });
    for (let i = 0; i < 3; i++) await trial(sara);
    await expect(trial(sara)).rejects.toThrow(TrialRefused);
  });
});

describe("three Workspaces in a trial (spec 0072)", () => {
  it("lets the Owner make two more, which end when the first does whatever the days are by then, and no fourth", async () => {
    const sara = await newcomer();
    const first = await trial(sara);
    // Three days into the trial: the next one still ends with it, and the days set now give nothing.
    await setEnd(first, 4 * DAY);
    const second = await trial(sara, { days: 30, max: 100_000 });
    const third = await trial(sara, { days: 1, max: 100_000 });
    expect(await endOf(second)).toBe(await endOf(first));
    expect(await endOf(third)).toBe(await endOf(first));
    const { data } = await db().from("memberships").select("workspace_id, role").eq("user_id", sara).throwOnError();
    expect(data!.map((m) => m.role)).toEqual(["owner", "owner", "owner"]);
    const fourth = trial(sara);
    await expect(fourth).rejects.toBeInstanceOf(TrialRefused);
    await expect(trial(sara)).rejects.toMatchObject({ reason: "three" });
    expect(await memberOf(sara)).toHaveLength(3);
  });

  it("makes exactly one of two requests at once for the last place", async () => {
    const { person } = await holding(2);
    const both = await Promise.allSettled([trial(person), trial(person)]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((both.find((r) => r.status === "rejected") as PromiseRejectedResult).reason).toMatchObject({ reason: "three" });
    expect(await memberOf(person)).toHaveLength(3);
  });

  it("makes three of many first sign-ups at once, all ending together", async () => {
    const sara = await newcomer();
    const all = await Promise.allSettled(Array.from({ length: 6 }, () => trial(sara)));
    expect(all.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    for (const r of all) if (r.status === "rejected") expect(r.reason).toMatchObject({ reason: "three" });
    const ids = await memberOf(sara);
    expect(ids).toHaveLength(3);
    expect(new Set(await Promise.all(ids.map(endOf))).size).toBe(1);
  });

  it("counts each of them towards the Installation's cap, also for requests at once", async () => {
    const max = (await liveTrials()) + 2;
    const sara = await newcomer();
    await trial(sara, { days: 7, max });
    const both = await Promise.allSettled([trial(sara, { days: 7, max }), trial(sara, { days: 7, max })]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((both.find((r) => r.status === "rejected") as PromiseRejectedResult).reason).toMatchObject({ reason: "full" });
  });

  it("frees a place when one is deleted, the first too, and never moves the end", async () => {
    const { person, ids } = await holding(3);
    const end = await endOf(ids[0]);
    expect(await endTrialNow({ personId: person, workspaceId: ids[0], role: "owner" })).toEqual({ accountKept: true });
    const again = await trial(person, { days: 30, max: 100_000 });
    expect(await endOf(again)).toBe(end);
    await expect(trial(person)).rejects.toMatchObject({ reason: "three" });
    // The account goes with the last of them only.
    const kept: boolean[] = [];
    for (const id of [ids[1], ids[2], again]) kept.push((await endTrialNow({ personId: person, workspaceId: id, role: "owner" })).accountKept);
    expect(kept).toEqual([true, true, false]);
  });

  it("makes no room when one has ended, even where an Installation Admin moved another one's end", async () => {
    const { person, ids } = await holding(3);
    await setEnd(ids[0], -1000);
    await setEnd(ids[1], -1000);
    await setEnd(ids[2], 10 * DAY);
    await expect(trial(person)).rejects.toMatchObject({ reason: "three" });
  });

  it("gives a new one the end of the running trial that ends first", async () => {
    const { person, ids } = await holding(2);
    await setEnd(ids[0], -1000);
    await setEnd(ids[1], 2 * DAY);
    expect(await endOf(await trial(person))).toBe(await endOf(ids[1]));
  });

  it("makes none once every one has ended, or while the only one is being deleted", async () => {
    const { person, ids } = await holding(1);
    await db().from("workspaces").update({ deleting_at: new Date().toISOString() }).eq("id", ids[0]).throwOnError();
    await expect(trial(person)).rejects.toMatchObject({ reason: "taken" });
    await db().from("workspaces").update({ deleting_at: null }).eq("id", ids[0]).throwOnError();
    await setEnd(ids[0], -1000);
    await expect(trial(person)).rejects.toMatchObject({ reason: "taken" });
  });

  it("is refused to a Member or Admin of someone's trial, who owns none", async () => {
    const { ids } = await holding(1);
    const nia = await newcomer();
    await join(ids[0], nia, "member");
    await expect(trial(nia)).rejects.toMatchObject({ reason: "taken" });
    await db().from("memberships").update({ role: "admin" }).eq("workspace_id", ids[0]).eq("user_id", nia).throwOnError();
    await expect(trial(nia)).rejects.toMatchObject({ reason: "taken" });
  });

  it("keeps a trial at three when it has a second Owner", async () => {
    const { person: sara, ids } = await holding(1);
    const nia = await newcomer();
    await join(ids[0], nia, "owner");
    const hers = await trial(nia);
    expect(await endOf(hers)).toBe(await endOf(ids[0]));
    await trial(sara);
    await expect(trial(sara)).rejects.toMatchObject({ reason: "three" });
    await expect(trial(nia)).rejects.toMatchObject({ reason: "three" });
  });

  it("makes no room by handing a Workspace over", async () => {
    const { person: sara, ids } = await holding(3);
    const nia = await newcomer();
    await join(ids[1], nia, "owner");
    await db().from("memberships").delete().eq("workspace_id", ids[1]).eq("user_id", sara).throwOnError();
    await expect(trial(sara)).rejects.toMatchObject({ reason: "three" });
    await expect(trial(nia)).rejects.toMatchObject({ reason: "three" });
  });

  it("lets an Owner of two trials hold three in all", async () => {
    const { person: sara, ids } = await holding(1);
    const { ids: other } = await holding(1);
    await join(other[0], sara, "owner");
    expect(await endOf(await trial(sara))).toBe(await endOf(ids[0]));
    await expect(trial(sara)).rejects.toMatchObject({ reason: "three" });
  });

  it("frees a place when one is subscribed, and counts a cancelled one nowhere", async () => {
    const { person, ids } = await holding(3);
    const end = await endOf(ids[1]);
    // What keeping a trial leaves behind (keep_trial): no end any more.
    await db().from("workspaces").update({ trial_ends_at: null }).eq("id", ids[0]).throwOnError();
    expect(await endOf(await trial(person))).toBe(end);
    await expect(trial(person)).rejects.toMatchObject({ reason: "three" });
    // What closing a cancelled plan leaves behind (close_cancelled_workspace).
    await db().from("workspaces").update({ closed_because: "cancelled", trial_ends_at: new Date(Date.now() - 1000).toISOString() }).eq("id", ids[1]).throwOnError();
    expect(await endOf(await trial(person))).toBe(end);
  });

  it("holds the same through createWorkspace, which every way to a new Workspace uses", async () => {
    process.env.ZIFFR_TRIAL_DAYS = "7";
    process.env.ZIFFR_TRIAL_MAX = "100000";
    const sara = await newcomer();
    for (let i = 0; i < 3; i++) made.workspaces.push(await createWorkspace(sara, `Number ${i + 1}`));
    expect(new Set(await Promise.all(made.workspaces.map(endOf))).size).toBe(1);
    await expect(createWorkspace(sara, "Number 4")).rejects.toMatchObject({ reason: "three" });
  });
});

describe("what New workspace says beforehand (spec 0072)", () => {
  it("says nothing where no trials are offered", async () => {
    const sara = await newcomer();
    const nothing = { refused: false, words: null };
    // Hosted Ziffr with trials switched off (without the days it offers them).
    process.env.ZIFFR_TRIAL_DAYS = "0";
    expect(await newWorkspaceOffer(sara)).toEqual(nothing);
    // An Installation of one's own.
    delete process.env.ZIFFR_TRIAL_DAYS;
    delete process.env.ZIFFR_CLOUD_KEY;
    expect(await newWorkspaceOffer(sara)).toEqual(nothing);
  });

  it("says what the next one is, or why there is none", async () => {
    process.env.ZIFFR_TRIAL_DAYS = "7";
    process.env.ZIFFR_TRIAL_MAX = "100000";
    const sara = await newcomer();
    expect(await newWorkspaceOffer(sara)).toEqual({ refused: false, words: "This is a trial. It ends after 7 days and is then deleted." });
    const first = await trial(sara);
    const day = trialDay((await trialEndsAt(first))!.toISOString());
    expect(await newWorkspaceOffer(sara)).toEqual({ refused: false, words: `This Workspace joins your trial, as number 2 of the 3 it may hold. It ends on ${day}, when your trial does, and is then deleted.` });
    await trial(sara);
    await trial(sara);
    expect(await newWorkspaceOffer(sara)).toMatchObject({ refused: true, words: expect.stringContaining("already holds three Workspaces") });
    const nia = await newcomer();
    await join(first, nia, "member");
    expect(await newWorkspaceOffer(nia)).toMatchObject({ refused: true, words: expect.stringContaining("only the Owner of a running trial") });
  });

  it("says beforehand that every trial is taken", async () => {
    await holding(1);
    process.env.ZIFFR_TRIAL_DAYS = "7";
    process.env.ZIFFR_TRIAL_MAX = "1";
    expect(await newWorkspaceOffer(await newcomer())).toMatchObject({ refused: true, words: expect.stringContaining("All trials on this Ziffr are taken") });
  });

  it("is only for the server: the public keys can call neither function", async () => {
    const sara = await newcomer();
    // The core gets one record, with nothing held for a newcomer.
    const { data } = await db().rpc("trial_workspace_place", { p_person: sara, p_max: 100_000 }).throwOnError();
    expect(data).toMatchObject({ answer: "ok", trial: null, ends_at: null, holds: 0 });
    const anon = publicClient();
    // The key itself is good, so the refusals below are the grants.
    expect((await anon.from("workspaces").select("id").limit(1)).error?.message ?? "").not.toMatch(/api key/i);
    expect((await anon.rpc("trial_workspace_place", { p_person: sara, p_max: 10 })).error).not.toBeNull();
    expect((await anon.rpc("create_trial_workspace", { p_person: sara, p_name: "x", p_days: 7, p_max: 10 })).error).not.toBeNull();
    expect(await memberOf(sara)).toEqual([]);
  });
});

describe("what a Trial Workspace takes in", () => {
  it("takes no invitation before the Owner's first value, and no invite links or domain joining", async () => {
    const sara = await newcomer("sara@company.test");
    const id = await trial(sara);
    const actor = { personId: sara, workspaceId: id, role: "owner" as const };
    await expect(inviteByEmail(actor, { email: "nia@example.test", role: "member" })).rejects.toThrow(/Invitations open once the Owner has recorded a first value/);
    await expect(createInviteLink(actor, "member")).rejects.toBeInstanceOf(Forbidden);
    await expect(setJoinDomain(actor, "sara@company.test", true)).rejects.toBeInstanceOf(Forbidden);
    const { count } = await db().from("invitations").select("id", { count: "exact", head: true }).eq("workspace_id", id);
    expect(count).toBe(0);
  });

  it("lets nobody in by an invite link or a domain that got there anyway", async () => {
    const sara = await newcomer();
    const id = await trial(sara);
    const t = randomUUID().replace(/-/g, "");
    // A link made before the Workspace was a trial (the database refuses one in a trial before the Owner's first value).
    const { data: ends } = await db().from("workspaces").select("trial_ends_at").eq("id", id).single();
    await db().from("workspaces").update({ trial_ends_at: null }).eq("id", id);
    await db().from("invitations").insert({ workspace_id: id, token: t, role: "member", created_by: sara, expires_at: new Date(Date.now() + 86_400_000).toISOString() });
    await db().from("workspaces").update({ trial_ends_at: ends!.trial_ends_at }).eq("id", id);
    await db().from("workspaces").update({ join_domain: "company.test" }).eq("id", id);
    const nia = await newcomer("nia@company.test");
    await expect(acceptInvitation({ personId: nia, verifiedEmail: "nia@company.test" }, t)).rejects.toBeInstanceOf(Forbidden);
    const { data } = await db().from("memberships").select("user_id").eq("workspace_id", id);
    expect(data?.map((m) => m.user_id)).toEqual([sara]);
    expect((await joinableWorkspaces({ personId: nia, verifiedEmail: "nia@company.test" })).some((w) => w.id === id)).toBe(false);
    const { data: req } = await db().from("join_requests").insert({ workspace_id: id, person_id: nia }).select("id").single();
    await expect(decideJoinRequest({ personId: sara, workspaceId: id, role: "owner" }, req!.id, true)).rejects.toBeInstanceOf(Forbidden);
    const { data: after } = await db().from("memberships").select("user_id").eq("workspace_id", id);
    expect(after?.map((m) => m.user_id)).toEqual([sara]);
  });

  it("is never made from wrong settings: createWorkspace refuses instead of making an ordinary workspace", async () => {
    process.env.ZIFFR_TRIAL_DAYS = "7";
    process.env.ZIFFR_CLOUD_KEY = "k".repeat(32);
    process.env.ZIFFR_TRIAL_DAYS = "7.5";
    const sara = await newcomer();
    await expect(createWorkspace(sara, "Typo")).rejects.toThrow(/ZIFFR_TRIAL_DAYS/);
    const { count } = await db().from("memberships").select("user_id", { count: "exact", head: true }).eq("user_id", sara);
    expect(count).toBe(0);
  });

  it("refuses missing arguments in the database, which would make an ordinary workspace", async () => {
    const sara = await newcomer();
    for (const args of [{ p_days: null, p_max: 10 }, { p_days: 7, p_max: null }]) {
      const { error } = await db().rpc("create_trial_workspace", { p_person: sara, p_name: "x", ...args });
      expect(error).not.toBeNull();
    }
    const { count } = await db().from("memberships").select("user_id", { count: "exact", head: true }).eq("user_id", sara);
    expect(count).toBe(0);
  });
});

describe("trials belong to Ziffr Cloud (spec 0040)", () => {
  it("cannot be made without a Ziffr Cloud key, by createWorkspace or by calling the core directly", async () => {
    delete process.env.ZIFFR_CLOUD_KEY;
    process.env.ZIFFR_TRIAL_DAYS = "7";
    const sara = await newcomer();
    // Days set without the key: no Workspace at all, never an ordinary one with invitations.
    await expect(createWorkspace(sara, "Sara's own")).rejects.toThrow(/cannot be made here/);
    expect((await db().from("memberships").select("user_id", { count: "exact", head: true }).eq("user_id", sara)).count).toBe(0);
    // Without the days it is an ordinary Workspace, which a person may invite colleagues to.
    delete process.env.ZIFFR_TRIAL_DAYS;
    const id = await createWorkspace(sara, "Sara's own");
    made.workspaces.push(id);
    expect(await trialEndsAt(id)).toBeNull();
    // The core's own operation refuses, whatever settings the caller hands it, and makes nothing.
    const bob = await newcomer();
    await expect(createTrialWorkspace(bob, "Direct", { days: 7, max: 100_000 })).rejects.toThrow(/only on hosted Ziffr/);
    process.env.ZIFFR_CLOUD_KEY = "short";
    await expect(createTrialWorkspace(bob, "Direct", { days: 7, max: 100_000 })).rejects.toThrow(/only on hosted Ziffr/);
    const { count } = await db().from("memberships").select("user_id", { count: "exact", head: true }).eq("user_id", bob);
    expect(count).toBe(0);
  });
});

describe("what a deleted Trial Workspace sent stays counted (spec 0072)", () => {
  const today = () => new Date().toISOString().slice(0, 10);
  const slot = async (ws: string, cap: number) => (await db().rpc("take_webhook_send_slot", { p_workspace: ws, p_cap: cap }).throwOnError()).data;
  const personal = async (ws: string, person: string, cap: number) =>
    (await db().rpc("take_personal_webhook_send_slot", { p_workspace: ws, p_person: person, p_person_cap: 100, p_workspace_cap: cap }).throwOnError()).data;
  const newMetric = async (ws: string, owner: string) => (await db().from("metrics").insert({
    slug: `m-${randomUUID().slice(0, 8)}`, name: "Visits", owner_id: owner, workspace_id: ws, unit: "", format: "number", decimals: 0, period: "month",
    submission_rule: "overwrite", polarity: "higher", sources: ["web_form"],
  }).select("id").single().throwOnError()).data!.id as number;
  /** An open invitation by the Owner, who first records a value of their own: a trial invites nobody before (spec 0040). */
  async function invitation(ws: string, by: string) {
    const metric = await newMetric(ws, by);
    await db().from("observations").insert({ metric_id: metric, period_start: "2026-11-01", value: 1, submitter_id: by, source: "web_form", workspace_id: ws }).throwOnError();
    await inviteByEmail({ workspaceId: ws, personId: by, role: "owner" }, { email: `g-${randomUUID().slice(0, 8)}@example.test`, role: "member" }, undefined, false);
    return (await db().from("invitations").select("id").eq("workspace_id", ws).limit(1).single().throwOnError()).data!.id as number;
  }
  const claim = async (id: number, by: string, address: string, caps = { workspace: 100, address: 100, sender: 100 }) =>
    db().rpc("claim_invitation_email", { p_invitation: id, p_sender: by, p_address_key: address, p_per_workspace: caps.workspace, p_per_address: caps.address, p_per_sender: caps.sender });
  /** An Owner of two Workspaces of one trial; `spend` uses allowance in the second, which is then deleted and made again. */
  async function remade(spend: (ws: string, owner: string) => Promise<unknown>) {
    const sara = await newcomer();
    const first = await trial(sara);
    const second = await trial(sara);
    await spend(second, sara);
    await db().from("workspaces").delete().eq("id", second).throwOnError();
    return { sara, first, again: await trial(sara) };
  }

  it("counts Webhook sends against every Workspace of that trial, and no other trial", async () => {
    const t = await remade(async (ws) => { await db().from("webhook_send_days").insert({ workspace_id: ws, day: today(), n: 5 }).throwOnError(); });
    for (const ws of [t.again, t.first]) {
      expect(await slot(ws, 5)).toBe(false);
      expect(await personal(ws, t.sara, 5)).toBe(false);
    }
    expect(await slot(t.again, 6)).toBe(true);
    expect(await slot(t.again, 6)).toBe(false);
    expect(await slot(await trial(await newcomer()), 5)).toBe(true);
    // Deleting again keeps both: five from the first deletion and one from this one.
    await db().from("workspaces").delete().eq("id", t.again).throwOnError();
    expect(await slot(await trial(t.sara), 6)).toBe(false);
  });

  const queued = async (ws: string, who: string, actionId: number | null = null) => (await db().from("deliveries")
    .insert({ connector: "email", recipient_id: who, kind: "notice", workspace_id: ws, action_id: actionId, subject: "s", body: "b", mail_state: "queued" }).select("id").single().throwOnError()).data!.id as number;
  const claimSend = async (id: number, perDay: number) => (await db().rpc("claim_trial_send", { p_id: id, p_per_day: perDay }).throwOnError()).data;

  it("counts messages", async () => {
    const t = await remade(async (ws, who) => {
      for (let i = 0; i < 2; i++) expect(await claimSend(await queued(ws, who), 2)).toBe("ok");
    });
    expect(await claimSend(await queued(t.again, t.sara), 2)).toBe("wait");
    expect(await claimSend(await queued(t.again, t.sara), 3)).toBe("ok");
  });

  it("counts invitation emails: the trial's day, the address and the sender, and shows them as used", async () => {
    const address = `a-${randomUUID()}`;
    // The default Trial Limit of 10 a day, all used in the Workspace that is then deleted.
    const t = await remade(async (ws, who) => {
      const id = await invitation(ws, who);
      const rows = Array.from({ length: 10 }, (_, i) => ({ invitation_id: id, workspace_id: ws, sent_by: who, address_key: i ? `${address}-${i}` : address, in_trial: true }));
      await db().from("invitation_emails").insert(rows).throwOnError();
    });
    const id = await invitation(t.again, t.sara);
    expect((await claim(id, t.sara, `${address}-new`)).error).toMatchObject({ code: "ZF436", message: "invitations_per_trial_day" });
    const usage = await trialUsage({ workspaceId: t.again, personId: t.sara, role: "owner" });
    expect(usage!.find((r) => r.key === "invitations")).toMatchObject({ used: 10, reached: true });
    // Another trial has its own day, but the address and the sender stay counted.
    const noa = await newcomer();
    const other = await invitation(await trial(noa), noa);
    expect((await claim(other, noa, address, { workspace: 100, address: 1, sender: 100 })).data).toBe("limit");
    expect((await claim(other, t.sara, `${address}-else`, { workspace: 100, address: 100, sender: 10 })).data).toBe("limit");
    // Only a hash of the address is kept.
    const { data: kept } = await db().from("trial_spent").select("address_hash").eq("sender", t.sara).throwOnError();
    expect(kept).toHaveLength(10);
    expect(kept!.some((k) => String(k.address_hash).includes(address))).toBe(false);
    // These count for all trials of a shared test database: removed again.
    await db().from("trial_spent").delete().eq("sender", t.sara).throwOnError();
  });

  it("counts the messages of a deleted Metric, once also when its Workspace goes after it", async () => {
    const sara = await newcomer();
    const ws = await trial(sara);
    const actor = { workspaceId: ws, personId: sara, role: "owner" as const };
    // Inserted directly: creating it through the core may ask its Submitter, which is a message of its own.
    const metric = await newMetric(ws, sara);
    const action = (await db().from("actions")
      .insert({ workspace_id: ws, metric_id: metric, period_start: "2026-01-01", asker_id: sara, assignee_id: sara, question: "Why?", kind: "question" })
      .select("id").single().throwOnError()).data!.id as number;
    for (let i = 0; i < 2; i++) expect(await claimSend(await queued(ws, sara, action), 2)).toBe("ok");
    await deleteMetric(actor, metric, "Visits");
    // The Deliveries and their send rows are gone with the Metric; the day's count is not.
    expect((await db().from("trial_sends").select("delivery_id").eq("workspace_id", ws).throwOnError()).data).toEqual([]);
    expect(await claimSend(await queued(ws, sara), 2)).toBe("wait");
    expect(await claimSend(await queued(ws, sara), 3)).toBe("ok");
    const { data } = await db().from("workspaces").select("trial_group").eq("id", ws).single().throwOnError();
    await db().from("workspaces").delete().eq("id", ws).throwOnError();
    const kept = await db().from("trial_spent").select("id").eq("trial", (data!.trial_group as string | null) ?? ws).eq("kind", "message").throwOnError();
    expect(kept.data).toHaveLength(3);
  });

  it("drops a deleted person's id and keeps what they sent counted", async () => {
    const address = `a-${randomUUID()}`;
    const hash = createHash("sha256").update(address).digest("hex");
    const t = await remade(async (ws, who) => {
      const id = await invitation(ws, who);
      await db().from("invitation_emails").insert({ invitation_id: id, workspace_id: ws, sent_by: who, address_key: address, in_trial: true }).throwOnError();
    });
    await db().from("workspaces").delete().in("id", [t.first, t.again]).throwOnError();
    await db().rpc("delete_lone_person", { p_person: t.sara }).throwOnError();
    const kept = await db().from("trial_spent").select("sender").eq("address_hash", hash).throwOnError();
    expect(kept.data).toEqual([{ sender: null }]);
    const noa = await newcomer();
    const id = await invitation(await trial(noa), noa);
    expect((await claim(id, noa, address, { workspace: 100, address: 1, sender: 100 })).data).toBe("limit");
    // It counts for all trials of a shared test database: removed again.
    await db().from("trial_spent").delete().eq("address_hash", hash).throwOnError();
  });

  it("keeps the table closed to the public keys", async () => {
    const anon = publicClient();
    // The key itself is good, so the refusals below are the policies and grants.
    expect((await anon.from("workspaces").select("id").limit(1)).error?.message ?? "").not.toMatch(/api key/i);
    // A row is there to be seen, so an empty answer is a closed table.
    const trial = randomUUID();
    await db().from("trial_spent").insert({ trial, kind: "webhook", spent_at: new Date().toISOString() }).throwOnError();
    const { data, error } = await anon.from("trial_spent").select("id").eq("trial", trial);
    expect(error ? [] : data).toEqual([]);
    expect((await anon.rpc("trial_spent_since", { p_workspace: randomUUID(), p_kind: "webhook", p_since: new Date().toISOString() })).error).not.toBeNull();
    await db().from("trial_spent").delete().eq("trial", trial).throwOnError();
  });
});
