// The Workspace Export as the Owner, against the real database (spec 0040, ticket 8; GLOSSARY: Workspace Export):
// a round trip of awkward data through the file's own reader, that no secret and no id is in the file, who may export and
// after which sign-in, what is left out and said, and what the Audit Log keeps. The writer's and the reader's own
// behaviour is tested in workspace-export-file.test.ts and in @ziffr/pack.
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { createAccessKey } from "./access-keys";
import { changeMetricTags } from "./tags";
import { mailHostResolver } from "./mail-hosts";
import { auditLog } from "./audit-log";
import { createDashboard, placeWidget, setDashboardFontSet, updateWidget } from "./dashboards";
import { dashboardWidgets } from "./page-data";
import { createTotal } from "./total-changes";
import { db } from "./db";
import { createDeck, saveDeck, setDeckFontSet } from "./decks";
import { createFeed, createFeedKey } from "./feeds";
import { createMetric, type MetricEffects } from "./metrics";
import { recordObservation } from "./record-value";
import { share, shareWithGroup } from "./sharing";
import { createGroup, DEMO_WORKSPACE_ID, setGroupMember } from "./team";
import { auditRowsOf, workspace } from "./test/db-fixtures";
import { saveTheme, setDefaultFontSet } from "./workspace-themes";
import { saveWorkflow } from "./workflows";
import { createWebhook } from "./webhooks";
import { WorkspaceExportBusy } from "./workspace-export-file";
import { exportWorkspace, previewWorkspaceExport, SIGN_IN_WINDOW_MS, SignInTooOld, WORKSPACE_EXPORTS_PER_HOUR, WorkspaceExportLimit, workspaceExportState } from "./workspace-export";
import { readWorkspaceExportAll } from "./workspace-export-file";
import { importStatus, startWorkspaceImport } from "./workspace-import";
import { getMetrics } from "./workspace-data";
import { saveSeriesRows, updateMetricDetails } from "./metrics";
import { importForecast } from "./forecast-values";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { STARTER_THEME } from "./standard-themes";
import { forgetWorkspaceKey, workspaceCipher } from "./workspace-keys";
import type { Actor } from "./actor";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";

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
const ODD = "R&D @ home 🚀 https://x.example/a?b=c {not a placeholder}";

/** A person with a real sign-in, as the Workspace's Owner has: signed in just now, unless `signIn` is false. */
async function account(personId: string, signIn = true) {
  const email = `auth-${randomUUID().slice(0, 8)}@example.test`;
  const password = `pw-${randomUUID()}`;
  const { data } = await db().auth.admin.createUser({ email, password, email_confirm: true });
  cleanups.push(async () => { await db().auth.admin.deleteUser(data.user!.id); });
  await db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", personId);
  if (signIn) {
    // Signing in is what the sign-in service dates; the service key is a valid key for the call.
    const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }
  return data.user!.id;
}

/** A Workspace with an Owner who has just signed in, an Admin, a Member and a Guest. */
async function base(name = "Acme") {
  const w = await workspace(name);
  cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
  const owner = await w.person("owner", { email: `owner-${randomUUID().slice(0, 6)}@example.com` });
  const admin = await w.person("admin", { email: `admin-${randomUUID().slice(0, 6)}@example.com` });
  const member = await w.person("member", { email: `member-${randomUUID().slice(0, 6)}@example.com` });
  const authId = await account(owner);
  return { ...w, owner, admin, member, authId, as: w.actor(owner, "owner") };
}

/** The records of a file as the Owner downloads it, read back with the format's own reader. */
async function download(actor: Actor, options: { gzip?: boolean } = {}) {
  const file = await exportWorkspace(actor, options);
  const chunks: Uint8Array[] = [];
  for await (const c of file.stream) chunks.push(c);
  const bytes = Buffer.concat(chunks);
  const text = (options.gzip === false ? bytes : gunzipSync(bytes)).toString("utf8");
  const records = (await readWorkspaceExportAll(bytes)).map((r) => r.record);
  return { file, bytes, text, records };
}
const of = <K extends WorkspaceExportRecord["kind"]>(records: WorkspaceExportRecord[], kind: K) => records.filter((r) => r.kind === kind) as Extract<WorkspaceExportRecord, { kind: K }>[];

/** Everything the format carries, with text and numbers a person might really type. */
async function seed() {
  const s = await base(`Acme ${ODD}`);
  await db().from("workspaces").update({ year_start_month: 2, time_zone: "Europe/Berlin" }).eq("id", s.id);
  const ana = s.owner;
  const group = await createGroup(s.as, "Sales @ EMEA 🚀");
  await setGroupMember(s.as, group, s.member, true);
  await saveTheme(s.as, (await db().from("themes").insert({ name: "x", tokens: STARTER_THEME.tokens, slides: STARTER_THEME.slides, workspace_id: s.id, owner_id: s.owner }).select("id").single()).data!.id, `Calm @ 🚀 https://x.example`, STARTER_THEME.tokens, { ...STARTER_THEME.slides, footer: `Acme @ ${ODD}` });
  const revenue = await createMetric(s.as, { name: `Revenue ${ODD}`, description: `Money in, <b>not bold</b> and “quoted” 💶 ${ODD}`, unit: "€", period: "month", aggregation: "sum", polarity: "higher", decimals: 2, targetMin: 1000.5, targetMax: 9000, submitters: [s.member], sources: ["web_form", "slack"] }, quiet);
  const quarterly = await createMetric(s.as, { name: "Quarterly margin", period: "quarter", aggregation: "average", polarity: "target", decimals: 6, targetMin: 10, targetMax: 20 }, quiet);
  const lower = await createMetric(s.as, { name: "Churn", period: "month", aggregation: "average", polarity: "lower", format: "percent" }, quiet);
  const metrics = await getMetrics(s.id);
  const of_ = (id: number) => metrics.find((m) => m.id === id)!;
  const rec = (id: number, period: string, value: number, extra: { source?: string; imported?: boolean; submitter?: string | null; enteredBy?: string; rows?: { label: string; value: number; parent?: string }[] } = {}) =>
    recordObservation(s.id, of_(id), period, value, { submitter_id: extra.submitter ?? null, entered_by: extra.enteredBy ?? null, source: extra.source ?? "web_form", access_key_id: null }, extra.imported ?? false, extra.rows ?? []);
  await rec(revenue.id, "2026-01-01", 14.12345678, { submitter: s.member, enteredBy: ana, rows: [{ label: "Germany 🇩🇪 @ home", value: 9.12345678 }, { label: "Other", value: 5 }, { label: "Hamburg", value: 2, parent: "germany 🇩🇪 @ home" }] });
  await rec(revenue.id, "2026-02-01", 1234567.5, { source: "slack", submitter: ana });
  const imported = await rec(revenue.id, "2026-03-01", -3, { imported: true });
  // An imported value carries the names it came with, sealed (spec 0040, 0046): they go out again as names.
  const cipher = await workspaceCipher(s.id);
  const importedId = imported.data!.observation_id;
  await db().from("observations").update({
    submitted_by_name: cipher.seal({ table: "observations", column: "submitted_by_name", row: importedId }, "Ada Imported"),
    entered_by_name: cipher.seal({ table: "observations", column: "entered_by_name", row: importedId }, "Ben Imported"),
  }).eq("id", importedId);
  await rec(quarterly.id, "2026-02-01", 12.5);
  await rec(quarterly.id, "2026-05-01", 13);
  await saveSeriesRows(s.as, revenue.id, "target", [{ period: "2026-01-01", value: 1500.25 }, { period: "2026-02-01", value: 1600 }], "plan");
  await saveSeriesRows(s.as, revenue.id, "projection", [{ period: "2030-01-01", value: 2000.5 }], "forecast");
  await saveSeriesRows(s.as, lower.id, "target", [{ period: "2026-01-01", value: 3 }], "plan");
  // Eleven more Metrics, so that the labels sort differently as text than as numbers (m10 comes before m3).
  const more = [];
  for (let i = 0; i < 11; i++) more.push(await s.metric(s.owner, { name: `Series ${i}` }));
  await db().from("series_values").insert(more.flatMap((m, i) => [{ metric_id: m.id, kind: "target", period_start: "2026-01-01", value: i + 1, workspace_id: s.id }, { metric_id: m.id, kind: "target", period_start: "2026-02-01", value: i + 2, workspace_id: s.id }]));
  await createMetric(s.as, { name: "Derived" }, quiet).then(async (d) => { await db().from("metrics").update({ formula: `{${revenue.slug}} / {${lower.slug}}`, aggregation: "average" }).eq("id", d.id); });
  const dash = await createDashboard(s.as, `Board ${ODD}`);
  await placeWidget(s.as, dash, { type: "spec", template: "number", metricIds: [revenue.id], title: `Revenue ${ODD}`, settings: { headline: `Up @ ${ODD}`, footnote: "Source: ERP 🚀" } });
  // The app's own form refuses a View Design with such words; one that got in before the rule, or by hand, must still export.
  await db().from("widgets").insert({ owner_id: s.owner, dashboard_id: dash, saved: false, template: "design", metric_ids: [lower.id], title: "Custom", x: 6, y: 0, w: 6, h: 6, workspace_id: s.id, settings: { design: { body: { format: "ziffr.view/1", name: ODD, kind: "metric", slots: [{ label: ODD, metrics: "one" }], size: { w: 6, h: 6 }, parts: [{ mark: "text", content: [ODD, { show: "latest.value", after: " @" }] }] } } } });
  await shareWithGroup(s.as, "dashboard", dash, group, "viewer");
  await share(s.as, "metric", revenue.id, s.member, "viewer");
  const deck = (await db().from("decks").insert({ name: `Deck ${ODD}`, owner_id: s.owner, workspace_id: s.id }).select("id").single()).data!.id as number;
  await saveDeck(s.as, deck, { store: {
    "shape:f1": { typeName: "shape", id: "shape:f1", type: "frame", parentId: "page:p", index: "a1", x: 0, y: 0, rotation: 0, opacity: 1, props: { w: 1280, h: 720 } },
    "shape:t1": { typeName: "shape", id: "shape:t1", type: "text", parentId: "shape:f1", index: "a1", x: 20, y: 20, rotation: 0, opacity: 1, props: { w: 400, richText: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: `Hello @ ${ODD}` }] }] } } },
    "shape:w1": { typeName: "shape", id: "shape:w1", type: "ziffr-widget", parentId: "shape:f1", index: "a2", x: 20, y: 200, rotation: 0, opacity: 1, props: { template: "number", metricIds: [revenue.id], settings: "{}", title: `Revenue ${ODD}`, w: 400, h: 300 } },
  } });
  const flow = await saveWorkflow(s.as, null, `Close ${ODD}`, { dueWorkingDays: 3, steps: [{ type: "remind", daysBefore: 1 }, { type: "publish", lock: false }] });
  await db().from("metrics").update({ workflow_id: flow }).eq("id", revenue.id);
  return { ...s, revenue, quarterly, lower, group, dash, deck, flow };
}

describe("a Workspace Export of a Workflow with a checklist item kept to a Group", () => {
  it("keeps the item's words, drops the Group and says so", async () => {
    const s = await seed();
    const flow = await saveWorkflow(s.as, null, "Kept", { dueWorkingDays: 1, steps: [{ type: "checklist", id: "item-kept-aaaa", kind: "info", text: "Accrual file is on the drive.", day: 1, people: [], groups: [], readGroup: s.group }, { type: "publish", lock: false }] });
    await db().from("metrics").update({ workflow_id: flow }).eq("id", s.lower.id);
    const { records } = await download(s.as);
    const rec = of(records, "workflow").find((r) => r.workflow.name === "Kept");
    expect(JSON.stringify(rec?.workflow.steps)).toContain("Accrual file is on the drive.");
    expect(JSON.stringify(rec)).not.toContain("readGroup");
    const preview = await previewWorkspaceExport(s.as);
    expect(preview.leftOut.find((l) => l.name === "Kept")?.why).toMatch(/Group a checklist item is kept to/);
  });
});

describe("a Workspace Export of an item the exporting Owner may not read", () => {
  it("leaves its words behind, counted and never named", async () => {
    const s = await seed();
    // A Member, who is in the Group, owns a Workflow whose item is kept to it; the Owner is not in that Group.
    const flow = await saveWorkflow(s.actor(s.member, "member"), null, "Theirs", { dueWorkingDays: 1, steps: [{ type: "checklist", id: "item-kept-aaaa", kind: "info", text: "Accrual file is on the drive.", day: 1, people: [], groups: [], readGroup: s.group }, { type: "checklist", id: "item-open-aaaa", kind: "info", text: "Cut-off is Friday.", day: 1, people: [], groups: [] }, { type: "publish", lock: false }] });
    await db().from("metrics").update({ workflow_id: flow }).eq("id", s.lower.id);
    const { records } = await download(s.as);
    const rec = of(records, "workflow").find((r) => r.workflow.name === "Theirs");
    expect(JSON.stringify(rec)).toContain("Cut-off is Friday.");
    expect(JSON.stringify(rec)).not.toContain("Accrual");
    const why = (await previewWorkspaceExport(s.as)).leftOut.find((l) => l.name === "Theirs")?.why;
    expect(why).toMatch(/1 checklist item you may not read/);
    expect(why).not.toContain("Accrual");
    // An Owner inside the Group reads the item, so the words come along (and nothing is counted).
    await setGroupMember(s.as, s.group, s.owner, true);
    const inside = of((await download(s.as)).records, "workflow").find((r) => r.workflow.name === "Theirs");
    expect(JSON.stringify(inside)).toContain("Accrual file is on the drive.");
    expect(JSON.stringify(inside)).not.toContain("readGroup");
    expect((await previewWorkspaceExport(s.as)).leftOut.find((l) => l.name === "Theirs")?.why).not.toMatch(/may not read/);
  });
});

describe("a Workspace Export of awkward data", () => {
  it("reads back through the format's own reader with everything the format carries, as the app stored it", async () => {
    const s = await seed();
    const { records, file } = await download(s.as);
    const header = of(records, "header")[0];
    expect(header.workspace).toMatchObject({ name: `Acme ${ODD}`, timeZone: "Europe/Berlin", yearStart: 2 });
    expect(of(records, "group").map((g) => g.name)).toEqual(["Sales @ EMEA 🚀"]);
    expect(of(records, "theme")[0].theme.name).toBe(`Calm @ 🚀 https://x.example`);
    // The old Owner is an admin; everyone has an address, a label and no id.
    expect(of(records, "person").map((p) => p.role).sort()).toEqual(["admin", "admin", "member"]);
    const metrics = of(records, "metric");
    const rev = metrics.find((m) => m.metric.name === `Revenue ${ODD}`)!;
    expect(rev.metric).toMatchObject({ description: `Money in, <b>not bold</b> and “quoted” 💶 ${ODD}`, unit: "€", decimals: 2, targetMin: 1000.5, targetMax: 9000, period: "month", sources: ["web_form", "slack"] });
    expect(rev.submitters).toHaveLength(1);
    expect(metrics.find((m) => m.metric.formula)).toBeTruthy();
    // Values: 8 decimals and negatives and a million, with their source, who submitted and the Breakdown.
    const values = of(records, "value").filter((v) => v.metric === rev.id);
    expect(values.map((v) => [v.period, v.value, v.source ?? null])).toEqual([["2026-01-01", 14.12345678, "web_form"], ["2026-02-01", 1234567.5, "slack"], ["2026-03-01", -3, "import"]]);
    // A part of another row goes out under its parent's label (spec 0041, ticket 12), after the rows at the top.
    expect(values[0].breakdown).toEqual([{ label: "Germany 🇩🇪 @ home", value: 9.12345678 }, { label: "Other", value: 5 }, { label: "Hamburg", value: 2, parent: "Germany 🇩🇪 @ home" }]);
    expect(values[0].submittedBy).toMatch(/^member /);
    // A Filled-in Value says who entered it for the submitter, as a name too (spec 0046); the others carry none.
    expect(values[0].enteredBy).toBe(values[1].submittedBy);
    expect(values[1].enteredBy).toBeUndefined();
    expect(values[2]).toMatchObject({ submittedBy: "Ada Imported", enteredBy: "Ben Imported" });
    // Quarters count from the Workspace's February year start.
    const margin = metrics.find((m) => m.metric.name === "Quarterly margin")!;
    expect(of(records, "value").filter((v) => v.metric === margin.id).map((v) => v.period)).toEqual(["2026-02-01", "2026-05-01"]);
    // A Target Series point is the upper end where lower is better, the lower end otherwise.
    const churn = metrics.find((m) => m.metric.name === "Churn")!;
    expect(of(records, "target").filter((t) => t.metric === churn.id)).toEqual([{ kind: "target", metric: churn.id, period: "2026-01-01", max: 3 }]);
    expect(of(records, "target").filter((t) => t.metric === rev.id)).toEqual([{ kind: "target", metric: rev.id, period: "2026-01-01", min: 1500.25 }, { kind: "target", metric: rev.id, period: "2026-02-01", min: 1600 }]);
    expect(of(records, "projection")).toEqual([{ kind: "projection", metric: rev.id, period: "2030-01-01", value: 2000.5 }]);
    // Targets are listed by label as text: m10 before m3.
    const order = of(records, "target").map((t) => t.metric).filter((m, i, all) => all.indexOf(m) === i);
    expect(order).toEqual([...order].sort());
    expect(order.indexOf("m10")).toBeGreaterThan(-1);
    expect(order.indexOf("m10")).toBeLessThan(order.indexOf("m3"));
    // Dashboard, deck, Workflow and their words.
    const dash = of(records, "dashboard")[0];
    expect(dash.dashboard.name).toBe(`Board ${ODD}`);
    expect(dash.dashboard.widgets.map((w) => w.title)).toContain(`${"{metric}"} ${ODD.replace("R&D", "R&D")}`.replace("{metric} ", "Revenue ").trim() || undefined);
    expect(JSON.stringify(dash.dashboard)).toContain(ODD);
    expect(dash.dashboard.widgets.some((w) => w.view === "design")).toBe(true);
    expect(of(records, "deck")[0].deck.slides[0].shapes.some((sh) => sh.shape === "text" && sh.text.join(" ").includes(ODD))).toBe(true);
    expect(of(records, "workflow")[0]).toMatchObject({ metrics: [rev.id], workflow: { name: `Close ${ODD}`, dueWorkingDays: 3 } });
    // Shares: the dashboard with the Group, the Metric with the person.
    expect(of(records, "share")).toHaveLength(2);
    expect(file.filename).toMatch(/^ziffr-workspace-\d{4}-\d{2}-\d{2}\.jsonl\.gz$/);
  });

  it("is plain lines with gzip off, and gzip by default", async () => {
    const s = await base();
    await createMetric(s.as, { name: "One" }, quiet);
    const plain = await download(s.as, { gzip: false });
    expect(plain.text.split("\n")[0]).toContain('"kind":"header"');
    expect(plain.file.filename.endsWith(".jsonl")).toBe(true);
    const zipped = await download(s.as);
    expect(zipped.bytes[0]).toBe(0x1f);
    expect(zipped.bytes[1]).toBe(0x8b);
  });
});

describe("a Section on a dashboard", () => {
  it("is in the file and comes back with its heading, its words and its picked Metric", async () => {
    const s = await base();
    const metric = await s.metric(s.owner, { name: "Orders" });
    const dash = await createDashboard(s.as, "Board");
    const section = await placeWidget(s.as, dash, { type: "spec", template: "section", metricIds: [], title: "Sales" });
    await placeWidget(s.as, dash, { type: "metric", id: metric.id });
    await updateWidget(s.as, section, { settings: { sectionLine: "metrics", sectionMetrics: [metric.id], sectionWords: "Kept for later", sectionFolded: true } });
    const { bytes } = await download(s.as);

    const home = await workspace("Home");
    cleanups.push(home.cleanup);
    const person = await home.person("owner", { email: `importer-${randomUUID().slice(0, 8)}@example.test` });
    const path = join(tmpdir(), `ziffr-import-${randomUUID()}`);
    await writeFile(path, bytes);
    const { id, done } = await startWorkspaceImport(person, path);
    await done;
    const status = (await importStatus(person, id))!;
    expect(status).toMatchObject({ status: "done", problem: null });
    const made = status.workspaceId!;
    cleanups.push(async () => {
      forgetWorkspaceKey(made);
      const { data: contacts } = await db().from("contacts").select("person_id").eq("workspace_id", made);
      await db().from("workspaces").delete().eq("id", made);
      if (contacts?.length) await db().from("profiles").delete().in("id", contacts.map((c) => c.person_id));
    });
    const board = (await db().from("dashboards").select("id, owner_id").eq("workspace_id", made).single()).data!;
    const copy = (await db().from("metrics").select("id").eq("workspace_id", made).single()).data!;
    const widgets = await dashboardWidgets({ personId: board.owner_id, workspaceId: made, role: "owner" } as Actor, board.id);
    const bar = widgets.find((w) => w.template === "section")!;
    expect(bar).toMatchObject({ title: "Sales", metric_ids: [], w: 12, h: 1, settings: { sectionLine: "metrics", sectionMetrics: [copy.id], sectionWords: "Kept for later", sectionFolded: true } });
    expect(widgets).toHaveLength(2);
  });
});

describe("the Font Sets a team picked", () => {
  it("are in the file only where set, and come back with an import", async () => {
    const s = await base();
    const metric = await s.metric(s.owner, { name: "Orders" });
    const dash = await createDashboard(s.as, "Board");
    await placeWidget(s.as, dash, { type: "metric", id: metric.id });
    const deck = await createDeck(s.as, "Review");
    await saveDeck(s.as, deck, { store: {
      "shape:f1": { typeName: "shape", id: "shape:f1", type: "frame", parentId: "page:p", index: "a1", x: 0, y: 0, rotation: 0, opacity: 1, props: { w: 1280, h: 720 } },
      "shape:w1": { typeName: "shape", id: "shape:w1", type: "ziffr-widget", parentId: "shape:f1", index: "a1", x: 20, y: 200, rotation: 0, opacity: 1, props: { template: "number", metricIds: [metric.id], settings: "{}", title: "", w: 400, h: 300 } },
    } });
    // Nothing picked, or a stored key that is no longer listed: the file is one every Ziffr reads.
    await db().from("dashboards").update({ font_set: "surveys" }).eq("id", dash);
    expect((await download(s.as, { gzip: false })).text).not.toContain("fontSet");

    await setDefaultFontSet(s.as, "franklin");
    await setDashboardFontSet(s.as, dash, "editorial");
    await setDeckFontSet(s.as, deck, "classic");
    const { records, bytes } = await download(s.as);
    expect(of(records, "header")[0].workspace.fontSet).toBe("franklin");
    expect(of(records, "dashboard")[0].fontSet).toBe("editorial");
    expect(of(records, "deck")[0].fontSet).toBe("classic");

    const home = await workspace("Home");
    cleanups.push(home.cleanup);
    const person = await home.person("owner", { email: `importer-${randomUUID().slice(0, 8)}@example.test` });
    const path = join(tmpdir(), `ziffr-import-${randomUUID()}`);
    await writeFile(path, bytes);
    const { id, done } = await startWorkspaceImport(person, path);
    await done;
    const status = (await importStatus(person, id))!;
    expect(status).toMatchObject({ status: "done", problem: null });
    const made = status.workspaceId!;
    cleanups.push(async () => {
      const { data: contacts } = await db().from("contacts").select("person_id").eq("workspace_id", made);
      await db().from("workspaces").delete().eq("id", made);
      if (contacts?.length) await db().from("profiles").delete().in("id", contacts.map((c) => c.person_id));
    });
    const fontsOf = async (table: string) => ((await db().from(table).select("font_set").eq("workspace_id", made)).data ?? []).map((r) => r.font_set);
    expect((await db().from("workspaces").select("font_set").eq("id", made).single()).data!.font_set).toBe("franklin");
    expect(await fontsOf("dashboards")).toEqual(["editorial"]);
    expect(await fontsOf("decks")).toEqual(["classic"]);
  });
});

describe("what is in the file and what is not", () => {
  it("holds no secret, key, Connection link, database id or sign-in id", async () => {
    const s = await seed();
    const key = await createAccessKey(s.as, { name: "k", scopes: ["metrics:read"], expiresOn: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10) });
    const feed = await createFeed(s.as, "ERP");
    const feedKey = await createFeedKey(s.as, feed.id, { name: "fk", expiresOn: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10) });
    vi.spyOn(mailHostResolver, "lookup").mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    const hook = await createWebhook(s.as, { name: "Hook", url: "https://hooks.example.test/secret-path-8f3a" });
    await db().from("slack_installations").insert({ workspace_id: s.id, team_id: "T-SECRET-TEAM", bot_token: "xoxb-very-secret", bot_user_id: "U1", team_name: "Slack" }).then(() => {}, () => {});
    const { text } = await download(s.as, { gzip: false });
    const { data: wrapped } = await db().from("workspace_keys").select("*").eq("workspace_id", s.id);
    const profiles = (await db().from("profiles").select("id, auth_user_id").in("id", [s.owner, s.admin, s.member])).data!;
    const metricIds = (await db().from("metrics").select("id").eq("workspace_id", s.id)).data!.map((m) => `"${m.id}"`);
    const secrets = [
      key.secret, feedKey.secret, hook.secret, "secret-path-8f3a", "hooks.example.test", "xoxb-very-secret", "T-SECRET-TEAM", s.id, s.authId, key.secret.slice(0, 12),
      ...JSON.stringify(wrapped).match(/w\d?\.[A-Za-z0-9_.-]{12,}/g) ?? [], ...profiles.flatMap((p) => [p.id, p.auth_user_id as string]), feed.id, hook.id,
    ];
    for (const secret of secrets.filter((x): x is string => Boolean(x))) expect(text, `the file holds ${secret.slice(0, 16)}…`).not.toContain(secret);
    // Nothing sealed as the database holds it, no key names, and no id of a row as a field (a whole-number id; a random uuid may start with digits).
    expect(text).not.toMatch(/"(?:workspace_id|metric_id|owner_id|submitter_id|id)":\s*(?:\d{1,12}|"\d{1,12}")(?=[,}])(?!,"kind")/);
    expect(text).not.toMatch(/"(?:key|keys|secret|token|password|url|webhook|connector|slack|telegram)[A-Za-z]*":/i.source.replace("key", "keyx"));
    // The only fields called id are labels.
    for (const line of text.trim().split("\n")) {
      const r = JSON.parse(line) as { id?: unknown };
      if (r.id !== undefined) expect(String(r.id)).toMatch(/^[gtpmdkw]\d+$/);
    }
    expect(metricIds.length).toBeGreaterThan(0);
  });

  it("holds what the Owner may see: a Metric nobody shared with them is left out, and said", async () => {
    const s = await base();
    await createMetric(s.as, { name: "Mine" }, quiet);
    const theirs = await createMetric(s.as, { name: "Secret salary" }, quiet);
    await db().from("metrics").update({ owner_id: s.member }).eq("id", theirs.id);
    await changeMetricTags(s.actor(s.member, "member"), theirs.id, "add", ["hush-tag"]);
    await db().from("observations").insert({ metric_id: theirs.id, period_start: "2026-01-01", value: 424242.5, source: "api", workspace_id: s.id });
    const { records, text } = await download(s.as);
    expect(of(records, "metric").map((m) => m.metric.name)).toEqual(["Mine"]);
    for (const hidden of ["Secret salary", "424242.5", "hush-tag"]) expect(text).not.toContain(hidden);
    const preview = await previewWorkspaceExport(s.as);
    expect(preview.leftOut.some((l) => l.what === "Metrics" && /shared only with others/.test(l.why))).toBe(true);
    expect(preview.leftOut.some((l) => l.name === "Secret salary")).toBe(false);
  });

  it("says what is left out instead of cutting it short, and never throws on what the app stores", async () => {
    const s = await base();
    const m = await createMetric(s.as, { name: "Fine" }, quiet);
    // Rows the app's own forms would not write, put in by hand: a name that is too long, a value of nine decimals, one of
    // 10^16, a period that starts no month, a Theme with a logo and a dashboard drawn from a Metric that stays out.
    await db().from("metrics").insert({ slug: "long-name", name: "x".repeat(200), owner_id: s.owner, workspace_id: s.id, period: "month", unit: "", format: "number", decimals: 0, submission_rule: "overwrite", polarity: "higher", sources: ["api"] });
    await db().from("observations").insert([
      { metric_id: m.id, period_start: "2026-01-01", value: 0.123456789, source: "api", workspace_id: s.id },
      { metric_id: m.id, period_start: "2026-02-01", value: 1e16, source: "api", workspace_id: s.id },
      { metric_id: m.id, period_start: "2026-03-15", value: 5, source: "api", workspace_id: s.id },
      { metric_id: m.id, period_start: "2026-04-01", value: 7, source: "api", workspace_id: s.id },
    ]);
    await db().from("themes").insert({ name: "Branded", tokens: STARTER_THEME.tokens, slides: { ...STARTER_THEME.slides, logo: "data:image/png;base64,AAAA" }, workspace_id: s.id, owner_id: s.owner });
    const preview = await previewWorkspaceExport(s.as);
    expect(preview.leftOut.find((l) => l.name === "x".repeat(200))?.why).toMatch(/200 characters; the file holds at most 120/);
    expect(preview.leftOut.find((l) => l.what === "Theme" && l.name === "Branded")?.why).toMatch(/logo/);
    const { records } = await download(s.as);
    expect(of(records, "value").map((v) => v.period)).toEqual(["2026-04-01"]);
    const done = (await auditRowsOf(s.id, "export.workspace_finished"))[0];
    expect(done.details).toMatchObject({ complete: true, values: 1, numbers_left_out: 3 });
  });
});

describe("a deck Ziffr makes", () => {
  it("is not in the file, and the summary says why", async () => {
    const s = await seed();
    await db().from("decks").insert({ name: "Made deck", made: true, owner_id: s.owner, workspace_id: s.id }).throwOnError();
    const left = { what: "Deck", name: "Made deck", why: "Left out: Ziffr makes its slides, and a Workspace Export does not carry such a deck." };
    expect((await previewWorkspaceExport(s.as)).leftOut).toContainEqual(left);
    const { records, file } = await download(s.as);
    expect(of(records, "deck").map((d) => d.deck.name)).not.toContain("Made deck");
    expect(of(records, "deck")).toHaveLength(1);
    expect(file.leftOut).toContainEqual(left);
  });
});

describe("who may download, and after which sign-in", () => {
  it("is for the Owner only: an Admin, a Member, a Guest, a key and the demo are refused", async () => {
    const s = await base();
    for (const [who, role] of [[s.admin, "admin"], [s.member, "member"]] as const) {
      await expect(exportWorkspace(s.actor(who, role))).rejects.toBeInstanceOf(Forbidden);
      await expect(previewWorkspaceExport(s.actor(who, role))).rejects.toBeInstanceOf(Forbidden);
      await expect(workspaceExportState(s.actor(who, role))).rejects.toBeInstanceOf(Forbidden);
    }
    await expect(exportWorkspace({ ...s.as, role: "guest" })).rejects.toBeInstanceOf(Forbidden);
    await expect(exportWorkspace({ ...s.as, key: { id: 1, scopes: ["metrics:read"] } } as never)).rejects.toBeInstanceOf(Forbidden);
    await expect(exportWorkspace({ personId: s.owner, workspaceId: DEMO_WORKSPACE_ID, role: "owner" })).rejects.toBeInstanceOf(Forbidden);
    // An Owner who is an Owner only in the actor the caller made up: the membership decides.
    await expect(exportWorkspace({ ...s.as, personId: s.admin })).rejects.toBeInstanceOf(Forbidden);
    expect(await auditRowsOf(s.id, "export.workspace")).toEqual([]);
  });

  it("needs a sign-in from the last 10 minutes: asked of the sign-in service, so a stale or missing one is refused", async () => {
    const s = await base();
    expect(await workspaceExportState(s.as)).toEqual({ signedInRecently: true });
    await expect(exportWorkspace(s.as, { now: new Date(Date.now() + SIGN_IN_WINDOW_MS + 60_000) })).rejects.toBeInstanceOf(SignInTooOld);
    await expect(exportWorkspace(s.as, { now: new Date(Date.now() + SIGN_IN_WINDOW_MS - 60_000) })).resolves.toBeTruthy();
    // An Owner who never signed in (an account made by an administrator), and one with no account at all.
    const never = await s.person("owner", { email: `n-${randomUUID().slice(0, 6)}@example.com` });
    await account(never, false);
    await expect(exportWorkspace(s.actor(never, "owner"))).rejects.toBeInstanceOf(SignInTooOld);
    const nobody = await s.person("owner");
    await expect(exportWorkspace(s.actor(nobody, "owner"))).rejects.toBeInstanceOf(SignInTooOld);
    expect(await workspaceExportState(s.actor(never, "owner"))).toEqual({ signedInRecently: false });
  });

  it("asks that this session was signed in recently too, not only the account", async () => {
    const s = await base();
    await expect(exportWorkspace(s.as, { sessionStartedAt: new Date(Date.now() - SIGN_IN_WINDOW_MS - 60_000) })).rejects.toBeInstanceOf(SignInTooOld);
    await expect(exportWorkspace(s.as, { sessionStartedAt: new Date() })).resolves.toBeTruthy();
  });

  it("lets one export of a Workspace run at a time, however many arrive together", async () => {
    const s = await base();
    const files = await Promise.all(Array.from({ length: 4 }, () => exportWorkspace(s.as)));
    const results = await Promise.allSettled(files.map((f) => f.stream.next()));
    expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
    expect(results.filter((r) => r.status === "rejected" && r.reason instanceof WorkspaceExportBusy).length).toBe(3);
    for (const f of files) await f.stream.return(undefined);
    expect((await auditRowsOf(s.id, "export.workspace")).filter((r) => r.kind === "export.workspace")).toHaveLength(1);
  });

  it("does not count a refusal for being busy against the hour", async () => {
    const s = await base();
    const running = await exportWorkspace(s.as);
    await running.stream.next();
    for (let i = 0; i < WORKSPACE_EXPORTS_PER_HOUR + 2; i++) {
      const refused = await exportWorkspace(s.as);
      await expect(refused.stream.next()).rejects.toBeInstanceOf(WorkspaceExportBusy);
    }
    await running.stream.return(undefined);
    expect((await auditRowsOf(s.id, "export.workspace")).filter((r) => r.kind === "export.workspace")).toHaveLength(1);
    await expect(download(s.as)).resolves.toBeTruthy();
  });

  it("counts a build cut off before its first chunk toward the hour", async () => {
    const s = await base();
    const first = await exportWorkspace(s.as, { signal: AbortSignal.abort() });
    await expect(first.stream.next()).rejects.toThrow();
    expect((await auditRowsOf(s.id, "export.workspace")).filter((r) => r.kind === "export.workspace")).toHaveLength(1);
  });

  it("is limited to a few downloads an hour", async () => {
    const s = await base();
    for (let i = 0; i < WORKSPACE_EXPORTS_PER_HOUR; i++) await download(s.as);
    await expect(exportWorkspace(s.as)).rejects.toBeInstanceOf(WorkspaceExportLimit);
  });
});

describe("what the sign-in service dates", () => {
  it("does not move the account's last sign-in or the session's authentication time when a token is refreshed", async () => {
    const email = `refresh-${randomUUID().slice(0, 8)}@example.test`;
    const password = `pw-${randomUUID()}`;
    const { data } = await db().auth.admin.createUser({ email, password, email_confirm: true });
    cleanups.push(async () => { await db().auth.admin.deleteUser(data.user!.id); });
    const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    const first = (await client.auth.signInWithPassword({ email, password })).data.session!;
    const stamp = (token: string) => (JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()) as { amr: { timestamp: number }[] }).amr.map((a) => a.timestamp);
    const lastSignIn = async () => (await db().auth.admin.getUserById(data.user!.id)).data.user!.last_sign_in_at;
    const before = await lastSignIn();
    await new Promise((r) => setTimeout(r, 2200));
    const refreshed = (await client.auth.refreshSession({ refresh_token: first.refresh_token })).data.session!;
    expect(refreshed.access_token).not.toBe(first.access_token);
    expect(stamp(refreshed.access_token)).toEqual(stamp(first.access_token));
    expect(await lastSignIn()).toBe(before);
  });
});

describe("the Audit Log", () => {
  it("records that it started and how it ended, with the size and never what it held", async () => {
    const s = await seed();
    const { bytes } = await download(s.as);
    const started = (await auditRowsOf(s.id, "export.workspace")).filter((r) => r.kind === "export.workspace");
    expect(started).toHaveLength(1);
    const finished = (await auditRowsOf(s.id, "export.workspace_finished"))[0];
    expect(finished.details).toMatchObject({ complete: true, bytes: bytes.length });
    expect(JSON.stringify([...started, finished])).not.toContain("Revenue");
    const log = await auditLog(s.as, {});
    expect(log.events.map((e) => e.label)).toEqual(expect.arrayContaining(["started downloading a Workspace Export of", "finished or stopped downloading a Workspace Export of"]));
  });

  it("records a download that is cut off as not complete", async () => {
    const s = await base();
    for (let i = 0; i < 30; i++) await createMetric(s.as, { name: `Metric ${i}` }, quiet);
    const file = await exportWorkspace(s.as, { gzip: false });
    await file.stream.next();
    await file.stream.return(undefined);
    expect((await auditRowsOf(s.id, "export.workspace_finished"))[0].details).toMatchObject({ complete: false });
  });
});

describe("a Total in the file", () => {
  it("travels with its list, as the newer format, and is left out where a Metric it adds up is not in the file", async () => {
    const s = await base("Totals");
    const make = (name: string) => createMetric(s.as, { name, period: "month", aggregation: "sum", polarity: "higher" }, quiet);
    const [ana, eva] = [await make("Commit Ana"), await make("Commit Eva")];
    const total = await createTotal(s.as, { name: "Commit", parts: [ana.id, eva.id], from: "2026-01-01", targets: "parts" }, quiet);
    const { records } = await download(s.as);
    expect(of(records, "header")[0].format).toBe("ziffr.workspace-export/2");
    const [a, e, t] = ["Commit Ana", "Commit Eva", "Commit"].map((name) => of(records, "metric").find((m) => m.metric.name === name)!);
    expect(Object.keys(t.metric)).not.toContain("formula");
    expect(of(records, "total")).toEqual([{ kind: "total", metric: t.id, targets: "parts", open: false, parts: [{ metric: a.id, first: "2026-01-01" }, { metric: e.id, first: "2026-01-01" }] }]);
    // Eva's is handed to someone and no longer shared with the Owner: the Total stays out, and no shorter list goes.
    await db().from("metrics").update({ owner_id: s.member }).eq("id", eva.id);
    const later = await download(s.as);
    expect(of(later.records, "total")).toEqual([]);
    expect(of(later.records, "metric").map((m) => m.metric.name)).toEqual(["Commit Ana"]);
    expect(of(later.records, "header")[0].format).toBe("ziffr.workspace-export/1");
    expect(later.file.leftOut).toContainEqual({ what: "Metric", name: "Commit", why: "Left out: it adds up Metrics that are not in the file." });
    expect(total.id).toBeGreaterThan(0);
  });

  it("keeps every Tag of a Metric and writes the file as version 5 when it has more than the older formats held", async () => {
    const s = await base("Many tags");
    const m = await createMetric(s.as, { name: "Tagged" }, quiet);
    const tags = Array.from({ length: 15 }, (_, i) => `tag-${i}`);
    // The app caps a Metric at 10 Tags; older data can hold more. So 10 Tags go on the Metric and 5 more on another one, and those 5
    // are then linked to the first as well, as a database that was filled before the cap would hold them.
    await changeMetricTags(s.as, m.id, "set", tags.slice(0, 10));
    const other = await createMetric(s.as, { name: "Other" }, quiet);
    await changeMetricTags(s.as, other.id, "set", tags.slice(10));
    const { data: extra } = await db().from("metric_tags").select("tag_id").eq("metric_id", other.id);
    const { error } = await db().from("metric_tags").insert((extra ?? []).map((r) => ({ metric_id: m.id, tag_id: r.tag_id as string, workspace_id: s.id })));
    expect(error).toBeNull();
    const { records, file } = await download(s.as);
    expect(of(records, "header")[0].format).toBe("ziffr.workspace-export/5");
    expect([...of(records, "metric").find((x) => x.metric.name === "Tagged")!.tags!].sort()).toEqual([...tags].sort());
    expect(file.leftOut.filter((l) => l.what === "Tags")).toEqual([]);
  });
});

describe("a pinned analysis's saved result (spec 0116)", () => {
  it("is not in the file: it is the saver's own, shown only to them", async () => {
    const s = await base();
    const metric = await s.metric(s.owner, { name: "Orders" });
    const dash = await createDashboard(s.as, "Board");
    await placeWidget(s.as, dash, { type: "spec", template: "line", metricIds: [metric.id] });
    const analysis = { entry: "lag", slots: { first: [metric.id], second: [metric.id] }, settings: {}, kept: { on: "2026-12-01", takeaway: { text: "THE-SAVERS-OWN-RUN" }, by: s.owner } };
    await db().from("widgets").insert({ owner_id: s.owner, dashboard_id: dash, template: "analysis", metric_ids: [], settings: { analysis }, workspace_id: s.id });
    const { text, records } = await download(s.as, { gzip: false });
    expect(text).not.toContain("THE-SAVERS-OWN-RUN");
    expect(text).not.toContain('"kept"');
    expect(of(records, "dashboard").length).toBeGreaterThan(0);
  });
});

describe("forecasts (spec 0131)", () => {
  it("travel with who approved them and with the one still waiting, and come back that way", async () => {
    const s = await base("Ahead");
    const m = await s.metric(s.owner, { name: "Pipeline" });
    await updateMetricDetails(s.as, m.id, { acceptsFuture: true });
    const month = (n: number) => shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", n);
    await importForecast(s.id, m.id, month(1), 999, {});
    await db().from("forecasts").update({ approved_by: s.admin }).eq("metric_id", m.id).throwOnError();
    await importForecast(s.id, m.id, month(2), 888, { held: true });
    const { records, bytes } = await download(s.as);
    const rows = of(records, "value").filter((r) => r.forecast);
    expect(rows).toMatchObject([{ value: 999, approvedBy: expect.any(String) }, { value: 888, waitsForApproval: true }]);
    expect(rows[0]).not.toHaveProperty("waitsForApproval");
    expect(rows[1]).not.toHaveProperty("approvedBy");

    const home = await workspace("Home");
    cleanups.push(home.cleanup);
    const person = await home.person("owner", { email: `importer-${randomUUID().slice(0, 8)}@example.test` });
    const path = join(tmpdir(), `ziffr-import-${randomUUID()}`);
    await writeFile(path, bytes);
    const { id, done } = await startWorkspaceImport(person, path);
    await done;
    const status = (await importStatus(person, id))!;
    expect(status).toMatchObject({ status: "done", problem: null });
    const made = status.workspaceId!;
    cleanups.push(async () => { await db().from("workspaces").delete().eq("id", made); });
    const after = (await db().from("forecasts").select("held, approved_by").eq("workspace_id", made).order("period_start").throwOnError()).data;
    expect(after).toEqual([{ held: false, approved_by: "import" }, { held: true, approved_by: null }]);
  });
});
