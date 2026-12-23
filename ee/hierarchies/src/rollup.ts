// Which figure of an upper item rolls up (GLOSSARY: Hierarchy Number, Added-up figure, Own figure; spec 0131): per number
// and from a period on, the level above adds up what is below (the default) or each item's own figure where given. Only
// Owners and Admins, as persons, change it; the database then works the sums out again. Ziffr Business License, see ../../LICENSE.
import { Refused, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { assertFeature } from "@ziffr/core/feature-access";
import { yearStartOf } from "@ziffr/core/fiscal-year";
import { periodStart } from "@ziffr/core/periods";
import type { Period } from "@ziffr/core/types";
import { record } from "./hierarchies";
import { assertNumber } from "./numbers";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** One change of the setting: from this period start on, own figures count above, or what is below. */
export type RollUpChange = { fromPeriod: string; ownCounts: boolean };

/** Whether own figures count above in the period that starts on this day: the latest change at or before it. Pure. */
export function ownCountsAt(changes: readonly RollUpChange[], start: string): boolean {
  let at: RollUpChange | null = null;
  for (const c of changes) if (c.fromPeriod <= start && (!at || c.fromPeriod > at.fromPeriod)) at = c;
  return at?.ownCounts ?? false;
}

/** The changes of one number's setting, or of every number of a Workspace. Internal reads for this package: no Actor, no check. */
export async function rollUpChanges(workspaceId: string, numberIds?: readonly string[]): Promise<Map<string, RollUpChange[]>> {
  const out = new Map<string, RollUpChange[]>();
  for (let from = 0; ; from += 1000) {
    let q = db().from("hierarchy_rollups").select("number_id, from_period, own_counts").eq("workspace_id", workspaceId);
    if (numberIds) q = q.in("number_id", [...numberIds]);
    const { data, error } = await q.order("number_id").order("from_period").range(from, from + 999);
    if (error) throw new Error("The Hierarchy could not be read.");
    for (const r of (data ?? []) as { number_id: string; from_period: string; own_counts: boolean }[]) {
      out.set(r.number_id, [...(out.get(r.number_id) ?? []), { fromPeriod: r.from_period, ownCounts: r.own_counts }]);
    }
    if ((data ?? []).length < 1000) return out;
  }
}

/** The changes of each added-up number of a Hierarchy, the earliest first. Owners and Admins only (the check is `assertNumber`'s). */
export async function listRollUps(actor: Actor, hierarchyId: unknown, numberIds: readonly string[]): Promise<Record<string, RollUpChange[]>> {
  if (!numberIds.length) return {};
  // Every number named must be one of this Hierarchy's, which also checks who is asking.
  const { numbers } = await assertNumber(actor, hierarchyId, numberIds[0]);
  const mine = numberIds.filter((id) => numbers.some((n) => n.id === id));
  return Object.fromEntries(await rollUpChanges(actor.workspaceId, mine));
}

/** Says from which period on which figure rolls up, for one added-up number, for every item. It takes the place of
 * changes made for later periods. Owners and Admins only, on a plan with Hierarchies; written in the Audit Log. */
export async function setRollUp(actor: Actor, input: { hierarchyId: unknown; numberId: unknown; ownCounts: unknown; from: unknown }): Promise<void> {
  const { hierarchyId, number } = await assertNumber(actor, input.hierarchyId, input.numberId);
  await assertFeature(actor, "hierarchies");
  if (number.rule !== "added_up") throw new Refused("Only a number that is added up has this setting.");
  if (typeof input.ownCounts !== "boolean") throw new Refused("Choose which figure counts above.");
  const day = typeof input.from === "string" && DAY.test(input.from) && !Number.isNaN(Date.parse(input.from)) && input.from >= "2000-01-01" && input.from <= "2100-01-01" ? input.from : null;
  if (!day) throw new Refused("Choose the period it applies from.");
  const from = periodStart(day, number.period as Period, await yearStartOf(actor.workspaceId));
  const ws = actor.workspaceId;
  const changes = (await rollUpChanges(ws, [number.id])).get(number.id) ?? [];
  // The new change takes the place of those from this period on; none is stored where what came before already says it.
  const earlier = changes.filter((c) => c.fromPeriod < from);
  const needed = ownCountsAt(earlier, from) !== input.ownCounts;
  // Already so from then on: nothing to change, nothing to log.
  if (needed ? changes.length === earlier.length + 1 && changes.at(-1)!.fromPeriod === from && changes.at(-1)!.ownCounts === input.ownCounts : changes.length === earlier.length) return;
  await db().from("hierarchy_rollups").delete().eq("workspace_id", ws).eq("number_id", number.id).gte("from_period", from).throwOnError();
  if (needed) await db().from("hierarchy_rollups").insert({ workspace_id: ws, number_id: number.id, from_period: from, own_counts: input.ownCounts, created_by: actor.personId }).throwOnError();
  await record(actor, "hierarchy.rollup_changed", { hierarchy: hierarchyId, number: number.id, from, counts: input.ownCounts ? "own figure where given" : "what is below" });
}
