// The Allowed range travels (GLOSSARY: Allowed range, Offered Metric, Workspace Export; spec 0107, ticket "travels"), against the real
// database: read-only with an Offered Metric and only for members of the receiving Workspace, a Metric without a range reads exactly as
// before, and the range goes out in a Workspace Export and comes back with an import that holds no value.
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import type { Actor } from "./actor";
import { setAllowedRange } from "./allowed-range-set";
import { db } from "./db";
import { offeredMetricPage } from "./offered-metric-page";
import { readOfferedMetrics } from "./offered-metrics";
import { overlayMetric } from "./offered-overlay";
import { openRows } from "./sealed-columns";
import { organisationIdOf, workspace } from "./test/db-fixtures";
import { exportWorkspace } from "./workspace-export";
import { readWorkspaceExportAll, writeWorkspaceExportAll } from "./workspace-export-file";
import { importStatus, startWorkspaceImport } from "./workspace-import";
import { forgetWorkspaceKey } from "./workspace-keys";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 120_000 });
const cleanups: (() => Promise<void>)[] = [];
const made: string[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 77).toString("base64"); });
afterEach(async () => {
  for (const id of made.splice(0)) {
    await db().from("observations").delete().eq("workspace_id", id);
    await db().from("workspaces").delete().eq("id", id);
  }
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
});
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };

/** A source Workspace with a Metric with a range (values 3 and 7) and one without, offered to a Workspace of the same Organisation. */
async function offered() {
  const src = await workspace("Source dept"); cleanups.push(async () => { forgetWorkspaceKey(src.id); await src.cleanup(); });
  const owner = await src.person("owner");
  await src.person("owner");
  const ranged = await src.metric(owner, { name: "Satisfaction", unit: "pts" });
  const plain = await src.metric(owner, { name: "Pipeline", unit: "EUR" });
  for (const m of [ranged, plain]) { await src.value(m.id, "2026-01-01", 3); await src.value(m.id, "2026-02-01", 7); }
  await setAllowedRange(src.actor(owner), ranged.id, { min: 1, max: 5 });
  const target = randomUUID();
  await must(db().from("workspaces").insert({ id: target, name: "Company", organisation_id: await organisationIdOf(src.id), accepts_offers: true }));
  const people: string[] = [];
  cleanups.push(async () => { forgetWorkspaceKey(target); await db().from("workspaces").delete().eq("id", target); if (people.length) await db().from("profiles").delete().in("id", people); });
  const id = `t-${randomUUID()}`; people.push(id);
  await must(db().from("profiles").insert({ id, name: "Receiver", role: "", color: "#000" }));
  await must(db().from("memberships").insert({ workspace_id: target, user_id: id, role: "member" }));
  for (const m of [ranged, plain]) await must(db().from("offers").insert({ source_workspace_id: src.id, target_workspace_id: target, metric_id: m.id, created_by: owner }));
  const mine: Actor = { personId: id, workspaceId: target, role: "member" };
  return { src, owner, ranged, plain, mine, target };
}

describe("an Offered Metric carries the range, read-only", () => {
  it("shows a member the source's range, and a Metric without one exactly as before", async () => {
    const s = await offered();
    const got = await readOfferedMetrics(s.mine, [s.ranged.id, s.plain.id], "member");
    expect(got[s.ranged.id]).toMatchObject({ allowed_min: 1, allowed_max: 5 });
    // Whole output of a Metric without a range: no range field at all.
    expect(Object.keys(got[s.plain.id]!)).not.toContain("allowed_min");
    expect(Object.keys(got[s.plain.id]!)).not.toContain("allowed_max");
    // The overlay a Widget draws carries it and nothing writes through it: it is a copy, with no setter on the receiving side.
    expect(overlayMetric(got[s.ranged.id]!)).toMatchObject({ allowed_min: 1, allowed_max: 5 });
    expect(Object.keys(overlayMetric(got[s.plain.id]!))).not.toContain("allowed_min");
    await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
    cleanups.push(async () => { await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS"); });
    expect((await offeredMetricPage(s.mine, s.ranged.id))).toMatchObject({ allowed_min: 1, allowed_max: 5 });
  });

  it("gives nothing of it to anyone outside: `beyond` readers and a person with no Offer", async () => {
    const s = await offered();
    const beyond = await readOfferedMetrics(s.mine, [s.ranged.id], "beyond");
    expect(JSON.stringify(beyond)).not.toContain("allowed_");
    const stranger = await workspace("Elsewhere"); cleanups.push(async () => { forgetWorkspaceKey(stranger.id); await stranger.cleanup(); });
    const other = await stranger.person("member");
    const none = await readOfferedMetrics(stranger.actor(other), [s.ranged.id], "member");
    expect(none[s.ranged.id]).toBeNull();
  });

  it("the receiving Workspace cannot change the source's range through its own Metric functions", async () => {
    const s = await offered();
    await expect(setAllowedRange(s.mine, s.ranged.id, { min: 0, max: 99 })).rejects.toThrow();
    const row = (await openRows("metrics", s.src.id, [(await db().from("metrics").select("*").eq("id", s.ranged.id).single()).data!]))[0];
    expect([row.allowed_min, row.allowed_max]).toEqual([1, 5]);
  });
});

describe("a Workspace Export carries the range and an import restores it", () => {
  /** An Owner with a real sign-in (the export asks for a recent one). */
  async function owner() {
    const w = await workspace("Exporter"); cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
    const p = await w.person("owner", { email: `own-${randomUUID().slice(0, 6)}@example.com` });
    const email = `auth-${randomUUID().slice(0, 8)}@example.test`; const password = `pw-${randomUUID()}`;
    const { data } = await db().auth.admin.createUser({ email, password, email_confirm: true });
    cleanups.push(async () => { await db().auth.admin.deleteUser(data.user!.id); });
    await db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", p);
    const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return { w, p, actor: w.actor(p, "owner") };
  }
  const download = async (actor: Actor) => {
    const file = await exportWorkspace(actor);
    const chunks: Uint8Array[] = [];
    for await (const c of file.stream) chunks.push(c);
    return Buffer.concat(chunks);
  };

  it("writes the range beside the Metric, nothing for a Metric without one, and the values as they are", async () => {
    const s = await owner();
    const ranged = await s.w.metric(s.p, { name: "Satisfaction" });
    const plain = await s.w.metric(s.p, { name: "Pipeline" });
    for (const m of [ranged, plain]) { await s.w.value(m.id, "2026-01-01", 3); await s.w.value(m.id, "2026-02-01", 7); }
    await setAllowedRange(s.actor, ranged.id, { min: 1, max: 5 });
    const records = (await readWorkspaceExportAll(await download(s.actor))).map((r) => r.record);
    const metrics = records.filter((r) => r.kind === "metric") as Extract<WorkspaceExportRecord, { kind: "metric" }>[];
    expect(metrics.find((r) => r.metric.name === "Satisfaction")).toMatchObject({ allowedMin: 1, allowedMax: 5 });
    expect(Object.keys(metrics.find((r) => r.metric.name === "Pipeline")!)).not.toContain("allowedMin");
    // The value outside the range (7) is exported like any other.
    expect(records.filter((r) => r.kind === "value").map((r) => (r as { value: number }).value).sort()).toEqual([3, 3, 7, 7]);
  });

  it("round trip: the import keeps the range, holds no value, reports how many lie outside, and an old file imports unchanged", async () => {
    const s = await owner();
    const ranged = await s.w.metric(s.p, { name: "Satisfaction" });
    await s.w.value(ranged.id, "2026-01-01", 3); await s.w.value(ranged.id, "2026-02-01", 7);
    await setAllowedRange(s.actor, ranged.id, { min: 1, max: 5 });
    const bytes = await download(s.actor);
    const target = await owner();
    const path = join(tmpdir(), `ziffr-range-${randomUUID()}`);
    await writeFile(path, bytes);
    const { id, done } = await startWorkspaceImport(target.p, path);
    await done;
    const status = (await importStatus(target.p, id))!;
    if (status.workspaceId) made.push(status.workspaceId);
    expect(status.counts.valuesOutsideRange).toBe(1);
    const metric = (await openRows("metrics", status.workspaceId!, (await db().from("metrics").select("*").eq("workspace_id", status.workspaceId!)).data ?? []))[0];
    expect([metric.allowed_min, metric.allowed_max]).toEqual([1, 5]);
    const values = (await db().from("observations").select("id").eq("workspace_id", status.workspaceId!)).data ?? [];
    expect(values).toHaveLength(2);
    const states = (await db().from("period_states").select("state").eq("workspace_id", status.workspaceId!)).data ?? [];
    expect(states.filter((r) => r.state === "approval")).toEqual([]);

    // An old file (no range fields) imports as it always did: no range, no report line.
    const old: WorkspaceExportRecord[] = (await readWorkspaceExportAll(bytes)).map((r) => r.record).filter((r) => r.kind !== "end").map((r) => {
      // Edited text no longer fits the sealed header's digest: write it again without one, as an older file was.
      if (r.kind === "header") { const { digest: _d, ...rest } = r; void _d; return rest; }
      if (r.kind !== "metric") return r;
      const { allowedMin: _a, allowedMax: _b, ...rest } = r; void _a; void _b; return rest;
    });
    const again = await owner();
    const path2 = join(tmpdir(), `ziffr-range-${randomUUID()}`);
    await writeFile(path2, await writeWorkspaceExportAll(old));
    const second = await startWorkspaceImport(again.p, path2);
    await second.done;
    const st2 = (await importStatus(again.p, second.id))!;
    if (st2.workspaceId) made.push(st2.workspaceId);
    expect(st2.counts.valuesOutsideRange ?? 0).toBe(0);
    const m2 = (await openRows("metrics", st2.workspaceId!, (await db().from("metrics").select("*").eq("workspace_id", st2.workspaceId!)).data ?? []))[0];
    expect([m2.allowed_min ?? null, m2.allowed_max ?? null]).toEqual([null, null]);
  });
});
