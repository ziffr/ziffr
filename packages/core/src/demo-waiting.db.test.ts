// Nobody in the demo, and not the person of a Practice Workspace, has a long list under Home's "Waiting for you"
// (GLOSSARY: Home, Task, Question): the seed's Threads are closed and its Tasks done, but for a few.
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { markDemoSeedDone, readDemoState } from "./demo-reset";
import { makePracticeWorkspace } from "./practice-workspace";
import { DEMO_WORKSPACE_ID } from "./team";
import { workspace } from "./test/db-fixtures";
import { waitingForYou } from "./waiting-for-you";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const MOST = 4;
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeAll(async () => {
  process.env.ZIFFR_SECRETS_KEY ??= randomBytes(32).toString("base64");
  // As supabase/seed.sql runs them.
  for (const fn of ["demo_reset", "prototype_seed_history", "prototype_seed_pins", "prototype_seed_close", "prototype_seed_fill_in", "prototype_seed_calculation_notes", "prototype_seed_metric_words", "prototype_seed_goals", "prototype_seed_home_pins", "prototype_seed_dashboard_intros", "prototype_seed_metric_threads", "prototype_seed_value_notes", "prototype_seed_showcase"]) {
    expect((await db().rpc(fn, fn === "demo_reset" ? { min_gap: "0 seconds" } : {})).error, fn).toBeNull();
  }
  await markDemoSeedDone(Number((await readDemoState())?.generation));
});
afterAll(() => { if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; });

const waiting = async (personId: string, workspaceId: string) => (await waitingForYou({ personId, workspaceId, role: "member" })).count;

describe("what waits for people in the demo", () => {
  it("is a short list for every demo person", async () => {
    for (const p of ["sara", "ben", "anna", "mia", "lena", "tom"]) expect(await waiting(p, DEMO_WORKSPACE_ID), p).toBeLessThanOrEqual(MOST);
  });

  it("is a short list for the person of a new Practice Workspace", async () => {
    const w = await workspace("Home");
    const id = await w.person("owner", { email: `waiting-${randomUUID().slice(0, 8)}@example.test`, signIn: true });
    try {
      await makePracticeWorkspace({ personId: id });
      const made = (await db().from("workspaces").select("id").eq("practice_for", id).single().throwOnError()).data!.id as string;
      const count = await waiting(id, made);
      expect(count).toBeGreaterThan(0);
      expect(count).toBeLessThanOrEqual(MOST);
    } finally {
      const { data } = await db().from("workspaces").select("id").eq("practice_for", id).maybeSingle();
      if (data) await db().rpc("delete_practice_workspace", { p_workspace: data.id, p_person: id });
      await w.cleanup();
    }
  });

  it("running the seed again adds nothing", async () => {
    const size = async () => (await db().from("actions").select("*", { count: "exact", head: true }).eq("workspace_id", DEMO_WORKSPACE_ID)).count;
    const before = await size();
    await db().rpc("prototype_seed_metric_threads").throwOnError();
    expect(await size()).toBe(before);
  });
});
