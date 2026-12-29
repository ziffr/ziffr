// Ending a running trial by an Installation Admin against the real database (GLOSSARY: Trial Workspace, Installation
// Admin; spec 0084 ticket B9): only Installation Admins with a fresh code and the typed name, only a running trial
// without a plan, and the end is the trial's ordinary one.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { setCloudFeatureOrganisation } from "./feature-access";
import { endTrial } from "./installation-workspaces";
import { forgetStoredSettings } from "./settings-in-effect";
import { hostedInstallation, installationAdmin, organisationIdOf, workspace } from "./test/db-fixtures";
import { remindEndingTrials } from "./trial-end";
import { trialLimitOf } from "./trial-limits";

const cleanups: (() => Promise<unknown>)[] = [];
let admin: Awaited<ReturnType<typeof installationAdmin>>;
const savedAdmins = process.env.ZIFFR_INSTALLATION_ADMINS;

beforeAll(async () => { delete process.env.ZIFFR_INSTALLATION_ADMINS; admin = await installationAdmin(); });
afterEach(async () => { vi.unstubAllEnvs(); forgetStoredSettings(); delete process.env.ZIFFR_INSTALLATION_ADMINS; for (const c of cleanups.splice(0).reverse()) await c(); });
afterAll(async () => {
  await admin.cleanup();
  if (savedAdmins !== undefined) process.env.ZIFFR_INSTALLATION_ADMINS = savedAdmins;
});

const DAY = 86_400_000;
async function trial(name: string, endsInDays = 10) {
  const w = await workspace(name); cleanups.push(w.cleanup);
  await w.person("owner");
  await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + endsInDays * DAY).toISOString() }).eq("id", w.id);
  return w;
}
const row = async (id: string) => (await db().from("workspaces").select("trial_ends_at, trial_closed_at, trial_grace_days").eq("id", id).single()).data!;
const lines = async (id: string) => (await db().from("installation_audit_events").select("actor_id, kind, subject").eq("subject", id)).data ?? [];

describe("ending a trial now", () => {
  it("is for Installation Admins only, its Owner included", async () => {
    const w = await trial("Not yours");
    const owner = await w.person("admin");
    await expect(endTrial({ personId: owner }, w.id, "Not yours")).rejects.toThrow(Forbidden);
    expect((await row(w.id)).trial_closed_at).toBeNull();
  });

  it("refuses a wrong name, a session without a fresh second factor, and a Workspace that is no running trial", async () => {
    const w = await trial("Careful");
    await expect(endTrial(admin.actor, w.id, "Carefull")).rejects.toThrow(/name/);
    vi.stubEnv("ZIFFR_ADMIN_MFA", "required");
    await expect(endTrial({ personId: admin.actor.personId }, w.id, "Careful")).rejects.toThrow();
    vi.unstubAllEnvs();
    const over = await trial("Over", -1);
    await expect(endTrial(admin.actor, over.id, "Over")).rejects.toThrow(/still running/);
    const plain = await workspace("Plain"); cleanups.push(plain.cleanup);
    await expect(endTrial(admin.actor, plain.id, "Plain")).rejects.toThrow(/still running/);
    await expect(endTrial(admin.actor, "not-an-id", "x")).rejects.toThrow(Forbidden);
    await expect(endTrial(admin.actor, "d3e00000-0000-4000-8000-000000000001", "x")).rejects.toThrow(Forbidden);
    expect((await row(w.id)).trial_closed_at).toBeNull();
    expect(await lines(w.id)).toEqual([]);
  });

  it("closes the trial as its ordinary end does, and records it by id", async () => {
    const w = await trial("Ends today");
    const { deletedAt } = await endTrial(admin.actor, w.id, "Ends today");
    const after = await row(w.id);
    expect(new Date(after.trial_ends_at as string).getTime()).toBeLessThanOrEqual(Date.now());
    expect(after.trial_closed_at).not.toBeNull();
    expect(new Date(deletedAt!).getTime()).toBeGreaterThan(Date.now() + DAY / 2);
    expect(await lines(w.id)).toEqual([{ actor_id: admin.actor.personId, kind: "workspace.trial_ended", subject: w.id }]);
    await expect(endTrial(admin.actor, w.id, "Ends today")).rejects.toThrow(/still running/);
  });

  it("refuses a Workspace with a plan: a limit of Ziffr Cloud's, a pushed Size or a paid Organisation", async () => {
    const paid: ((id: string, org: string) => PromiseLike<unknown>)[] = [
      (id) => db().from("workspace_limits").insert({ workspace_id: id, set_by: "cloud" }).throwOnError(),
      (_, org) => setCloudFeatureOrganisation({ cloud: true } as never, org, { size: "Team", overrides: [], paidPlan: false }),
      (_, org) => db().from("organisations").update({ paid_plan: true }).eq("id", org).throwOnError(),
    ];
    for (const give of paid) {
      const org = (await db().from("organisations").insert({ name: "Paying" }).select("id").single().throwOnError()).data!.id as string;
      cleanups.push(async () => {
        await db().from("feature_access_organisations").delete().eq("organisation_id", org);
        await db().from("organisations").delete().eq("id", org);
      });
      const w = await workspace("Paid", { organisation: org }); cleanups.push(w.cleanup);
      await w.person("owner");
      await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + DAY).toISOString() }).eq("id", w.id).throwOnError();
      await give(w.id, org);
      await expect(endTrial(admin.actor, w.id, "Paid")).rejects.toThrow(/holds a plan/);
      expect((await row(w.id)).trial_closed_at).toBeNull();
    }
  });
});

const MAIL = { ZIFFR_SMTP_URL: process.env.TEST_SMTP_URL ?? "smtp://127.0.0.1:55425", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const mailed = () => { for (const [k, v] of Object.entries(MAIL)) vi.stubEnv(k, v); forgetStoredSettings(); };
const ownerNotices = async (id: string) => (await db().from("deliveries").select("mail_state").eq("workspace_id", id).eq("connector", "email")).data ?? [];

describe("telling the Owner of a trial ended now", () => {
  async function owned(name: string) {
    const w = await workspace(name); cleanups.push(w.cleanup);
    const owner = await w.person("owner", { email: `o-${randomUUID().slice(0, 8)}@example.test` });
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 10 * DAY).toISOString() }).eq("id", w.id).throwOnError();
    return { ...w, owner };
  }

  it("sends the notice, even when the trial's messages of the day are used up", async () => {
    mailed();
    const w = await owned("Spent");
    const rows = Array.from({ length: trialLimitOf("messagesPerDay").default }, () => ({ connector: "email", recipient_id: w.owner, kind: "notice", workspace_id: w.id, subject: "earlier", body: "b", mail_state: "outbox" }));
    const earlier = (await db().from("deliveries").insert(rows).select("id").throwOnError()).data!;
    await db().from("trial_sends").insert(earlier.map((d) => ({ delivery_id: d.id, workspace_id: w.id }))).throwOnError();
    expect(await endTrial(admin.actor, w.id, "Spent")).toMatchObject({ ownerTold: true, held: false });
    expect((await ownerNotices(w.id)).filter((d) => d.mail_state === "sent")).toHaveLength(1);
  });

  it("says so when nothing can be sent", async () => {
    vi.stubEnv("ZIFFR_SMTP_URL", "smtp://127.0.0.1:1"); vi.stubEnv("ZIFFR_MAIL_FROM", MAIL.ZIFFR_MAIL_FROM); forgetStoredSettings();
    const w = await owned("Unsent");
    expect(await endTrial(admin.actor, w.id, "Unsent")).toMatchObject({ ownerTold: false });
  });

  it("is made up by the hourly job when the ending stops after the database step", async () => {
    mailed();
    const w = await owned("Halfway");
    await db().rpc("installation_end_trial", { p_actor: admin.actor.personId, p_actor_on_server: false, p_actor_name: "Admin", p_workspace: w.id, p_grace_days: 7, p_limit: 60 }).throwOnError();
    const after = (await db().from("workspaces").select("trial_ends_at, trial_reminded_end_at").eq("id", w.id).single()).data!;
    expect(after.trial_reminded_end_at).toBeNull();
    expect(new Date(after.trial_ends_at as string).getTime()).toBeLessThanOrEqual(Date.now() + 90 * 60_000 + 5_000);
    await remindEndingTrials();
    expect(await ownerNotices(w.id)).toHaveLength(1);
  });

  it("answers that a kept trial is held, and tells the Owner before", async () => {
    cleanups.push(await hostedInstallation());
    for (const [k, v] of Object.entries({ ZIFFR_CLOUD_KEY: "k".repeat(40), ZIFFR_DEFAULT_WORKSPACE_ALLOWANCE: "1", ZIFFR_TRIAL_THEN: "keep" })) vi.stubEnv(k, v);
    mailed();
    const first = await workspace("First"); cleanups.push(first.cleanup);
    const org = await organisationIdOf(first.id);
    const w = await workspace("No room", { organisation: org }); cleanups.push(w.cleanup);
    await w.person("owner", { email: `o-${randomUUID().slice(0, 8)}@example.test` });
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 10 * DAY).toISOString() }).eq("id", w.id).throwOnError();
    expect(await endTrial(admin.actor, w.id, "No room")).toEqual({ deletedAt: null, held: true, ownerTold: true });
    expect((await ownerNotices(w.id)).filter((d) => d.mail_state === "sent")).toHaveLength(1);
  });
});
