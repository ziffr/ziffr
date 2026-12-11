// Calculated Metrics over offered inputs: where they are named and carried (spec 0104 ticket 5; GLOSSARY: Derived Metric, Offered Metric, Pack,
// Workspace Export). The page names the source by name; a Pack leaves the Metric out (and one built on it says its input is missing); a Workspace Export
// carries it as a plain Metric with its kept values, a note naming the source, and no formula and no id of the source.
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { calculationSources, exportedCalculationNote, usesOfferedWords } from "./calculated-sources";
import { recomputeCalculatedMetric } from "./calculated-values";
import { createDerivedMetric } from "./derived-metrics";
import { exportPack, type ExportManifest } from "./pack-export";
import { getMetrics } from "./workspace-data";
import { withdrawOffer } from "./offers";
import { exportWorkspace, previewWorkspaceExport } from "./workspace-export";
import { readWorkspaceExportAll } from "./workspace-export-file";
import { forgetWorkspaceKey } from "./workspace-keys";
import { organisationIdOf, workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 120_000 });
const saved = process.env.ZIFFR_SECRETS_KEY;
const cleanups: (() => Promise<void>)[] = [];
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const MANIFEST: ExportManifest = { id: "northwind/board", name: "Board pack", version: "1.0.0", summary: "What our board sees.", author: "Northwind", license: "CC-BY-4.0" };
beforeEach(async () => {
  process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 77).toString("base64");
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
});
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
});

/** A person with a real sign-in, just now: an export needs it. */
async function account(personId: string) {
  const email = `auth-${randomUUID().slice(0, 8)}@example.test`;
  const password = `pw-${randomUUID()}`;
  const { data } = await db().auth.admin.createUser({ email, password, email_confirm: true });
  cleanups.push(async () => { await db().auth.admin.deleteUser(data.user!.id); });
  await db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", personId);
  const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

async function setup() {
  const src = await workspace("Alder dept");
  const tgt = await workspace("Company HQ");
  cleanups.push(async () => { forgetWorkspaceKey(src.id); forgetWorkspaceKey(tgt.id); await tgt.cleanup(); await src.cleanup(); });
  const so = await src.person("owner", { email: `so-${randomUUID().slice(0, 6)}@example.com` });
  const to = await tgt.person("owner", { email: `to-${randomUUID().slice(0, 6)}@example.com` });
  await account(to);
  const metric = await src.metric(so, { name: "Zebra pipeline" });
  await src.value(metric.id, "2026-01-01", 1234567); await src.value(metric.id, "2026-02-01", 7654321);
  await must(db().from("workspaces").update({ organisation_id: await organisationIdOf(src.id), accepts_offers: true }).eq("id", tgt.id));
  await must(db().from("offers").insert({ source_workspace_id: src.id, target_workspace_id: tgt.id, metric_id: metric.id, created_by: so, allow_calculations: true, beyond_members: false }));
  const actor = tgt.actor(to, "owner");
  const made = await createDerivedMetric(actor, { name: "Doubled", formula: `{offered:${metric.id}} * 2` });
  await recomputeCalculatedMetric(made.id);
  return { src, tgt, actor, made, metric };
}

describe("where a calculated Metric names its source", () => {
  it("lists the source Workspace by name for the target's own Metric, and nothing for another Workspace", async () => {
    const s = await setup();
    const own = (await getMetrics(s.tgt.id)).find((m) => m.id === s.made.id)!;
    expect((await calculationSources(s.actor, [own])).get(own.id)).toEqual(["Alder dept"]);
    expect((await calculationSources({ ...s.actor, workspaceId: s.src.id }, [own])).get(own.id)).toEqual([]);
    await expect(calculationSources({ ...s.actor, role: "guest" }, [own])).rejects.toThrow(/members/);
    expect(usesOfferedWords(["Alder dept"])).toBe("Calculated from offered numbers. Uses numbers offered by Alder dept.");
    expect(exportedCalculationNote([])).toBe("Calculated from numbers offered by another Workspace.");
  });
});

describe("a Pack", () => {
  it("leaves a calculated Metric over offered numbers out and names it in the left-out list", async () => {
    const s = await setup();
    const own = await s.tgt.metric(s.actor.personId, { name: "Costs", aggregation: "sum" });
    const { text, leftOut } = await exportPack(s.actor, MANIFEST, { metrics: [s.made.id, own.id] });
    expect(leftOut).toContainEqual({ name: "Doubled", why: expect.stringMatching(/offered by another Workspace/) });
    expect(text).not.toContain("Doubled");
    expect(text).not.toContain("offered:");
    expect(text).not.toContain("Alder");
  });
});

async function exported(actor: Awaited<ReturnType<typeof setup>>["actor"]) {
  const file = await exportWorkspace(actor);
  const chunks: Uint8Array[] = [];
  for await (const c of file.stream) chunks.push(c);
  const bytes = Buffer.concat(chunks);
  const text = gunzipSync(bytes).toString("utf8");
  const records = (await readWorkspaceExportAll(bytes)).map((r) => r.record) as Record<string, unknown>[];
  const metric = records.find((r) => r.kind === "metric" && JSON.stringify(r).includes("Doubled")) as { metric: Record<string, unknown> } | undefined;
  const values = records.filter((r) => r.kind === "value").map((r) => r.value).sort((x, y) => Number(x) - Number(y));
  return { text, metric, values };
}

describe("a Workspace Export", () => {
  it("carries it as a plain Metric with its kept values, a note naming the source, no formula and no id of the source", async () => {
    const s = await setup();
    const { text, metric, values } = await exported(s.actor);
    expect(metric).toBeTruthy();
    expect(metric!.metric.formula).toBeUndefined();
    expect(String(metric!.metric.calculationNote)).toContain("Calculated from numbers offered by Alder dept.");
    expect(text).not.toContain("offered:");
    expect(values).toEqual([2469134, 15308642]);
  });

  it("after the Offer is withdrawn keeps the values and says another Workspace, with no id of the source", async () => {
    const s = await setup();
    const offer = (await must(db().from("offers").select("id").eq("source_workspace_id", s.src.id).limit(1)))![0].id as string;
    const so = (await must(db().from("memberships").select("user_id").eq("workspace_id", s.src.id).eq("role", "owner")))![0].user_id as string;
    await withdrawOffer(s.src.actor(so, "owner"), offer);
    const { text, metric, values } = await exported(s.actor);
    expect(String(metric!.metric.calculationNote)).toContain("Calculated from numbers offered by another Workspace.");
    expect(text).not.toContain(offer);
    expect(text).not.toContain(s.src.id);
    expect(values).toEqual([2469134, 15308642]);
  });

  it("says so when the Owner's own note does not fit and only the source sentence is carried", async () => {
    const s = await setup();
    await must(db().from("metrics").update({ calculation_note: "long ".repeat(400) }).eq("id", s.made.id));
    const preview = await previewWorkspaceExport(s.actor);
    expect(preview.leftOut).toContainEqual(expect.objectContaining({ name: "Doubled", why: expect.stringMatching(/^Its Calculation Note was left out/) }));
    const { metric } = await exported(s.actor);
    expect(String(metric!.metric.calculationNote)).toBe("Calculated from numbers offered by Alder dept.");
  });
});
