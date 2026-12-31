// Filling a new Practice Workspace with the demo's company (spec 0063; GLOSSARY: Practice Workspace, Made-up Person):
// the demo is read as the records of a Workspace Export and written by the import, both of which every new feature keeps
// up, so a change to the demo's seed needs nothing here. The demo's people become made-up people, its Owner's place is
// taken by the person the Workspace is for, and what the file does not carry is added from the demo afterwards.
// SECURITY: the demo is only read; every write is to the new Workspace named, which the caller has just made.
import { MAX_PINNED_METRICS } from "./pinned-metrics";
import { randomUUID } from "node:crypto";
import type { Actor } from "./actor";
import { alertConditionOf, alertContext, latestView } from "./alert-firing";
import { alertHolds, type AlertKind } from "./alert-rules";
import { db } from "./db";
import { sendDueReminders, askForMissingValues } from "./questions";
import { createDashboard, saveDashboardText } from "./dashboards";
import { scanWorkspace } from "./heads-ups";
import { insertSealed, openNames, openRows } from "./sealed-columns";
import { showSnapshot, takeSnapshot } from "./snapshots";
import { setGroupMember } from "./team";
import { DEMO_WORKSPACE_ID } from "./team";
import type { WorkflowConfig, WorkflowStep } from "./types";
import { saveWorkflow } from "./workflows";
import { openWorkflowRows } from "./workflow-rows";
import { demoAsRecords, type ExportLabels } from "./workspace-export";
import { allRows, mustRead } from "./workspace-data";
import { fillCopiedNumbers } from "./practice-fill";
import { involvePerson } from "./practice-involve";
import { createPlace, writeInto, type Written, type WrittenPerson } from "./workspace-import";
import { applyImportPlan } from "./workspace-import-people";
import { setDefaultTheme } from "./workspace-themes";
import type { HeaderRecord, WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import { checkDeckDescription } from "@ziffr/pack/deck-description";
import { madeBySeed } from "./demo-seeded-rows";

/** The name a Practice Workspace starts with; its Owner may change it like any Workspace's. */
export const PRACTICE_NAME = "Nordwind Demo";

/** What each row of the demo became in the new Workspace. */
export type CopyMaps = {
  person: Map<string, string>;
  group: Map<number, number>;
  metric: Map<number, number>;
  dashboard: Map<number, number>;
  deck: Map<number, number>;
  workflow: Map<number, number>;
};

/** A Workflow's configuration with every person, Group and dashboard it names replaced by what it became. Someone or
 * something with no counterpart is left out, never kept as the demo's: no id of the demo reaches the copy. A Webhook is
 * never carried. */
export function mappedWorkflow(config: WorkflowConfig, maps: Pick<CopyMaps, "person" | "group" | "dashboard">): WorkflowConfig {
  const people = (ids: string[] | undefined) => (ids ?? []).flatMap((id) => maps.person.get(id) ?? []);
  const groups = (ids: number[] | undefined) => (ids ?? []).flatMap((id) => maps.group.get(id) ?? []);
  const step = (s: WorkflowStep): WorkflowStep[] => {
    if (s.type === "approve") {
      const approvers = people(s.approvers);
      // A Stand-in is carried only where both people have a counterpart; the demo's own map is never spread into the copy.
      const standIns = Object.entries(s.standIns ?? {}).flatMap(([a, b]) => {
        const [from, to] = [maps.person.get(a), maps.person.get(b)];
        return from && to ? [[from, to] as const] : [];
      });
      return approvers.length ? [{ ...s, approvers, ...(s.standIns ? { standIns: Object.fromEntries(standIns) } : {}) }] : [];
    }
    if (s.type === "tell") return [{ ...s, people: people(s.people), groups: groups(s.groups), webhooks: [] }];
    if (s.type === "call_webhook") return [{ ...s, webhooks: [] }];
    if (s.type === "send_snapshot") return [{ ...s, dashboardId: maps.dashboard.get(s.dashboardId) ?? 0, people: people(s.people), groups: groups(s.groups) }];
    if (s.type !== "checklist") return [s];
    const readGroup = s.readGroup === undefined ? undefined : maps.group.get(s.readGroup);
    // An item kept to a Group that is not there would be open to more people than it was: it is left out.
    if (s.readGroup !== undefined && readGroup === undefined) return [];
    const kept = readGroup === undefined ? {} : { readGroup };
    if (s.kind === "info") return [{ ...s, ...kept, people: people(s.people), groups: groups(s.groups) }];
    return [{ ...s, ...kept, assignee: (s.assignee && maps.person.get(s.assignee)) || null, ...(s.standIn === undefined ? {} : { standIn: (s.standIn && maps.person.get(s.standIn)) || null }) }];
  };
  return { ...config, steps: config.steps.flatMap(step) };
}

/** A made-up person's address: from their name, unique, under `.invalid`, which can never be routed. */
export function madeUpAddress(name: string, id: string): string {
  const local = name.normalize("NFKD").replace(/[^A-Za-z0-9 ]+/g, "").trim().toLowerCase().replace(/ +/g, ".").slice(0, 40) || "person";
  return `${local}.${id.slice(0, 8)}@practice.invalid`;
}

/** The demo's Owner as an actor, or null where this Ziffr's demo holds nothing. */
async function demoOwner(): Promise<Actor | null> {
  const { data, error } = await db().from("memberships").select("user_id").eq("workspace_id", DEMO_WORKSPACE_ID).eq("role", "owner").order("user_id").limit(1).maybeSingle();
  if (error) throw new Error("The demo could not be read.");
  return data ? { personId: data.user_id as string, workspaceId: DEMO_WORKSPACE_ID, role: "owner" } : null;
}

/** The records after the header, numbered as the import counts lines. */
async function* numbered(records: AsyncGenerator<WorkspaceExportRecord>): AsyncGenerator<{ record: WorkspaceExportRecord; line: number }> {
  let line = 1;
  for await (const record of records) yield { record, line: ++line };
}

/** Makes the people of the demo made-up people of the Workspace, and gives each what was theirs. */
async function keepMadeUp(actor: Actor, people: WrittenPerson[], groupOf: (label: string) => number, labels: ExportLabels, made: Map<string, string>): Promise<void> {
  const demoIdOf = new Map([...labels.person].map(([id, label]) => [label, id]));
  const ids = [...demoIdOf.values()];
  const { data } = ids.length ? await db().from("profiles").select("id, name, role, color").in("id", ids) : { data: [] };
  const demo = new Map((await openNames(DEMO_WORKSPACE_ID, data ?? [])).map((p) => [String(p.id), p as { name?: unknown; role?: unknown; color?: unknown }]));
  for (const p of people) {
    const from = demoIdOf.get(p.label)!;
    if (p.self) {
      made.set(from, actor.personId);
      for (const g of p.groups) await setGroupMember(actor, groupOf(g), actor.personId, true);
      continue;
    }
    const id = randomUUID();
    const was = demo.get(from);
    const { error } = await db().from("profiles").insert({ id, name: p.plan.name, role: String(was?.role ?? ""), color: String(was?.color ?? "#6B7280"), email: madeUpAddress(p.plan.name, id), made_up_in: actor.workspaceId });
    if (error) throw new Error("A made-up person could not be added.");
    const { error: joined } = await db().from("memberships").insert({ workspace_id: actor.workspaceId, user_id: id, role: p.role });
    if (joined) throw new Error("A made-up person could not be added.");
    made.set(from, id);
    await applyImportPlan(actor.workspaceId, id, p.role, { ...p.plan, groups: p.groups.map(groupOf) });
  }
}

/** The maps from the demo's rows to the copy's, from the labels both used. */
async function mapsOf(labels: ExportLabels, written: Written, person: Map<string, string>, workspaceId: string): Promise<CopyMaps> {
  const through = <K>(from: Map<K, string>, to: Map<string, number>) => new Map([...from].flatMap(([id, label]) => (to.has(label) ? [[id, to.get(label)!] as const] : [])));
  const group = through(labels.group, written.groups);
  // Everyone is the Workspace itself and no Group of the file: each Workspace has its own.
  const everyone = async (ws: string) => (await db().from("groups").select("id").eq("workspace_id", ws).eq("everyone", true).maybeSingle()).data?.id as number | undefined;
  const [from, to] = [await everyone(DEMO_WORKSPACE_ID), await everyone(workspaceId)];
  if (from !== undefined && to !== undefined) group.set(from, to);
  return { person, group, metric: through(labels.metric, written.metrics), dashboard: through(labels.dashboard, written.dashboards), deck: through(labels.deck, written.decks), workflow: through(labels.workflow, written.workflows) };
}

/** The demo's decks that Ziffr made: a Workspace Export does not carry such a deck ("Ziffr makes its slides"), so each is made
 * again here from the demo's own row, with the Metrics of the copy in place of the demo's. A slide that names a Metric with no
 * counterpart is left out whole; no number is kept, only ids, headlines and the form. SECURITY: only the decks the seed made
 * are copied, never a visitor's, whose words must not reach another person's Workspace. Only the demo is read; every write
 * is to the new Workspace, owned by the person it is for. */
async function copyDecks(actor: Actor, maps: CopyMaps): Promise<void> {
  const { data, error: unread } = await db().from("decks").select("id, name, document").eq("workspace_id", DEMO_WORKSPACE_ID).eq("made", true).order("id");
  if (unread) throw new Error("The demo's decks could not be read.");
  for (const d of data ?? []) {
    if (!(await madeBySeed("decks", d.id as number))) continue;
    const doc = d.document as { slides?: { metrics?: unknown }[] } | null;
    const slides = (doc?.slides ?? []).flatMap((s) => {
      const metrics = ((s.metrics as number[] | undefined) ?? []).map((m) => maps.metric.get(Number(m)));
      return metrics.every((m) => m !== undefined) ? [{ ...s, metrics }] : [];
    });
    const checked = checkDeckDescription({ ...doc, slides });
    if (!checked.ok) continue;
    const { data: row, error } = await db().from("decks").insert({ name: d.name, document: checked.value, made: true, owner_id: actor.personId, workspace_id: actor.workspaceId }).select("id").single();
    if (error || !row) throw new Error("A deck could not be copied.");
    maps.deck.set(Number(d.id), row.id as number);
  }
}

/** The Shares as the demo has them, Everyone's and Editors' included, which the file does not carry. */
async function copyShares(actor: Actor, maps: CopyMaps): Promise<void> {
  const { data } = await db().from("shares").select("object_type, object_id, user_id, group_id, role").eq("workspace_id", DEMO_WORKSPACE_ID).order("id").limit(2000);
  const things: Record<string, Map<number, number>> = { metric: maps.metric, dashboard: maps.dashboard, deck: maps.deck };
  for (const s of data ?? []) {
    const object = things[String(s.object_type)]?.get(Number(s.object_id));
    const user = s.user_id ? maps.person.get(String(s.user_id)) : null;
    const group = s.group_id === null || s.group_id === undefined ? null : maps.group.get(Number(s.group_id));
    // The Owner's own place needs no Share of what they own.
    if (object === undefined || (!user && !group)) continue;
    let q = db().from("shares").delete().eq("workspace_id", actor.workspaceId).eq("object_type", String(s.object_type)).eq("object_id", object);
    q = user ? q.eq("user_id", user) : q.eq("group_id", group!);
    await q;
    const { error } = await db().from("shares").insert({ workspace_id: actor.workspaceId, object_type: s.object_type, object_id: object, user_id: user, group_id: user ? null : group, role: s.role });
    if (error) throw new Error("A Share could not be copied.");
  }
}

/** Who stands in for whom, which the file does not carry. */
async function copyStandIns(actor: Actor, maps: CopyMaps): Promise<void> {
  const { data } = await db().from("tokens").select("metric_id, submitter_id, stand_in_id").eq("workspace_id", DEMO_WORKSPACE_ID).is("stands_in_for", null).not("stand_in_id", "is", null).limit(2000);
  for (const t of data ?? []) {
    const [metric, submitter, standIn] = [maps.metric.get(Number(t.metric_id)), maps.person.get(String(t.submitter_id)), maps.person.get(String(t.stand_in_id))];
    if (metric === undefined || !submitter || !standIn) continue;
    await db().from("tokens").update({ stand_in_id: standIn }).eq("workspace_id", actor.workspaceId).eq("metric_id", metric).eq("submitter_id", submitter).is("stands_in_for", null);
  }
}

/** Who approves, who is told and who gets what in each Workflow, as the demo's have it. */
async function copyWorkflowPeople(actor: Actor, maps: CopyMaps): Promise<void> {
  const { data } = await db().from("workflows").select("id, name, owner_id, config").eq("workspace_id", DEMO_WORKSPACE_ID).order("id");
  for (const w of await openWorkflowRows(DEMO_WORKSPACE_ID, data)) {
    const id = maps.workflow.get(Number(w.id));
    if (id === undefined) continue;
    try {
      await saveWorkflow(actor, id, String(w.name), mappedWorkflow(w.config as WorkflowConfig, maps), { message: "Copied from the demo" });
    } catch (e) {
      // The Workflow stays as the import made it.
      console.error("Nordwind Workspace: a Workflow kept the import's people:", (e as Error).message);
    }
  }
}

/** The dashboards' introductions, and the default Theme. */
async function copyWords(actor: Actor, maps: CopyMaps): Promise<void> {
  const { data } = await db().from("dashboards").select("id, intro").eq("workspace_id", DEMO_WORKSPACE_ID).order("id");
  for (const d of await openRows("dashboards", DEMO_WORKSPACE_ID, data)) {
    const id = maps.dashboard.get(Number(d.id));
    if (id !== undefined && typeof d.intro === "string" && d.intro.trim()) await saveDashboardText(actor, id, { intro: d.intro });
  }
  const { data: chosen } = await db().from("themes").select("name").eq("workspace_id", DEMO_WORKSPACE_ID).eq("is_default", true).maybeSingle();
  const { data: mine } = chosen ? await db().from("themes").select("id").eq("workspace_id", actor.workspaceId).eq("name", chosen.name as string).order("id", { ascending: false }).limit(1).maybeSingle() : { data: null };
  if (mine) await setDefaultTheme(actor, mine.id as number);
}

/** Which rows of these tables the demo's seed made, so that a visitor's own are not copied. Throws where it cannot be read
 * whole, and a row that is not listed counts as not the seed's. */
async function seededRows(...tables: string[]): Promise<(table: string, id: unknown) => boolean> {
  const rows = await allRows<{ table_name: string; row_key: string }>((from, to) =>
    mustRead(db().from("demo_seeded_rows").select("table_name, row_key").in("table_name", tables).order("table_name").order("row_key").range(from, to), "The demo could not be read."));
  const keys = new Set(rows.map((r) => `${r.table_name} ${r.row_key}`));
  return (table, id) => keys.has(`${table} ${String(id)}`);
}

/** A Section's picked cards (GLOSSARY: Section) as the new Workspace's Metrics; one that was not copied is left out. */
function ownPicks(settings: unknown, maps: CopyMaps): unknown {
  const s = (settings ?? {}) as { sectionMetrics?: number[] };
  return Array.isArray(s.sectionMetrics) ? { ...s, sectionMetrics: s.sectionMetrics.flatMap((id) => maps.metric.get(Number(id)) ?? []) } : settings;
}

/** The demo's dashboards that hold Goals widgets (a Goal tile, the Goals overview and the like), which the Workspace Export's
 * dashboard format does not carry, so the import leaves them out: made again here from the demo's own rows, on the copy's
 * dashboard where the import made one (a kit's Goal tile beside its numbers), else on a new one. The Rating Metrics they draw
 * were carried by the import (maps.metric). Only the demo is read; every write is to the new Workspace. */
async function copyGoals(actor: Actor, maps: CopyMaps): Promise<void> {
  const { data: dashboards } = await db().from("dashboards").select("id, name").eq("workspace_id", DEMO_WORKSPACE_ID).order("id");
  const seeded = await seededRows("dashboards", "widgets");
  const own = (await openRows("dashboards", DEMO_WORKSPACE_ID, dashboards)).filter((d) => seeded("dashboards", d.id));
  if (!own.length) return;
  const { data: rows } = await db().from("widgets").select("dashboard_id, title, template, metric_ids, settings, x, y, w, h, id").eq("workspace_id", DEMO_WORKSPACE_ID).in("dashboard_id", own.map((d) => Number(d.id))).order("id");
  const widgets = await openRows("widgets", DEMO_WORKSPACE_ID, (rows ?? []).filter((w) => seeded("widgets", w.id)));
  for (const d of own) {
    const all = widgets.filter((w) => Number(w.dashboard_id) === Number(d.id));
    const goals = all.filter((w) => /^goals?(-|$)/.test(String(w.template)));
    if (!goals.length) continue;
    const carried = maps.dashboard.get(Number(d.id));
    const mine = carried === undefined ? all : goals;
    const id = carried ?? await createDashboard(actor, String(d.name));
    maps.dashboard.set(Number(d.id), id);
    await insertSealed("widgets", actor.workspaceId, mine.map((w) => ({
      title: w.title, template: w.template, settings: ownPicks(w.settings, maps), x: w.x, y: w.y, w: w.w, h: w.h,
      // A Metric with no counterpart is left out, never kept as the demo's.
      metric_ids: ((w.metric_ids as number[] | null) ?? []).flatMap((m) => maps.metric.get(Number(m)) ?? []),
      owner_id: actor.personId, dashboard_id: id, saved: false,
    })));
  }
}

/** The demo's Questions and Tasks on Metrics, with their Threads, so every Metric of the copy shows them. The Workspace Export carries a
 * Question as a Thread but not a Task (its kind and due date are not in the format) and holds only some of them, so the copy's own are
 * found by Metric, period, people and words: a Question the import made is kept (a Task is made a Task again), one it did not make is
 * added with its messages. People are the copy's made-up ones (maps.person), so nothing is sent to anyone: rows are written directly.
 * Only what the demo's seed made is copied; only the demo is read; every write is to the new Workspace. */
async function copyDiscussion(actor: Actor, maps: CopyMaps): Promise<void> {
  const { data } = await db().from("actions").select("id, metric_id, period_start, asker_id, assignee_id, question, kind, due_date, status, created_at, updated_at").eq("workspace_id", DEMO_WORKSPACE_ID).in("kind", ["question", "task"]).is("purpose", null).not("metric_id", "is", null).order("id").limit(2000);
  const seeded = await seededRows("actions", "thread_messages");
  const wanted = (await openRows("actions", DEMO_WORKSPACE_ID, (data ?? []).filter((a) => seeded("actions", a.id)))).flatMap((a) => {
    const metric = maps.metric.get(Number(a.metric_id));
    const asker = maps.person.get(String(a.asker_id));
    const assignee = maps.person.get(String(a.assignee_id));
    return metric !== undefined && asker && assignee ? [{ a, metric, asker, assignee }] : [];
  });
  if (!wanted.length) return;
  const { data: mine } = await db().from("actions").select("id, metric_id, period_start, asker_id, assignee_id, question").eq("workspace_id", actor.workspaceId).is("purpose", null).in("metric_id", [...new Set(wanted.map((x) => x.metric))]);
  const made = await openRows("actions", actor.workspaceId, mine);
  const tasksMade: { id: number; due: unknown }[] = [];
  const fresh = wanted.filter(({ a, metric, asker, assignee }) => {
    const same = made.find((m) => Number(m.metric_id) === metric && m.period_start === a.period_start && m.asker_id === asker && m.assignee_id === assignee && m.question === a.question);
    if (same && a.kind === "task") tasksMade.push({ id: Number(same.id), due: a.due_date });
    return !same;
  });
  for (const t of tasksMade) await db().from("actions").update({ kind: "task", due_date: t.due }).eq("id", t.id).eq("workspace_id", actor.workspaceId);
  if (!fresh.length) return;
  const created = await insertSealed("actions", actor.workspaceId, fresh.map(({ a, metric, asker, assignee }) => ({
    metric_id: metric, period_start: a.period_start, asker_id: asker, assignee_id: assignee, question: a.question, kind: a.kind, due_date: a.due_date, status: a.status, created_at: a.created_at, updated_at: a.updated_at,
  })));
  const newId = new Map(fresh.map((f, i) => [Number(f.a.id), Number(created[i]!.id)]));
  const { data: said } = await db().from("thread_messages").select("id, action_id, author_id, body, created_at").eq("workspace_id", DEMO_WORKSPACE_ID).in("action_id", [...newId.keys()]).order("id");
  const messages = (await openRows("thread_messages", DEMO_WORKSPACE_ID, (said ?? []).filter((m) => seeded("thread_messages", m.id)))).flatMap((m) => {
    const author = maps.person.get(String(m.author_id));
    return author ? [{ action_id: newId.get(Number(m.action_id)), author_id: author, body: m.body, created_at: m.created_at }] : [];
  });
  await insertSealed("thread_messages", actor.workspaceId, messages);
}

/** The demo's Value Notes on the copied Metrics, each on the copy's own value of that period and under this Workspace's
 * Data Key, and the charts that name them on the chart (a dashboard file carries no such setting). The demo takes no
 * notes (refuseInDemo, and its table is closed to visits), so every one there is the seed's and no visitor's words. */
async function copyValueNotes(actor: Actor, maps: CopyMaps): Promise<void> {
  const ws = actor.workspaceId;
  const { data } = await db().from("value_notes").select("id, metric_id, period_start, words, author_id, source, created_at").eq("workspace_id", DEMO_WORKSPACE_ID).eq("kind", "written").is("replaced_at", null).is("erased_at", null).order("id").limit(200);
  const wanted = (await openRows("value_notes", DEMO_WORKSPACE_ID, data ?? [])).flatMap((n) => {
    const metric = maps.metric.get(Number(n.metric_id));
    const author = maps.person.get(String(n.author_id));
    return metric !== undefined && author ? [{ n, metric, author }] : [];
  });
  if (wanted.length) {
    const { data: values } = await db().from("observations").select("id, metric_id, period_start, value, value_sealed").eq("workspace_id", ws).in("metric_id", [...new Set(wanted.map((w) => w.metric))]).in("period_start", [...new Set(wanted.map((w) => String(w.n.period_start)))]).order("created_at").order("id");
    // The newest value of each Metric and period wins.
    const newest = new Map((await openRows("observations", ws, values ?? [], "complete")).map((o) => [`${o.metric_id}|${o.period_start}`, o]));
    const rows = wanted.flatMap(({ n, metric, author }) => {
      const value = newest.get(`${metric}|${n.period_start}`);
      return value ? [{ metric_id: metric, period_start: n.period_start, kind: "written", observation_id: value.id, words: n.words, said_of: value.value === null ? null : Number(value.value), author_id: author, source: n.source, added_later: false, created_at: n.created_at }] : [];
    });
    if (rows.length) await insertSealed("value_notes", ws, rows);
  }
  const { data: noted } = await db().from("widgets").select("dashboard_id, template, x, y").eq("workspace_id", DEMO_WORKSPACE_ID).eq("settings->>showNotes", "chart");
  for (const w of noted ?? []) {
    const dashboard = maps.dashboard.get(Number(w.dashboard_id));
    if (dashboard === undefined) continue;
    const { data: mine } = await db().from("widgets").select("id, settings").eq("workspace_id", ws).eq("dashboard_id", dashboard).eq("template", w.template).eq("x", w.x).eq("y", w.y);
    for (const m of mine ?? []) await db().from("widgets").update({ settings: { ...(m.settings as object), showNotes: "chart" } }).eq("id", m.id).eq("workspace_id", ws);
  }
}

/** The demo Owner's Alerts, as the person's own, under this Workspace's Data Key, each in the state its level has on the
 * copy's own latest value. The demo takes no Alerts (refuseInDemo), so every one there is the seed's. NOTHING IS SENT: the
 * rows are written as they stand, with no Delivery and no Webhook. A later value can message the person themselves, only
 * by a way they switched on in this Workspace (the Practice Workspace's sending rules). */
async function copyAlerts(actor: Actor, maps: CopyMaps, demoOwnerId: string): Promise<void> {
  const ws = actor.workspaceId;
  const { data } = await db().from("alerts").select("id, metric_id, kind, level, state, fired_at").eq("workspace_id", DEMO_WORKSPACE_ID).eq("person_id", demoOwnerId).is("source_workspace_id", null).order("id").limit(10);
  if (!data?.length) return;
  const ctx = await alertContext(ws);
  const rows = [];
  for (const a of await openRows("alerts", DEMO_WORKSPACE_ID, data)) {
    const m = ctx.metrics.find((x) => x.id === maps.metric.get(Number(a.metric_id)));
    const condition = alertConditionOf(a as { kind: AlertKind; level: string | null });
    if (!m || !condition) continue;
    const view = await latestView(ctx, m);
    const fired = !!view && alertHolds(condition, { metric: m, workspaceMethod: ctx.method, value: view.value, previous: view.previous, target: view.target });
    rows.push({ person_id: actor.personId, metric_id: m.id, kind: a.kind, level: a.level, delivery: "usual", state: fired ? "fired" : "armed", fired_period: fired ? view.period : null, fired_at: fired ? a.fired_at ?? new Date().toISOString() : null });
  }
  await insertSealed("alerts", ws, rows);
}

/** The demo Owner's Pinned Metrics, as the person's own, in the same order. The demo's table is closed to visits, so every pin
 * there is the seed's. Written directly: a pinned Rating is shown like the Goals dashboard's tiles, whatever the plan. */
async function copyPins(actor: Actor, maps: CopyMaps, demoOwnerId: string): Promise<void> {
  const { data, error } = await db().from("pinned_metrics").select("metric_id, position").eq("workspace_id", DEMO_WORKSPACE_ID).eq("person_id", demoOwnerId).order("position").limit(MAX_PINNED_METRICS);
  if (error) throw new Error("The demo's pins could not be read.");
  const rows = (data ?? []).flatMap((p) => {
    const metric = maps.metric.get(Number(p.metric_id));
    return metric === undefined ? [] : [{ workspace_id: actor.workspaceId, person_id: actor.personId, metric_id: metric, position: p.position }];
  });
  if (!rows.length) return;
  const { error: failed } = await db().from("pinned_metrics").insert(rows);
  if (failed) throw new Error("The numbers could not be pinned.");
}

/** A Snapshot of each period the demo shows one of, taken from the copy. */
async function copySnapshots(actor: Actor, maps: CopyMaps): Promise<void> {
  const { data } = await db().from("dashboard_snapshots").select("dashboard_id, kind, period_start, shown_at").eq("workspace_id", DEMO_WORKSPACE_ID).is("deleted_at", null).not("shown_at", "is", null).order("period_start").limit(50);
  for (const s of data ?? []) {
    const dashboard = maps.dashboard.get(Number(s.dashboard_id));
    if (dashboard === undefined) continue;
    try {
      await showSnapshot(actor, await takeSnapshot(actor, dashboard, { kind: s.kind, start: s.period_start }));
    } catch (e) {
      console.error("Nordwind Workspace: no Snapshot of a period:", (e as Error).message);
    }
  }
}

/** One part added after the import. A part that fails is logged and left out: the Workspace is still worth having. */
async function extra(what: string, run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
  } catch (e) {
    console.error(`Nordwind Workspace: ${what}:`, (e as Error).message);
  }
}

/**
 * Makes a Practice Workspace for the person, still marked as being filled, and fills it with a copy of the demo. Where
 * the demo holds nothing it stays empty. `made` is told the new id as soon as there is one, so the caller can delete a
 * half-made one. The caller opens it for use.
 */
export async function makeFromDemo(personId: string, made: (workspaceId: string) => void): Promise<string> {
  const owner = await demoOwner();
  const source = owner ? await demoAsRecords(owner) : null;
  const first = source ? (await source.records.next()).value as HeaderRecord : null;
  const header: HeaderRecord = { ...(first ?? { kind: "header", format: "ziffr.workspace-export/1", ziffr: "0.0.0", exportedAt: "2026-01-01T00:00:00Z", workspace: { name: PRACTICE_NAME } }), workspace: { ...first?.workspace, name: PRACTICE_NAME } };
  const workspaceId = await createPlace(personId, header, personId);
  made(workspaceId);
  if (!owner || !source) return workspaceId;
  const people = new Map<string, string>();
  const email = (await db().from("profiles").select("email").eq("id", owner.personId).maybeSingle()).data?.email;
  const written = await writeInto(personId, workspaceId, header, {
    // Shares are copied from the demo afterwards, with Everyone's and Editors'.
    records: numbered(without(source.records, "share")),
    totals: source.totals,
    isSelf: (p) => p.email.toLowerCase() === String(email ?? "").toLowerCase(),
    keepPeople: (actor, list, groupOf) => keepMadeUp(actor, list, groupOf, source.labels, people),
  });
  const actor: Actor = { personId, workspaceId, role: "owner" };
  const maps = await mapsOf(source.labels, written, people, workspaceId);
  await extra("Goals dashboards", () => copyGoals(actor, maps));
  await extra("decks Ziffr made", () => copyDecks(actor, maps));
  await extra("Questions and Tasks", () => copyDiscussion(actor, maps));
  await copyShares(actor, maps);
  await extra("Stand-ins", () => copyStandIns(actor, maps));
  await extra("Workflows' people", () => copyWorkflowPeople(actor, maps));
  await extra("introductions and Theme", () => copyWords(actor, maps));
  // What the demo lacks for year on year and annual progress, in the copy only: made up before the Snapshots keep it.
  await extra("made-up numbers", () => fillCopiedNumbers(workspaceId));
  // After the made-up numbers, so a note sits on the value the copy ends up with.
  await extra("Value Notes", () => copyValueNotes(actor, maps));
  await extra("Alerts", () => copyAlerts(actor, maps, owner.personId));
  await extra("Pinned Metrics", () => copyPins(actor, maps, owner.personId));
  await extra("Snapshots", () => copySnapshots(actor, maps));
  // Before the day's messages, so that they ask the person too.
  await extra("work of their own", () => involvePerson(actor));
  // What the day would send, so the Outbox has something to read: held there, as everything of this Workspace is.
  await extra("the day's messages", async () => { await askForMissingValues(actor); await sendDueReminders(actor); });
  await extra("Heads-ups", () => scanWorkspace(workspaceId, new Date().toISOString()));
  return workspaceId;
}

/** The records without those of one kind. */
async function* without(records: AsyncGenerator<WorkspaceExportRecord>, kind: WorkspaceExportRecord["kind"]): AsyncGenerator<WorkspaceExportRecord> {
  for await (const r of records) if (r.kind !== kind) yield r;
}
