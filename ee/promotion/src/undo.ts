// Promotion (spec 0136, ticket #3659): the history of Promotions and Undo. Undo puts back the definitions the target had,
// from the record's journal. A part that was changed again since stays as it is and is named; a new Metric with values is
// archived rather than deleted; values, Value Notes and approvals always stay. It needs no plan.
import { isDeepStrictEqual } from "node:util";
import { Forbidden, Refused, type Actor } from "@ziffr/core/actor";
import { afterArchived, afterRestored, archivableMetric, beforeRestore, cellsOfRemovedNumbers } from "@ziffr/core/archived-metrics";
import { keepForSnapshots, readersNow } from "@ziffr/core/deleted-metrics";
import { formulaInputs } from "@ziffr/core/formula";
import { allDeckMetricIds } from "@ziffr/core/visibility";
import { widgetMetricIds } from "@ziffr/core/widget-metrics";
import { audit } from "@ziffr/core/audit-log";
import { recomputeCalculatedMetric } from "@ziffr/core/calculated-values";
import { db } from "@ziffr/core/db";
import { refuseInDemo } from "@ziffr/core/demo";
import { checkedFormula, shareableBy } from "@ziffr/core/derived-metrics";
import { createMissingCells, rewriteCells } from "@ziffr/core/hierarchy-cells";
import { releaseRunningTotals, stopWaiting } from "@ziffr/core/lock-wait";
import { openRows } from "@ziffr/core/sealed-columns";
import type { Period } from "@ziffr/core/types";
import { personBlockedIn } from "@ziffr/core/user-block";
import { recordVersion } from "@ziffr/core/versions";
import { allRows, getMetrics } from "@ziffr/core/workspace-data";
import { paced } from "./access";
import { dropBase } from "./bases";
import { ConfirmNeeded } from "./confirm";
import type { Reading } from "./access";
import { readSide, refOf } from "./definitions";
import type { PromotionKind } from "./kinds";
import { assertRanges } from "./breaking";
import { keepSurfaces, surfaceUndone } from "./surfaces-undo";
import { held, partKey, write, type Journal, type Op, type RecordedPart } from "./write";

/** How many Promotions into a Workspace can still be undone. */
const UNDOABLE = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Columns that change by themselves, so they do not mean a part was changed again. */
const PASSING = new Set(["workspace_id", "retention_pending", "updated_at", "version", "tree_version", "inputs_checked", "created_by"]);

/** A Promotion as a Workspace's history shows it. */
export type PromotionRecord = {
  id: string;
  at: string;
  by: string | null;
  /** Whether this Workspace was promoted into, or from. */
  direction: "in" | "out";
  other: string | null;
  /** The name is the one this Workspace has for the part now; null where it has none. */
  parts: { kind: PromotionKind; action: RecordedPart["action"]; name: string | null }[];
  undoneAt: string | null;
  undoable: boolean;
};

type Row = { id: string; source_workspace_id: string | null; target_workspace_id: string; by_person: string | null; at: string; parts: RecordedPart[]; journal: Journal[]; undone_at: string | null };

async function assertOwner(actor: Actor, opts: Reading = {}): Promise<void> {
  if (actor.key || (actor.viaKey && !opts.read) || !actor.personId) throw new Forbidden("A key cannot promote.");
  const { data } = await db().from("memberships").select("role").eq("workspace_id", actor.workspaceId).eq("user_id", actor.personId).maybeSingle().throwOnError();
  if (data?.role !== "owner" || (await personBlockedIn(actor.personId, actor.workspaceId))) throw new Forbidden("Only an Owner of the Workspace does this.");
}

/** The ids of the newest Promotions into a Workspace, which can still be undone. */
async function newest(workspaceId: string): Promise<Set<string>> {
  const { data } = await db().from("promotions").select("id").eq("target_workspace_id", workspaceId).order("seq", { ascending: false }).limit(UNDOABLE).throwOnError();
  return new Set((data ?? []).map((r) => r.id as string));
}

/** The Promotions into and from the actor's Workspace, newest first. Owners only. */
export async function listPromotions(actor: Actor, opts: Reading & { named?: ReadonlySet<string> } = {}): Promise<PromotionRecord[]> {
  await assertOwner(actor, opts);
  const ws = actor.workspaceId;
  const { data } = await db().from("promotions").select("id, source_workspace_id, target_workspace_id, by_person, at, parts, undone_at")
    .or(`source_workspace_id.eq.${ws},target_workspace_id.eq.${ws}`).order("seq", { ascending: false }).limit(100).throwOnError();
  const rows = (data ?? []) as unknown as Row[];
  if (!rows.length) return [];
  const others = rows.map((r) => (r.target_workspace_id === ws ? r.source_workspace_id : r.target_workspace_id)).filter((id): id is string => Boolean(id));
  const [side, may, workspaces, people] = await Promise.all([
    readSide(actor),
    newest(ws),
    db().from("workspaces").select("id, name").in("id", [...new Set(others)]).throwOnError(),
    db().from("profiles").select("id, name").in("id", [...new Set(rows.flatMap((r) => r.by_person ?? []))]).throwOnError(),
  ]);
  const seenName = (ref: string) => { const p = side.parts.get(ref); return p?.seen && !p.covers ? p.name : null; };
  return rows.map((r) => {
    const into = r.target_workspace_id === ws;
    const other = into ? r.source_workspace_id : r.target_workspace_id;
    return {
      id: r.id,
      at: r.at,
      by: (people.data?.find((p) => p.id === r.by_person)?.name as string | undefined) ?? null,
      direction: into ? "in" as const : "out" as const,
      // `named`: for a key, only a Workspace its connection reaches is named.
      other: opts.named && !opts.named.has(other ?? "") ? null : (workspaces.data?.find((w) => w.id === other)?.name as string | undefined) ?? null,
      // Lineages stay on the server: only the name of the part here leaves it.
      parts: r.parts.map((p) => ({ kind: p.kind, action: p.action, name: seenName(refOf(p.kind, p.lineage)) })),
      undoneAt: r.undone_at,
      undoable: into && !r.undone_at && may.has(r.id),
    };
  });
}

export const without = (row: Record<string, unknown> | null) => Object.fromEntries(Object.entries(row ?? {}).filter(([k]) => !PASSING.has(k)));

type Stored = { id: number; slug: string; period: Period; owner_id: string; total_opened_at: string | null; total_targets: unknown; workflow_id: number | null; offered_inputs: unknown };
const STORED = "id, slug, period, owner_id, total_opened_at, total_targets, workflow_id, offered_inputs";

/** Ids in pieces short enough to be asked for in one request. */
const chunks = <T,>(ids: T[]): T[][] => Array.from({ length: Math.ceil(ids.length / 200) }, (_, i) => ids.slice(i * 200, i * 200 + 200));

/** Every Metric of the Workspace whose column holds one of the ids, read whole. */
async function metricsWhere(ws: string, column: "id" | "workflow_id" | "hierarchy_item_id" | "hierarchy_number_id", ids: (string | number)[]) {
  const found: (Stored & { hierarchy_item_id: string | null; archived_at: string | null })[] = [];
  for (const some of chunks(ids)) {
    found.push(...(await allRows((from, to) => db().from("metrics").select(`${STORED}, hierarchy_item_id, archived_at`).eq("workspace_id", ws).in(column, some).order("id").range(from, to).throwOnError())) as typeof found);
  }
  return found;
}

/** What is kept by period: a Metric holding any of it keeps its period and is never deleted. */
const BY_PERIOD = ["observations", "condensed_values", "series_values", "forecasts"] as const;

async function holdsByPeriod(ws: string, ids: number[]): Promise<boolean> {
  for (const some of chunks(ids)) {
    for (const table of BY_PERIOD) {
      if ((await db().from(table).select("metric_id").eq("workspace_id", ws).in("metric_id", some).limit(1).throwOnError()).data?.length) return true;
    }
  }
  return false;
}

/** Whether any of these Metrics holds something or is used by something made since: the usage deleteMetric refuses on,
 * and more, as a Metric in doubt is kept. `undone` are the Metrics this Undo takes away, whose own readings do not count,
 * and `gone` the other rows it takes away, as "<table>:<id>", which do not count as users. */
async function inUse(ws: string, ids: number[], undone: Set<string>, gone: Set<string>): Promise<boolean> {
  if (!ids.length) return false;
  if (await holdsByPeriod(ws, ids)) return true;
  const mine = new Set(ids);
  const slugs = new Set<string>();
  for (const some of chunks(ids)) {
    const [history, submitters, shares, totals, rows] = await Promise.all([
      db().from("observation_history").select("metric_id").eq("workspace_id", ws).in("metric_id", some).limit(1).throwOnError(),
      db().from("tokens").select("metric_id").in("metric_id", some).limit(1).throwOnError(),
      db().from("shares").select("object_id").eq("workspace_id", ws).eq("object_type", "metric").in("object_id", some).limit(1).throwOnError(),
      db().from("total_parts").select("total_id").eq("workspace_id", ws).in("part_id", some).throwOnError(),
      db().from("metrics").select("slug").eq("workspace_id", ws).in("id", some).throwOnError(),
    ]);
    if (history.data?.length || submitters.data?.length || shares.data?.length || totals.data?.some((t) => !undone.has(String(t.total_id)))) return true;
    for (const r of rows.data ?? []) slugs.add(String(r.slug));
  }
  const [derived, widgets, decks, links] = await Promise.all([
    allRows((from, to) => db().from("metrics").select("id, formula").eq("workspace_id", ws).not("formula", "is", null).order("id").range(from, to).throwOnError()),
    allRows((from, to) => db().from("widgets").select("id, metric_ids, settings").eq("workspace_id", ws).order("id").range(from, to).throwOnError()),
    allRows((from, to) => db().from("decks").select("id, document, made").eq("workspace_id", ws).order("id").range(from, to).throwOnError()),
    allRows((from, to) => db().from("view_links").select("id, metric_ids").eq("workspace_id", ws).is("revoked_at", null).order("id").range(from, to).throwOnError()),
  ]);
  const readers = (await openRows("metrics", ws, derived as { id: number; formula: string }[])) as { id: number; formula: string }[];
  const shows = (list: unknown[]) => list.some((id) => mine.has(Number(id)));
  return readers.some((m) => !undone.has(String(m.id)) && formulaInputs(m.formula).some((slug) => slugs.has(slug)))
    || (widgets as unknown as { metric_ids: number[] | null; settings: never }[]).some((w) => !gone.has(`widgets:${(w as unknown as { id: number }).id}`) && shows(widgetMetricIds(w.metric_ids ?? [], w.settings)))
    || (decks as { id: number; document: unknown; made: unknown }[]).some((d) => !gone.has(`decks:${d.id}`) && shows(allDeckMetricIds(d.document, d.made)))
    || (links as { metric_ids: unknown[] | null }[]).some((l) => shows(l.metric_ids ?? []));
}

/** Holds each changed Hierarchy to the version the Promotion left, and skips it where undoing would reach further than
 * what the Promotion added. Answers the cells to delete and the versions to hold. A skipped Hierarchy keeps its cells. */
async function hierarchies(ws: string, journal: Journal[], skipped: Set<string>, undone: Set<string>, gone: Set<string>) {
  const versions = new Map<string, number>();
  const cells: (Stored & { part: string })[] = [];
  for (const part of new Set(journal.filter((j) => j.part.startsWith("hierarchy:")).map((j) => j.part))) {
    if (skipped.has(part)) continue;
    const mine = journal.filter((j) => j.part === part);
    const tree = mine.find((j) => j.table === "hierarchies");
    if (!tree) continue;
    const id = String(tree.key.id);
    const now = (await db().from("hierarchies").select("version").eq("workspace_id", ws).eq("id", id).maybeSingle().throwOnError()).data;
    const added = (table: string) => mine.filter((j) => j.op === "insert" && j.table === table).map((j) => String(j.key.id));
    const [items, numbers, places] = [added("hierarchy_items"), added("hierarchy_numbers"), new Set(added("hierarchy_memberships"))];
    // An item that something made since sits under stays: deleting it would take those places with it.
    let parents = false;
    for (const some of chunks(items)) {
      const under = (await db().from("hierarchy_memberships").select("id").eq("workspace_id", ws).in("parent_id", some).limit(10000).throwOnError()).data ?? [];
      parents ||= under.some((m) => !places.has(String(m.id)));
    }
    const found = [...await metricsWhere(ws, "hierarchy_item_id", items), ...await metricsWhere(ws, "hierarchy_number_id", numbers)];
    const unique = [...new Map(found.map((c) => [String(c.id), c])).values()];
    if (!now || now.version !== tree.after?.version || parents || await inUse(ws, unique.map((c) => c.id), undone, gone)) {
      skipped.add(part);
      continue;
    }
    versions.set(id, Number(now.version));
    cells.push(...unique.map((c) => ({ ...c, part })));
  }
  return { versions, cells };
}

/** Skips the parts whose earlier formula or Total list could not be written on their own pages today: every input and
 * part must still be one the actor, and the owner of the Metric that shows it, may share. */
async function refuseRestores(actor: Actor, journal: Journal[], metrics: Map<string, Stored>, skipped: Set<string>): Promise<void> {
  const ws = actor.workspaceId;
  const all = await getMetrics(ws);
  const shared = new Map<string, Set<number>>();
  const sharedBy = async (person: string) => shared.get(person) ?? shared.set(person, await shareableBy(ws, person, all)).get(person)!;
  for (const j of journal) {
    if (skipped.has(j.part)) continue;
    if (j.table === "total_parts" && j.op !== "insert") {
      const total = metrics.get(String(j.key.total_id));
      const part = Number(j.key.part_id);
      if (!total || !(await sharedBy(actor.personId)).has(part) || !(await sharedBy(total.owner_id)).has(part)) skipped.add(j.part);
    }
    if (j.table !== "metrics" || j.op !== "update" || !j.before?.formula) continue;
    const m = metrics.get(String(j.key.id));
    // A Total's formula only names its parts, which are checked as such above.
    if (!m || m.total_targets || j.before.total_targets) continue;
    const [opened] = (await openRows("metrics", ws, [{ id: m.id, formula: j.before.formula as string }])) as { formula: string }[];
    try {
      await checkedFormula(actor, m, opened.formula);
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      skipped.add(j.part);
    }
  }
}

/** The operations that take a Promotion back. A part in `skipped` is left as it is, and more are added to it where the
 * rules of its own page would refuse the change; `kept` are archived rather than deleted. */
async function inverse(actor: Actor, journal: Journal[], skipped: Set<string>, confirmOpen: boolean, confirmReveal: boolean): Promise<{ ops: Op[]; kept: Set<string> }> {
  const ws = actor.workspaceId;
  const inserted = journal.filter((j) => j.op === "insert");
  const rows = await metricsWhere(ws, "id", [...new Set(journal.flatMap((j) => (j.table === "metrics" ? [j.key.id] : j.table === "total_parts" ? [j.key.total_id] : [])) as number[])]);
  const metrics = new Map(rows.map((r) => [String(r.id), r]));
  const kept = new Set<string>();
  const ops: Op[] = [];

  // What only the owner does on the pages: the Workflow of a Metric, an open Total's list, deleting and archiving.
  for (const j of journal) {
    const listed = j.table === "total_parts";
    if (j.table !== "metrics" && !listed) continue;
    const m = metrics.get(String(listed ? (j.key.total_id) : j.key.id));
    // A Metric that is not found cannot be checked, so its part stays as it is.
    if (!m) {
      skipped.add(j.part);
      continue;
    }
    const changed = { ...j.before, ...j.after };
    const mine = m.owner_id === actor.personId;
    if (m.total_opened_at && (listed || "total_targets" in changed || j.op === "insert")) {
      if (!mine) skipped.add(j.part);
      else if (!confirmOpen) throw new ConfirmNeeded("A Total here is open to people who do not see every part: confirm that they will see the change.", "open");
    }
    if (!listed && !mine && (j.op === "insert" || "workflow_id" in changed)) skipped.add(j.part);
    if (j.table === "metrics" && j.op === "update" && !(await rangeAllows(ws, j, mine))) skipped.add(j.part);
  }
  await refuseRestores(actor, journal, metrics, skipped);
  await keepSurfaces(actor, journal, skipped, confirmReveal);
  // A cell of a removed number stays archived, as on its own page.
  const back = journal.filter((j) => j.table === "metrics" && j.op === "update" && j.before && "archived_at" in j.before && !j.before.archived_at);
  const gone = await cellsOfRemovedNumbers(ws, back.map((j) => Number(j.key.id)));
  for (const j of back) if (gone.has(Number(j.key.id))) skipped.add(j.part);
  for (const j of inserted) {
    if (j.table === "workflows") {
      const owner = (await db().from("workflows").select("owner_id").eq("workspace_id", ws).eq("id", j.key.id as number).maybeSingle().throwOnError()).data?.owner_id;
      if (owner && owner !== actor.personId) skipped.add(j.part);
    }
  }
  // A new Metric changed since is skipped by the write (compared as it compares): known here, so what it reads stays too.
  for (const some of chunks(inserted.filter((j) => j.table === "metrics").map((j) => Number(j.key.id)))) {
    const now = (await db().from("metrics").select("*").eq("workspace_id", ws).in("id", some).throwOnError()).data ?? [];
    for (const j of inserted) {
      const row = j.table === "metrics" ? now.find((r) => String(r.id) === String(j.key.id)) : undefined;
      if (row && Object.entries(without(j.after)).some(([k, v]) => !isDeepStrictEqual(row[k], v))) skipped.add(j.part);
    }
  }
  // The period stays where anything is kept by it.
  for (const j of journal) {
    if (j.table === "metrics" && j.op === "update" && j.before && "period" in j.before && j.before.period !== j.after?.period && await holdsByPeriod(ws, [Number(j.key.id)])) skipped.add(j.part);
  }
  // Only what really goes may read what goes: a Metric that stays, kept or skipped, keeps its inputs, and they theirs.
  let trees: Awaited<ReturnType<typeof hierarchies>>;
  let stayed: number;
  do {
    stayed = skipped.size + kept.size;
    const made = inserted.filter((j) => j.table === "metrics" && !skipped.has(j.part) && !kept.has(j.part));
    const undone = new Set(made.map((j) => String(j.key.id)));
    // Widgets and Decks this Undo removes do not use anything afterwards.
    const gone = new Set(inserted.filter((j) => (j.table === "widgets" || j.table === "decks") && !skipped.has(j.part)).map((j) => `${j.table}:${j.key.id}`));
    for (const j of made) if (await inUse(ws, [Number(j.key.id)], undone, gone)) kept.add(j.part);
    trees = await hierarchies(ws, journal, skipped, new Set(made.filter((j) => !kept.has(j.part)).map((j) => String(j.key.id))), gone);
  } while (skipped.size + kept.size !== stayed);
  for (const c of trees.cells) ops.push({ part: c.part, table: "metrics", op: "delete", key: { id: c.id }, expect: held(c, ["hierarchy_item_id", "archived_at"]) });
  // A new Workflow that a Metric would still use afterwards stays: deleting it would take its approval away unnoticed.
  for (const j of inserted.filter((x) => x.table === "workflows")) {
    const id = Number(j.key.id);
    const unlinked = (m: Stored) => journal.some((x) => x.table === "metrics" && String(x.key.id) === String(m.id) && !skipped.has(x.part)
      && ((x.op === "insert" && !kept.has(x.part)) || (x.op === "update" && x.after?.workflow_id === id)));
    if ((await metricsWhere(ws, "workflow_id", [id])).some((m) => m.workflow_id === id && !unlinked(m))) skipped.add(j.part);
  }

  for (const j of [...journal].reverse()) {
    if (skipped.has(j.part)) continue;
    // An opening or a new owner in between makes the database leave the Total's list as it is.
    const total = j.table === "total_parts" ? metrics.get(String(j.key.total_id)) : undefined;
    if (total) ops.push({ part: j.part, table: "metrics", op: "check", key: { id: total.id }, expect: held(total, ["owner_id", "total_opened_at"]) });
    const now = j.table === "metrics" ? metrics.get(String(j.key.id)) : undefined;
    // The offered columns are held too: they keep the audience of the values already built from those Offers.
    const offers = Array.isArray(now?.offered_inputs) && now.offered_inputs.length > 0;
    const version = j.table === "hierarchies" ? trees.versions.get(String(j.key.id)) : undefined;
    const expect: Record<string, unknown> = { ...(now ? held(now, ["owner_id", "total_opened_at", "offered_inputs"]) : {}), ...without(j.after), ...(version === undefined ? {} : { version }) };
    if (kept.has(j.part)) {
      if (j.table === "metrics" && j.op === "insert") ops.push({ part: j.part, table: "metrics", op: "update", key: j.key, values: { archived_at: new Date().toISOString(), archived_by: actor.personId }, expect });
      continue;
    }
    if (j.op === "insert") ops.push({ part: j.part, table: j.table, op: "delete", key: j.key, expect });
    else if (j.op === "update") {
      const values = without(j.before);
      // Someone editing the tree meanwhile is told to look again.
      if (version !== undefined) values.version = version + 1;
      // Undo never shrinks them: where the Metric reads offered numbers now, the flag and the entries stay as they are.
      if (offers) {
        delete values.uses_offered_inputs;
        delete values.offered_inputs;
      }
      ops.push({ part: j.part, table: j.table, op: "update", key: j.key, values, expect });
    }
    else ops.push({ part: j.part, table: j.table, op: "insert", values: j.before ?? {} });
  }
  return { ops: ops.filter((o) => o.op !== "update" || Object.keys(o.values ?? {}).length), kept };
}

/** Whether the range and targets this would put back pass the rules of the Metric's page: only the owner changes the
 * allowed range, and no target lies outside it. */
async function rangeAllows(ws: string, j: Journal, mine: boolean): Promise<boolean> {
  const moved = Object.keys(j.before ?? {}).filter((k) => !isDeepStrictEqual(j.before![k], j.after?.[k]));
  if (!moved.some((k) => /^(allowed|target)_(min|max)/.test(k))) return true;
  if (!mine && moved.some((k) => k.startsWith("allowed_"))) return false;
  const now = (await db().from("metrics").select("*").eq("workspace_id", ws).eq("id", j.key.id as number).single().throwOnError()).data!;
  const [next] = (await openRows("metrics", ws, [{ ...now, ...j.before }])) as { id: number; target_min: number | null; target_max: number | null; allowed_min: number | null; allowed_max: number | null }[];
  try {
    await assertRanges(ws, next);
  } catch (e) {
    if (e instanceof Refused) return false;
    throw e;
  }
  return true;
}

async function keepDeleted(ws: string, ops: Op[]): Promise<void> {
  const ids = ops.filter((o) => o.table === "metrics" && o.op === "delete").map((o) => Number(o.key!.id));
  if (!ids.length) return;
  const [readers, rows] = await Promise.all([readersNow(ws, await getMetrics(ws), ids), metricsWhere(ws, "id", ids)]);
  for (const m of rows) await keepForSnapshots(ws, { id: m.id, totalOpen: Boolean(m.total_opened_at) }, readers.get(m.id) ?? []);
}

/** Takes back a Promotion into the actor's Workspace. Returns the names of the parts left as they are, and of those
 * archived; a part the person does not see is not named. */
export async function undoPromotion(actor: Actor, promotionId: string, opts: { confirmOpen?: boolean; confirmReveal?: boolean } = {}): Promise<{ skipped: string[]; archived: string[] }> {
  refuseInDemo(actor);
  await assertOwner(actor);
  if (typeof promotionId !== "string" || !UUID.test(promotionId)) throw new Refused("That Promotion was not found.");
  const ws = actor.workspaceId;
  return paced(actor, async () => {
    const { data } = await db().from("promotions").select("id, source_workspace_id, parts, journal, undone_at").eq("id", promotionId).eq("target_workspace_id", ws).maybeSingle().throwOnError();
    const record = data as unknown as Row | null;
    if (!record) throw new Refused("That Promotion was not found.");
    if (record.undone_at) throw new Refused("That Promotion is already undone.");
    if (!(await newest(ws)).has(record.id)) throw new Refused(`Only the last ${UNDOABLE} Promotions can be undone.`);
    // Names before the write: a part that is deleted has none afterwards.
    const names = await readSide(actor);
    const nameOf = (part: string) => {
      const [kind, lineage] = part.split(":") as [PromotionKind, string];
      const p = names.parts.get(refOf(kind, lineage));
      return p?.seen && !p.covers ? p.name : "A part";
    };

    // As on the parts' own pages: what the person does not see, or may not change, stays as it is.
    const refused = new Set(record.parts.flatMap((p) => {
      const now = names.parts.get(refOf(p.kind, p.lineage));
      return now?.seen && !now.covers && !now.locked ? [] : [partKey(p.kind, p.lineage)];
    }));
    const { ops, kept } = await inverse(actor, record.journal, refused, opts.confirmOpen === true, opts.confirmReveal === true);
    // As a deletion on the Metric's page does: who sees a Metric now keeps it in past Snapshots (spec 0065).
    await keepDeleted(ws, ops);
    // Archiving and bringing back are part of the write, so an undo is all or nothing and can be tried again.
    const restoring = ops.filter((o) => o.table === "metrics" && o.op === "update" && o.values && "archived_at" in o.values && !o.values.archived_at);
    const archiving = ops.filter((o) => o.table === "metrics" && o.op === "update" && o.values?.archived_at);
    const changed: { id: number; name: string }[] = [];
    for (const o of [...restoring, ...archiving]) changed.push(await archivableMetric(actor, Number(o.key!.id)));
    if (restoring.length) await beforeRestore(ws);
    await stopWaiting(archiving.map((o) => Number(o.key!.id)));
    const done = await write(ws, ops, { undo: record.id, by: actor.personId });
    const skipped = new Set([...refused, ...done.skipped]);

    for (const o of [...restoring, ...archiving]) {
      const m = changed.find((x) => x.id === Number(o.key!.id));
      if (!m || skipped.has(o.part)) continue;
      await (o.values!.archived_at ? afterArchived : afterRestored)(actor, m);
    }

    for (const p of record.parts) {
      const key = partKey(p.kind, p.lineage);
      if (skipped.has(key)) continue;
      // The next preview compares these as if they had not been promoted.
      if (record.source_workspace_id) await dropBase(record.source_workspace_id, ws, p.kind, p.lineage);
      const entry = record.journal.find((j) => j.part === key && ["metrics", "workflows", "hierarchies", "dashboards", "widgets", "decks", "team_templates", "themes", "view_designs"].includes(j.table));
      if (["dashboard", "deck", "template", "theme", "analysis"].includes(p.kind) && entry) {
        await surfaceUndone(actor, p.kind, record.journal.filter((j) => j.part === key));
        continue;
      }
      if (p.action === "archived" || !entry || entry.op !== "update") continue;
      const id = entry.key.id as string;
      if (p.kind === "metric") {
        if (entry.before && "workflow_id" in entry.before) {
          await stopWaiting([Number(id)]);
          if (!entry.before.workflow_id) await releaseRunningTotals([Number(id)]);
        }
        await recordVersion("metric", Number(id), actor.personId, { message: "Promotion undone", always: true });
        if (entry.before && "formula" in entry.before) await recomputeCalculatedMetric(Number(id));
      } else if (p.kind === "workflow") {
        await recordVersion("workflow", Number(id), actor.personId, { message: "Promotion undone" });
      } else if (p.kind === "hierarchy") {
        await createMissingCells(actor, id);
        const open = (await openRows("hierarchy_numbers", ws, (await db().from("hierarchy_numbers").select("id, name, unit, period").eq("workspace_id", ws).eq("hierarchy_id", id).is("removed_at", null).throwOnError()).data ?? [])) as { id: string; name: string; unit: string; period: Period }[];
        for (const n of open) await rewriteCells(actor, n.id, { name: n.name, unit: n.unit, period: n.period });
      }
    }

    const { data: both } = await db().from("workspaces").select("id, name").in("id", [ws, record.source_workspace_id ?? ws]).throwOnError();
    for (const w of both ?? []) {
      await audit({ workspaceId: w.id as string, personId: actor.personId, role: "owner" }, { kind: "promotion.undone", object: { type: "workspace", id: w.id as string, name: w.name as string }, details: { parts: record.parts.length, skipped: skipped.size } });
    }
    return { skipped: [...skipped].map(nameOf), archived: [...kept].filter((k) => !skipped.has(k)).map(nameOf) };
  });
}
