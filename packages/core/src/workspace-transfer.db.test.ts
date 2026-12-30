// Workspace Transfer against the real database (GLOSSARY: Workspace Transfer, Organisation Admin, Organisation Log; spec 0114): who may
// offer and answer, what the Admin sees, what moves with the Workspace, the refusals, and that nothing else moves a Workspace.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { listOwnOrganisationRequests } from "./organisation-requests";
import { Forbidden, creatorOf } from "./actor";
import { screensOn, blockInOrganisationOf, adminSetup } from "./test/organisation-admin-fixtures";
import { organisationIdOf, workspace } from "./test/db-fixtures";
import { organisationLog } from "./organisation-log-screen";
import { slackOrganisationContext, sealSecret, openSecret } from "./secrets";
import {
  acceptWorkspaceTransfer, declineWorkspaceTransfer, incomingWorkspaceTransfers, MAX_OFFERS_PER_DAY, offerWorkspaceTransfer,
  withdrawWorkspaceTransfer, workspaceTransferView, expireWorkspaceTransfers, MAX_OFFER_MAILS_PER_ADDRESS,
} from "./workspace-transfer";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });

/** A company Organisation with an Admin, and somebody's own Workspace in another Organisation, without the feature. */
async function setup() {
  const company = await adminSetup();
  cleanups.push(company.cleanup);
  const boss = `boss.${randomUUID().slice(0, 8)}@company.test`;
  await db().from("profiles").update({ email: boss }).eq("id", company.owner).throwOnError();
  const own = await workspace("My own");
  const anna = await own.person("owner");
  const from = await organisationIdOf(own.id);
  cleanups.push(async () => {
    await db().from("organisation_blocks").delete().eq("organisation_id", company.organisation);
    await db().from("organisation_log").delete().in("organisation_id", [from, company.organisation]);
    await own.cleanup();
    // The old Organisation stays after a move; the test takes it away, or the hosted setting cannot be switched off again.
    await db().from("organisations").delete().eq("id", from);
  });
  const admin = { personId: company.owner, organisationId: company.organisation };
  const offer = async () => { await offerWorkspaceTransfer(own.actor(anna), { email: ` ${boss.toUpperCase()} ` }); return (await incomingWorkspaceTransfers(admin))[0]!; };
  const where = async () => (await db().from("workspaces").select("organisation_id").eq("id", own.id).single()).data!.organisation_id as string;
  return { company, boss, own, anna, from, admin, offer, where };
}

describe("offering", () => {
  it("is for a signed-in Owner only, and answers the same for any address", async () => {
    const s = await setup();
    const member = await s.own.person("admin");
    await expect(offerWorkspaceTransfer(s.own.actor(member, "admin"), { email: s.boss })).rejects.toBeInstanceOf(Forbidden);
    await expect(offerWorkspaceTransfer(creatorOf(s.own.actor(s.anna)), { email: s.boss })).rejects.toBeInstanceOf(Forbidden);
    const nobody = await offerWorkspaceTransfer(s.own.actor(s.anna), { email: "nobody@nowhere.test" });
    expect(Object.keys(nobody)).toEqual(["expiresAt"]);
    expect(await incomingWorkspaceTransfers(s.admin)).toEqual([]);
    await expect(offerWorkspaceTransfer(s.own.actor(s.anna), { email: s.boss })).rejects.toThrow("already waiting");
    await withdrawWorkspaceTransfer(s.own.actor(s.anna));
    expect(await workspaceTransferView(s.own.actor(s.anna))).toEqual({ waiting: null });
    expect((await db().from("workspace_transfers").select("to_email").eq("workspace_id", s.own.id)).data).toEqual([{ to_email: null }]);
  });

  it("stops after some offers in a day", async () => {
    const s = await setup();
    for (let i = 0; i < MAX_OFFERS_PER_DAY; i++) {
      await offerWorkspaceTransfer(s.own.actor(s.anna), { email: "nobody@nowhere.test" });
      await withdrawWorkspaceTransfer(s.own.actor(s.anna));
    }
    await expect(offerWorkspaceTransfer(s.own.actor(s.anna), { email: s.boss })).rejects.toThrow("one day");
  });
});

describe("answering", () => {
  it("shows the Admin the name, people, roles and a count; accepting moves it and gives no role", async () => {
    const s = await setup();
    const seen = await s.offer();
    expect(seen).toMatchObject({ workspaceName: "My own", metrics: 0 });
    expect(seen.people.map((p) => p.role)).toEqual(["owner"]);
    await acceptWorkspaceTransfer(s.admin, seen.id);
    expect(await s.where()).toBe(s.company.organisation);
    expect((await db().from("memberships").select("user_id").eq("workspace_id", s.own.id)).data).toEqual([{ user_id: s.anna }]);
    const log = await organisationLog(s.admin);
    expect(log.entries.map((e) => e.kind)).toContain("Workspace moved in");
    const old = (await db().from("organisation_log").select("kind, workspace_id").eq("organisation_id", s.from)).data!;
    expect(old.find((l) => l.kind === "Workspace moved out")).toMatchObject({ workspace_id: null });
    const audit = (await db().from("audit_events").select("kind").eq("workspace_id", s.own.id)).data!.map((e) => e.kind);
    expect(audit).toEqual(expect.arrayContaining(["workspace.move_offered", "workspace.moved"]));
    await expect(acceptWorkspaceTransfer(s.admin, seen.id)).rejects.toThrow("no longer waiting");
  });

  it("is not for a person who does not administer the Organisation", async () => {
    const s = await setup();
    const seen = await s.offer();
    const other = await s.company.w.person("member");
    await expect(acceptWorkspaceTransfer({ personId: other, organisationId: s.company.organisation }, seen.id)).rejects.toBeInstanceOf(Forbidden);
    await expect(acceptWorkspaceTransfer({ personId: s.anna, organisationId: s.company.organisation }, seen.id)).rejects.toBeInstanceOf(Forbidden);
    expect(await s.where()).toBe(s.from);
  });

  it("is only for the person addressed, not another Admin of the same Organisation", async () => {
    const s = await setup();
    const seen = await s.offer();
    const second = await s.company.w.person("member");
    await db().from("organisation_admins").insert({ organisation_id: s.company.organisation, person_id: second }).throwOnError();
    const other = { personId: second, organisationId: s.company.organisation };
    expect(await incomingWorkspaceTransfers(other)).toEqual([]);
    await expect(acceptWorkspaceTransfer(other, seen.id)).rejects.toThrow("no longer waiting");
    await expect(declineWorkspaceTransfer(other, seen.id)).rejects.toThrow("no longer waiting");
    const { error } = await db().rpc("accept_workspace_transfer", { p_transfer: seen.id, p_org: s.company.organisation, p_admin: second });
    expect(error?.message).toBe("gone");
    expect(await s.where()).toBe(s.from);
  });

  it("moves it into the Organisation the answer names, for an Admin of two", async () => {
    const s = await setup();
    const other = await adminSetup({ hosted: false });
    cleanups.push(async () => {
      await db().from("organisation_log").delete().eq("organisation_id", other.organisation);
      await other.cleanup();
      await db().from("organisations").delete().eq("id", other.organisation);
    });
    const { id } = await s.offer();
    // Not an Admin there yet: naming that Organisation gets nowhere.
    const there = { personId: s.admin.personId, organisationId: other.organisation };
    await expect(acceptWorkspaceTransfer(there, id)).rejects.toBeInstanceOf(Forbidden);
    expect(await s.where()).toBe(s.from);
    await db().from("organisation_admins").insert({ organisation_id: other.organisation, person_id: s.admin.personId }).throwOnError();
    await acceptWorkspaceTransfer(there, id);
    expect(await s.where()).toBe(other.organisation);
  });

  it("declines without moving anything", async () => {
    const s = await setup();
    await declineWorkspaceTransfer(s.admin, (await s.offer()).id);
    expect(await s.where()).toBe(s.from);
    expect(await incomingWorkspaceTransfers(s.admin)).toEqual([]);
  });

  it("refuses while a member is blocked there, and when there is no room", async () => {
    const s = await setup();
    const seen = await s.offer();
    const unblock = await blockInOrganisationOf(s.company.w.id, s.anna);
    await expect(acceptWorkspaceTransfer(s.admin, seen.id)).rejects.toThrow("blocked");
    await unblock();
    const { error } = await db().rpc("accept_workspace_transfer", { p_transfer: seen.id, p_org: s.from, p_admin: s.anna });
    expect(error?.code).toBe("ZF0O2");
    expect(await s.where()).toBe(s.from);
  });

  it("ends an offer whose maker is blocked there, and the database refuses it too", async () => {
    const s = await setup();
    const seen = await s.offer();
    cleanups.push(async () => { await db().from("organisation_blocks").delete().eq("organisation_id", s.from); });
    await db().from("organisation_blocks").insert({ organisation_id: s.from, person_id: s.anna, blocked_by: s.anna }).throwOnError();
    expect((await db().from("workspace_transfers").select("state").eq("id", seen.id).single()).data!.state).toBe("withdrawn");
    await expect(offerWorkspaceTransfer(s.own.actor(s.anna), { email: s.boss })).rejects.toBeInstanceOf(Forbidden);
    await db().from("workspace_transfers").update({ state: "waiting", to_email: s.boss }).eq("id", seen.id).throwOnError();
    expect(await incomingWorkspaceTransfers(s.admin)).toEqual([]);
    await expect(acceptWorkspaceTransfer(s.admin, seen.id)).rejects.toThrow("no longer waiting");
    const { error } = await db().rpc("accept_workspace_transfer", { p_transfer: seen.id, p_org: s.company.organisation, p_admin: s.company.owner });
    expect(error?.message).toBe("not_movable");
    expect(await s.where()).toBe(s.from);
  });

  it("ends an offer whose maker is no longer an Owner, and shows the Admin nothing of it", async () => {
    const s = await setup();
    const seen = await s.offer();
    await s.own.person("owner");
    await s.own.setRole(s.anna, "member");
    expect((await db().from("workspace_transfers").select("state").eq("id", seen.id).single()).data!.state).toBe("withdrawn");
    await db().from("workspace_transfers").update({ state: "waiting", to_email: s.boss }).eq("id", seen.id).throwOnError();
    expect(await incomingWorkspaceTransfers(s.admin)).toEqual([]);
  });

  it("takes its own chat connection along, sealed for the new Organisation", async () => {
    const s = await setup();
    const saved = process.env.ZIFFR_SECRETS_KEY;
    process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 7).toString("base64");
    cleanups.push(async () => { await db().from("slack_installations").delete().eq("workspace_id", s.own.id); if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved; });
    await db().from("slack_installations").insert({ workspace_id: s.own.id, organisation_id: s.from, team_id: `T${randomUUID().slice(0, 8).toUpperCase()}`, app_id: "A0TEST1", bot_user_id: "U0TEST1", bot_token: sealSecret("xoxb-test", slackOrganisationContext(s.from)), token_sealed_by: "organisation" }).throwOnError();
    await acceptWorkspaceTransfer(s.admin, (await s.offer()).id);
    const row = (await db().from("slack_installations").select("organisation_id, bot_token").eq("workspace_id", s.own.id).single()).data!;
    expect(row.organisation_id).toBe(s.company.organisation);
    expect(openSecret(row.bot_token as string, slackOrganisationContext(s.company.organisation))).toBe("xoxb-test");
  });

  it("moves it with add without asking on, and switches that off", async () => {
    const s = await setup();
    await db().from("workspaces").update({ org_auto_add: true, org_auto_add_by: s.anna }).eq("id", s.own.id).throwOnError();
    await acceptWorkspaceTransfer(s.admin, (await s.offer()).id);
    expect(await s.where()).toBe(s.company.organisation);
    expect((await db().from("workspaces").select("org_auto_add, org_auto_add_audit_due").eq("id", s.own.id).single()).data)
      .toEqual({ org_auto_add: false, org_auto_add_audit_due: false });
  });

  it("counts a Trial Workspace against a paying Organisation's allowances", async () => {
    const s = await setup();
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 5 * 86_400_000).toISOString() }).eq("id", s.own.id).throwOnError();
    await db().from("organisations").update({ paid_plan: true }).eq("id", s.company.organisation).throwOnError();
    const seen = await s.offer();
    // Room for the company's one Workspace only. Set after the allowances are resolved, so asked of the database itself.
    await db().from("organisations").update({ workspace_allowance: 1 }).eq("id", s.company.organisation).throwOnError();
    const { error } = await db().rpc("accept_workspace_transfer", { p_transfer: seen.id, p_org: s.company.organisation, p_admin: s.company.owner });
    expect(error?.message).toBe("workspace_allowance");
    await db().from("organisations").update({ workspace_allowance: 2 }).eq("id", s.company.organisation).throwOnError();
    const ok = await db().rpc("accept_workspace_transfer", { p_transfer: seen.id, p_org: s.company.organisation, p_admin: s.company.owner });
    expect(ok.error).toBeNull();
    // It stays a trial until the plan is next settled.
    expect((await db().from("workspaces").select("trial_ends_at").eq("id", s.own.id).single()).data!.trial_ends_at).not.toBeNull();
  });

  it("does not leave a running plan without a Workspace", async () => {
    const s = await setup();
    const seen = await s.offer();
    await db().from("organisations").update({ implicit: false, paid_plan: true }).eq("id", s.from).throwOnError();
    await expect(acceptWorkspaceTransfer(s.admin, seen.id)).rejects.toThrow("cannot move right now");
    await withdrawWorkspaceTransfer(s.own.actor(s.anna));
    await expect(offerWorkspaceTransfer(s.own.actor(s.anna), { email: s.boss })).rejects.toThrow("running Plan");
    expect(await s.where()).toBe(s.from);
  });

  it("mails one address only so often, and ends an offer nobody answered", async () => {
    const s = await setup();
    for (let i = 0; i <= MAX_OFFER_MAILS_PER_ADDRESS; i++) {
      if (i) await withdrawWorkspaceTransfer(s.own.actor(s.anna));
      await offerWorkspaceTransfer(s.own.actor(s.anna), { email: s.boss });
    }
    const rows = async () => (await db().from("workspace_transfers").select("state, to_email, to_hash, mailed").eq("workspace_id", s.own.id).order("created_at")).data!;
    expect((await rows()).map((r) => r.mailed)).toEqual([true, true, true, false]);
    await expireWorkspaceTransfers(new Date(Date.now() + 40 * 86_400_000));
    expect((await rows()).at(-1)).toMatchObject({ state: "withdrawn", to_email: null, to_hash: null });
  });

  it("no longer names a moved Workspace in the old Organisation's request list", async () => {
    const s = await setup();
    // The old Organisation is one with the screens on, as far as this list goes.
    await db().from("organisations").update({ implicit: false }).eq("id", s.from).throwOnError();
    await screensOn(s.from);
    const request = await db().from("organisation_requests").insert({ organisation_id: s.from, kind: "add", requested_by: s.anna, address_count: 1, role: "member", emails: [] }).select("id").single().throwOnError();
    await db().from("organisation_request_workspaces").insert({ request_id: request.data!.id, workspace_id: s.own.id }).throwOnError();
    const names = async () => (await listOwnOrganisationRequests({ personId: s.anna, organisationId: s.from })).requests.map((r) => r.workspaceName);
    const before = await names();
    await acceptWorkspaceTransfer(s.admin, (await s.offer()).id);
    expect(before).not.toEqual(["a Workspace that has left"]);
    expect(await names()).toEqual(["a Workspace that has left"]);
  });

  it("leaves every other change of the Organisation refused", async () => {
    const s = await setup();
    const { error } = await db().from("workspaces").update({ organisation_id: s.company.organisation }).eq("id", s.own.id);
    expect(error?.code).toBe("ZF0O1");
  });
});
