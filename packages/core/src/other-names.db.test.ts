// A Metric's Other Names, against the real database (spec 0077; GLOSSARY: Other Name, Version, View Link, Workspace
// Export): who may change and read them, that they are stored sealed, that each change is a Version that can be restored,
// that no View Link or form link carries them, that the API and a Workspace Export do, and which names are read for the
// Metrics a person sends values to.
import { randomUUID } from "node:crypto";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { getMetric, listMetrics } from "./api";
import { createMetricWithKey, MetricChangeRefused, updateMetricWithKey } from "./api-metrics";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { createDerivedMetric } from "./derived-metrics";
import { createMetric, metricEffects, updateMetricDetails, type MetricEffects } from "./metrics";
import { submissionForm } from "./page-data";
import { openRows } from "./sealed-columns";
import { share } from "./sharing";
import { namesOfSubmittedMetrics, otherNamesOfMetrics } from "./submitted-names";
import { createViewLink, openViewLink } from "./view-links";
import { listVersions, restoreVersion } from "./version-history";
import { getMetrics } from "./workspace-data";
import { exportWorkspace } from "./workspace-export";
import { readWorkspaceExportAll } from "./workspace-export-file";
import { importStatus, startWorkspaceImport } from "./workspace-import";
import { forgetWorkspaceKey, isSealed } from "./workspace-keys";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 120_000 });
const saved = process.env.ZIFFR_SECRETS_KEY;
const cleanups: (() => Promise<unknown>)[] = [];
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 77).toString("base64"); });
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY;
  else process.env.ZIFFR_SECRETS_KEY = saved;
});
async function ws() { const w = await workspace(); cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); }); return w; }
const quiet: MetricEffects = { ...metricEffects, promptSubmitter: async () => false };
const forbidden = expect.any(Forbidden);
const NAMES = ["kcal", "Kalorien", "حريرة", "卡路里"];

/** A Workspace whose Owner made one Metric with Other Names. */
async function made() {
  const w = await ws(); const sara = await w.person("owner", { email: `owner-${randomUUID().slice(0, 8)}@example.test` });
  const m = await createMetric(w.actor(sara), { name: "Calories", otherNames: [" kcal ", "Kalorien", "KCAL", "calories", "", "حريرة", "卡路里"] }, quiet);
  return { w, sara, m };
}
const stored = async (id: number) => (await db().from("metrics").select("other_names").eq("id", id).single()).data!.other_names as string | null;
const namesOf = async (actor: Parameters<typeof otherNamesOfMetrics>[0], id: number) => (await otherNamesOfMetrics(actor, [id])).get(id);

describe("Other Names", () => {
  it("are cleaned, stored sealed, and never part of a loaded Metric", async () => {
    const { w, sara, m } = await made();
    expect(await namesOf(w.actor(sara), m.id)).toEqual(NAMES);
    expect(isSealed((await stored(m.id))!)).toBe(true);
    const loaded = (await getMetrics(w.id)).find((x) => x.id === m.id)!;
    expect(loaded.other_names).toBeUndefined();
    expect(JSON.stringify(loaded)).not.toContain("Kalorien");
    const plain = await createMetric(w.actor(sara), { name: "Steps", otherNames: ["  "] }, quiet);
    expect(await stored(plain.id)).toBeNull();
    expect(await namesOf(w.actor(sara), plain.id)).toEqual([]);
    const derived = await createDerivedMetric(w.actor(sara), { name: "Half", formula: `{${m.slug}} / 2`, otherNames: ["Hälfte"] }, quiet);
    expect(await namesOf(w.actor(sara), derived.id)).toEqual(["Hälfte"]);
  });

  it("are refused when there are too many or one is too long, and nothing changes", async () => {
    const { w, sara, m } = await made();
    const eleven = Array.from({ length: 11 }, (_, i) => `name ${i}`);
    for (const otherNames of [eleven, ["x".repeat(61)], ["bad\u{202E}name"], "kcal" as unknown as string[]]) {
      await expect(updateMetricDetails(w.actor(sara), m.id, { name: "Energy", otherNames })).rejects.toThrow(/other name/i);
    }
    await expect(createMetric(w.actor(sara), { name: "Too many", otherNames: eleven }, quiet)).rejects.toThrow(/at most 10/);
    const all = await getMetrics(w.id);
    expect(all.map((x) => x.name)).toEqual(["Calories"]);
    expect(await namesOf(w.actor(sara), m.id)).toEqual(NAMES);
  });

  it("are changed by the owner and Editors only, and read only by those who see the Metric", async () => {
    const { w, sara, m } = await made();
    const ed = await w.person("member"); const vic = await w.person("member"); const dan = await w.person("member"); const gus = await w.person("guest");
    await share(w.actor(sara), "metric", m.id, ed, "editor");
    await share(w.actor(sara), "metric", m.id, vic, "viewer");
    await share(w.actor(sara), "metric", m.id, gus, "viewer");
    for (const a of [w.actor(vic, "member"), w.actor(dan, "member"), w.actor(gus, "guest")]) {
      await expect(updateMetricDetails(a, m.id, { otherNames: ["Mine"] })).rejects.toEqual(forbidden);
    }
    await updateMetricDetails(w.actor(ed, "member"), m.id, { otherNames: ["Energy"] });
    expect(await namesOf(w.actor(vic, "member"), m.id)).toEqual(["Energy"]);
    expect((await getMetric(w.actor(vic, "member"), m.slug)).other_names).toEqual(["Energy"]);
    await expect(otherNamesOfMetrics(w.actor(dan, "member"), [m.id])).rejects.toEqual(forbidden);
    await expect(getMetric(w.actor(dan, "member"), m.slug)).rejects.toEqual(forbidden);
    const other = await ws(); const zoe = await other.person("owner");
    await expect(otherNamesOfMetrics(other.actor(zoe), [m.id])).rejects.toEqual(forbidden);
    await expect(updateMetricDetails(other.actor(zoe), m.id, { otherNames: [] })).rejects.toEqual(forbidden);
  });

  it("are read and written through the API", async () => {
    const { w, sara } = await made();
    const made2 = await createMetricWithKey(w.actor(sara), { name: "Distance", other_names: ["km", "Strecke"] }, quiet);
    expect(made2.other_names).toEqual(["km", "Strecke"]);
    expect((await listMetrics(w.actor(sara), { limit: 50 })).items.find((x) => x.slug === made2.slug)!.other_names).toEqual(["km", "Strecke"]);
    expect((await updateMetricWithKey(w.actor(sara), made2.slug, { description: "How far." })).other_names).toEqual(["km", "Strecke"]);
    expect((await updateMetricWithKey(w.actor(sara), made2.slug, { other_names: [] })).other_names).toEqual([]);
    await expect(createMetricWithKey(w.actor(sara), { name: "Weight", other_names: ["x".repeat(61)] }, quiet)).rejects.toBeInstanceOf(MetricChangeRefused);
    await expect(updateMetricWithKey(w.actor(sara), made2.slug, { name: "Far", other_names: ["x".repeat(61)] })).rejects.toBeInstanceOf(MetricChangeRefused);
    expect((await getMetrics(w.id)).map((x) => x.name).sort()).toEqual(["Calories", "Distance"]);
  });

  it("go out with neither a View Link nor a personal form link", async () => {
    const { w, sara, m } = await made();
    const dash = await createDashboard(w.actor(sara), "Board");
    await placeWidget(w.actor(sara), dash, { type: "metric", id: m.id });
    for (const frozen of [false, true]) {
      const token = await createViewLink(w.actor(sara), "dashboard", dash, { label: "", expires: new Date(Date.now() + 86_400_000 * 5).toISOString().slice(0, 10), frozen });
      const view = await openViewLink(token);
      expect(JSON.stringify(view)).not.toContain("Kalorien");
    }
    const form = await submissionForm(await w.token(m.id, sara));
    expect(JSON.stringify(form)).not.toContain("Kalorien");
  });

  it("are kept in Versions, sealed, and restored", async () => {
    const { w, sara, m } = await made();
    const versions = async () => (await listVersions(w.actor(sara), "metric", m.id)).versions;
    const created = (await versions()).at(-1)!;
    await updateMetricDetails(w.actor(sara), m.id, { name: "Calories", otherNames: NAMES });
    expect((await versions())[0].changes).not.toContain("other names");
    await updateMetricDetails(w.actor(sara), m.id, { otherNames: [] });
    const [latest] = await versions();
    expect(latest.message).toBe("Changed its other names");
    expect(latest.changes).toContain("other names");
    expect(await stored(m.id)).toBeNull();
    await restoreVersion(w.actor(sara), created.id);
    expect(await namesOf(w.actor(sara), m.id)).toEqual(NAMES);
    const { data: kept } = await db().from("versions").select("snapshot").eq("object_type", "metric").eq("object_id", m.id);
    expect(JSON.stringify(kept)).not.toContain("Kalorien");
    // A Version from a Metric without any takes today's away.
    const plain = await createMetric(w.actor(sara), { name: "Steps" }, quiet);
    await updateMetricDetails(w.actor(sara), plain.id, { otherNames: ["Schritte"] });
    await restoreVersion(w.actor(sara), (await listVersions(w.actor(sara), "metric", plain.id)).versions.at(-1)!.id);
    expect(await stored(plain.id)).toBeNull();
  });

  it("are named, for a person, only on the Metrics they send values to", async () => {
    const { w, sara, m } = await made();
    const sam = await w.person("member"); const cover = await w.person("member");
    const seen = await createMetric(w.actor(sara), { name: "Weight", otherNames: ["kg"] }, quiet);
    await share(w.actor(sara), "metric", seen.id, sam, "viewer");
    const old = await createMetric(w.actor(sara), { name: "Old", otherNames: ["alt"] }, quiet);
    await db().from("metrics").update({ archived_at: new Date().toISOString() }).eq("id", old.id);
    await w.token(m.id, sam);
    await w.token(old.id, sam);
    const mine = [{ metricId: m.id, slug: m.slug, name: "Calories", otherNames: NAMES }];
    expect(await namesOfSubmittedMetrics(w.actor(sam, "member"))).toEqual(mine);
    expect(await namesOfSubmittedMetrics(w.actor(cover, "member"))).toEqual([]);
    // A stand-in's Token counts while it runs and the Token it stands in for still names them, and not afterwards.
    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();
    await db().from("tokens").update({ stand_in_id: cover }).eq("metric_id", m.id).eq("submitter_id", sam);
    await w.token(m.id, cover, { stands_in_for: sam, expires_at: day(3) });
    expect(await namesOfSubmittedMetrics(w.actor(cover, "member"))).toEqual(mine);
    await db().from("tokens").update({ expires_at: day(-3) }).eq("metric_id", m.id).eq("submitter_id", cover);
    expect(await namesOfSubmittedMetrics(w.actor(cover, "member"))).toEqual([]);
    const other = await ws(); await other.person("owner", { id: `t-${randomUUID()}` });
    expect(await namesOfSubmittedMetrics({ personId: sam, workspaceId: other.id, role: "member" })).toEqual([]);
  });

  it("travel in a Workspace Export and come back with an import", async () => {
    const { w, sara } = await made();
    await createMetric(w.actor(sara), { name: "Steps" }, quiet);
    // An export asks for a sign-in made just now.
    const email = `auth-${randomUUID().slice(0, 8)}@example.test`;
    const password = `pw-${randomUUID()}`;
    const { data } = await db().auth.admin.createUser({ email, password, email_confirm: true });
    cleanups.push(async () => { await db().auth.admin.deleteUser(data.user!.id); });
    await db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", sara);
    const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    await client.auth.signInWithPassword({ email, password });

    const chunks: Uint8Array[] = [];
    for await (const c of (await exportWorkspace(w.actor(sara))).stream) chunks.push(c);
    const bytes = Buffer.concat(chunks);
    const records = (await readWorkspaceExportAll(bytes)).map((r) => r.record).flatMap((r) => (r.kind === "metric" ? [r] : []));
    expect(records.map((r) => r.otherNames)).toEqual([NAMES, undefined]);

    const path = join(await mkdtemp(join(tmpdir(), "ziffr-import-")), "file.ndjson.gz");
    await writeFile(path, bytes);
    const home = await ws(); const zoe = await home.person("owner", { email: `zoe-${randomUUID().slice(0, 8)}@example.test` });
    const { id, done } = await startWorkspaceImport(zoe, path);
    await done;
    const status = (await importStatus(zoe, id))!;
    cleanups.unshift(async () => { await db().from("workspaces").delete().eq("id", status.workspaceId!); });
    expect(status.status).toBe("done");
    const { data: rows } = await db().from("metrics").select("id, other_names").eq("workspace_id", status.workspaceId!).order("id");
    const opened = await openRows("metrics", status.workspaceId!, rows);
    expect(opened.map((r) => r.other_names)).toEqual([JSON.stringify(NAMES), null]);
    expect(isSealed(rows![0].other_names as string)).toBe(true);
  });
});
