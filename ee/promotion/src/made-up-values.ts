// Made-up values (GLOSSARY: Made-up Value; spec 0136): an Owner of a Workspace that holds what goes out fills chosen
// Metrics with values that look real, to try screens and messages, and removes them again. Live values are never copied.
import { randomInt } from "node:crypto";
import { type Actor } from "@ziffr/core/actor";
import { audit } from "@ziffr/core/audit-log";
import { db } from "@ziffr/core/db";
import { assertFeature } from "@ziffr/core/feature-access";
import { yearStartOf } from "@ziffr/core/fiscal-year";
import { holdOf } from "@ziffr/core/held-sending";
import { assertHoldOwner } from "@ziffr/core/held-sending-settings";
import { seenMetrics } from "@ziffr/core/pack-export";
import { periodStart, shiftPeriod } from "@ziffr/core/periods";
import { written } from "@ziffr/core/record-value";
import { reserveIds } from "@ziffr/core/sealed-columns";
import type { Metric } from "@ziffr/core/types";
import { workspaceToday } from "@ziffr/core/workspace-clock";
import { workspaceCipher } from "@ziffr/core/workspace-keys";

/** How many periods back are filled. */
export const MADE_UP_PERIODS = 12;
/** How many Metrics can be filled at once. */
export const MADE_UP_METRICS_MAX = 50;

/** Whether values can be made up for a Metric: a Number that is entered, not calculated, not archived, and no Hierarchy cell. */
export const canMakeUp = (m: Metric): boolean => !m.archived_at && !m.formula && m.kind !== "rating" && !m.hierarchy_cell && !m.hierarchy_item_id && !m.offered_inputs?.length;

/** The Metrics of the actor's Workspace that can be filled. */
export async function metricsToMakeUp(actor: Actor): Promise<{ id: number; name: string }[]> {
  await assertHoldOwner(actor);
  return [...(await seenMetrics(actor)).values()].filter(canMakeUp).map((m) => ({ id: m.id, name: m.name })).sort((a, b) => a.name.localeCompare(b.name));
}

/** Fills the past periods of the chosen Metrics that have no value with made-up ones. Returns how many values were made.
 * No Workflow, Webhook or Alert is started by them. */
export async function fillMadeUpValues(actor: Actor, metricIds: unknown, now = new Date()): Promise<number> {
  await assertHoldOwner(actor);
  await assertFeature(actor, "promotion");
  if (!(await holdOf(actor.workspaceId)).set) throw new Error("Made-up values are for a Workspace that holds what goes out.");
  if (!Array.isArray(metricIds) || !metricIds.length || metricIds.length > MADE_UP_METRICS_MAX || metricIds.some((m) => !Number.isSafeInteger(m))) throw new Error(`Choose 1 to ${MADE_UP_METRICS_MAX} Metrics.`);
  const chosen = [...(await seenMetrics(actor)).values()].filter((m) => (metricIds as number[]).includes(m.id) && canMakeUp(m));
  if (chosen.length !== new Set(metricIds).size) throw new Error("Values cannot be made up for one of these Metrics.");
  const yearStart = await yearStartOf(actor.workspaceId);
  // The Workspace's own day, so the newest filled period is the last one that has ended there.
  const today = new Date(`${await workspaceToday(actor.workspaceId, now)}T00:00:00`);
  let made = 0;
  for (const metric of chosen) {
    const current = periodStart(today, metric.period, yearStart);
    const periods = Array.from({ length: MADE_UP_PERIODS }, (_, i) => shiftPeriod(current, metric.period, -(i + 1)));
    const { data, error } = await db().from("observations").select("period_start").eq("workspace_id", actor.workspaceId).eq("metric_id", metric.id).in("period_start", periods);
    if (error) throw new Error("The values could not be read.");
    const taken = new Set((data ?? []).map((r) => String(r.period_start).slice(0, 10)));
    let value = randomInt(60, 90);
    const rows = periods.reverse().filter((p) => !taken.has(p)).map((period_start) => {
      value = Math.min(99, Math.max(10, value + randomInt(-6, 9)));
      return { metric_id: metric.id, period_start, value, submitter_id: actor.personId, source: "web_form", made_up: true };
    });
    if (rows.length) {
      // Sealed as any value taken in is (replace-value.ts).
      const cipher = await workspaceCipher(actor.workspaceId);
      const ids = await reserveIds("observations", rows.length);
      await db().from("observations").insert(rows.map((r, i) => {
        const sealed = written(cipher, "observations", ids[i]!, r.value);
        return { ...r, id: ids[i]!, value: sealed.value, value_sealed: sealed.value_sealed };
      })).throwOnError();
    }
    made += rows.length;
  }
  if (made) await audit(actor, { kind: "workspace.made_up_filled", object: { type: "workspace", id: actor.workspaceId }, details: { values: made, metrics: chosen.length } });
  return made;
}
