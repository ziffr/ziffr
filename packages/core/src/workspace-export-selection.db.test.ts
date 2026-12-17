// Choosing what goes into a Workspace Export, as the Owner, against the real database (GLOSSARY: Workspace Export): no selection is the
// whole file, a ticked dashboard brings the Metrics it draws, an unticked Metric's values stay out, and an id the Owner may not see is ignored.
// The pure checks of the selection's shape are in workspace-export-selection.test.ts.
import { randomUUID } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { createMetric, type MetricEffects } from "./metrics";
import { recordObservation } from "./record-value";
import { workspace } from "./test/db-fixtures";
import { getMetrics } from "./workspace-data";
import { forgetWorkspaceKey } from "./workspace-keys";
import { exportWorkspace, previewWorkspaceExport } from "./workspace-export";
import { readWorkspaceExportAll } from "./workspace-export-file";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 120_000 });
const saved = process.env.ZIFFR_SECRETS_KEY;
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 53).toString("base64"); });
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY;
  else process.env.ZIFFR_SECRETS_KEY = saved;
});
const quiet: MetricEffects = { recordCreated: async () => {}, promptSubmitter: async () => false };

/** A Workspace whose Owner has just signed in, with three Metrics that have a value each and a dashboard that draws only the first. */
async function setup() {
  const w = await workspace("Selection");
  cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
  const owner = await w.person("owner", { email: `owner-${randomUUID().slice(0, 6)}@example.com` });
  const member = await w.person("member", { email: `member-${randomUUID().slice(0, 6)}@example.com` });
  const email = `auth-${randomUUID().slice(0, 8)}@example.test`;
  const password = `pw-${randomUUID()}`;
  const { data } = await db().auth.admin.createUser({ email, password, email_confirm: true });
  await db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", owner);
  const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  const as = w.actor(owner, "owner");
  const names = ["Orders", "Revenue", "Churn"];
  const made = [];
  for (const name of names) made.push(await createMetric(as, { name, period: "month", aggregation: "sum", polarity: "higher" }, quiet));
  const metrics = await getMetrics(w.id);
  for (const [i, m] of made.entries()) await recordObservation(w.id, metrics.find((x) => x.id === m.id)!, "2026-01-01", 100 + i, { submitter_id: null, entered_by: owner, source: "web_form", access_key_id: null }, false, []);
  const dash = await createDashboard(as, "Board");
  await placeWidget(as, dash, { type: "metric", id: made[0].id });
  // A Metric the Member owns and has not shared with the Owner is not one the Owner sees.
  return { w, as, owner, member, made, dash };
}

/** The file as the Owner downloads it, read back with the format's own reader. */
async function download(actor: Parameters<typeof exportWorkspace>[0], selection?: Parameters<typeof exportWorkspace>[1] extends infer O ? (O extends { selection?: infer S } ? S : never) : never) {
  const file = await exportWorkspace(actor, { selection });
  const chunks: Uint8Array[] = [];
  for await (const c of file.stream) chunks.push(c);
  const bytes = Buffer.concat(chunks);
  gunzipSync(bytes);
  return (await readWorkspaceExportAll(bytes)).map((r) => r.record);
}
const kinds = (rs: { kind: string }[], kind: string) => rs.filter((r) => r.kind === kind);

describe("choosing what goes into the file", () => {
  it("no selection is the whole file, and the preview lists every item by name", async () => {
    const s = await setup();
    const rs = await download(s.as);
    expect(kinds(rs, "metric")).toHaveLength(3);
    expect(kinds(rs, "value")).toHaveLength(3);
    const preview = await previewWorkspaceExport(s.as);
    expect(preview.items.filter((i) => i.kind === "metric").map((i) => i.name).sort()).toEqual(["Churn", "Orders", "Revenue"]);
    expect(preview.items.find((i) => i.kind === "dashboard")?.uses).toEqual([s.made[0].id]);
  });

  it("a ticked dashboard brings the Metrics it draws, and nothing else", async () => {
    const s = await setup();
    const rs = await download(s.as, { metrics: [], dashboards: [s.dash], decks: [], workflows: [] });
    expect(kinds(rs, "dashboard")).toHaveLength(1);
    expect(kinds(rs, "metric")).toHaveLength(1);
    expect(kinds(rs, "value")).toHaveLength(1);
  });

  it("an unticked Metric has no values in the file, and the dashboard that drew it is left out with a reason", async () => {
    const s = await setup();
    const rs = await download(s.as, { metrics: [s.made[1].id, s.made[2].id] });
    expect(kinds(rs, "metric")).toHaveLength(2);
    expect(kinds(rs, "value")).toHaveLength(2);
    expect(kinds(rs, "dashboard")).toHaveLength(0);
    const preview = await previewWorkspaceExport(s.as, { metrics: [s.made[1].id, s.made[2].id] });
    expect(preview.leftOut.some((l) => l.what.toLowerCase().includes("dashboard") && l.name === "Board")).toBe(true);
  });

  it("ids the Owner may not see, or that do not exist, are ignored and never widen the file", async () => {
    const s = await setup();
    const hidden = await createMetric(s.w.actor(s.member, "member"), { name: "Private", period: "month", aggregation: "sum", polarity: "higher" }, quiet);
    const rs = await download(s.as, { metrics: [s.made[1].id, hidden.id, 987654321], dashboards: [987654321], decks: [], workflows: [] });
    expect(kinds(rs, "metric")).toHaveLength(1);
    expect(JSON.stringify(rs)).not.toContain("Private");
    const preview = await previewWorkspaceExport(s.as);
    expect(preview.items.some((i) => i.id === hidden.id && i.kind === "metric")).toBe(false);
  });

  it("lists beside each Metric how many values it has, the newest period and when it was loaded, for Metrics the Owner sees", async () => {
    const s = await setup();
    const empty = await createMetric(s.as, { name: "Empty", period: "month", aggregation: "sum", polarity: "higher" }, quiet);
    const hidden = await createMetric(s.w.actor(s.member, "member"), { name: "Private", period: "month", aggregation: "sum", polarity: "higher" }, quiet);
    const preview = await previewWorkspaceExport(s.as);
    const orders = preview.items.find((i) => i.kind === "metric" && i.id === s.made[0].id)!;
    expect(orders.values).toBe(1);
    expect(orders.lastPeriod).toBe("2026-01-01");
    expect(Number.isNaN(Date.parse(orders.lastLoadedAt!))).toBe(false);
    const none = preview.items.find((i) => i.kind === "metric" && i.id === empty.id)!;
    expect(none).toMatchObject({ values: 0, lastPeriod: null, lastLoadedAt: null });
    expect(preview.items.some((i) => i.id === hidden.id && i.kind === "metric")).toBe(false);
  });
});
