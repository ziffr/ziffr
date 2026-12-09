// A running plan keeps the Organisation's last Workspace (GLOSSARY: Workspace Deletion Request, Organisation), against the database.
import { handover } from "./cloud-api";
import { organisationBoughtPlan, planInMenu, planManagedIn } from "./plan-status";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { setCloudFeatureOrganisation } from "./feature-access";
import { deleteWorkspaceNow, LAST_PAID_WORKSPACE, requestWorkspaceDeletion, runWorkspaceDeletion, workspaceDeletionHeldByPlan, workspaceDeletionLosesPlanUntil } from "./workspace-deletion-request";

const orgs: string[] = [];
const spaces: string[] = [];
const people: string[] = [];
const before = process.env.ZIFFR_CLOUD_KEY;
let wasHosted = false;

beforeAll(async () => {
  process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
  wasHosted = !!(await db().from("installation_settings").select("name").eq("name", "ZIFFR_HOSTED").maybeSingle()).data;
  await db().from("installation_settings").upsert({ name: "ZIFFR_HOSTED", value: "true" }).throwOnError();
});
afterAll(async () => {
  if (before === undefined) delete process.env.ZIFFR_CLOUD_KEY;
  else process.env.ZIFFR_CLOUD_KEY = before;
  if (spaces.length) await db().from("workspaces").delete().in("id", spaces).throwOnError();
  if (orgs.length) {
    await db().from("feature_access_organisations").delete().in("organisation_id", orgs).throwOnError();
    await db().from("organisations").delete().in("id", orgs).throwOnError();
  }
  if (people.length) await db().from("profiles").delete().in("id", people).throwOnError();
  if (!wasHosted) await db().from("installation_settings").delete().eq("name", "ZIFFR_HOSTED").throwOnError();
});

const days = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
const pay = (org: string, paidPlan: boolean) => setCloudFeatureOrganisation({ cloud: true } as never, org, { size: null, overrides: [], paidPlan });
const exists = async (id: string) => !!(await db().from("workspaces").select("id").eq("id", id).maybeSingle()).data;
const request = async (id: string) => (await db().from("workspace_deletions").select("workspace_id").eq("workspace_id", id).maybeSingle()).data;
const ask = (id: string, by: string, byAdmin = false, ago = 0) =>
  db().from("workspace_deletions").insert({ workspace_id: id, requested_by: by, by_installation_admin: byAdmin, requested_at: days(-ago), run_at: days(7 - ago) }).throwOnError();
const actor = (workspaceId: string, personId: string) => ({ workspaceId, personId, role: "owner" as const });

async function organisation(): Promise<string> {
  const { data } = await db().from("organisations").insert({ name: "Plan test" }).select("id").single().throwOnError();
  orgs.push(data.id as string);
  return data.id as string;
}
async function person(): Promise<string> {
  const id = `plan-${crypto.randomUUID()}`;
  await db().from("profiles").insert({ id, role: "member", color: "#336699", name: "Plan Test", email: `${id}@ziffr.test` }).throwOnError();
  people.push(id);
  return id;
}
async function owned(org: string, owner: string, over: Record<string, unknown> = {}): Promise<string> {
  const { data } = await db().from("workspaces").insert({ name: "Plan test", organisation_id: org, ...over }).select("id").single().throwOnError();
  spaces.push(data.id as string);
  await db().from("memberships").insert({ workspace_id: data.id, user_id: owner, role: "owner" }).throwOnError();
  return data.id as string;
}

describe("a running plan keeps the Organisation's last Workspace", () => {
  it("refuses to ask and to delete now for the last one, not for the others, until the plan has ended", async () => {
    const org = await organisation();
    const owner = await person();
    const first = await owned(org, owner);
    const second = await owned(org, owner);
    await pay(org, true);
    expect(await workspaceDeletionHeldByPlan(actor(first, owner))).toBe(false);
    await requestWorkspaceDeletion(actor(first, owner), "Plan test");
    // The first one waits to go, so asking for the second is asking for both.
    await expect(requestWorkspaceDeletion(actor(second, owner), "Plan test")).rejects.toThrow(LAST_PAID_WORKSPACE);
    await deleteWorkspaceNow(actor(first, owner), "Plan test");
    expect(await exists(first)).toBe(false);

    expect(await workspaceDeletionHeldByPlan(actor(second, owner))).toBe(true);
    await expect(deleteWorkspaceNow(actor(second, owner), "Plan test")).rejects.toThrow(LAST_PAID_WORKSPACE);
    await expect(requestWorkspaceDeletion(actor(second, owner), "Plan test")).rejects.toThrow(LAST_PAID_WORKSPACE);
    expect((await db().rpc("delete_workspace_now", { p_workspace: second, p_person: owner })).data).toBe(false);
    expect(await exists(second)).toBe(true);

    await pay(org, false);
    await deleteWorkspaceNow(actor(second, owner), "Plan test");
    expect(await exists(second)).toBe(false);
  });

  it("ends a request made before the purchase and makes the trial ordinary", async () => {
    const org = await organisation();
    const owner = await person();
    const only = await owned(org, owner, { trial_ends_at: days(3) });
    await ask(only, owner);
    await pay(org, true);
    expect(await request(only)).toBeNull();
    const { data } = await db().from("workspaces").select("trial_ends_at").eq("id", only).single().throwOnError();
    expect(data.trial_ends_at).toBeNull();
  });

  it("does not delete on the day when the Organisation pays by then, but an Installation Admin's request runs", async () => {
    const org = await organisation();
    const owner = await person();
    const only = await owned(org, owner);
    await pay(org, true);
    await ask(only, owner, false, 8);
    expect((await db().rpc("delete_requested_workspace", { p_workspace: only })).data).toBe(false);
    expect(await request(only)).toBeNull();
    await ask(only, owner, false, 8);
    expect(await runWorkspaceDeletion(only)).toBe("refused");
    expect(await exists(only)).toBe(true);
    await ask(only, owner, true, 8);
    expect(await runWorkspaceDeletion(only)).toBe("deleted");
    expect(await exists(only)).toBe(false);
  });

  it("is not claimed for deletion as an ended trial", async () => {
    const org = await organisation();
    await db().from("organisations").update({ paid_plan: true }).eq("id", org).throwOnError();
    const only = await owned(org, await person(), { trial_ends_at: days(-30) });
    expect((await db().rpc("claim_trial_for_deletion", { p_workspace: only })).data).toBe(false);
    await db().from("organisations").update({ paid_plan: false }).eq("id", org).throwOnError();
    expect((await db().rpc("claim_trial_for_deletion", { p_workspace: only })).data).toBe(true);
  });

  const until = new Date(Date.now() + 20 * 86_400_000).toISOString();
  const push = (org: string, extra: Record<string, unknown>) => setCloudFeatureOrganisation({ cloud: true }, org, { size: "Team", overrides: [], paidPlan: true, ...extra });

  it("lets the last Workspace of an ending plan go, and a resumed plan ends the waiting request again", async () => {
    const org = await organisation();
    const owner = await person();
    const ws = await owned(org, owner);
    const set = await push(org, { scheduled: { size: null, on: until } });
    expect(set.scheduled).toEqual({ size: null, on: until });
    expect(await workspaceDeletionLosesPlanUntil(actor(ws, owner))).not.toBeNull();
    expect(await workspaceDeletionHeldByPlan(actor(ws, owner))).toBe(false);
    await ask(ws, owner, false, -1);
    // Left out keeps what is stored, so the request stays.
    await push(org, {});
    expect(await request(ws)).not.toBeNull();
    const back = await push(org, { scheduled: null });
    expect(back.scheduled).toBeUndefined();
    expect(await request(ws)).toBeFalsy();
    expect(await exists(ws)).toBe(true);
  });

  it("does not count an end whose day has passed, neither for deleting nor for a waiting request", async () => {
    const org = await organisation();
    const owner = await person();
    const ws = await owned(org, owner);
    await push(org, { scheduled: { size: null, on: until } });
    await ask(ws, owner, false, -1);
    await db().from("organisations").update({ plan_scheduled_on: days(-1) }).eq("id", org).throwOnError();
    expect(await workspaceDeletionHeldByPlan(actor(ws, owner))).toBe(true);
    await expect(deleteWorkspaceNow(actor(ws, owner), "Plan test")).rejects.toThrow(LAST_PAID_WORKSPACE);
    expect((await db().rpc("delete_workspace_now", { p_workspace: ws, p_person: owner })).data).toBe(false);
    // Left out keeps the stored day, and settling ends the request because that day is over.
    await push(org, {});
    expect(await request(ws)).toBeNull();
    expect(await exists(ws)).toBe(true);
  });

  it("keeps the last Workspace when the plan only changes, and forgets the day once no plan is left", async () => {
    const org = await organisation();
    const owner = await person();
    const ws = await owned(org, owner);
    const day = until.slice(0, 10);
    expect((await push(org, { scheduled: { size: "Founder", on: day } })).scheduled).toEqual({ size: "Founder", on: `${day}T00:00:00.000Z` });
    expect(await workspaceDeletionHeldByPlan(actor(ws, owner))).toBe(true);
    expect(await workspaceDeletionLosesPlanUntil(actor(ws, owner))).toBeNull();
    await expect(push(org, { scheduled: { size: null, on: "soon" } })).rejects.toThrow(/scheduled\.on/);
    // How often the coming plan is paid is kept with it, and goes when a later change says none.
    expect((await push(org, { scheduled: { size: "Founder", on: day, interval: "year" } })).scheduled).toEqual({ size: "Founder", on: `${day}T00:00:00.000Z`, interval: "year" });
    await expect(push(org, { scheduled: { size: null, on: day, interval: "month" } })).rejects.toThrow(/scheduled\.interval/);
    await expect(push(org, { scheduled: { size: "Founder", on: day, interval: "week" as "month" } })).rejects.toThrow(/scheduled\.interval/);
    expect((await push(org, { scheduled: { size: "Founder", on: day } })).scheduled).toEqual({ size: "Founder", on: `${day}T00:00:00.000Z` });
    expect((await push(org, { size: null, paidPlan: false })).scheduled).toBeUndefined();
  });

  it("counts an end through the whole of its day", async () => {
    const org = await organisation();
    const owner = await person();
    const ws = await owned(org, owner);
    // Today as a day alone is stored as 00:00 UTC, which is already behind now.
    await push(org, { scheduled: { size: null, on: new Date().toISOString().slice(0, 10) } });
    expect(await workspaceDeletionHeldByPlan(actor(ws, owner))).toBe(false);
    expect(await workspaceDeletionLosesPlanUntil(actor(ws, owner))).not.toBeNull();
    expect((await organisationBoughtPlan(actor(ws, owner)))?.scheduled).not.toBeNull();
    await ask(ws, owner, false, -1);
    await push(org, {});
    expect(await request(ws)).not.toBeNull();
  });

  it("keeps, shows and clears a payment that did not go through", async () => {
    const org = await organisation();
    const owner = await person();
    const ws = await owned(org, owner);
    const endsOn = until.slice(0, 10);
    expect((await push(org, { paymentProblem: { endsOn } })).paymentProblem).toEqual({ endsOn });
    // Left out keeps what is stored.
    expect((await push(org, {})).paymentProblem).toEqual({ endsOn });
    expect((await organisationBoughtPlan(actor(ws, owner)))?.paymentProblem).toEqual({ endsOn });
    // Nothing is pushed again when the days run out: shown through its own day, hidden afterwards.
    await push(org, { paymentProblem: { endsOn: days(0).slice(0, 10) } });
    expect((await organisationBoughtPlan(actor(ws, owner)))?.paymentProblem).not.toBeNull();
    await push(org, { paymentProblem: { endsOn: days(-1).slice(0, 10) } });
    expect((await organisationBoughtPlan(actor(ws, owner)))?.paymentProblem).toBeNull();
    await expect(push(org, { paymentProblem: { endsOn: "2027-02-30" } })).rejects.toThrow(/paymentProblem/);
    expect((await push(org, { paymentProblem: null })).paymentProblem).toBeUndefined();
    await push(org, { paymentProblem: { endsOn } });
    expect((await push(org, { size: null, paidPlan: false })).paymentProblem).toBeUndefined();
  });

  it("names a bought plan to Owners and Admins, and keeps the menu link", async () => {
    const org = await organisation();
    const owner = await person();
    const ws = await owned(org, owner);
    await push(org, { overrides: [{ key: "people", value: 10, reason: "test", endsAt: null }, { key: "metric_pool", value: 50, reason: "test", endsAt: null }], scheduled: { size: null, on: until } });
    const plan = await organisationBoughtPlan(actor(ws, owner));
    expect(plan).toMatchObject({ name: "Team", people: 10, scheduled: { size: null }, pool: { metrics: 50 } });
    expect(await planInMenu(actor(ws, owner))).toBe(true);
    await expect(organisationBoughtPlan({ ...actor(ws, owner), role: "member" })).rejects.toThrow();
    expect(await planInMenu({ ...actor(ws, owner), role: "member" })).toBe(false);
  });

  it("hands over only in the Workspace that bought the plan, and names it only to who is in it", async () => {
    const org = await organisation();
    const [buyer, other] = [await person(), await person()];
    const bought = await owned(org, buyer);
    const second = await owned(org, other);
    const env = { ZIFFR_CLOUD_KEY: "k".repeat(40), ZIFFR_CLOUD_URL: "https://cloud.example.test", ZIFFR_SITE_URL: "https://ziffr.example.test" };
    const refusal = (who: string, purpose: "size" | "billing" | "cancel" = "billing") => handover(actor(second, who), purpose, env).then(() => "", (e: Error) => e.message);

    expect((await push(org, { managedBy: bought.toUpperCase() })).managedBy).toBe(bought);
    // Left out keeps what is stored.
    expect((await push(org, {})).managedBy).toBe(bought);
    for (const purpose of ["size", "billing", "cancel"] as const) expect(await refusal(other, purpose)).toBe("This plan is managed in another Workspace of your Organisation. Its Billing Owner changes or cancels it there.");
    expect(await planManagedIn(actor(second, other))).toBe("another Workspace of your Organisation");
    expect(await planManagedIn(actor(bought, buyer))).toBeNull();
    await db().from("memberships").insert({ workspace_id: bought, user_id: other, role: "member" }).throwOnError();
    expect(await planManagedIn(actor(second, other))).toBe("Plan test");

    await expect(push(org, { managedBy: "nonsense" })).rejects.toThrow(/managedBy/);
    // A Workspace of another Organisation, a deleted one and none all leave things as they were.
    const foreign = await owned(await organisation(), buyer);
    for (const managedBy of [foreign, crypto.randomUUID(), null]) {
      await push(org, { managedBy });
      expect(await planManagedIn(actor(second, other))).toBeNull();
      expect(await refusal(other)).not.toContain("managed in");
    }
    // Nobody can enter a Workspace an Installation Admin closed, so it must not keep everyone else from cancelling.
    await push(org, { managedBy: bought });
    await db().from("workspaces").update({ closed_by_admin_at: new Date().toISOString() }).eq("id", bought).throwOnError();
    expect(await planManagedIn(actor(second, other))).toBeNull();
    await db().from("workspaces").update({ closed_by_admin_at: null }).eq("id", bought).throwOnError();
    // A push that leaves no plan forgets it.
    await push(org, { managedBy: bought });
    expect((await push(org, { size: null, paidPlan: false })).managedBy).toBeUndefined();
  });
});
