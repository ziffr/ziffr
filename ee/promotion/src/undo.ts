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
import { stopWaiting } from "@ziffr/core/lock-wait";
import { openRows } from "@ziffr/core/sealed-columns";
import type { Period } from "@ziffr/core/types";
import { personBlockedIn } from "@ziffr/core/user-block";
import { recordVersion } from "@ziffr/core/versions";
import { paced } from "./access";
import { dropBase } from "./bases";
import { readSide, refOf } from "./definitions";
import type { PromotionKind } from "./kinds";
import { partKey, write, type Journal, type Op, type RecordedPart } from "./write";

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
      parts: r.parts.map((p) => ({ kind: p.kind, action: p.action, name: side.parts.get(refOf(p.kind, p.lineage))?.name ?? null })),
      undoneAt: r.undone_at,
      undoable: into && !r.undone_at && may.has(r.id),
    };
  });
}

const without = (row: Record<string, unknown> | null) => Object.fromEntries(Object.entries(row ?? {}).filter(([k]) => !PASSING.has(k)));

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

/** The operations that take a Promotion back, and the Metrics to archive instead of deleting. */
async function inverse(ws: string, journal: Journal[]): Promise<{ ops: Op[]; kept: Set<string> }> {
  const inserted = journal.filter((j) => j.op === "insert");
  const madeMetrics = new Set(inserted.filter((j) => j.table === "metrics").map((j) => String(j.key.id)));
  const kept = new Set<string>();
  const ops: Op[] = [];
  for (const j of inserted.filter((x) => x.table === "metrics")) {
    if (await inUse(ws, Number(j.key.id), madeMetrics)) kept.add(j.part);
  }
  // A Hierarchy made here takes its cells along, unless one holds a value: then it stays, with its cells archived.
  for (const j of inserted.filter((x) => x.table === "hierarchies")) {
    const items = (await db().from("hierarchy_items").select("id").eq("workspace_id", ws).eq("hierarchy_id", j.key.id as string).throwOnError()).data ?? [];
    const cells = items.length ? ((await db().from("metrics").select("id, archived_at").eq("workspace_id", ws).in("hierarchy_item_id", items.map((i) => i.id)).throwOnError()).data ?? []) : [];
    const values = cells.length ? (await db().from("observations").select("id", { count: "exact", head: true }).eq("workspace_id", ws).in("metric_id", cells.map((c) => c.id)).throwOnError()).count : 0;
    if (values) kept.add(j.part);
    for (const c of cells) {
      if (!values) ops.push({ part: j.part, table: "metrics", op: "delete", key: { id: c.id } });
      else if (!c.archived_at) ops.push({ part: j.part, table: "metrics", op: "update", key: { id: c.id }, values: { archived_at: new Date().toISOString() } });
    }
  }
  for (const j of [...journal].reverse()) {
    if (kept.has(j.part)) {
      if (j.table === "metrics" && j.op === "insert") ops.push({ part: j.part, table: "metrics", op: "update", key: j.key, values: { archived_at: new Date().toISOString() }, expect: without(j.after) });
      continue;
    }
    if (j.op === "insert") ops.push({ part: j.part, table: j.table, op: "delete", key: j.key, expect: without(j.after) });
    else if (j.op === "update") ops.push({ part: j.part, table: j.table, op: "update", key: j.key, values: without(j.before), expect: without(j.after) });
    else ops.push({ part: j.part, table: j.table, op: "insert", values: j.before ?? {} });
  }
  return { ops: ops.filter((o) => o.op !== "update" || Object.keys(o.values ?? {}).length), kept };
}

/** Takes back a Promotion into the actor's Workspace. Returns the names of the parts left as they are. */
export async function undoPromotion(actor: Actor, promotionId: string): Promise<{ skipped: string[]; archived: string[] }> {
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
      return names.parts.get(refOf(kind, lineage))?.name ?? "A part";
    };

    const { ops, kept } = await inverse(ws, record.journal);
    const done = await write(ws, ops, { undo: record.id, by: actor.personId });
    const skipped = new Set(done.skipped);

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
        if (entry.before && "workflow_id" in entry.before) await stopWaiting([Number(id)]);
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
