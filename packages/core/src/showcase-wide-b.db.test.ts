// Showcase File widening B against the real database (spec 0098; GLOSSARY: Showcase File): a small file that uses every new field
// (a Workflow, a Stand-in with Away dates, Alerts, and history: Prompts, reminders, Approvals, a question and a To-do) is built and
// verified with no difference; then one item in each area is changed in the database and verify names exactly that area; and
// nothing reaches a sender.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkShowcase } from "@ziffr/showcase";
import { db } from "./db";
import { PracticeRefused } from "./practice";
import { Forbidden } from "./actor";
import { writeShowcaseHistory } from "./showcase-history";
import { applyShowcase, teardownShowcase, verifyShowcase } from "./showcase-runner";
import { getMetrics } from "./workspace-data";

const ctx = { now: new Date("2026-12-09T10:00:00Z"), readFile: () => undefined };
const ID = `v${randomUUID().slice(0, 8)}`;
const admin = { personId: `t-${randomUUID()}` };
let saved: string | null = null;
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };

const person = (id: string, role: string) => ({ id, name: `${id[0]!.toUpperCase()}${id.slice(1)} Test`, email: `${id}@wideb.invalid`, role });
const checked = checkShowcase({
  format: "ziffr.showcase/1",
  organisation: { name: "Wide B Test" },
  workspaces: [{
    slug: "wideb", name: "Wide B", timeZone: "UTC",
    people: [person("ana", "admin"), person("bo", "member"), person("cy", "member"), person("di", "member")],
    metrics: [
      { id: "sales", name: "Sales", aggregation: "sum", values: [10, 11, 12, 13, 14, 15], submittedBy: "bo", owner: "ana", submitters: ["bo", "cy"], workflow: "close" },
      { id: "north", name: "Sales North", aggregation: "sum", values: [4, 5, 6, 7, 8, 9], submittedBy: "cy", owner: "ana", submitters: ["cy"] },
    ],
    workflows: [{ id: "close", name: "Monthly close", template: "monthly-close", approvers: ["di"], asking: { days: "weekdays", hour: 9 } }],
    standIns: [{ metric: "sales", submitter: "bo", standIn: "cy", awayFromDay: -3, awayToDay: 3 }],
    alerts: [{ metric: "sales", by: "ana", kind: "below", value: 12 }, { metric: "sales", kind: "missing_after_due" }],
    history: {
      prompts: [
        { metric: "sales", person: "bo", periodsAgo: 2, answeredAfterDays: 2, source: "mail", reminders: [{ afterDays: 1 }, { afterDays: 2, state: "skipped" }] },
        { metric: "north", person: "cy", periodsAgo: 1 },
      ],
      approvals: [
        { metric: "sales", periodsAgo: 3, approver: "di", outcome: "approved", comment: "Looks right." },
        { metric: "sales", periodsAgo: 1, approver: "di", outcome: "waiting" },
      ],
      threads: [
        { metric: "sales", periodsAgo: 2, by: "ana", to: "bo", text: "Why was this month high?", replies: [{ by: "bo", text: "A one-off order." }] },
        { metric: "sales", periodsAgo: 1, kind: "todo", by: "ana", to: "bo", text: "Check the total", dueInDays: 5 },
      ],
    },
  }],
});
if (!checked.ok) throw new Error(JSON.stringify(checked.mistakes));
const file = checked.expanded!;
const wsId = async () => ((await must(db().from("workspaces").select("id").eq("showcase_id", ID))) as { id: string }[])[0]!.id;

beforeAll(async () => {
  saved = ((await db().from("installation_settings").select("value").eq("name", "ZIFFR_SHOWCASES").maybeSingle()).data?.value as string | undefined) ?? null;
  await must(db().from("profiles").insert({ id: admin.personId, name: "Runner admin", role: "", color: "#000" }));
  await must(db().from("installation_admins").insert({ person_id: admin.personId }));
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: "true" }));
});
afterAll(async () => {
  await teardownShowcase(admin, ID).catch(() => undefined);
  await db().from("installation_admins").delete().eq("person_id", admin.personId);
  await db().from("profiles").delete().eq("id", admin.personId);
  if (saved === null) await db().from("installation_settings").delete().eq("name", "ZIFFR_SHOWCASES");
  else await db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: saved });
});

describe("Showcase File widening B", () => {
  it("builds Workflows, a Stand-in, Alerts and history, and verify finds no difference", async () => {
    const built = await applyShowcase(admin, ID, file, ctx);
    expect(built.verified?.differences).toEqual([]);
    const r = await verifyShowcase(admin, ID, file, ctx);
    expect(r.differences).toEqual([]);
    for (const area of ["Workflows", "Stand-ins", "Away", "Alerts", "History prompts", "History approvals", "History threads", "Nothing sent"]) expect(r.compared[area] ?? 0, area).toBeGreaterThan(0);
  });

  it("sends nothing: every Delivery is in the Outbox, and none can be moved on", async () => {
    const id = await wsId();
    const rows = (await must(db().from("deliveries").select("id, mail_state").eq("workspace_id", id))) as { id: number; mail_state: string }[];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((d) => d.mail_state === "outbox")).toBe(true);
    const { error } = await db().from("deliveries").update({ mail_state: "sent" }).eq("id", rows[0]!.id);
    expect(error).not.toBeNull();
    // The Showcase's schedule is intent only: the daily job does not pick the Workspace.
    const { data } = await db().from("workspaces").select("showcase_id").eq("id", id).single();
    expect(data?.showcase_id).toBe(ID);
  });

  it("refuses to write history outside a Showcase Workspace, and for anyone but the Owner", async () => {
    const id = await wsId();
    const empty = { prompts: [], approvals: [], threads: [] };
    await expect(writeShowcaseHistory({ personId: admin.personId, workspaceId: randomUUID(), role: "owner" }, empty, admin)).rejects.toBeInstanceOf(PracticeRefused);
    await expect(writeShowcaseHistory({ personId: admin.personId, workspaceId: id, role: "member" }, empty, admin)).rejects.toBeInstanceOf(Forbidden);
    // An Owner nobody stands behind (not the Runner, not an Installation Admin) writes no history.
    const other = { personId: `t-${randomUUID()}` };
    await expect(writeShowcaseHistory({ personId: other.personId, workspaceId: id, role: "owner" }, empty, other)).rejects.toBeInstanceOf(Forbidden);
    await expect(writeShowcaseHistory({ personId: other.personId, workspaceId: id, role: "owner" }, empty, admin)).rejects.toBeInstanceOf(Forbidden);
  });

  it("refuses history for a day that does not start a period of the Metric", async () => {
    const id = await wsId();
    const metricId = (await getMetrics(id)).find((m) => m.name === "Sales")!.id;
    const prompt = { metricId, personId: admin.personId, period: "2026-11-02", askedAt: "2026-12-01T09:00:00Z", answeredAt: null, source: null, reminders: [] };
    await expect(writeShowcaseHistory({ personId: admin.personId, workspaceId: id, role: "owner" }, { prompts: [prompt], approvals: [], threads: [] }, admin)).rejects.toThrow();
  });

  it("holds the member rule on a change too, and takes no Contact and no test message", async () => {
    const id = await wsId();
    const member = (await must(db().from("memberships").select("user_id").eq("workspace_id", id).eq("role", "member").limit(1)) as { user_id: string }[])[0]!.user_id;
    const promoted = await db().from("memberships").update({ role: "owner" }).eq("workspace_id", id).eq("user_id", member);
    expect(promoted.error?.message).toContain("practice_refused:memberships");
    const contact = await db().from("profiles").insert({ id: `t-${randomUUID()}`, name: "C", role: "", color: "#000", contact_workspace: id });
    expect(contact.error?.message).toContain("practice_refused:profiles");
    const sent = await db().rpc("claim_test_message", { p_workspace: id, p_person: admin.personId, p_way: "email", p_per_window: 1, p_window_minutes: 1, p_per_day: 1 });
    expect(sent.error?.message).toContain("practice_refused:test_message_sends");
  });

  it("names the area of each item changed in the database", async () => {
    const id = await wsId();
    const sales = (await getMetrics(id)).find((m) => m.name === "Sales")!;
    const flow = ((await must(db().from("workflows").select("id, config").eq("workspace_id", id))) as { id: number; config: { dueWorkingDays: number } }[])[0]!;
    await must(db().from("workflows").update({ config: { ...flow.config, dueWorkingDays: flow.config.dueWorkingDays + 1 } }).eq("id", flow.id));
    await must(db().from("alerts").update({ delivery: "email" }).eq("workspace_id", id).eq("kind", "below"));
    await must(db().from("prompts").update({ answered_at: null }).eq("workspace_id", id).eq("metric_id", sales.id).not("answered_at", "is", null));
    await must(db().from("actions").update({ created_at: "2026-01-01T09:00:00Z" }).eq("workspace_id", id).eq("purpose", "approval").eq("status", "open"));
    await must(db().from("actions").update({ due_date: "2030-01-01" }).eq("workspace_id", id).eq("kind", "task").is("purpose", null));
    await must(db().from("tokens").update({ stand_in_id: null }).eq("workspace_id", id).eq("metric_id", sales.id).not("stand_in_id", "is", null));
    const r = await verifyShowcase(admin, ID, file, ctx);
    expect(r.ok).toBe(false);
    const paths = r.differences.map((d) => d.path);
    for (const part of [".workflows[Monthly close].dueWorkingDays", ".alerts[", ".history.prompts[", ".history.approvals[", ".history.threads[", ".standIns["]) expect(paths.some((p) => p.includes(part)), part).toBe(true);
    // Nothing else is named: no Metric, value, Share or person differs.
    expect(paths.filter((p) => !/\.(workflows|alerts|history\.\w+|standIns)\[/.test(p))).toEqual([]);
  });
});
