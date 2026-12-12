// The Allowed range stays inside (GLOSSARY: Allowed range, Offered Metric, Snapshot, Access Key, Workspace Export; spec 0107, #2635):
// a kept copy made while an Offer goes beyond members carries none, a Guest and an Access Key get none, and an import that
// cannot keep a range (a Total's, or one its own Targets lie outside of) counts it as left out. Against the real database.
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { WORKSPACE_EXPORT_TOTALS_FORMAT, type WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import { actorForSecret, createAccessKey } from "./access-keys";
import type { Actor, KeyActor } from "./actor";
import { setAllowedRange } from "./allowed-range-set";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { readOfferedMetrics } from "./offered-metrics";
import { setOfferBeyondMembers } from "./offers";
import { showSnapshot, snapshotForLink, takeSnapshot } from "./snapshots";
import { workspace } from "./test/db-fixtures";
import { exportWorkspace } from "./workspace-export";
import { readWorkspaceExportAll, writeWorkspaceExportAll } from "./workspace-export-file";
import { importStatus, startWorkspaceImport } from "./workspace-import";
import { forgetWorkspaceKey } from "./workspace-keys";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 120_000 });
const cleanups: (() => Promise<void>)[] = [];
const made: string[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(async () => {
  process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 78).toString("base64");
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
});
afterEach(async () => {
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
  for (const id of made.splice(0)) {
    await db().from("observations").delete().eq("workspace_id", id);
    await db().from("workspaces").delete().eq("id", id);
  }
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
}, 120_000);
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** A source Workspace with a Metric with a range (1 to 5) offered to a Workspace of the same Organisation, beyond members switched on. */
async function offeredBeyond() {
  const src = await workspace("Source dept"); cleanups.push(async () => { forgetWorkspaceKey(src.id); await src.cleanup(); });
  const owner = await src.person("owner"); await src.person("owner");
  const metric = await src.metric(owner, { name: "Satisfaction", unit: "pts" });
  await src.value(metric.id, "2026-01-01", 3);
  await setAllowedRange(src.actor(owner), metric.id, { min: 1, max: 5 });
  const orgId = (await must(db().from("workspaces").select("organisation_id").eq("id", src.id).single()))!.organisation_id;
  const target = randomUUID();
  await must(db().from("workspaces").insert({ id: target, name: "Company", organisation_id: orgId, accepts_offers: true }));
  const people: string[] = [];
  cleanups.push(async () => { forgetWorkspaceKey(target); await db().from("workspaces").delete().eq("id", target); if (people.length) await db().from("profiles").delete().in("id", people); });
  const person = async (role: Actor["role"]) => {
    const id = `t-${randomUUID()}`; people.push(id);
    await must(db().from("profiles").insert({ id, name: `${role} ${id.slice(2, 6)}`, role: "", color: "#000" }));
    await must(db().from("memberships").insert({ workspace_id: target, user_id: id, role }));
    return id;
  };
  const actor = (id: string, role: Actor["role"] = "member"): Actor => ({ personId: id, workspaceId: target, role });
  const member = await person("member");
  const offerRow = (await must(db().from("offers").insert({ source_workspace_id: src.id, target_workspace_id: target, metric_id: metric.id, created_by: owner }).select("*").single())) as { id: string };
  expect((await setOfferBeyondMembers({ personId: owner, workspaceId: src.id, role: "owner" }, offerRow.id, true)).changed).toBe(true);
  return { metric, person, actor, member, mine: actor(member) };
}

describe("an Offered Metric with the switch on, outside the members", () => {
  it("leaves the range out of a kept copy (a Snapshot) while the number itself is kept", async () => {
    const s = await offeredBeyond();
    const board = await createDashboard(s.mine, "Board");
    await placeWidget(s.mine, board, { type: "metric", id: s.metric.id });
    // The member still reads the range.
    expect((await readOfferedMetrics(s.mine, [s.metric.id], "member"))[s.metric.id]).toMatchObject({ allowed_min: 1, allowed_max: 5 });
    const snap = await takeSnapshot(s.mine, board, { kind: "month", start: "2026-01-01" }); await showSnapshot(s.mine, snap);
    const stored = JSON.stringify(await snapshotForLink(snap, board, undefined, true));
    expect(stored).toContain("Satisfaction");
    expect(stored).not.toContain("allowed_");
  });

  it("gives an Access Key and a Guest no range", async () => {
    const s = await offeredBeyond();
    const key = (await actorForSecret((await createAccessKey(s.mine, { name: "P", scopes: ["metrics:read"], expiresOn: inDays(5) })).secret)) as KeyActor;
    const got = await readOfferedMetrics(key, [s.metric.id], "member");
    expect(got[s.metric.id]?.name).toBe("Satisfaction");
    expect(JSON.stringify(got)).not.toContain("allowed_");
    const guest = s.actor(await s.person("guest"), "guest");
    expect(JSON.stringify(await readOfferedMetrics(guest, [s.metric.id], "member"))).not.toContain("allowed_");
    expect(JSON.stringify(await readOfferedMetrics(guest, [s.metric.id], "beyond"))).not.toContain("allowed_");
  });
});

describe("an import that cannot keep a range says so", () => {
  it("counts a range on a Total and a range its own Targets lie outside of, and keeps the one that fits", async () => {
    const w = await workspace("Exporter"); cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
    const p = await w.person("owner", { email: `own-${randomUUID().slice(0, 6)}@example.com` });
    const email = `auth-${randomUUID().slice(0, 8)}@example.test`; const password = `pw-${randomUUID()}`;
    const { data } = await db().auth.admin.createUser({ email, password, email_confirm: true });
    cleanups.push(async () => { await db().auth.admin.deleteUser(data.user!.id); });
    await db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", p);
    const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    for (const name of ["Fits", "Targeted", "Parent", "Part"]) { const m = await w.metric(p, { name }); await w.value(m.id, "2026-01-01", 3); }
    const file = await exportWorkspace(w.actor(p, "owner"));
    const chunks: Uint8Array[] = [];
    for await (const c of file.stream) chunks.push(c);
    const records = (await readWorkspaceExportAll(Buffer.concat(chunks))).map((r) => r.record).filter((r) => r.kind !== "end");
    const key = (name: string) => (records.find((r) => r.kind === "metric" && r.metric.name === name) as Extract<WorkspaceExportRecord, { kind: "metric" }>).id;
    const parent = key("Parent");
    const edited: WorkspaceExportRecord[] = records
      .filter((r) => !(r.kind === "value" && r.metric === parent))
      .map((r) => {
        // The edit changes the text, so the sealed header's digest no longer fits: the file is written again without one, as an older file was.
        if (r.kind === "header") { const { digest: _d, ...rest } = r; void _d; return { ...rest, format: WORKSPACE_EXPORT_TOTALS_FORMAT }; }
        if (r.kind !== "metric") return r;
        if (["Fits", "Targeted", "Parent"].includes(r.metric.name)) return { ...r, allowedMin: 1, allowedMax: 5 };
        return r;
      });
    // The file lists its kinds in order: the Total after the last Metric, the Target after the other records.
    const at = edited.map((r) => r.kind).lastIndexOf("metric") + 1;
    edited.splice(at, 0, { kind: "total", metric: parent, targets: "own", open: false, parts: [{ metric: key("Part"), first: "2026-01-01" }] });
    const firstValue = edited.findIndex((r) => r.kind === "value");
    edited.splice(firstValue, 0, { kind: "target", metric: key("Targeted"), period: "2026-01-01", min: 50 });
    const path = join(tmpdir(), `ziffr-range-${randomUUID()}`);
    await writeFile(path, await writeWorkspaceExportAll(edited));
    const { id, done } = await startWorkspaceImport(p, path);
    await done;
    const status = (await importStatus(p, id))!;
    if (status.workspaceId) made.push(status.workspaceId);
    expect(status.counts.rangesLeftOut).toBe(2);
  });
});
