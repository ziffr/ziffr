// Made-up people who answer (spec 0063; GLOSSARY: Practice Workspace, Made-up Person), against the database: a Question or a
// Task asked of one is answered after its moment, once, and asking never depends on the made-up answer.
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { markDemoSeedDone, readDemoState } from "./demo-reset";
import { ask } from "./questions";
import { assertSeesMetrics } from "./sharing";
import { runPracticeAnswers, scheduleMadeUpAnswer, cannedAnswer } from "./practice-responsive";
import { makePracticeWorkspace } from "./practice-workspace";
import { workspace } from "./test/db-fixtures";

// A lookup that fails at one chosen call, to see that asking never depends on the made-up answer.
const lookup = vi.hoisted(() => ({ calls: 0, failAt: 0 }));
vi.mock("./practice", async (orig) => {
  const real = await orig<typeof import("./practice")>();
  return { ...real, isPracticeWorkspace: async (ws: string) => { lookup.calls += 1; if (lookup.calls === lookup.failAt) throw new Error("lookup failed"); return real.isPracticeWorkspace(ws); } };
});

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const ENV = { ZIFFR_SITE_URL: "https://ziffr.example.test", ZIFFR_SECRETS_KEY: randomBytes(32).toString("base64") };
const saved: Record<string, string | undefined> = {};
beforeAll(async () => {
  for (const [k, v] of Object.entries(ENV)) { saved[k] = process.env[k]; process.env[k] ??= v; }
  for (const fn of ["demo_reset", "prototype_seed_history", "prototype_seed_pins", "prototype_seed_close", "prototype_seed_fill_in", "prototype_seed_calculation_notes", "prototype_seed_metric_words", "prototype_seed_showcase", "prototype_seed_goals"]) {
    expect((await db().rpc(fn, fn === "demo_reset" ? { min_gap: "0 seconds" } : {})).error, fn).toBeNull();
  }
  await markDemoSeedDone(Number((await readDemoState())?.generation));
});
afterAll(async () => {
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
});
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c().catch(() => {}); });

/** A person who is an Installation Admin with a verified address, and their own Practice Workspace copied from the demo. */
async function practice() {
  const home = await workspace("Home"); cleanups.push(home.cleanup);
  const mail = `admin-${randomUUID().slice(0, 8)}@example.test`;
  const me = await home.person("owner", { email: mail, signIn: true });
  const { data: profile } = await db().from("profiles").select("auth_user_id").eq("id", me).single();
  await db().auth.admin.updateUserById(profile!.auth_user_id as string, { email: mail, email_confirm: true });
  await db().from("installation_admins").insert({ person_id: me }).throwOnError();
  cleanups.push(async () => void (await db().from("installation_admins").delete().eq("person_id", me)));
  const id = await makePracticeWorkspace({ personId: me });
  cleanups.push(async () => void (await db().rpc("delete_practice_workspace", { p_workspace: id, p_person: me })));
  return { id, me, home, actor: { personId: me, workspaceId: id, role: "owner" as const } };
}


/** A Metric the person sees, held by a made-up person. */
async function madeUpHolder(p: Awaited<ReturnType<typeof practice>>) {
  const { data } = await db().from("tokens").select("metric_id, submitter_id").eq("workspace_id", p.id).neq("submitter_id", p.me).is("stands_in_for", null).order("metric_id");
  // Not every made-up person's Metric is one the person sees, and rows come in no set order.
  for (const row of data!) {
    const seen = await assertSeesMetrics(p.actor, [row.metric_id as number]).then(() => true, () => false);
    if (seen) return { metricId: row.metric_id as number, madeUp: row.submitter_id as string };
  }
  throw new Error("no made-up person holds a Metric the person sees");
}

describe("made-up people respond", () => {
  it("answers a Question and finishes a Task after its moment, and only for the person's own asking", async () => {
    const p = await practice();
    const h = await madeUpHolder(p);
    const period = new Date().toISOString().slice(0, 10);
    const q = await ask(p.actor, { metricId: h.metricId, assigneeId: h.madeUp, period, text: "Why is this low?", kind: "question" });
    const t = await ask(p.actor, { metricId: h.metricId, assigneeId: h.madeUp, period, text: "Please add a note.", kind: "task", due: period });
    const { data: waiting } = await db().from("practice_replies").select("action_id, claimed_at").in("action_id", [q, t]);
    expect(waiting).toHaveLength(2);
    // Not yet due: nothing happens. Later: both are answered, once.
    expect(await runPracticeAnswers(new Date(Date.now() - 60_000))).toBe(0);
    expect(await runPracticeAnswers(new Date(Date.now() + 60_000))).toBe(2);
    expect(await runPracticeAnswers(new Date(Date.now() + 120_000))).toBe(0);
    const { data: after } = await db().from("actions").select("id, status").in("id", [q, t]);
    expect(after!.every((a) => a.status === "answered")).toBe(true);
    // A made-up person asking someone is not answered for, and nor is a real Workspace.
    expect(await scheduleMadeUpAnswer(p.id, q, h.madeUp, p.me)).toBe(false);
    expect(await scheduleMadeUpAnswer(p.home.id, q, p.me, h.madeUp)).toBe(false);
  });

  it("has a handful of varied canned answers", () => {
    expect(new Set([0, 1, 2, 3, 4, 5].map((i) => cannedAnswer("question", i))).size).toBeGreaterThanOrEqual(4);
    expect(new Set([0, 1, 2, 3].map((i) => cannedAnswer("task", i))).size).toBeGreaterThanOrEqual(3);
  });
});


describe("asking", () => {
  it("asking neither fails nor repeats when the made-up lookup fails; the question is saved and sent once", async () => {
    const p = await practice();
    const { metricId, madeUp } = await madeUpHolder(p);
    const count = async () => (await db().from("actions").select("*", { count: "exact", head: true }).eq("workspace_id", p.id).eq("asker_id", p.me).eq("assignee_id", madeUp)).count;
    const input = { metricId, assigneeId: madeUp, period: "2026-01-01", text: "Hello?", kind: "question" as const };
    lookup.calls = 0; lookup.failAt = 0;
    await ask(p.actor, input);
    const n = lookup.calls;
    expect(n).toBeGreaterThan(0);
    const before = await count();
    lookup.calls = 0; lookup.failAt = n;
    await expect(ask(p.actor, input)).resolves.toEqual(expect.any(Number));
    lookup.failAt = 0;
    expect(await count()).toBe(before! + 1);
  });

});
