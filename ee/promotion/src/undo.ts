// Promotion (spec 0136, ticket #3659): the history of Promotions and Undo. Undo puts back the definitions the target had,
// from the record's journal. A part that was changed again since stays as it is and is named; a new Metric with values is
// archived rather than deleted; values, Value Notes and approvals always stay. It needs no plan.
import { Forbidden, Refused, type Actor } from "@ziffr/core/actor";
import { restoreMetric } from "@ziffr/core/archived-metrics";
import { audit } from "@ziffr/core/audit-log";
import { recomputeCalculatedMetric } from "@ziffr/core/calculated-values";
import { db } from "@ziffr/core/db";
import { refuseInDemo } from "@ziffr/core/demo";
import { createMissingCells, rewriteCells } from "@ziffr/core/hierarchy-cells";
import { releaseRunningTotals, stopWaiting } from "@ziffr/core/lock-wait";
import { openRows } from "@ziffr/core/sealed-columns";
import type { Period } from "@ziffr/core/types";
import { personBlockedIn } from "@ziffr/core/user-block";
import { recordVersion } from "@ziffr/core/versions";
import { paced } from "./access";
import { dropBase } from "./bases";
import { readSide, refOf } from "./definitions";
import type { PromotionKind } from "./kinds";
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

async function assertOwner(actor: Actor): Promise<void> {
  if (actor.key || actor.viaKey || !actor.personId) throw new Forbidden("A key cannot promote.");
  const { data } = await db().from("memberships").select("role").eq("workspace_id", actor.workspaceId).eq("user_id", actor.personId).maybeSingle().throwOnError();
  if (data?.role !== "owner" || (await personBlockedIn(actor.personId, actor.workspaceId))) throw new Forbidden("Only an Owner of the Workspace does this.");
}

/** The ids of the newest Promotions into a Workspace, which can still be undone. */
async function newest(workspaceId: string): Promise<Set<string>> {
  const { data } = await db().from("promotions").select("id").eq("target_workspace_id", workspaceId).order("seq", { ascending: false }).limit(UNDOABLE).throwOnError();
  return new Set((data ?? []).map((r) => r.id as string));
}

/** The Promotions into and from the actor's Workspace, newest first. Owners only. */
export async function listPromotions(actor: Actor): Promise<PromotionRecord[]> {
  await assertOwner(actor);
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
      other: (workspaces.data?.find((w) => w.id === other)?.name as string | undefined) ?? null,
      // Lineages stay on the server: only the name of the part here leaves it.
      parts: r.parts.map((p) => ({ kind: p.kind, action: p.action, name: seenName(refOf(p.kind, p.lineage)) })),
      undoneAt: r.undone_at,
      undoable: into && !r.undone_at && may.has(r.id),
    };
  });
}

const without = (row: Record<string, unknown> | null) => Object.fromEntries(Object.entries(row ?? {}).filter(([k]) => !PASSING.has(k)));

type Stored = { id: number; owner_id: string; total_opened_at: string | null; workflow_id: number | null };

/** Whether a Metric this Promotion made holds values or is used by something made since. */
async function inUse(ws: string, id: number, undone: Set<string>): Promise<boolean> {
  const [values, submitters, totals, derived, widgets, links] = await Promise.all([
    db().from("observations").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("metric_id", id).throwOnError(),
    db().from("metric_submitters").select("metric_id", { count: "exact", head: true }).eq("metric_id", id).throwOnError(),
    db().from("total_parts").select("total_id").eq("workspace_id", ws).eq("part_id", id).throwOnError(),
    db().from("metrics").select("id, formula").eq("workspace_id", ws).not("formula", "is", null).throwOnError(),
    db().from("widgets").select("metric_ids").eq("workspace_id", ws).contains("metric_ids", [id]).throwOnError(),
    db().from("view_links").select("metric_ids").eq("workspace_id", ws).is("revoked_at", null).contains("metric_ids", [id]).throwOnError(),
  ]);
  const slug = (await db().from("metrics").select("slug").eq("workspace_id", ws).eq("id", id).maybeSingle().throwOnError()).data?.slug as string | undefined;
  const readers = (await openRows("metrics", ws, derived.data ?? [])) as { id: number; formula: string }[];
  return Boolean(values.count || submitters.count || widgets.data?.length || links.data?.length
    || totals.data?.some((t) => !undone.has(String(t.total_id)))
    || readers.some((m) => !undone.has(String(m.id)) && m.formula.includes(`{${slug}}`)));
}

/** The cells of the items and numbers this Promotion added to a Hierarchy, and whether any holds a value. */
async function addedCells(ws: string, journal: Journal[], part: string) {
  const added = (table: string) => journal.filter((j) => j.part === part && j.op === "insert" && j.table === table).map((j) => String(j.key.id));
  const [items, numbers] = [added("hierarchy_items"), added("hierarchy_numbers")];
  const read = (column: string, ids: string[]) => (ids.length ? db().from("metrics").select("id, hierarchy_item_id, archived_at").eq("workspace_id", ws).in(column, ids).throwOnError().then((r) => r.data ?? []) : Promise.resolve([]));
  const cells = [...await read("hierarchy_item_id", items), ...await read("hierarchy_number_id", numbers)];
  const unique = [...new Map(cells.map((c) => [String(c.id), c])).values()];
  const holding = unique.length ? (await db().from("observations").select("id", { count: "exact", head: true }).eq("workspace_id", ws).in("metric_id", unique.map((c) => c.id)).throwOnError()).count : 0;
  return { cells: unique, holding: Boolean(holding) };
}

/** The operations that take a Promotion back. A part in `skipped` is left as it is, and more are added to it where the
 * rules of its own page would refuse the change; `kept` are archived rather than deleted. */
async function inverse(actor: Actor, journal: Journal[], skipped: Set<string>, confirmOpen: boolean): Promise<{ ops: Op[]; kept: Set<string> }> {
  const ws = actor.workspaceId;
  const rows = ((await db().from("metrics").select("id, owner_id, total_opened_at, workflow_id").eq("workspace_id", ws).limit(100000).throwOnError()).data ?? []) as Stored[];
  const metrics = new Map(rows.map((r) => [String(r.id), r]));
  const inserted = journal.filter((j) => j.op === "insert");
  const madeMetrics = new Set(inserted.filter((j) => j.table === "metrics").map((j) => String(j.key.id)));
  const kept = new Set<string>();
  const ops: Op[] = [];

  // What only the owner does on the pages: the Workflow of a Metric, an open Total's list, deleting and archiving.
  for (const j of journal) {
    const listed = j.table === "total_parts";
    if (j.table !== "metrics" && !listed) continue;
    const m = metrics.get(String(listed ? (j.key.total_id) : j.key.id));
    if (!m) continue;
    const changed = { ...j.before, ...j.after };
    const mine = m.owner_id === actor.personId;
    if (m.total_opened_at && (listed || "total_targets" in changed || j.op === "insert")) {
      if (!mine) skipped.add(j.part);
      else if (!confirmOpen) throw new Refused("A Total here is open to people who do not see every part: confirm that they will see the change.");
    }
    if (!listed && !mine && (j.op === "insert" || "workflow_id" in changed)) skipped.add(j.part);
  }
  for (const j of inserted) {
    if (j.table === "workflows") {
      const owner = (await db().from("workflows").select("owner_id").eq("workspace_id", ws).eq("id", j.key.id as number).maybeSingle().throwOnError()).data?.owner_id;
      if (owner && owner !== actor.personId) skipped.add(j.part);
    }
    if (j.table === "metrics" && !skipped.has(j.part) && await inUse(ws, Number(j.key.id), madeMetrics)) kept.add(j.part);
  }
  // A Hierarchy whose added items or numbers hold values stays as it is, with those cells archived: nothing cascades.
  for (const part of new Set(inserted.filter((j) => j.table === "hierarchy_items" || j.table === "hierarchy_numbers").map((j) => j.part))) {
    if (skipped.has(part)) continue;
    const { cells, holding } = await addedCells(ws, journal, part);
    if (holding) skipped.add(part);
    for (const c of cells) {
      const expect = held(c, ["hierarchy_item_id", "archived_at"]);
      if (!holding) ops.push({ part: `cells:${part}`, table: "metrics", op: "delete", key: { id: c.id }, expect });
      else if (!c.archived_at) ops.push({ part: `cells:${part}`, table: "metrics", op: "update", key: { id: c.id }, values: { archived_at: new Date().toISOString() }, expect });
    }
  }
  // A new Workflow that a Metric would still use afterwards stays: deleting it would take its approval away unnoticed.
  for (const j of inserted.filter((x) => x.table === "workflows")) {
    const id = Number(j.key.id);
    const unlinked = (m: Stored) => journal.some((x) => x.table === "metrics" && String(x.key.id) === String(m.id) && !skipped.has(x.part)
      && ((x.op === "insert" && !kept.has(x.part)) || (x.op === "update" && x.after?.workflow_id === id)));
    if (rows.some((m) => m.workflow_id === id && !unlinked(m))) skipped.add(j.part);
  }

  for (const j of [...journal].reverse()) {
    if (skipped.has(j.part)) continue;
    const now = j.table === "metrics" ? metrics.get(String(j.key.id)) : undefined;
    const expect = { ...(now ? held(now, ["owner_id", "total_opened_at"]) : {}), ...without(j.after) };
    if (kept.has(j.part)) {
      if (j.table === "metrics" && j.op === "insert") ops.push({ part: j.part, table: "metrics", op: "update", key: j.key, values: { archived_at: new Date().toISOString() }, expect });
      continue;
    }
    if (j.op === "insert") ops.push({ part: j.part, table: j.table, op: "delete", key: j.key, expect });
    else if (j.op === "update") ops.push({ part: j.part, table: j.table, op: "update", key: j.key, values: without(j.before), expect });
    else ops.push({ part: j.part, table: j.table, op: "insert", values: j.before ?? {} });
  }
  return { ops: ops.filter((o) => o.op !== "update" || Object.keys(o.values ?? {}).length), kept };
}

/** Takes back a Promotion into the actor's Workspace. Returns the names of the parts left as they are, and of those
 * archived; a part the person does not see is not named. */
export async function undoPromotion(actor: Actor, promotionId: string, opts: { confirmOpen?: boolean } = {}): Promise<{ skipped: string[]; archived: string[] }> {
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
    const { ops, kept } = await inverse(actor, record.journal, refused, opts.confirmOpen === true);
    const done = await write(ws, ops, { undo: record.id, by: actor.personId });
    const skipped = new Set([...refused, ...done.skipped.filter((k) => !k.startsWith("cells:"))]);

    for (const p of record.parts) {
      const key = partKey(p.kind, p.lineage);
      if (skipped.has(key)) continue;
      // The next preview compares these as if they had not been promoted.
      if (record.source_workspace_id) await dropBase(record.source_workspace_id, ws, p.kind, p.lineage);
      const entry = record.journal.find((j) => j.part === key && ["metrics", "workflows", "hierarchies"].includes(j.table));
      if (p.action === "archived") {
        const m = (await db().from("metrics").select("id").eq("workspace_id", ws).eq("lineage_id", p.lineage).maybeSingle().throwOnError()).data;
        if (m) await restoreMetric(actor, Number(m.id));
      }
      if (!entry || entry.op !== "update") continue;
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
