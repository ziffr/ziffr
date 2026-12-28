// A key's save of a Workflow and a change made meanwhile (GLOSSARY: Workflow, Approve): who approves is compared and
// overwritten only on the one version that was read.
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); vi.doUnmock("./kit-lock"); });

describe("a save that keeps people", () => {
  it("is refused when the Workflow changed after it was read", async () => {
    let between = async () => {};
    // The setup files have loaded the core already: load it anew, with a step that runs between the read and the write.
    vi.resetModules();
    vi.doMock("./kit-lock", async (original) => ({ ...(await original<typeof import("./kit-lock")>()), assertKitOpen: async () => between() }));
    const { saveWorkflow } = await import("./workflows");
    const w = await workspace(); cleanups.push(w.cleanup);
    const ben = await w.person("member");
    const config = { dueWorkingDays: 3, steps: [{ type: "publish" as const, lock: false }] };
    const id = await saveWorkflow(w.actor(ben, "member"), null, "Plain", config);
    // Someone else saves.
    between = async () => { await db().from("workflows").update({ updated_at: new Date(Date.now() + 1000).toISOString() }).eq("id", id); };
    await expect(saveWorkflow(w.actor(ben, "member"), id, "Mine", config, { keepPeople: true })).rejects.toThrow(/changed meanwhile/);
  });
});
