/**
 * Submitters (GLOSSARY: Submitter) of many Hierarchy cells at once (GLOSSARY: Hierarchy cell; spec 0131): the same Tokens,
 * held-back messages and Audit Log lines as on a single Metric, written in batches. Which cells, and whether the plan
 * allows it, is decided in ee/hierarchies. Owners and Admins, as persons. Nothing is sent to anyone: unlike adding one
 * Submitter, no first Prompt goes out. No Version is recorded, since a Metric's Version holds no Submitters.
 */
import { Forbidden, assertCan, type Actor } from "./actor";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { assertSubmittersIn, auditSubmitters, newSubmitterToken, submitterBatch, submitterIds, withdrawSubmitters, type SubmitterChange } from "./metrics";
import { openRows } from "./sealed-columns";
import { personBlockedIn } from "./user-block";

/** What a change does: how many cells change, and how many Submitters are added or removed over all of them. */
export type CellSubmitterChange = { cells: number; submitters: number };

type Cell = { id: number; name: string };

/** The role is read, not taken on trust. */
async function assertAdminPerson(actor: Actor): Promise<void> {
  refuseInDemo(actor);
  assertCan(actor, "create");
  if (!actor.key && !actor.viaKey && actor.personId) {
    const { data } = await db().from("memberships").select("role").eq("workspace_id", actor.workspaceId).eq("user_id", actor.personId).maybeSingle().throwOnError();
    if ((data?.role === "owner" || data?.role === "admin") && !(await personBlockedIn(actor.personId, actor.workspaceId))) return;
  }
  throw new Forbidden("Only an Owner or an Admin can set Submitters on a Hierarchy.");
}

/** Works out, and with `apply` makes, the change for these cells. Only Hierarchy cells of the Workspace count; an id that
 * is anything else is left out. Archived cells are left out of an addition, not of a removal (they may be brought back). */
export async function changeCellSubmitters(actor: Actor, metricIds: readonly number[], personIds: unknown, options: { remove: boolean; apply: boolean }): Promise<CellSubmitterChange> {
  await assertAdminPerson(actor);
  const ws = actor.workspaceId;
  const ids = submitterIds(personIds);
  if (!ids.length) return { cells: 0, submitters: 0 };
  // Someone who has left the Workspace can still be taken off.
  if (!options.remove) await assertSubmittersIn(actor, ids);
  const wanted = [...new Set(metricIds)].filter((n) => Number.isInteger(n));
  const size = submitterBatch(ids.length);
  const changed: SubmitterChange[] = [];
  const kind = options.remove ? "metric.submitter_removed" : "metric.submitter_added";
  try {
    for (let from = 0; from < wanted.length; from += size) {
      let query = db().from("metrics").select("id, name").eq("workspace_id", ws).not("hierarchy_item_id", "is", null).in("id", wanted.slice(from, from + size));
      if (!options.remove) query = query.is("archived_at", null);
      const { data: rows } = await query.throwOnError();
      const cells = (await openRows("metrics", ws, rows ?? [])) as Cell[];
      if (!cells.length) continue;
      const batch = cells.map((c) => c.id);
      const { data: has } = await db().from("tokens").select("metric_id, submitter_id").eq("workspace_id", ws).in("metric_id", batch).in("submitter_id", ids).is("stands_in_for", null).throwOnError();
      const holds = new Set((has ?? []).map((t) => `${t.metric_id} ${t.submitter_id}`));
      // For an addition the pairs that are missing, for a removal the pairs that are there.
      let pairs = cells.flatMap((c) => ids.filter((p) => holds.has(`${c.id} ${p}`) === options.remove).map((p) => ({ cell: c, person: p })));
      const record = () => changed.push(...pairs.map((p) => ({ metric: p.cell, personId: p.person, ...(options.remove ? {} : { askNow: false }) })));
      if (options.apply && options.remove) {
        await withdrawSubmitters(ws, batch, ids, (gone) => {
          const went = new Set(gone.map((t) => `${t.metric_id} ${t.submitter_id}`));
          pairs = cells.flatMap((c) => ids.filter((p) => went.has(`${c.id} ${p}`)).map((p) => ({ cell: c, person: p })));
          record();
        });
        continue;
      } else if (options.apply && pairs.length) {
        const { error } = await db().from("tokens").insert(pairs.map((p) => newSubmitterToken(p.cell.id, p.person)));
        if (error) throw new Error("Not every item's Submitters could be added. Run it again: what is there already is left as it is.");
      }
      record();
    }
  } finally {
    // What was written is recorded also when a later batch fails.
    if (options.apply) await auditSubmitters(actor, kind, changed);
  }
  return { cells: new Set(changed.map((c) => c.metric.id)).size, submitters: changed.length };
}
