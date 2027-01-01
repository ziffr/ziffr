// A Practice Workspace's working example of the Tell step "All values are in" (GLOSSARY: Practice Workspace, Tell,
// Delivery, Inbox; #3510): its person is the one told once they enter the month's last value of "Monthly finance close".
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Actor } from "./actor";
import { db } from "./db";
import { submitFormLink } from "./form-submit";
import { markDemoSeedDone, readDemoState } from "./demo-reset";
import { listInbox, replyInInbox } from "./practice-inbox";
import { makePracticeWorkspace } from "./practice-workspace";
import { openRows } from "./sealed-columns";
import { openWorkflowRows } from "./workflow-rows";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

let actor: Actor;
let cleanup: () => Promise<void> = async () => {};

beforeAll(async () => {
  process.env.ZIFFR_SECRETS_KEY ??= randomBytes(32).toString("base64");
  for (const fn of ["demo_reset", "prototype_seed_history", "prototype_seed_goals"]) {
    const { error } = await db().rpc(fn, fn === "demo_reset" ? { min_gap: "0 seconds" } : {});
    if (error) throw new Error(`${fn}: ${error.message}`);
  }
  await markDemoSeedDone(Number((await readDemoState())?.generation));
  const home = await workspace("Home");
  const personId = await home.person("owner", { email: `tell-${randomUUID().slice(0, 8)}@example.test`, signIn: true });
  await makePracticeWorkspace({ personId });
  const ws = String((await db().from("workspaces").select("id").eq("practice_for", personId).single()).data!.id);
  actor = { personId, workspaceId: ws, role: "owner" };
  cleanup = async () => {
    await db().rpc("delete_practice_workspace", { p_workspace: ws, p_person: personId });
    await home.cleanup();
  };
});
afterAll(() => cleanup());

/** The person's "All values are in" messages in the Practice Workspace, opened. */
async function told() {
  const { data } = await db().from("deliveries").select("*").eq("workspace_id", actor.workspaceId).eq("kind", "alert");
  return (await openRows("deliveries", actor.workspaceId, data ?? [])).filter((d) => String(d.subject).startsWith("All values are in"));
}

describe("the Tell step of a Practice Workspace", () => {
  it("tells its person, in the Outbox and the Inbox, once they entered the month's last value", async () => {
    const { data } = await db().from("workflows").select("id, name, config").eq("workspace_id", actor.workspaceId);
    const flow = (await openWorkflowRows(actor.workspaceId, data)).find((w) => w.name === "Monthly finance close")!;
    const step = (flow.config as { steps: { type: string; people?: string[]; condition?: unknown }[] }).steps.find((s) => s.type === "tell");
    expect(step).toMatchObject({ condition: { kind: "all_values_in" }, people: [actor.personId] });
    expect((flow.config as { steps: { type: string; approvers?: string[] }[] }).steps.find((s) => s.type === "approve")?.approvers).toEqual([actor.personId]);

    expect(await told()).toEqual([]);
    const month = `${new Date().toISOString().slice(0, 7)}-01`;
    const { data: metrics } = await db().from("metrics").select("slug").eq("workflow_id", flow.id).order("id");
    const slugs = (metrics ?? []).map((m) => String(m.slug));
    expect(slugs.sort()).toEqual(["cost", "orders", "revenue"]);
    // Values the person can type whatever the calendar says. The demo's Target alone is not one: after December's peak
    // January's Target lies far below the month before. Revenue and Orders take the larger of the two, which is on
    // Target and no jump; Cost takes half the month before, on Target and always a jump (an Unusual Value).
    const lastMonth = new Date(Date.parse(month) - 86_400_000).toISOString().slice(0, 7) + "-01";
    const usual = async (slug: string) => {
      const { data: m } = await db().from("metrics").select("id, target_min, target_max").eq("workspace_id", actor.workspaceId).eq("slug", slug).single();
      const { data: rows } = await db().from("series_values").select("*").eq("metric_id", m!.id).eq("kind", "target").eq("period_start", month);
      const [target] = await openRows("series_values", actor.workspaceId, rows ?? [], "complete");
      const { data: held } = await db().from("observations").select("*").eq("metric_id", m!.id).eq("period_start", lastMonth).order("id", { ascending: false }).limit(1);
      const [before] = await openRows("observations", actor.workspaceId, held ?? [], "complete");
      const aim = Number(target?.value ?? m!.target_min ?? m!.target_max);
      return { id: m!.id as number, value: slug === "cost" ? Math.min(aim, Math.round(Number(before!.value) / 2)) : Math.max(aim, Number(before!.value)) };
    };
    // Revenue and Orders take the Web form (the person's own form link); Cost takes the reply to its request.
    for (const slug of ["revenue", "orders"]) {
      const { id, value } = await usual(slug);
      const { data: token } = await db().from("tokens").select("code").eq("workspace_id", actor.workspaceId).eq("metric_id", id).eq("submitter_id", actor.personId).single();
      expect((await submitFormLink(String(token!.code), { value: String(value) })).outcome).not.toContain("rejected");
    }
    expect(await told()).toEqual([]);
    const request = (await listInbox(actor, "email")).items.find((i) => i.canReply && i.subject.includes("numbers due"))!;
    const line = /(\d+)\. Cost,/.exec(request.body)![1];
    await replyInInbox(actor, request.deliveryId, `${line}: ${(await usual("cost")).value}`);

    // Cost is far below the month before, so it is an Unusual Value: nobody else can act in Practice, and it
    // comes back to its own Submitter to confirm.
    expect(await told()).toEqual([]);
    const check = (await listInbox(actor, "email")).items.find((i) => i.canReply && i.body.includes("Nobody else can approve it"))!;
    await replyInInbox(actor, check.deliveryId, "confirm");
    const { data: states } = await db().from("period_states").select("state").eq("workspace_id", actor.workspaceId).eq("period_start", month);
    expect((states ?? []).map((x) => x.state)).toEqual(["published", "published", "published"]);
    const messages = await told();
    expect(messages).toHaveLength(1);
    expect(messages[0].recipient_id).toBe(actor.personId);
    for (const name of ["Revenue", "Orders", "Cost"]) expect(String(messages[0].body)).toContain(name);
    const inbox = [...(await listInbox(actor, "email")).items, ...(await listInbox(actor, "chat")).items];
    expect(inbox.filter((i) => i.deliveryId === messages[0].id)).toHaveLength(1);
  });
});
