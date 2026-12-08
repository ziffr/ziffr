// Duplicating a Workflow against the real database (GLOSSARY: Workflow, Checklist Item, Tell, Asking Schedule, Guest): the
// copy has the same steps and settings under new step ids, no Metric and no message; what is no longer valid is left out;
// only the source's owner who may create Workflows makes one.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { openWorkflowRow } from "./workflow-rows";
import { duplicateWorkflow, saveWorkflow } from "./workflows";
import { workspace } from "./test/db-fixtures";
import type { WorkflowConfig, WorkflowStep } from "./types";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

describe("duplicating a Workflow", () => {
  it("copies steps and settings under new ids with no Metric or message, and only for an owner who may create", async () => {
    const w = await workspace();
    cleanups.push(w.cleanup);
    const sara = w.actor(await w.person("owner"));
    const ann = w.actor(await w.person("member"), "member");
    const gone = await w.person("member");
    const steps: WorkflowStep[] = [
      { type: "tell", id: "tell-step-aaaa", condition: { kind: "below", value: "5" }, people: [ann.personId, gone], groups: [] },
      { type: "checklist", id: "tick-item-aaaa", kind: "tick", text: "Reconcile the bank account.", assignee: gone, standIn: ann.personId, dueWorkingDays: 4 },
      { type: "publish", lock: true },
    ];
    const id = await saveWorkflow(sara, null, "M".repeat(80), { dueWorkingDays: 5, lockSummary: true, asking: { hour: 9, days: { kind: "weekdays" } } as WorkflowConfig["asking"], steps });
    await w.dropMember(gone);

    const sent = async () => (await db().from("deliveries").select("id", { count: "exact", head: true }).eq("workspace_id", sara.workspaceId)).count ?? 0;
    const before = await sent();
    const copy = await duplicateWorkflow(sara, id);

    const read = async (n: number) => (await openWorkflowRow(sara.workspaceId, (await db().from("workflows").select("id, name, owner_id, config").eq("id", n).single()).data))!;
    const [from, to] = [await read(id), await read(copy)];
    const [was, now] = [from.config as WorkflowConfig, to.config as WorkflowConfig];
    expect(to.name).toBe(`${"M".repeat(73)} (copy)`);
    expect(to.owner_id).toBe(sara.personId);
    expect(was.asking).toBeDefined();
    expect(now).toMatchObject({ dueWorkingDays: 5, lockSummary: true, asking: was.asking });
    expect(now.steps[0]).toMatchObject({ type: "tell", condition: { kind: "below", value: "5" }, people: [ann.personId] });
    expect(now.steps[1]).toMatchObject({ type: "checklist", kind: "tick", text: "Reconcile the bank account.", assignee: null, standIn: ann.personId, dueWorkingDays: 4 });
    const ids = (c: WorkflowConfig) => c.steps.flatMap((s) => ("id" in s ? [s.id] : []));
    expect(ids(now)).toHaveLength(2);
    expect(ids(now).filter((x) => ids(was).includes(x))).toEqual([]);
    expect((await db().from("metrics").select("id").eq("workflow_id", copy)).data).toEqual([]);
    expect((await db().from("actions").select("id").eq("workflow_id", copy)).data).toEqual([]);
    expect(await sent()).toBe(before);

    // Not the owner, an owner who is a Guest now, and an id that is nobody's: refused, and nothing is made.
    await expect(duplicateWorkflow(ann, id)).rejects.toBeInstanceOf(Forbidden);
    await expect(duplicateWorkflow({ ...sara, role: "guest" }, id)).rejects.toBeInstanceOf(Forbidden);
    await expect(duplicateWorkflow(sara, 999_999_999)).rejects.toBeInstanceOf(Forbidden);
    expect((await db().from("workflows").select("id").eq("workspace_id", sara.workspaceId)).data).toHaveLength(2);
  });
});
