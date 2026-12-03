// Making a Workflow from a template and running one now, with a key (spec 0082, ticket #1730; GLOSSARY: Workflow Template,
// Workflow, Access Key): the scope workflows:run is a program's alone and only for an Owner or Admin, a run is for the
// creator's own Workflows and happens once a day, and the Audit Log names the key. Approvers need workflows:people.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import { Forbidden, type KeyActor, type Scope } from "./actor";
import { createWorkflowFromTemplateWithKey, listWorkflowTemplatesWithKey, runWorkflowNowWithKey, WorkflowRefused } from "./api-workflows";
import { db } from "./db";
import { saveWorkflowTemplate } from "./templates";
import { workspace } from "./test/db-fixtures";
import { saveWorkflow } from "./workflows";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 83).toString("base64"); });
afterEach(async () => {
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
  for (const c of cleanups.splice(0)) await c().catch(() => {});
});
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
type W = Awaited<ReturnType<typeof workspace>>;

async function keyOf(w: W, person: string, role: "owner" | "admin" | "member", scopes: Scope[]): Promise<KeyActor> {
  const { secret } = await createAccessKey(w.actor(person, role), { name: "Program", scopes, expiresOn: inDays(30) });
  return (await actorForSecret(secret)) as KeyActor;
}

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ada = await w.person("admin"); const ann = await w.person("member"); const bob = await w.person("member");
  // Two templates: one that asks for an Approver and one that asks for none.
  const withApproval = await saveWorkflow(w.actor(sara, "owner"), null, "Close with approval", { dueWorkingDays: 3, steps: [{ type: "approve", approvers: [ann], values: "unusual", nobodyElse: "self-check" }, { type: "publish", lock: false }] });
  const plain = await saveWorkflow(w.actor(sara, "owner"), null, "Plain close", { dueWorkingDays: 1, steps: [{ type: "remind", daysBefore: 1 }, { type: "publish", lock: false }] });
  const approvalTemplate = await saveWorkflowTemplate(w.actor(sara, "owner"), { workflowId: withApproval, name: "Approval template", description: "" });
  const plainTemplate = await saveWorkflowTemplate(w.actor(sara, "owner"), { workflowId: plain, name: "Plain template", description: "" });
  return { w, sara, ada, ann, bob, approvalTemplate, plainTemplate };
}

describe("createWorkflowFromTemplateWithKey", () => {
  it("lists the templates and makes a Workflow for the creator from one that asks for nobody, naming the key", async () => {
    const { w, ann, plainTemplate, approvalTemplate } = await setup();
    const key = await keyOf(w, ann, "member", ["metrics:read", "workflows:write"]);
    expect(await listWorkflowTemplatesWithKey(key)).toEqual(expect.arrayContaining([expect.objectContaining({ id: plainTemplate, approvers: 0 }), expect.objectContaining({ id: approvalTemplate, approvers: 1 })]));
    const made = await createWorkflowFromTemplateWithKey(key, { template: plainTemplate, name: "  Mine " });
    expect(made).toMatchObject({ name: "Mine", due_working_days: 1 });
    expect((await db().from("workflows").select("owner_id").eq("id", made.id).single()).data?.owner_id).toBe(ann);
  });

  it("refuses a template that asks for Approvers without workflows:people, a wrong count, a non-member, a missing scope and another Workspace's template", async () => {
    const { w, sara, ann, bob, approvalTemplate, plainTemplate } = await setup();
    const key = await keyOf(w, sara, "owner", ["metrics:read", "workflows:write"]);
    await expect(createWorkflowFromTemplateWithKey(key, { template: approvalTemplate, approvers: [ann] })).rejects.toBeInstanceOf(WorkflowRefused);
    await expect(createWorkflowFromTemplateWithKey(key, { template: approvalTemplate })).rejects.toThrow();
    const people = await keyOf(w, sara, "owner", ["metrics:read", "workflows:write", "workflows:people"]);
    await expect(createWorkflowFromTemplateWithKey(people, { template: approvalTemplate, approvers: [ann, bob] })).rejects.toThrow(/Approver/);
    await expect(createWorkflowFromTemplateWithKey(people, { template: approvalTemplate, approvers: ["00000000-0000-0000-0000-000000000000"] })).rejects.toThrow();
    expect(await createWorkflowFromTemplateWithKey(people, { template: approvalTemplate, approvers: [ann] })).toMatchObject({ steps: expect.arrayContaining([expect.objectContaining({ type: "approve", approvers: [ann] })]) });
    const readOnly = await keyOf(w, sara, "owner", ["metrics:read"]);
    await expect(createWorkflowFromTemplateWithKey(readOnly, { template: plainTemplate })).rejects.toThrow(/workflows:write/);
    // A template of another Workspace is not there.
    const other = await workspace(); cleanups.push(other.cleanup);
    const o = await other.person("owner");
    const foreign = await createWorkflowFromTemplateWithKey(await keyOf(other, o, "owner", ["metrics:read", "workflows:write"]), { template: plainTemplate }).catch((e) => e);
    expect(foreign).toBeInstanceOf(Forbidden);
  });
});

describe("runWorkflowNowWithKey", () => {
  // Days that begin tomorrow or later: saving a schedule whose day and hour have already come today records today as
  // skipped (skipPassedAskingDay), which made "run now" answer ran false whenever the test ran after 9:00 (#1925).
  const asking = { hour: 9, days: { kind: "every_n_days" as const, n: 7, from: inDays(2) } };

  it("runs the creator's own Workflow once a day, names the key in the Audit Log, and answers ran false the second time", async () => {
    const { w, ada } = await setup();
    const id = await saveWorkflow(w.actor(ada, "admin"), null, "Daily", { dueWorkingDays: 1, steps: [{ type: "publish", lock: false }], asking });
    // Saving a schedule after its hour records today as skipped (skipPassedAskingDay), so the test would pass only before 09:00
    // in the Workspace's time zone. Clear that record: what is checked is the run now, whatever the time of day.
    await db().from("workflow_asking_runs").delete().eq("workflow_id", id).eq("state", "skipped");
    const key = await keyOf(w, ada, "admin", ["workflows:run"]);
    expect(await runWorkflowNowWithKey(key, id)).toMatchObject({ ran: true });
    const { data: audit } = await db().from("audit_events").select("access_key_id").eq("workspace_id", w.id).eq("kind", "workflow.run_now");
    expect(audit).toEqual([{ access_key_id: Number(key.key.id) }]);
    expect(await runWorkflowNowWithKey(key, id)).toEqual({ ran: false, prompts: 0, reminders: 0, escalations: 0 });
  });

  it("is refused without the scope, for a creator who is no Owner or Admin, a revoked key, someone else's Workflow and one without its own schedule", async () => {
    const { w, sara, ada, ann } = await setup();
    const mine = await saveWorkflow(w.actor(ada, "admin"), null, "Mine", { dueWorkingDays: 1, steps: [{ type: "publish", lock: false }], asking });
    const owners = await saveWorkflow(w.actor(sara, "owner"), null, "Owner's", { dueWorkingDays: 1, steps: [{ type: "publish", lock: false }], asking });
    const noSchedule = await saveWorkflow(w.actor(ada, "admin"), null, "Daily run", { dueWorkingDays: 1, steps: [{ type: "publish", lock: false }] });
    await expect(runWorkflowNowWithKey(await keyOf(w, ada, "admin", ["metrics:read"]), mine)).rejects.toThrow(/workflows:run/);
    const key = await keyOf(w, ada, "admin", ["workflows:run"]);
    // A key whose creator's role is no longer Owner or Admin runs nothing; a Member cannot even make the key.
    await expect(runWorkflowNowWithKey({ ...key, role: "member" }, mine)).rejects.toBeInstanceOf(Forbidden);
    await expect(createAccessKey(w.actor(ann, "member"), { name: "x", scopes: ["workflows:run"], expiresOn: inDays(30) })).rejects.toThrow(/Owners and Admins/);
    // Someone else's Workflow answers like one that is not there.
    await expect(runWorkflowNowWithKey(key, owners)).rejects.toBeInstanceOf(Forbidden);
    await expect(runWorkflowNowWithKey(key, 2_000_000_000)).rejects.toBeInstanceOf(Forbidden);
    await expect(runWorkflowNowWithKey(key, noSchedule)).rejects.toThrow(/daily run/);
    await db().from("access_keys").update({ revoked_at: new Date().toISOString() }).eq("id", Number(key.key.id));
    await expect(runWorkflowNowWithKey(key, mine)).rejects.toBeInstanceOf(Forbidden);
  });

  it("is never an assistant's: the database refuses the scope in an assistant's row", async () => {
    const { w, sara } = await setup();
    const client = `zc_${"d".repeat(22)}`;
    await db().from("oauth_clients").upsert({ id: client, name: "Test", redirect_uris: ["https://example.com/cb"] });
    const insert = async (scopes: string[], prefix: string) => (await db().from("access_keys").insert({ workspace_id: w.id, created_by: sara, name: "Assistant", kind: "assistant", oauth_client_id: client, scopes, expires_on: inDays(30), prefix, secret_hash: prefix.padEnd(64, "0") }).select("id")).error?.message ?? null;
    expect(await insert(["metrics:read"], "dd0000000001")).toBeNull();
    expect(await insert(["workflows:run"], "dd0000000002")).toMatch(/access_keys_assistant_never_approves/);
    cleanups.push(async () => { await db().from("access_keys").delete().eq("workspace_id", w.id); await db().from("oauth_clients").delete().eq("id", client); });
  });
});
