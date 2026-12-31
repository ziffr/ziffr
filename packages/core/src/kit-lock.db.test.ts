// The lock of a priced Starter Kit (GLOSSARY: Kit Trial, Locked Kit) against the database: after the trial nothing the
// kit made can be changed by any route, its Dashboards are closed, and reading, removing and other content stay.
import { createDashboard, placeWidget } from "./dashboards";
import { getCanvasData } from "./access";
import { importProvisional, recordProvisional, shownProvisional } from "./provisional";
import { previewUpdateRequest } from "./update-requests";
import { journeyMessage } from "./webhook-journey";
import { createDerivedMetric } from "./derived-metrics";
import { metricQuickLook } from "./quick-look";
import { deleteDashboard } from "./dashboard-deletion";
import { previewContentDelete } from "./content-delete";
import { deleteChosenMetrics, planMetricDelete } from "./metric-delete";
import { exportMetricRecord } from "./metric-record";
import { createDeck, saveDeck } from "./decks";
import { setAllowedRange } from "./allowed-range-set";
import { recheckHeldPeriods } from "./range-hold";
import { openSnapshot, takeSnapshot } from "./snapshots";
import { metricHistory } from "./dashboards";
import { condensedFor } from "./condensed-values";
import { buildMetricRecord } from "./metric-record";
import { downloadMyData } from "./personal-data";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportWorkspace } from "./workspace-export";
import { claimUpload, importedWorkspaceId, previewWorkspaceImport, startWorkspaceImport } from "./workspace-import";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { kitStandings, KIT_LOCKED, openKit } from "./kit-lock";
import { removeMember } from "./handover";
import { updatePackFile } from "./pack-updates";
import { deleteWorkflow, duplicateWorkflow, setMetricWorkflow } from "./workflows";
import { metricDraftFrom } from "./metrics";
import { trimObject } from "./take-off";
import { updateMetricDetails, createMetric, deleteMetric } from "./metrics";
import { installPackFile } from "./packs";
import { shownTerms } from "./kit-lock";
import { setUpFromPack } from "./pack-setup";
import { recordOwnValue } from "./record-own-value";
import { actorForKey, createAccessKey } from "./access-keys";
import type { KeyActor } from "./actor";
import { submitValueTable } from "./api-value-table";
import { listContent } from "./content-list";
import { visibleDashboards, visibleDecks } from "./access";
import { exportMetricValues } from "./metric-values-export";
import { createViewLink, openViewLink } from "./view-links";
import { getLatestObservations, getObservations, getSeriesValues } from "./workspace-data";
import { repoFile } from "./test/repo-file";
import { organisationIdOf, workspace } from "./test/db-fixtures";
import { submitObservation, submitObservations } from "./api-submissions";
import { addFeedToMetric, createFeed, createFeedKey, submitFeedObservations } from "./feeds";
import { actorForSecret } from "./access-keys";
import type { FeedActor } from "./actor";
import { recordPastedValues } from "./paste-values";
import { approveValue, saveWorkflow } from "./workflows";
import { approvalTakers, handOverApproval, handOverOffer } from "./approval-hand-over";
import { getState, moveApproval, onValue } from "./workflow-engine";
import { openActionsAboutMetrics } from "./metric-actions";
import { readOfferedMetrics } from "./offered-metrics";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

/** A sign-in account, which a personal data download asks for. */
async function signIn(personId: string) {
  const [email, password] = [`kit-${randomUUID().slice(0, 8)}@example.test`, randomUUID()];
  const { data, error } = await db().auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  cleanups.push(async () => { await db().auth.admin.deleteUser(data.user!.id); });
  await db().from("profiles").update({ auth_user_id: data.user!.id, email }).eq("id", personId).throwOnError();
  const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email, password });
}

const priced = (more: Record<string, unknown> = {}) => JSON.stringify({
  ...JSON.parse(readFileSync(repoFile("packs/online-shop.pack.json"), "utf8")),
  format: "ziffr.pack/10", ziffr: ">=0.61", price: { amount: 4900, currency: "EUR", per: "month" }, price_description: "Per team.",
  partner_links: [{ title: "Course", description: "First steps.", url: "https://learn.acme.io/trial", opens: "trial" }, { title: "Community", description: "Members.", url: "https://acme.io/members" }],
  ...more,
});

/** A person who confirms what the file shows. */
const yes = async (actor: Parameters<typeof installPackFile>[0], text: string) => ({ unsigned: true, assistantTexts: true, terms: (await shownTerms(actor.workspaceId, JSON.parse(text)))?.mark });

/** `board` also sets up the kit's own Dashboard, with all five of its Metrics. */
async function installed(board = false) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const actor = w.actor(sara);
  // Trials are kept per Organisation, which test Workspaces share: none may carry over from one test to the next.
  const forget = async () => { await db().from("kit_trials").delete().eq("pack_id", JSON.parse(priced()).id).throwOnError(); };
  await forget(); cleanups.push(forget);
  const install = await installPackFile(actor, priced(), await yes(actor, priced()));
  const made = await setUpFromPack(actor, install, board
    ? { metrics: ["orders", "aov", "conversion", "return-rate", "sessions", "happy-shoppers"], dashboard: { key: "shop-weekly", name: "Our week" }, submitters: [sara] }
    : { metrics: ["orders"], dashboard: undefined, submitters: [sara] });
  const own = await createMetric(actor, { name: "Our own number", period: "month", submitters: [sara] });
  return { w, actor, sara, kit: made.metrics[0]!.id, kitAll: made.metrics.map((m) => m.id), own: own.id };
}
const lock = (ws: string) => db().from("kit_terms").update({ trial_last_day: "2000-01-01", open_until: "2000-01-01" }).eq("workspace_id", ws).throwOnError();
const obs = (ws: string, metric: number, person: string, period: string) => db().from("observations").insert({ workspace_id: ws, metric_id: metric, period_start: period, value: 1, submitter_id: person, source: "api" });

describe("a priced Starter Kit", () => {
  it("locked, is asked for no number today, takes no Provisional value and tells none to a Webhook", async () => {
    const { w, actor, sara, kit } = await installed(true);
    const period = `${new Date().toISOString().slice(0, 7)}-01`;
    await importProvisional(w.id, kit, period, 987654, { asOf: new Date().toISOString().slice(0, 10) });
    const send = { id: 1, workspace_id: w.id, type: "value.recorded", metric_id: kit, period_start: period, provisional: true, thread_message_id: null, workflow_id: null, person_id: null, waiting: false };
    const env = { eventId: "evt_1", createdAt: new Date().toISOString(), workspaceId: w.id, source: { type: "app" } };
    const told = async () => JSON.stringify(await journeyMessage(send as never, env as never));
    // Shared with everyone, so a Workspace Webhook hears the number itself.
    const everyone = (await db().from("groups").select("id").eq("workspace_id", w.id).eq("everyone", true).single().throwOnError()).data!;
    await db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: kit, group_id: everyone.id, role: "viewer" }).throwOnError();
    expect(await told()).toContain("987");
    await lock(w.id);
    expect((await previewUpdateRequest(actor, { metricId: kit })).cannot).toEqual([expect.objectContaining({ detail: "Locked by its Starter Kit." })]);
    await expect(recordProvisional({ ws: w.id, metricId: kit, period, value: 5, submitterId: sara, source: "web_form", requestId: 1, said: "5" })).rejects.toThrow(KIT_LOCKED);
    expect(await told()).not.toContain("987");
  });

  it("has a trial: its links of the trial only, and values are recorded", async () => {
    const { w, actor, kit } = await installed();
    const [k] = await kitStandings(actor);
    expect(k).toMatchObject({ state: "trial", daysLeft: 30, price: "€49.00 per month" });
    expect(k!.links.map((l) => l.title)).toEqual(["Course"]);
    expect(JSON.stringify(k)).not.toContain("acme.io/members");
    expect((await obs(w.id, kit, actor.personId, "2026-01-01")).error).toBeNull();
  });

  it("locks what it made after the trial, on every write, and leaves the rest", async () => {
    const { w, actor, sara, kit, own } = await installed();
    await obs(w.id, kit, sara, "2026-01-01").throwOnError();
    await lock(w.id);
    expect((await kitStandings(actor))[0]).toMatchObject({ state: "locked", daysLeft: null, links: [] });
    for (const r of [
      await obs(w.id, kit, sara, "2026-02-01"),
      await db().from("observations").update({ value: 2 }).eq("metric_id", kit),
      await db().from("observations").delete().eq("metric_id", kit),
      await db().from("metrics").update({ unit: "x" }).eq("id", kit),
      await db().from("series_values").insert({ workspace_id: w.id, metric_id: kit, kind: "target", period_start: "2026-01-01", value: 1 }),
    ]) expect(r.error?.code).toBe("ZF423");
    await expect(recordOwnValue(actor, kit, { value: "5" } as never)).rejects.toThrow(KIT_LOCKED);
    await expect(updateMetricDetails(actor, kit, { name: "Renamed" })).rejects.toThrow(KIT_LOCKED);
    expect((await db().from("observations").select("id").eq("metric_id", kit)).data).toHaveLength(1);
    expect((await obs(w.id, own, sara, "2026-02-01")).error).toBeNull();
    // Removal stays possible.
    await deleteMetric(actor, kit, "Orders");
  });

  it("lets the kit's Metrics be deleted from its own locked Dashboard, with its View Link", async () => {
    const { w, actor, kitAll } = await installed(true);
    const board = (await db().from("dashboards").select("id").eq("workspace_id", w.id).eq("owner_id", actor.personId).single().throwOnError()).data!.id as number;
    await createViewLink(actor, "dashboard", board, { label: "Board", expires: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10), frozen: false });
    await lock(w.id);
    const all = { dashboards: true, decks: true, viewLinks: true };
    await exportMetricRecord(actor, kitAll);
    const plan = await planMetricDelete(actor, kitAll, all);
    const done = await deleteChosenMetrics(actor, kitAll, all, plan.confirm, plan.seen);
    expect(done.stopped).toBeNull();
    expect(done.deleted).toHaveLength(kitAll.length);
    // The Dashboard itself goes too, as the closed page offers it to its owner.
    await deleteDashboard(actor, board, "Our week");
    expect((await db().from("dashboards").select("id").eq("id", board).throwOnError()).data).toEqual([]);
  });

  it("deletes a Workflow a locked Metric follows, releasing the other Metrics' running totals only", async () => {
    const { w, actor, sara, kit, own } = await installed();
    const flow = await saveWorkflow(actor, null, "Check", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [await w.person("member")], values: "every" }, { type: "publish", lock: false }] });
    for (const m of [kit, own]) {
      await db().from("metrics").update({ workflow_id: flow }).eq("id", m).throwOnError();
      await db().from("period_states").insert({ workspace_id: w.id, metric_id: m, period_start: "2025-12-29", state: "submitted", so_far: true }).throwOnError();
    }
    await obs(w.id, kit, sara, "2025-12-29").throwOnError();
    await lock(w.id);
    await deleteWorkflow(actor, flow);
    const states = (await db().from("period_states").select("metric_id, state").in("metric_id", [kit, own]).throwOnError()).data!;
    expect(Object.fromEntries(states.map((s) => [s.metric_id, s.state]))).toEqual({ [kit]: "submitted", [own]: "published" });
  });

  it("shows no Provisional value of a locked kit: not on a canvas, in Quick Look or through a View Link", async () => {
    const { w, actor, sara, kit } = await installed();
    const board = await createDashboard(actor, "Mine");
    await placeWidget(actor, board, { type: "metric", id: kit });
    await importProvisional(w.id, kit, `${new Date().toISOString().slice(0, 7)}-01`, 987654, { asOf: new Date().toISOString().slice(0, 10) });
    const token = await createViewLink(actor, "dashboard", board, { label: "Board", expires: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10), frozen: false });
    const slug = (await db().from("metrics").select("slug").eq("id", kit).single().throwOnError()).data!.slug as string;
    const shown = async () => ({
      canvas: (await getCanvasData(w.id, sara, { seriesOf: [kit] })).provisional?.[kit]?.value,
      quick: (await metricQuickLook(actor, slug).catch(() => null))?.provisional?.value,
      link: JSON.stringify(await openViewLink(token)).includes("987654"),
    });
    expect(await shown()).toEqual({ canvas: 987654, quick: 987654, link: true });
    await lock(w.id);
    expect(await shown()).toEqual({ canvas: undefined, quick: undefined, link: false });
  });

  it("works out no Provisional value from a locked input", async () => {
    const { w, actor, kit } = await installed();
    const { slug } = (await db().from("metrics").select("slug").eq("id", kit).single().throwOnError()).data!;
    const made = await createDerivedMetric(actor, { name: "Twice", formula: `{${slug}} * 2` });
    await importProvisional(w.id, kit, `${new Date().toISOString().slice(0, 7)}-01`, 21, { asOf: new Date().toISOString().slice(0, 10) });
    expect((await shownProvisional(w.id, [made.id]))[made.id]?.value).toBe(42);
    await lock(w.id);
    expect(await shownProvisional(w.id, [made.id])).toEqual({});
  });

  it("keeps the trial when a code ends before it", async () => {
    const { w } = await installed();
    const terms = async () => (await db().from("kit_terms").select("pack_id, trial_last_day, open_until, unlocked").eq("workspace_id", w.id).single().throwOnError()).data!;
    const before = await terms();
    await openKit([w.id], before.pack_id as string, "2000-01-01");
    expect(await terms()).toMatchObject({ open_until: before.trial_last_day, unlocked: true });
    await openKit([w.id], before.pack_id as string, "2999-12-31");
    expect((await terms()).open_until).toBe("2999-12-31");
  });

  it("lets a locked Deck be deleted from Content", async () => {
    const { w, actor } = await installed();
    const deck = await createDeck(actor, "Kit deck");
    await db().rpc("kit_object_add", { p_kind: "deck", p_id: deck, p_workspace: w.id, p_pack: JSON.parse(priced()).id }).throwOnError();
    await lock(w.id);
    const items = [{ kind: "deck" as const, id: deck }];
    const plan = await previewContentDelete(actor, items, { viewLinks: true });
    expect(plan.items[0]).toMatchObject({ deletable: true });
  });

  it("opens again with a code's day, and shows the links after unlock", async () => {
    const { w, actor, kit } = await installed();
    await lock(w.id);
    await openKit([w.id], (await db().from("kit_terms").select("pack_id").eq("workspace_id", w.id).single()).data!.pack_id as string, "infinity");
    expect((await kitStandings(actor))[0]).toMatchObject({ state: "unlocked", daysLeft: null });
    expect((await kitStandings(actor))[0]!.links).toHaveLength(2);
    expect((await obs(w.id, kit, actor.personId, "2026-03-01")).error).toBeNull();
  });

  it("never blocks the removal of a member who owns a locked Dashboard and Workflow", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const [sara, bob] = [await w.person("owner"), await w.person("admin")];
    const install = await installPackFile(w.actor(bob), priced(), await yes(w.actor(bob), priced()));
    const made = await setUpFromPack(w.actor(bob), install, { metrics: ["orders", "aov", "conversion", "return-rate", "sessions", "happy-shoppers"], dashboard: { key: "shop-weekly", name: "Our week" }, workflow: { key: "monday-numbers", approvers: [] }, submitters: [bob] });
    // A step that names bob, so that his removal has to rewrite the Workflow.
    const flow = (await db().from("workflows").select("id, config").eq("workspace_id", w.id).single().throwOnError()).data!;
    const config = flow.config as { steps: unknown[] };
    await db().from("workflows").update({ config: { ...config, steps: [...config.steps, { type: "checklist", assignee: bob, text: "Look" }] } }).eq("id", flow.id).throwOnError();
    // Automatic Snapshots are on: the hand-over switches them off, locked or not.
    await db().from("dashboards").update({ snapshot_every: "week" }).eq("workspace_id", w.id).eq("owner_id", bob).throwOnError();
    await lock(w.id);
    const board = (await db().from("dashboards").select("id").eq("workspace_id", w.id).eq("owner_id", bob).single().throwOnError()).data!.id as number;
    // Taking an unseen Metric off a locked Dashboard is a removal too.
    await trimObject(w.id, { type: "dashboard", id: board }, new Set([made.metrics[0]!.id]), sara, () => new Error("The trim failed."));
    await removeMember(w.actor(sara), bob, sara);
    expect((await db().from("dashboards").select("snapshot_every, owner_id").eq("id", board).single().throwOnError()).data).toEqual({ snapshot_every: null, owner_id: sara });
    expect((await db().from("widgets").select("id").eq("workspace_id", w.id).eq("owner_id", bob).throwOnError()).data).toEqual([]);
    const flows = (await db().from("workflows").select("config, owner_id").eq("workspace_id", w.id).throwOnError()).data!;
    expect(flows.every((f) => f.owner_id !== bob && !JSON.stringify(f.config).includes(bob))).toBe(true);
    expect((await db().from("workflows").update({ name: "Mine now" }).eq("workspace_id", w.id)).error?.code).toBe("ZF423");
  });

  it("starts the trial when an update gives a free kit a price", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const actor = w.actor(await w.person("owner"));
    const install = await installPackFile(actor, priced({ price: undefined, price_description: undefined, partner_links: undefined }), await yes(actor, priced({ price: undefined, price_description: undefined, partner_links: undefined })));
    expect(await kitStandings(actor)).toEqual([]);
    await expect(updatePackFile(actor, install, priced({ version: "9.0.0" }), { unsigned: true, assistantTexts: true })).rejects.toThrow("has a price");
    await updatePackFile(actor, install, priced({ version: "9.0.0" }), await yes(actor, priced({ version: "9.0.0" })));
    expect((await kitStandings(actor))[0]).toMatchObject({ state: "trial", daysLeft: 30 });
  });

  it("counts copies made in the trial as the kit's, refuses copies after it, and leaves no way past after a removal", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const actor = w.actor(await w.person("owner"));
    const install = await installPackFile(actor, priced(), await yes(actor, priced()));
    const made = await setUpFromPack(actor, install, { metrics: ["orders", "aov", "conversion", "return-rate", "sessions", "happy-shoppers"], dashboard: { key: "shop-weekly", name: "Our week" }, workflow: { key: "monday-numbers", approvers: [] }, submitters: [actor.personId] });
    const flow = (await db().from("workflows").select("id").eq("workspace_id", w.id).single().throwOnError()).data!.id as number;
    const metric = made.metrics[0]!.id;
    await setMetricWorkflow(actor, metric, flow);
    const copy = await duplicateWorkflow(actor, flow);
    await lock(w.id);
    await expect(duplicateWorkflow(actor, flow)).rejects.toThrow(KIT_LOCKED);
    await expect(metricDraftFrom(actor, metric)).rejects.toThrow(KIT_LOCKED);
    expect((await db().from("workflows").update({ name: "Mine" }).eq("id", copy)).error?.code).toBe("ZF423");
    // An emptied reference passes only when what it named is gone.
    expect((await db().from("metrics").update({ workflow_id: null }).eq("id", metric)).error?.code).toBe("ZF423");
    await expect(setMetricWorkflow(actor, metric, null)).rejects.toThrow(KIT_LOCKED);
    const board = (await db().from("dashboards").select("id").eq("workspace_id", w.id).eq("name", "Our week").single().throwOnError()).data!.id as number;
    await trimObject(w.id, { type: "dashboard", id: board }, new Set([metric]), actor.personId, () => new Error("The trim failed."));
    expect((await db().from("widgets").update({ title: "Mine" }).eq("dashboard_id", board).select("id")).error?.code).toBe("ZF423");
    expect((await db().from("observations").insert({ workspace_id: w.id, metric_id: metric, period_start: "2026-01-05", value: 1 })).error?.code).toBe("ZF423");
  });
});

describe("a Locked Kit's values", () => {
  it("go into no approval task: a held period waits until the kit opens again", async () => {
    const { w, actor, kit } = await installed();
    await setAllowedRange(actor, kit, { min: 1, max: 5 });
    // Held with nobody to ask: the only person sent it.
    await recordOwnValue(actor, kit, { value: "4711" } as never);
    await lock(w.id);
    const eva = await w.person("owner");
    await db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: kit, user_id: eva, role: "editor" }).throwOnError();
    expect(await recheckHeldPeriods(w.id, kit)).toBe(0);
    expect((await db().from("actions").select("id").eq("metric_id", kit)).data).toEqual([]);
    await openKit([w.id], (await db().from("kit_terms").select("pack_id").eq("workspace_id", w.id).single()).data!.pack_id as string, "infinity");
    expect(await recheckHeldPeriods(w.id, kit)).toBe(1);
  });

  it("are shown by no read, refused from a key, and downloaded by the export", async () => {
    const { w, actor, sara, kit, own } = await installed();
    await db().from("metrics").update({ sources: ["web_form", "api"] }).eq("id", kit).throwOnError();
    await db().from("observations").insert({ workspace_id: w.id, metric_id: kit, period_start: "2026-01-01", value: 4711, submitter_id: sara, source: "api" }).throwOnError();
    await obs(w.id, own, sara, "2026-01-01").throwOnError();
    const slug = (await db().from("metrics").select("slug").eq("id", kit).single()).data!.slug as string;
    const inThirty = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const { secret } = await createAccessKey(actor, { name: "Import", scopes: ["metrics:read", "values:submit"], expiresOn: inThirty });
    expect(await getLatestObservations(w.id, { metricIds: [kit] })).toHaveLength(1);
    await lock(w.id);

    expect((await getLatestObservations(w.id)).map((o) => o.metric_id)).toEqual([own]);
    expect(await getObservations(w.id, [kit])).toEqual([]);
    expect((await getSeriesValues(w.id, [kit])).targets).toEqual({});
    expect(await getObservations(w.id, [kit], undefined, { forExport: true })).toHaveLength(1);
    expect((await exportMetricValues(actor, [slug])).csv).toContain("4711");

    const { results } = await submitValueTable((await actorForKey(secret)) as KeyActor, { metrics: [slug], rows: [{ period: "2026-02-02", values: [1] }] });
    expect(JSON.stringify(results)).toContain(KIT_LOCKED);
    expect((await db().from("observations").select("id").eq("metric_id", kit)).data).toHaveLength(1);
  });

  it("marks its Dashboards as locked in the content list, and their View Links show nothing", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const actor = w.actor(await w.person("owner"));
    const install = await installPackFile(actor, priced(), await yes(actor, priced()));
    await setUpFromPack(actor, install, { metrics: ["orders", "aov", "conversion", "return-rate", "sessions", "happy-shoppers"], dashboard: { key: "shop-weekly", name: "Our week" }, submitters: [actor.personId] });
    const dashboard = (await db().from("dashboards").select("id").eq("workspace_id", w.id).eq("name", "Our week").single().throwOnError()).data!.id as number;
    const token = await createViewLink(actor, "dashboard", dashboard, { label: "Board", expires: new Date(Date.now() + 86400000).toISOString().slice(0, 10), frozen: false });
    expect(await openViewLink(token)).not.toBeNull();
    await lock(w.id);
    expect(await openViewLink(token)).toBeNull();
    const rows = (await listContent(actor, {} as never)).items;
    expect(rows.find((r) => r.kind === "dashboard" && r.id === dashboard)).toMatchObject({ locked: true });
    // A Deck of the kit is named, marked and opened by nobody.
    const deck = (await db().from("decks").insert({ workspace_id: w.id, name: "Kit deck", owner_id: actor.personId }).select("id").single().throwOnError()).data!.id as number;
    await db().from("kit_objects").insert({ kind: "deck", object_id: deck, workspace_id: w.id, pack_id: (await db().from("kit_terms").select("pack_id").eq("workspace_id", w.id).single().throwOnError()).data!.pack_id as string, lineage_id: randomUUID() }).throwOnError();
    expect((await listContent(actor, {} as never)).items.find((r) => r.kind === "deck" && r.id === deck)).toMatchObject({ locked: true });
    expect((await visibleDecks(w.id, actor.personId)).map((d) => d.id)).not.toContain(deck);
    expect((await visibleDashboards(w.id, actor.personId)).map((d) => d.id)).not.toContain(dashboard);
  });

  it("are in no Metric history, spreadsheet file, condensed values or kept Snapshot, while the export still reads them", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const actor = w.actor(await w.person("owner"));
    const install = await installPackFile(actor, priced(), await yes(actor, priced()));
    const made = await setUpFromPack(actor, install, { metrics: ["orders", "aov", "conversion", "return-rate", "sessions"], submitters: [actor.personId] });
    const metric = made.metrics[0]!.id;
    await obs(w.id, metric, actor.personId, "2026-01-05").throwOnError();
    // A board of the person's own, not the kit's, that draws the kit's Metric.
    const dashboard = await createDashboard(actor, "Mine");
    await db().from("widgets").insert({ workspace_id: w.id, owner_id: actor.personId, dashboard_id: dashboard, template: "number", settings: {}, metric_ids: [metric], x: 0, y: 0, w: 4, h: 3 }).throwOnError();
    const snapshot = (await takeSnapshot(actor, dashboard, { kind: "week", start: "2026-01-05" }));
    await lock(w.id);

    expect((await metricHistory(actor, metric)).observations).toEqual([]);
    expect(await condensedFor(w.id, [metric], "display")).toEqual({});
    expect((await openSnapshot(actor, snapshot)).data.metrics.map((m) => m.id)).not.toContain(metric);
    expect((await openSnapshot(actor, snapshot, { forExport: true })).data.metrics.map((m) => m.id)).toContain(metric);
  });

  it("are all in the record a deletion requires and in the person's own data download", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const actor = w.actor(await w.person("owner"));
    const install = await installPackFile(actor, priced(), await yes(actor, priced()));
    const made = await setUpFromPack(actor, install, { metrics: ["orders", "aov", "conversion", "return-rate", "sessions"], submitters: [actor.personId] });
    const metric = made.metrics[0]!.id;
    await obs(w.id, metric, actor.personId, "2026-01-05").throwOnError();
    const before = await buildMetricRecord(actor, [metric]);
    await lock(w.id);
    expect((await metricHistory(actor, metric)).observations).toEqual([]);
    const record = await buildMetricRecord(actor, [metric]);
    expect(record.rows).toBe(before.rows);
    expect(record.digest).toBe(before.digest);
    await signIn(actor.personId);
    const mine = JSON.parse((await downloadMyData({ personId: actor.personId })).json) as unknown;
    expect(JSON.stringify(mine)).toContain("2026-01-05");
  });
});

describe("a Workspace Export of a priced Starter Kit", () => {
  it("takes no word of a file that a kit is unlocked, and no trial longer than it could be", async () => {
    const { w, actor, sara, kit } = await installed();
    await obs(w.id, kit, sara, "2025-12-29").throwOnError();
    await lock(w.id);
    await signIn(sara);
    const chunks: Uint8Array[] = [];
    for await (const chunk of (await exportWorkspace(actor, { gzip: false })).stream) chunks.push(chunk);
    const forge = async (change: Record<string, unknown>) => {
      const file = Buffer.concat(chunks).toString("utf8").split("\n").map((line) => line.includes('"kind":"kit"') ? JSON.stringify({ ...JSON.parse(line), ...change }) : line).join("\n").replace(/,"digest":"sha256:[0-9a-f]{64}"/, "");
      const path = join(mkdtempSync(join(tmpdir(), "kit-")), "w.jsonl");
      writeFileSync(path, file);
      return { file, path };
    };
    const run = async (change: Record<string, unknown>) => {
      const { file, path } = await forge(change);
      const report = await previewWorkspaceImport(sara, await claimUpload(sara), path);
      writeFileSync(path, file);
      const { id, done } = await startWorkspaceImport(sara, path, { confirmation: report.confirmation });
      await done;
      const ws = (await importedWorkspaceId(id))!;
      cleanups.unshift(async () => { await db().from("workspaces").delete().eq("id", ws); });
      return (await db().from("kit_terms").select("trial_last_day, open_until, unlocked").eq("workspace_id", ws).single().throwOnError()).data!;
    };
    // The old fields are not part of the format: a file that claims them is refused.
    await expect(run({ unlocked: true, openUntil: "infinity" })).rejects.toThrow();
    const forged = { unlockNumber: "ZF-2222-3333-4444-5555", unlockCode: "ZU1.t1.e30.forged", trialLastDay: "2999-01-01" };
    // With no earlier trial the file gives at most the default days.
    const pack = (await db().from("kit_terms").select("pack_id").eq("workspace_id", actor.workspaceId).single().throwOnError()).data!.pack_id as string;
    await db().from("kit_trials").delete().eq("pack_id", pack).throwOnError();
    const fresh = await run(forged);
    expect(fresh.unlocked).toBe(false);
    expect(fresh.open_until).toBe(fresh.trial_last_day);
    expect(Date.parse(fresh.trial_last_day as string)).toBeLessThanOrEqual(Date.now() + 31 * 86_400_000);
    // With one, the Organisation's own earlier day holds.
    await db().from("kit_trials").update({ trial_last_day: "2000-01-01" }).eq("pack_id", pack).throwOnError();
    expect(await run(forged)).toEqual({ trial_last_day: "2000-01-01", open_until: "2000-01-01", unlocked: false });
  });

  it("carries its terms and lock, and the import is locked too, with every value kept", async () => {
    const { w, actor, sara, kit, own } = await installed(true);
    const deck = await createDeck(actor, "Kit deck");
    await saveDeck(actor, deck, { store: {
      "shape:f": { id: "shape:f", typeName: "shape", type: "frame", parentId: "page:page", props: { w: 1280, h: 720, name: "One" }, meta: {} },
      "shape:w": { id: "shape:w", typeName: "shape", type: "ziffr-widget", parentId: "shape:f", props: { w: 600, h: 300, template: "line", metricIds: [kit], settings: "{}" }, meta: {} },
    } });
    await db().rpc("kit_object_add", { p_kind: "deck", p_id: deck, p_workspace: w.id, p_pack: JSON.parse(priced()).id }).throwOnError();
    await obs(w.id, kit, sara, "2025-12-29").throwOnError(); // A Monday: the kit's Metric is weekly.
    await obs(w.id, own, sara, "2026-01-01").throwOnError();
    await lock(w.id);
    await signIn(sara);
    const chunks: Uint8Array[] = [];
    for await (const chunk of (await exportWorkspace(actor, { gzip: false })).stream) chunks.push(chunk);
    const path = join(mkdtempSync(join(tmpdir(), "kit-")), "w.jsonl");
    writeFileSync(path, Buffer.concat(chunks));
    const report = await previewWorkspaceImport(sara, await claimUpload(sara), path);
    writeFileSync(path, Buffer.concat(chunks)); // The preview deletes the file it read.
    const { id, done } = await startWorkspaceImport(sara, path, { confirmation: report.confirmation });
    await done;
    const job = (await db().from("workspace_imports").select("status, problem, workspace_id").eq("id", id).single().throwOnError()).data!;
    expect(job).toMatchObject({ status: "done", problem: null });
    const ws = job.workspace_id as string;
    cleanups.unshift(async () => { await db().from("workspaces").delete().eq("id", ws); });
    expect((await kitStandings({ workspaceId: ws }))[0]).toMatchObject({ state: "locked" });
    // The locked Dashboard and Deck came along, still locked.
    for (const t of ["dashboards", "decks"] as const) expect((await db().from(t).select("id").eq("workspace_id", ws).throwOnError()).data!.length).toBeGreaterThan(0);
    const held = (await db().from("kit_objects").select("kind, object_id").eq("workspace_id", ws).throwOnError()).data!;
    expect(held.map((o) => o.kind)).toEqual(expect.arrayContaining(["dashboard", "deck", "metric"]));
    const copies = (await db().from("metrics").select("id").eq("workspace_id", ws).throwOnError()).data!;
    // Names are sealed at rest, so the copy is found by what the kit made.
    const kits = held.filter((o) => o.kind === "metric").map((o) => o.object_id as number);
    const [copied] = (await getObservations(ws, kits, undefined, { forExport: true })).map((o) => o.metric_id);
    expect(await getObservations(ws, [copied], undefined, { forExport: true })).toHaveLength(1);
    expect((await obs(ws, copied, sara, "2026-02-01")).error?.code).toBe("ZF423");
    expect((await obs(ws, copies.find((m) => !kits.includes(m.id as number))!.id as number, sara, "2026-02-01")).error).toBeNull();
  });
});

describe("each write route on a Locked Kit's Metric", () => {
  /** What a route answered, whether it threw or returned its refusal, as text. */
  const said = async (route: () => Promise<unknown>) => {
    try {
      return JSON.stringify(await route());
    } catch (e) {
      return (e as Error).message;
    }
  };
  async function locked() {
    const s = await installed();
    await db().from("metrics").update({ sources: ["web_form", "api"] }).eq("id", s.kit).throwOnError();
    const slug = (await db().from("metrics").select("slug").eq("id", s.kit).single().throwOnError()).data!.slug as string;
    const inThirty = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const rows = async () => (await db().from("observations").select("id").eq("metric_id", s.kit).throwOnError()).data!.length;
    return { ...s, slug, inThirty, rows };
  }

  it("refuses the API, MCP and Ask Ziffr, which share one submission path", async () => {
    const { w, actor, slug, inThirty, rows } = await locked();
    const { secret } = await createAccessKey(actor, { name: "Script", scopes: ["metrics:read", "values:submit"], expiresOn: inThirty });
    const key = (await actorForKey(secret)) as KeyActor;
    await lock(w.id);
    expect(await said(() => submitObservation(key, slug, { period: "2026-02-02", value: 1 }))).toContain(KIT_LOCKED);
    expect(await said(() => submitObservations(key, [{ metric: slug, period: "2026-02-02", value: 1 }]))).toContain(KIT_LOCKED);
    expect(await said(() => submitObservations(actor, [{ metric: slug, period: "2026-02-02", value: 1 }]))).toContain(KIT_LOCKED);
    expect(await rows()).toBe(0);
  });

  it("refuses a Feed, which is also how Automations send", async () => {
    const { w, actor, kit, slug, inThirty, rows } = await locked();
    const { id: feedId } = await createFeed(actor, "CRM");
    await addFeedToMetric(actor, kit, feedId);
    const { secret } = await createFeedKey(actor, feedId, { name: "Nightly", expiresOn: inThirty });
    const feed = (await actorForSecret(secret)) as FeedActor;
    await lock(w.id);
    expect(await said(() => submitFeedObservations(feed, [{ metric: slug, period: "2026-02-02", value: 1 }]))).toContain(KIT_LOCKED);
    expect(await rows()).toBe(0);
  });

  it("refuses an import of pasted values", async () => {
    const { w, actor, kit, rows } = await locked();
    await lock(w.id);
    const answer = await said(() => recordPastedValues(actor, { text: "Week\tOrders\n2026-02-02\t1\n2026-02-09\t2", metricId: kit }));
    expect(answer).toContain(KIT_LOCKED);
    expect(await rows()).toBe(0);
  });

  it("refuses the approval of a value that was waiting before the lock, and shows no value in the task", async () => {
    const { w, actor, kit, slug, rows } = await locked();
    await setAllowedRange(actor, kit, { min: 1, max: 5 });
    const eva = await w.person("owner");
    await db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: kit, user_id: eva, role: "editor" }).throwOnError();
    await recordOwnValue(actor, kit, { value: "4711" } as never);
    const task = (await db().from("actions").select("id, asker_id").eq("metric_id", kit).single().throwOnError()).data!;
    await lock(w.id);
    const before = await rows();
    const approver = w.actor(task.asker_id as string);
    expect(await said(() => approveValue(approver, task.id as number))).toContain(KIT_LOCKED);
    expect(await said(() => openActionsAboutMetrics(approver, [slug]))).not.toContain("4711");
    expect(await rows()).toBe(before);
    expect((await db().from("actions").select("status").eq("id", task.id as number).single()).data!.status).toBe("open");
  });

  it("offers a waiting Approval to nobody and moves it nowhere, in the core and in the database", async () => {
    const { w, actor, sara, kit } = await locked();
    const eva = await w.person("member");
    const mia = await w.person("member");
    const workflowId = await saveWorkflow(actor, null, "Check", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [eva], values: "every" }, { type: "publish", lock: false }] });
    await setMetricWorkflow(actor, kit, workflowId);
    for (const p of [eva, mia]) await w.share(kit, p);
    await obs(w.id, kit, sara, "2026-02-02").throwOnError();
    await onValue(kit, "2026-02-02", sara);
    const task = (await getState(kit, "2026-02-02"))!.approval_action_id!;
    await lock(w.id);
    expect(await handOverOffer(actor, kit, "2026-02-02")).toBeNull();
    expect(await said(() => approvalTakers(actor, task))).not.toContain(mia);
    expect(await said(() => handOverApproval(actor, task, mia))).not.toMatch(/^\d+$/);
    expect(await said(() => moveApproval(w.id, task, mia, { kind: "away" }))).toContain(KIT_LOCKED);
    const direct = await db().from("period_states").update({ approval_action_id: task + 1 }).eq("metric_id", kit).eq("period_start", "2026-02-02");
    expect(direct.error?.code).toBe("ZF423");
    expect((await getState(kit, "2026-02-02"))!.approval_action_id).toBe(task);
  });

  it("serves no value of it as an Offered Metric", async () => {
    const { w, actor, sara, kit } = await locked();
    await obs(w.id, kit, sara, "2025-12-29").throwOnError();
    const target = randomUUID();
    await db().from("workspaces").insert({ id: target, name: "Company", organisation_id: await organisationIdOf(w.id), accepts_offers: true }).throwOnError();
    cleanups.unshift(async () => { await db().from("workspaces").delete().eq("id", target); });
    await db().from("memberships").insert({ workspace_id: target, user_id: sara, role: "member" }).throwOnError();
    await db().from("offers").insert({ source_workspace_id: w.id, target_workspace_id: target, metric_id: kit, created_by: actor.personId }).throwOnError();
    const there = { personId: sara, workspaceId: target, role: "member" as const };
    expect((await readOfferedMetrics(there, [kit], "member"))[kit]?.series).toHaveLength(1);
    await lock(w.id);
    expect((await readOfferedMetrics(there, [kit], "member"))[kit]?.series ?? []).toEqual([]);
  });
});
