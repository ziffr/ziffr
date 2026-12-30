// Fetching Export Runs with an Access Key, against the real database (spec 0132, ticket #3517; GLOSSARY: Scheduled Export,
// Export Run, Access Key): who may make the key, every refusal, the same bytes at every fetch, the Audit Log, and whether a
// run was fetched.
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { actorForSecret, createAccessKey, listAccessKeys } from "./access-keys";
import { Forbidden, type KeyActor, type Scope } from "./actor";
import { apiExportFile, apiLatestExportRun, apiListExportRuns } from "./api-exports";
import { db } from "./db";
import { listExportRuns, listUnfetchedExports, runScheduledExportNow } from "./export-runs";
import { createScheduledExport, deleteScheduledExport } from "./scheduled-exports";
import { DEMO_WORKSPACE_ID } from "./team";
import { workspace } from "./test/db-fixtures";
import { must } from "./test/offered-fixtures";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c().catch(() => {}); });
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const a = w.actor(owner);
  const metric = await w.metric(owner, { name: "Orders", unit: "EUR" });
  const group = (await must(db().from("groups").select("id").eq("workspace_id", w.id).eq("everyone", true).single()))!;
  await must(db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: metric.id, group_id: group.id, role: "viewer" }));
  await w.value(metric.id, "2026-01-01", 7);
  const make = (name: string) => createScheduledExport(a, { name, schedule: { kind: "daily", hour: 6, minute: 0 }, timeZone: "UTC", format: "csv", metricIds: [metric.id] });
  const { id } = await make("Warehouse");
  const keyFor = async (person = owner, role: "owner" | "admin" = "owner", exportId: string | undefined = id, scopes: Scope[] = ["exports:read"]) =>
    (await actorForSecret((await createAccessKey(w.actor(person, role), { name: "BI", scopes, exportId, expiresOn: inDays(30) })).secret)) as KeyActor;
  return { w, owner, a, metric, id, make, keyFor, group };
}
const calls = (key: KeyActor, id: string) => [
  () => apiListExportRuns(key, id), () => apiLatestExportRun(key, id), () => apiExportFile(key, id, 1, "values.csv"),
];
const refused = async (key: KeyActor, id: string) => { for (const c of calls(key, id)) await expect(c()).rejects.toThrow(Forbidden); };

describe("making the key", () => {
  it("is for Owners and Admins and names one export of this Workspace", async () => {
    const { w, a, id, keyFor } = await setup();
    const member = await w.person("member");
    await expect(createAccessKey(w.actor(member, "member"), { name: "x", scopes: ["exports:read"], exportId: id, expiresOn: inDays(30) })).rejects.toThrow(/Owners and Admins/);
    await expect(createAccessKey(a, { name: "x", scopes: ["exports:read"], expiresOn: inDays(30) })).rejects.toThrow(/Pick the Scheduled Export/);
    const other = await setup();
    await expect(createAccessKey(a, { name: "x", scopes: ["exports:read"], exportId: other.id, expiresOn: inDays(30) })).rejects.toThrow(/Pick the Scheduled Export/);
    await expect(createAccessKey(a, { name: "x", scopes: ["exports:read", "metrics:read"], exportId: id, expiresOn: inDays(30) })).rejects.toThrow(/nothing else/);
    await keyFor();
    expect((await listAccessKeys(a)).map((k) => k.export_id)).toContain(id);
  });

  it("is refused in a Practice Workspace and the demo", async () => {
    const p = await workspace("Practice", { practice: true }); cleanups.push(p.cleanup);
    const owner = await p.person("owner", { id: p.practiceFor! });
    await expect(createScheduledExport(p.actor(owner), { name: "x", schedule: { kind: "daily", hour: 6, minute: 0 }, timeZone: "UTC", format: "csv", metricIds: [1] })).rejects.toThrow();
    const { id, keyFor } = await setup();
    await expect(createAccessKey(p.actor(owner), { name: "x", scopes: ["exports:read"], exportId: id, expiresOn: inDays(30) })).rejects.toThrow();
    const key = await keyFor();
    await refused({ ...key, workspaceId: DEMO_WORKSPACE_ID }, id);
    await refused({ ...key, workspaceId: p.id }, id);
  });
});

describe("fetching", () => {
  it("lists ready runs, gives the same bytes every time, and writes every file in the Audit Log", async () => {
    const { w, a, id, keyFor } = await setup();
    await runScheduledExportNow(a, id);
    await runScheduledExportNow(a, id);
    const key = await keyFor();
    expect((await apiListExportRuns(key, id)).map((r) => r.number)).toEqual([1, 2]);
    expect((await apiListExportRuns(key, id, 1)).map((r) => r.number)).toEqual([2]);
    const latest = await apiLatestExportRun(key, id);
    expect(latest.number).toBe(2);
    const first = await apiExportFile(key, id, 2, "values.csv");
    const again = await apiExportFile(key, id, 2, "values.csv");
    expect(again.content).toBe(first.content);
    expect(createHash("sha256").update(first.content).digest("hex")).toBe(latest.files[0].sha256);
    const log = await must(db().from("audit_events").select("kind,access_key_id").eq("workspace_id", w.id).eq("kind", "scheduled_export.file_read"));
    expect(log).toHaveLength(2);
    expect(log!.map((e) => String(e.access_key_id))).toEqual([String(key.key.id), String(key.key.id)]);
    const fetchedAt = async (n: number) => (await listExportRuns(a, id)).find((r) => r.number === n)!.fetchedAt;
    // One file of three, however often, is not a fetched run; the other run's files do not count.
    expect(await fetchedAt(2)).toBeNull();
    await apiExportFile(key, id, 2, "metrics.csv");
    await apiExportFile(key, id, 1, "manifest.json");
    expect(await fetchedAt(2)).toBeNull();
    await apiExportFile(key, id, 2, "manifest.json");
    const at = await fetchedAt(2);
    expect(at).toBeTruthy();
    expect(await fetchedAt(1)).toBeNull();
    // The first complete fetch's moment stays.
    await apiExportFile(key, id, 2, "values.csv");
    expect(await fetchedAt(2)).toBe(at);
  });

  it("refuses another export, another Workspace, a missing id, a wrong scope and an unknown run or file alike", async () => {
    const { a, id, make, keyFor, owner } = await setup();
    await runScheduledExportNow(a, id);
    const second = (await make("Second")).id;
    await runScheduledExportNow(a, second);
    const key = await keyFor();
    await refused(key, second);
    await refused(key, "00000000-0000-4000-8000-000000000000");
    await refused(key, "not-a-uuid");
    await refused(await keyFor(owner, "owner", undefined, ["metrics:read"]), id);
    const other = await setup();
    await runScheduledExportNow(other.a, other.id);
    await refused(key, other.id);
    await refused(await other.keyFor(), id);
    await expect(apiExportFile(key, id, 9, "values.csv")).rejects.toThrow(Forbidden);
    await expect(apiExportFile(key, id, 1, "../values.csv")).rejects.toThrow(Forbidden);
    await expect(apiListExportRuns(key, id, -1)).rejects.toThrow(Forbidden);
  });

  it("stops when the creator may no longer, and when the export is deleted", async () => {
    const { w, a, id, keyFor } = await setup();
    await runScheduledExportNow(a, id);
    const admin = await w.person("admin");
    const key = await keyFor(admin, "admin");
    await expect(apiLatestExportRun(key, id)).resolves.toBeTruthy();
    await w.setRole(admin, "member");
    await refused({ ...key, role: "member" }, id);
    const mine = await keyFor();
    await deleteScheduledExport(a, id);
    await refused(mine, id);
  });

  it("gives nothing of an expired run, nor of one holding what may no longer be given out", async () => {
    const { w, a, metric, id, keyFor, group } = await setup();
    const run = await runScheduledExportNow(a, id);
    const key = await keyFor();
    await must(db().from("export_runs").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", run.id));
    expect(await apiListExportRuns(key, id)).toEqual([]);
    await expect(apiLatestExportRun(key, id)).rejects.toThrow(Forbidden);
    await expect(apiExportFile(key, id, 1, "values.csv")).rejects.toThrow(Forbidden);
    await runScheduledExportNow(a, id);
    await must(db().from("shares").delete().eq("workspace_id", w.id).eq("object_id", metric.id).eq("group_id", group.id));
    await expect(apiExportFile(key, id, 2, "values.csv")).rejects.toThrow(Forbidden);
    expect(await apiListExportRuns(key, id)).toEqual([]);
  });
});

describe("the warning when nobody fetches", () => {
  it("names an export whose run expired unfetched after its key was made, until every file of a run is fetched", async () => {
    const { a, id, keyFor } = await setup();
    const run = await runScheduledExportNow(a, id);
    const later = new Date(Date.parse(run.expiresAt) + 1000);
    expect(await listUnfetchedExports(a, later)).toEqual([]); // No key yet: nobody was meant to fetch.
    const key = await keyFor();
    expect(await listUnfetchedExports(a)).toEqual([]); // Not expired yet.
    expect(await listUnfetchedExports(a, later)).toMatchObject([{ exportId: id, number: 1 }]);
    await apiExportFile(key, id, 1, "values.csv");
    expect(await listUnfetchedExports(a, later)).toMatchObject([{ exportId: id, number: 1 }]); // Only one file of it.
    await apiExportFile(key, id, 1, "metrics.csv");
    await apiExportFile(key, id, 1, "manifest.json");
    expect(await listUnfetchedExports(a, later)).toEqual([]);
  });

  it("is for Owners and Admins", async () => {
    const { w } = await setup();
    const member = await w.person("member");
    await expect(listUnfetchedExports(w.actor(member, "member"))).rejects.toThrow(Forbidden);
  });
});
