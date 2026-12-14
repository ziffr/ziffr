// The Showcase job runner against the local database (GLOSSARY: Showcase, Showcase File; spec 0101 ticket 6 part B): a small file of
// three Workspaces is built step by step from the stored bytes, read back, rebuilt, taken down and deleted; a cancel leaves nothing
// half-built; a killed step is taken over; a job without a sign of life fails in plain words; at most two jobs run, in fair order, and
// a big file cannot keep a small one waiting; a step has a time bound; and errors carry no path or database text.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { packBundle } from "@ziffr/showcase";
import { db } from "./db";
import { showcasePartners } from "./test/showcase-fixtures";
import { cancelShowcaseJob, getShowcaseJob, queueShowcaseJob, uploadShowcase } from "./showcase-upload";
import { createShowcase, ShowcaseNotFound, showcaseIdForRunner } from "./showcase-service";
import { coverageLine, showcaseJobTick } from "./showcase-job";
import { teardownShowcase } from "./showcase-runner";
import { showcaseRunnerActor } from "./showcase-runner-actor";

let fx: Awaited<ReturnType<typeof showcasePartners>>;
const mine: string[] = [];
const file = (workspaces: number, name = "Tiny") => ({
  format: "ziffr.showcase/1", organisation: { name },
  workspaces: Array.from({ length: workspaces }, (_, i) => ({ slug: `w${i + 1}`, name: `Workspace ${i + 1}`, metrics: [{ id: "sales", name: "Sales" }] })),
});
const json = (v: unknown) => packBundle(new Map([["showcase.json", new TextEncoder().encode(JSON.stringify(v))]]), "json");
const A = () => fx.A.admin;
const built = async (name: string) => (await db().from("workspaces").select("id, importing_at").eq("showcase_id", await showcaseIdForRunner(A(), name))).data ?? [];
const jobRow = async (id: string) => (await db().from("showcase_jobs").select("*").eq("id", id).single()).data!;
const showcaseRow = async (name: string) => (await db().from("showcases").select("*").eq("name", name).eq("partner_id", fx.A.id).single()).data!;
/** Ticks until the job has ended (other tests' jobs may take a tick too); fails if it never ends. */
async function drain(id: string, opts: Parameters<typeof showcaseJobTick>[0] = {}) {
  for (let i = 0; i < 60; i++) {
    const row = await db().from("showcase_jobs").select("state").eq("id", id).maybeSingle();
    if (!row.data || !["queued", "running"].includes(row.data.state as string)) return row.data?.state ?? "gone";
    await showcaseJobTick(opts);
  }
  throw new Error("the job did not end");
}
/** Starts a Showcase of Partner A with a stored file of `n` Workspaces. */
async function made(name: string, n: number) {
  await createShowcase(A(), name);
  mine.push(name);
  await uploadShowcase(A(), name, json(file(n, name)), "application/json");
}

beforeAll(async () => {
  fx = await showcasePartners();
  await db().from("showcase_partners").update({ max_uploads_per_hour: 1000, max_builds_per_hour: 1000, max_workspaces: 100, max_showcases: 50 }).eq("id", fx.A.id);
  mine.push("fund");
  await uploadShowcase(A(), "fund", json(file(3)), "application/json");
}, 60_000);
afterAll(async () => {
  const actor = await showcaseRunnerActor();
  for (const name of mine) { const id = await showcaseIdForRunner(A(), name).catch(() => null); if (id) await teardownShowcase(actor, id).catch(() => undefined); }
  await fx.cleanup();
}, 120_000);

describe("one Showcase of three Workspaces", () => {
  it("apply builds them from the stored file, and the same file again is unchanged", async () => {
    const job = await queueShowcaseJob(A(), "fund", "apply");
    expect(await drain(job.id)).toBe("done");
    const ws = await built("fund");
    expect(ws).toHaveLength(3);
    expect(ws.every((w) => w.importing_at === null)).toBe(true);
    const s = await showcaseRow("fund");
    expect(s).toMatchObject({ state: "ready" });
    expect(s.built_digest).toMatch(/^[0-9a-f]{64}$/);
    expect(s.runner_version).not.toBeNull();
    const again = await queueShowcaseJob(A(), "fund", "apply");
    expect(await drain(again.id)).toBe("done");
    expect((await jobRow(again.id)).report).toMatchObject({ unchanged: true });
  }, 120_000);

  it("a new build day or Runner version is no longer unchanged", async () => {
    await db().from("showcases").update({ runner_version: 1 }).eq("name", "fund").eq("partner_id", fx.A.id);
    const job = await queueShowcaseJob(A(), "fund", "apply");
    expect(await drain(job.id)).toBe("done");
    expect((await jobRow(job.id)).report).not.toMatchObject({ unchanged: true });
  }, 120_000);

  it("verify reads back against the file; a changed Metric is found, and reset restores it", async () => {
    const ok = await queueShowcaseJob(A(), "fund", "verify");
    expect(await drain(ok.id)).toBe("done");
    expect((await jobRow(ok.id)).report).toMatchObject({ ok: true });
    const ids = (await built("fund")).map((w) => w.id);
    await db().from("metrics").update({ name: "Changed" }).in("workspace_id", ids);
    const bad = await queueShowcaseJob(A(), "fund", "verify");
    expect(await drain(bad.id)).toBe("done");
    expect((await jobRow(bad.id)).report).toMatchObject({ ok: false });
    expect((await showcaseRow("fund")).state).toBe("needs_attention");
    const reset = await queueShowcaseJob(A(), "fund", "reset");
    expect(await drain(reset.id)).toBe("done");
    expect(await built("fund")).toHaveLength(3);
    const after = await queueShowcaseJob(A(), "fund", "verify");
    await drain(after.id);
    expect((await jobRow(after.id)).report).toMatchObject({ ok: true });
    expect((await showcaseRow("fund")).state).toBe("ready");
  }, 240_000);

  it("a step taken over after a kill finishes the build", async () => {
    await made("killed", 3);
    const job = await queueShowcaseJob(A(), "killed", "apply");
    // Run until one Workspace stands, then pretend the call died inside the next step: the lease is held and runs out.
    for (let i = 0; i < 40 && (await built("killed")).length < 1; i++) await showcaseJobTick();
    expect((await built("killed")).length).toBeGreaterThanOrEqual(1);
    await db().from("showcase_jobs").update({ lease_until: new Date(Date.now() - 1000).toISOString() }).eq("id", job.id);
    expect(await drain(job.id)).toBe("done");
    expect(await built("killed")).toHaveLength(3);
  }, 120_000);

  it("a job with no sign of life for the stale time fails in plain words, and its Showcase is marked failed", async () => {
    await made("stuck", 3);
    const job = await queueShowcaseJob(A(), "stuck", "apply");
    for (let i = 0; i < 20 && (await jobRow(job.id)).state !== "running"; i++) await showcaseJobTick();
    await showcaseJobTick();
    await db().from("showcase_jobs").update({ heartbeat_at: new Date(Date.now() - 3_600_000).toISOString(), lease_until: null }).eq("id", job.id);
    await showcaseJobTick();
    const row = await jobRow(job.id);
    expect(row.state).toBe("failed");
    expect(row.error).toMatch(/stopped answering/);
    expect(String(row.error)).not.toMatch(/\/|stack|relation|column|select /i);
    expect((await showcaseRow("stuck")).state).toBe("failed");
    // Queued again, what was built is taken over and the build finishes.
    const again = await queueShowcaseJob(A(), "stuck", "apply");
    expect(await drain(again.id)).toBe("done");
    expect(await built("stuck")).toHaveLength(3);
  }, 120_000);

  it("cancelling a build in the middle stops it and leaves the Showcase incomplete, with what was built still there", async () => {
    await made("halved", 3);
    const job = await queueShowcaseJob(A(), "halved", "apply");
    for (let i = 0; i < 40 && (await built("halved")).length < 1; i++) await showcaseJobTick();
    const before = (await built("halved")).length;
    expect(before).toBeGreaterThanOrEqual(1);
    await cancelShowcaseJob(A(), job.id);
    expect(await drain(job.id)).toBe("cancelled");
    expect(await built("halved")).toHaveLength(before);
    expect(await showcaseRow("halved")).toMatchObject({ state: "incomplete" });
    // The next apply puts it right (decision 22).
    const again = await queueShowcaseJob(A(), "halved", "apply");
    expect(await drain(again.id)).toBe("done");
    expect(await built("halved")).toHaveLength(3);
  }, 120_000);

  it("cancelling a check ends it as cancelled and takes nothing down", async () => {
    await made("checked", 2);
    expect(await drain((await queueShowcaseJob(A(), "checked", "apply")).id)).toBe("done");
    const job = await queueShowcaseJob(A(), "checked", "verify");
    await cancelShowcaseJob(A(), job.id);
    expect(await drain(job.id)).toBe("cancelled");
    expect(await built("checked")).toHaveLength(2);
    expect(await showcaseRow("checked")).toMatchObject({ state: "ready" });
  }, 120_000);

  it("a reset cancelled before its first step leaves a working Showcase as it was", async () => {
    await made("kept", 2);
    expect(await drain((await queueShowcaseJob(A(), "kept", "apply")).id)).toBe("done");
    const job = await queueShowcaseJob(A(), "kept", "reset");
    await cancelShowcaseJob(A(), job.id);
    expect(await drain(job.id)).toBe("cancelled");
    expect(await built("kept")).toHaveLength(2);
    expect(await showcaseRow("kept")).toMatchObject({ state: "ready" });
  }, 120_000);

  it("two calls at once against one claim run the step once", async () => {
    await made("twice", 3);
    const job = await queueShowcaseJob(A(), "twice", "apply");
    const [x, y] = await Promise.all([showcaseJobTick({ maxRunning: 1 }), showcaseJobTick({ maxRunning: 1 })]);
    expect([x, y].filter((r) => r.ran && r.kind === "apply")).toHaveLength(1);
    const row = await jobRow(job.id);
    expect(row.state).toBe("running");
    expect((row.cursor as { next: number }).next).toBeLessThanOrEqual(1);
    expect(await drain(job.id, { maxRunning: 1 })).toBe("done");
  }, 120_000);

  it("a call that stalled past its lease cannot overwrite where the call that took over stands", async () => {
    await made("lease", 4);
    const job = await queueShowcaseJob(A(), "lease", "apply");
    const stalled = showcaseJobTick({ maxRunning: 1, stepMs: 20_000, beforeStep: () => new Promise((r) => setTimeout(r, 1500)) });
    await new Promise((r) => setTimeout(r, 500));
    await db().from("showcase_jobs").update({ lease_until: new Date(Date.now() - 1000).toISOString() }).eq("id", job.id);
    await showcaseJobTick({ maxRunning: 1 });
    await showcaseJobTick({ maxRunning: 1 });
    expect(((await jobRow(job.id)).cursor as { next: number }).next).toBe(2);
    await stalled;
    expect(((await jobRow(job.id)).cursor as { next: number }).next).toBe(2);
    expect(await drain(job.id, { maxRunning: 1 })).toBe("done");
  }, 120_000);

  it("delete takes down every Workspace and only then the record", async () => {
    const before = await showcaseRow("fund");
    expect(await built("fund")).toHaveLength(3);
    await db().from("showcase_visit_log").insert({ showcase_id: before.showcase_id, label: "Sign-in link", started_as: "Test Person" });
    const job = await queueShowcaseJob(A(), "fund", "delete");
    // The record is still there while Workspaces stand.
    await showcaseJobTick({ teardownPerStep: 1 });
    expect((await db().from("showcases").select("id").eq("id", before.id)).data).toHaveLength(1);
    // The job outlives the record: the Partner can follow it to its end, and nobody else can.
    expect(await drain(job.id, { teardownPerStep: 1 })).toBe("done");
    expect(await getShowcaseJob(A(), job.id)).toMatchObject({ id: job.id, showcase: "fund", kind: "delete", state: "done", report: { deleted: true } });
    await expect(getShowcaseJob(fx.B.admin, job.id)).rejects.toThrow(ShowcaseNotFound);
    expect((await db().from("showcases").select("id").eq("id", before.id)).data).toHaveLength(0);
    expect((await db().from("workspaces").select("id").eq("showcase_id", before.showcase_id)).data).toHaveLength(0);
    expect((await db().from("organisations").select("id").eq("showcase_id", before.showcase_id)).data).toHaveLength(0);
    // Nothing about a visitor outlives the Showcase.
    expect((await db().from("showcase_visit_log").select("visit_id").eq("showcase_id", before.showcase_id)).data).toHaveLength(0);
    mine.splice(mine.indexOf("fund"), 1);
  }, 120_000);
});

describe("a job whose Showcase is gone", () => {
  it("ends at the next claim and holds no slot: a delete job at its last step is done, any other is failed", async () => {
    await made("ghost", 1);
    await made("ghost-b", 1);
    const gone = await showcaseRow("ghost");
    const goneB = await showcaseRow("ghost-b");
    const a = await queueShowcaseJob(A(), "ghost", "delete");
    const b = await queueShowcaseJob(A(), "ghost-b", "verify");
    // The worker died after the record went and before the job was marked: leases ran out, jobs still running, Showcases deleted.
    await db().from("showcase_jobs").update({ state: "running", started_at: new Date().toISOString(), lease_until: new Date(Date.now() - 1000).toISOString(), cursor: { phase: "remove", next: 0 } }).eq("id", a.id);
    await db().from("showcase_jobs").update({ state: "running", started_at: new Date().toISOString(), lease_until: new Date(Date.now() - 1000).toISOString(), cursor: { phase: "verify", next: 0 } }).eq("id", b.id);
    await db().from("showcases").delete().in("id", [gone.id, goneB.id]);
    mine.splice(mine.indexOf("ghost"), 1);
    mine.splice(mine.indexOf("ghost-b"), 1);
    expect((await jobRow(a.id)).showcase_uuid).toBeNull();
    await showcaseJobTick({ maxRunning: 1 });
    expect(await jobRow(a.id)).toMatchObject({ state: "done", report: { deleted: true } });
    expect(await jobRow(b.id)).toMatchObject({ state: "failed" });
    expect(await getShowcaseJob(A(), a.id)).toMatchObject({ state: "done" });
    // The slots are free: a new job runs at once.
    await made("after-ghost", 1);
    const next = await queueShowcaseJob(A(), "after-ghost", "apply");
    expect(await drain(next.id, { maxRunning: 1 })).toBe("done");
  }, 120_000);
});

describe("turns and bounds", () => {
  it("at most two jobs run at once, a big file cannot keep a small one waiting, and the rest wait", async () => {
    await made("big", 3);
    await made("small", 1);
    await made("third", 1);
    const [big, small, third] = [await queueShowcaseJob(A(), "big", "apply"), await queueShowcaseJob(A(), "small", "apply"), await queueShowcaseJob(A(), "third", "apply")];
    const mineIds = [big.id, small.id, third.id];
    for (let i = 0; i < 4; i++) {
      await showcaseJobTick({ maxRunning: 2 });
      const rows = (await db().from("showcase_jobs").select("id, state").in("id", mineIds)).data ?? [];
      expect(rows.filter((r) => r.state === "running").length).toBeLessThanOrEqual(2);
    }
    // The small file started while the big one was still being built: it is not behind it.
    expect(["running", "done"]).toContain((await jobRow(small.id)).state);
    for (const id of mineIds) expect(await drain(id, { maxRunning: 2 })).toBe("done");
    expect(await built("big")).toHaveLength(3);
    expect(await built("small")).toHaveLength(1);
  }, 240_000);

  it("a free place goes to the Partner with the fewest running jobs, not to the oldest queued job", async () => {
    await db().from("showcase_partners").update({ max_uploads_per_hour: 1000, max_builds_per_hour: 1000, max_workspaces: 100, max_showcases: 50 }).eq("id", fx.B.id);
    await made("first-a", 3);
    await made("second-a", 3);
    await createShowcase(fx.B.admin, "only-b");
    await uploadShowcase(fx.B.admin, "only-b", json(file(1, "only-b")), "application/json");
    const a1 = await queueShowcaseJob(A(), "first-a", "apply");
    const a2 = await queueShowcaseJob(A(), "second-a", "apply");
    const b1 = await queueShowcaseJob(fx.B.admin, "only-b", "apply");
    try {
      await showcaseJobTick({ maxRunning: 2 });
      await showcaseJobTick({ maxRunning: 2 });
      // Plain first-come order would start a2 (queued before b1); Partner A already runs one, B none.
      expect((await jobRow(a1.id)).state).toBe("running");
      expect(["running", "done"]).toContain((await jobRow(b1.id)).state);
      expect((await jobRow(a2.id)).state).toBe("queued");
    } finally {
      for (const id of [a1.id, a2.id, b1.id]) await drain(id, { maxRunning: 2 });
      const bid = await showcaseIdForRunner(fx.B.admin, "only-b").catch(() => null);
      if (bid) await teardownShowcase(await showcaseRunnerActor(), bid).catch(() => undefined);
    }
  }, 240_000);

  it("a step that takes too long keeps the job held and fails it only once the work has ended", async () => {
    await made("slow", 2);
    const job = await queueShowcaseJob(A(), "slow", "apply");
    for (let i = 0; i < 20 && (await jobRow(job.id)).state !== "running"; i++) await showcaseJobTick({ maxRunning: 1 });
    const result = await showcaseJobTick({ stepMs: 30, beforeStep: () => new Promise((r) => setTimeout(r, 400)) });
    expect(result).toMatchObject({ ran: true, state: "failed" });
    // The call has answered, but the work is still going: the job is still held, so no retry can start beside it.
    const held = await jobRow(job.id);
    expect(held.state).toBe("running");
    expect(held.lease_until).not.toBeNull();
    for (let i = 0; i < 40 && (await jobRow(job.id)).state === "running"; i++) await new Promise((r) => setTimeout(r, 100));
    const row = await jobRow(job.id);
    expect(row.state).toBe("failed");
    expect(row.error).toMatch(/took too long/);
    expect(await showcaseRow("slow")).toMatchObject({ state: "failed" });
  }, 120_000);

  it("a step that breaks answers one plain sentence, with no path, stack or database text", async () => {
    await made("broken", 1);
    const job = await queueShowcaseJob(A(), "broken", "apply");
    for (let i = 0; i < 20 && (await jobRow(job.id)).state !== "running"; i++) await showcaseJobTick();
    const answer = await showcaseJobTick({ beforeStep: async () => { throw new Error("relation \"workspaces\" does not exist at /srv/app/node_modules/x.js:12"); } });
    const row = await jobRow(job.id);
    expect(row.state).toBe("failed");
    expect(row.error).not.toMatch(/relation|\/srv|node_modules|\.js/);
    expect(JSON.stringify(answer)).not.toMatch(/relation|\/srv|node_modules|\.js/);
  }, 60_000);
});

describe("the coverage line", () => {
  const brief = { requirements: [{ id: "r1" }, { id: "r2" }, { id: "r3" }], coverage: [{ ref: "r1", results: ["a"] }, { ref: "r2", gap: "no such thing" }] };
  it("counts requirements built, names gaps, and says nothing without a brief", () => {
    const f = { ...file(1), brief } as never;
    expect(coverageLine(f, true)).toBe("1 of 3 requirements built; 1 named as gaps the format cannot express.");
    expect(coverageLine(f, false)).toMatch(/^0 of 3 requirements built.*does not equal the file/);
    expect(coverageLine(file(1) as never, true)).toBeNull();
  });
});
