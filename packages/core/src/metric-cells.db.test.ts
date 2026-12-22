// Hierarchy cells (GLOSSARY: Hierarchy cell; spec 0131): ordinary reads leave a marked Metric out, asking brings it.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { allSeriesFor, metricSeriesFor } from "./access";
import { Forbidden, Refused } from "./actor";
import { getMetric, listMetrics } from "./api";
import { db } from "./db";
import { CELLS_PER_CALL, setMetricCells } from "./metric-cells";
import { othersOwedOnMyMetrics, schedule } from "./schedule";
import { search } from "./search";
import { auditRowsOf, workspace } from "./test/db-fixtures";
import { getMetrics, getOrdinaryMetrics } from "./workspace-data";
import { exportWorkspace } from "./workspace-export";
import { readWorkspaceExportAll } from "./workspace-export-file";
import { forgetWorkspaceKey } from "./workspace-keys";
import { importStatus, startWorkspaceImport } from "./workspace-import";

const LONG_AGO = "2026-01-01T00:00:00Z";
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

describe("Hierarchy cells in ordinary reads", () => {
  let w: Awaited<ReturnType<typeof workspace>>;
  let owner: string, member: string;
  let ids: { plain: number; cell: number; other: number; sum: number };
  const slugs = { plain: "", cell: "", other: "", sum: "" };

  const run = Date.now().toString(36);

  beforeAll(async () => {
    w = await workspace();
    owner = await w.person("owner");
    member = await w.person("member");
    const made = {
      plain: await w.metric(owner, { name: "Turnover plain", slug: `plain-${run}` }),
      cell: await w.metric(owner, { name: "Turnover cell north", slug: `north-${run}` }),
      other: await w.metric(owner, { name: "Turnover cell south", slug: `south-${run}` }),
    };
    const sum = await w.metric(owner, { name: "Turnover sum", formula: `{${made.cell.slug}} + {${made.other.slug}}` });
    ids = { plain: made.plain.id, cell: made.cell.id, other: made.other.id, sum: sum.id };
    Object.assign(slugs, { plain: made.plain.slug, cell: made.cell.slug, other: made.other.slug, sum: sum.slug });
    await w.value(made.cell.id, "2026-11-01", 4);
    await w.value(made.other.id, "2026-11-01", 6);
    await setMetricCells(w.actor(owner, "owner"), [ids.cell, ids.other], true);
  });
  afterAll(async () => { await w.cleanup(); });

  it("leaves cells out of the list, Search and the API, and keeps them in records", async () => {
    const actor = w.actor(owner, "owner");
    const only = await w.metric(owner, { name: "Turnover lonely cell" });
    await setMetricCells(actor, [only.id], true);
    expect((await getOrdinaryMetrics(w.id)).map((m) => m.id)).not.toContain(only.id);
    expect((await allSeriesFor(actor)).metrics.map((m) => m.id)).not.toContain(only.id);
    expect(JSON.stringify(await search(actor, "lonely"))).not.toContain(only.slug);
    expect((await listMetrics(actor, { limit: 100 })).items.map((m) => m.slug)).not.toContain(only.slug);
    expect((await listMetrics(actor, { limit: 100, includeCells: true })).items.map((m) => m.slug)).toContain(only.slug);
    expect((await getMetrics(w.id)).map((m) => m.id)).toContain(only.id);
  });

  it("brings a cell asked for by id, slug or what the person submits to", async () => {
    const actor = w.actor(owner, "owner");
    expect((await getOrdinaryMetrics(w.id, { ids: [ids.cell] })).map((m) => m.id)).toContain(ids.cell);
    expect((await getOrdinaryMetrics(w.id, { slugs: [slugs.cell, "a,b)"] })).map((m) => m.id)).toContain(ids.cell);
    expect((await getMetric(actor, slugs.cell)).slug).toBe(slugs.cell);
    expect((await metricSeriesFor(actor, slugs.cell)).series[slugs.cell]?.map((p) => p.value)).toContain(4);
    await w.token(ids.cell, member);
    expect((await getOrdinaryMetrics(w.id, { submits: member })).map((m) => m.id)).toContain(ids.cell);
  });

  it("brings the cells an ordinary calculated Metric is worked out from", async () => {
    const out = await allSeriesFor(w.actor(owner, "owner"));
    expect(out.metrics.map((m) => m.id)).toEqual(expect.arrayContaining([ids.sum, ids.cell, ids.other]));
    expect(out.series[slugs.sum]?.map((p) => p.value)).toContain(10);
  });

  it("is set by the Metric Owner or a Workspace Owner, with real ids of Metrics they see, and recorded", async () => {
    const admin = await w.person("admin");
    const mine = await w.metric(member, { name: "Member's own" });
    await expect(setMetricCells(w.actor(member, "member"), [ids.plain], true)).rejects.toThrow(Forbidden);
    await w.share(ids.plain, admin);
    await expect(setMetricCells(w.actor(admin, "admin"), [ids.plain], true)).rejects.toThrow(Forbidden);
    await expect(setMetricCells(w.actor(owner, "owner"), [ids.plain, 999999999], true)).rejects.toThrow(Forbidden);
    await expect(setMetricCells(w.actor(owner, "owner"), ["1" as unknown as number], true)).rejects.toThrow(Refused);
    await expect(setMetricCells(w.actor(owner, "owner"), Array.from({ length: CELLS_PER_CALL + 1 }, (_, i) => i + 1), true)).rejects.toThrow(Refused);
    expect((await getOrdinaryMetrics(w.id)).map((m) => m.id)).toContain(ids.plain);

    const before = (await auditRowsOf(w.id, "metric.cell_marked")).length;
    await setMetricCells(w.actor(member, "member"), [mine.id], true);
    await setMetricCells(w.actor(member, "member"), [mine.id], true);
    expect((await getOrdinaryMetrics(w.id)).map((m) => m.id)).not.toContain(mine.id);
    expect((await auditRowsOf(w.id, "metric.cell_marked")).length).toBe(before + 1);
  });

  it("keeps the duties on a cell in the Schedule: an Approval of someone who does not submit, and a Stand-in's values", async () => {
    const approver = await w.person("member");
    const stand = await w.person("member");
    const sender = await w.person("member");
    const asked = await w.metric(owner, { name: "Approved cell" });
    const stood = await w.metric(owner, { name: "Stood-in cell", created_at: LONG_AGO });
    await w.token(stood.id, sender, { stand_in_id: stand, created_at: LONG_AGO });
    // The Stand-in sees the cell through a Share and has no link of their own yet: only stand_in_id names them.
    await w.share(stood.id, stand);
    await setMetricCells(w.actor(owner, "owner"), [asked.id, stood.id], true);
    // A Stand-in is asked only while the Submitter is Away.
    expect((await db().from("away").insert({ user_id: sender, starts: "2026-10-01", ends: inDays(30), set_by: sender })).error).toBeNull();
    await w.action({ metric_id: asked.id, period_start: "2026-11-01", asker_id: owner, assignee_id: approver, purpose: "approval" });
    const entries = async (who: string) => { const s = await schedule(w.actor(who, "member")); return [...s.overdue, ...s.days.flatMap((d) => d.entries), ...s.undated]; };
    expect((await entries(approver)).filter((e) => e.kind === "approval").map((e) => e.metric?.id)).toEqual([asked.id]);
    expect((await entries(stand)).filter((e) => e.kind === "value_due").map((e) => e.metric?.id)).toContain(stood.id);
  });

  it("tells a Metric Owner about late values on their own cells", async () => {
    const sender = await w.person("member");
    const late = await w.metric(owner, { name: "Late cell", created_at: LONG_AGO });
    await w.token(late.id, sender, { created_at: LONG_AGO });
    await setMetricCells(w.actor(owner, "owner"), [late.id], true);
    expect((await othersOwedOnMyMetrics(w.actor(owner, "owner"))).owed.map((o) => o.metricId)).toContain(late.id);
  });
});

describe("a Workspace Export carries the Hierarchy cell mark", () => {
  const saved = process.env.ZIFFR_SECRETS_KEY;
  const cleanups: (() => Promise<unknown>)[] = [];
  beforeAll(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 54).toString("base64"); });
  afterAll(async () => {
    for (const c of cleanups.splice(0)) await c().catch(() => {});
    if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY;
    else process.env.ZIFFR_SECRETS_KEY = saved;
  });

  it("writes it only for a cell, and an import sets it again", { timeout: 300_000 }, async () => {
    const w = await workspace("Acme"); cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
    const owner = await w.person("owner", { email: `owner-${randomUUID().slice(0, 8)}@example.test` });
    const email = `auth-${randomUUID().slice(0, 8)}@example.test`; const password = `pw-${randomUUID()}`;
    const { data } = await db().auth.admin.createUser({ email, password, email_confirm: true });
    cleanups.push(() => db().auth.admin.deleteUser(data.user!.id));
    await db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", owner);
    const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    expect((await client.auth.signInWithPassword({ email, password })).error).toBeNull();
    await w.metric(owner, { name: "Plain" });
    const cell = await w.metric(owner, { name: "Cell" });
    await setMetricCells(w.actor(owner, "owner"), [cell.id], true);

    const file = await exportWorkspace(w.actor(owner, "owner"));
    const chunks: Uint8Array[] = [];
    for await (const c of file.stream) chunks.push(c);
    const bytes = Buffer.concat(chunks);
    const marks = (await readWorkspaceExportAll(bytes)).flatMap(({ record: r }) => (r.kind === "metric" ? [[r.metric.name, r.hierarchyCell]] : []));
    expect(Object.fromEntries(marks)).toEqual({ Plain: undefined, Cell: true });

    const home = await workspace("Home"); cleanups.push(home.cleanup);
    const person = await home.person("owner", { email: `importer-${randomUUID().slice(0, 8)}@example.test` });
    const path = join(tmpdir(), `ziffr-import-${randomUUID()}`);
    await writeFile(path, bytes);
    const { id, done } = await startWorkspaceImport(person, path);
    await done;
    const made = (await importStatus(person, id))!.workspaceId!;
    cleanups.unshift(async () => { forgetWorkspaceKey(made); await db().from("workspaces").delete().eq("id", made); });
    const after = await getMetrics(made);
    expect(Object.fromEntries(after.map((m) => [m.name, m.hierarchy_cell]))).toEqual({ Plain: false, Cell: true });
  });
});
