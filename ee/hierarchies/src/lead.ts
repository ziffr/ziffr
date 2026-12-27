// The lead of an upper item of a Hierarchy (GLOSSARY: Hierarchy, Hierarchy Number, Hierarchy cell, Prompt; spec 0131):
// what is below, said in the question for their own figure and only to someone who may see every part of it, whether it
// is all in (when the question goes), and, where a number says so, one message per item and period that everything is in.
// Ziffr never records the sum as anyone's figure.
// Ziffr Business License, see ../../LICENSE.
import { Forbidden, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { deliverNotice } from "@ziffr/core/deliveries";
import { featureAccess } from "@ziffr/core/feature-access";
import { yearStartFor } from "@ziffr/core/fiscal-year";
import { formatValue } from "@ziffr/core/format";
import { childrenIn } from "@ziffr/core/hierarchy-access";
import { registerHierarchyLead } from "@ziffr/core/hierarchy-lead-hook";
import { normalizeMetric } from "@ziffr/core/metric-row";
import { periodLabel, periodStart, shiftPeriod } from "@ziffr/core/periods";
import { openRows } from "@ziffr/core/sealed-columns";
import type { Metric, Period } from "@ziffr/core/types";
import { workspaceToday } from "@ziffr/core/workspace-clock";
import { numberStyleOf } from "@ziffr/core/workspace-settings";
import { allBelowIn, getSums, type ItemSum } from "./sums";

type Place = { hierarchy_id: string; item_id: string; parent_id: string | null; from_month: string; last_month: string | null };
type Cell = { metric: Metric; itemId: string; numberId: string; hierarchyId: string; places: Place[] };

const planned = async (ws: string) => (await featureAccess({ workspaceId: ws } as Actor, "hierarchies")).value !== false;

/** The cell of an added-up number on an item with something below it in that period, or null. */
async function upperCell(ws: string, metricId: number, period: string): Promise<Cell | null> {
  const { data: row } = await db().from("metrics").select("*").eq("workspace_id", ws).eq("id", metricId).not("hierarchy_item_id", "is", null).is("archived_at", null).maybeSingle().throwOnError();
  if (!row) return null;
  const { hierarchy_item_id: itemId, hierarchy_number_id: numberId } = row as { hierarchy_item_id: string; hierarchy_number_id: string };
  const { data: n } = await db().from("hierarchy_numbers").select("hierarchy_id").eq("workspace_id", ws).eq("id", numberId).eq("rule", "added_up").is("removed_at", null).maybeSingle().throwOnError();
  if (!n || !(await planned(ws))) return null;
  const hierarchyId = n.hierarchy_id as string;
  const { data: places } = await db().from("hierarchy_memberships").select("hierarchy_id, item_id, parent_id, from_month, last_month").eq("workspace_id", ws).eq("hierarchy_id", hierarchyId).order("id").throwOnError();
  if (!childrenIn((places ?? []) as Place[], `${period.slice(0, 7)}-01`).get(itemId)?.length) return null;
  const [metric] = await openRows("metrics", ws, [row as Record<string, unknown>]);
  return { metric: normalizeMetric(metric as unknown as Metric), itemId, numberId, hierarchyId, places: (places ?? []) as Place[] };
}

/** The sum of one item as one person may see it, or null: not all of it theirs to see, or not certain to be up to date. */
async function sumFor(ws: string, personId: string, numberId: string, itemId: string, period: string): Promise<ItemSum | null> {
  try {
    const [sum] = await getSums({ workspaceId: ws, personId } as Actor, { numberId, itemIds: [itemId], periodStarts: [period] });
    return sum && !sum.updating ? sum : null;
  } catch (e) {
    // A Contact, or anyone else who is no member, sees no Hierarchy.
    if (e instanceof Forbidden) return null;
    throw e;
  }
}

async function itemName(ws: string, itemId: string): Promise<string> {
  const { data } = await db().from("hierarchy_items").select("id, name").eq("workspace_id", ws).eq("id", itemId).maybeSingle().throwOnError();
  const [row] = await openRows("hierarchy_items", ws, data ? [data as Record<string, unknown>] : []);
  return String(row?.name ?? "").replace(/\s+/g, " ").trim();
}

/** What is below a cell, for the question to `personId`: null unless they may see every part of the sum. */
export async function belowSentence(i: { workspaceId: string; personId: string; metricId: number; period: string }): Promise<string | null> {
  const cell = await upperCell(i.workspaceId, i.metricId, i.period);
  if (!cell) return null;
  const sum = await sumFor(i.workspaceId, i.personId, cell.numberId, cell.itemId, i.period);
  if (!sum) return null;
  const [name, style, yearStart] = await Promise.all([itemName(i.workspaceId, cell.itemId), numberStyleOf(i.workspaceId), yearStartFor(i.workspaceId, cell.metric.period as Period)]);
  const label = `${name}, ${periodLabel(i.period, cell.metric.period as Period, yearStart)}`;
  const countIn = sum.countIn ?? 0;
  const missing = sum.countOf - countIn;
  const count = `${countIn} of ${sum.countOf} in${missing > 0 ? `, ${missing} still missing` : ""}`;
  return sum.value === null ? `${label}: nothing is in from below yet (${count}).` : `${label}: what is below adds up to ${formatValue(cell.metric, sum.value, style)} (${count}).`;
}

/** Gives the open core what it needs for the question to a lead; the server calls this at start. */
export function registerHierarchyLeadQuestion(): void {
  registerHierarchyLead({
    sentence: belowSentence,
    below: async (i) => {
      const cell = await upperCell(i.workspaceId, i.metricId, i.period);
      return cell ? { complete: await allBelowIn(i.workspaceId, cell.hierarchyId, cell.numberId, cell.itemId, i.period, cell.places) } : null;
    },
  });
}

/** The job's second half: for numbers that say so, tells the lead of each upper item once when everything below is in,
 * for the running period and the one before it. The message holds no figure; it goes only to a lead who may see every
 * part of the sum, and links to the item. For the clock only: it takes no Actor and returns a count. */
export async function tellCompleteLeads(): Promise<number> {
  const { data: numbers } = await db().from("hierarchy_numbers").select("*").eq("tell_leads", true).eq("rule", "added_up").is("removed_at", null).order("id").limit(1000).throwOnError();
  let told = 0;
  for (const n of numbers ?? []) {
    const ws = n.workspace_id as string;
    try {
      if (!(await planned(ws))) continue;
      const period = n.period as Period;
      const yearStart = await yearStartFor(ws, period);
      const running = periodStart(await workspaceToday(ws), period, yearStart);
      const periods = [shiftPeriod(running, period, -1), running];
      const { data: sums } = await db().from("hierarchy_sums").select("item_id, period_start, count_in, count_of").eq("workspace_id", ws).eq("number_id", n.id).in("period_start", periods).order("id").limit(5000).throwOnError();
      const complete = (sums ?? []).filter((s) => s.count_in >= s.count_of);
      if (!complete.length) continue;
      const { data: before } = await db().from("hierarchy_lead_tells").select("item_id, period_start").eq("workspace_id", ws).eq("number_id", n.id).in("period_start", periods).limit(10000).throwOnError();
      const done = new Set((before ?? []).map((t) => `${t.item_id} ${t.period_start}`));
      const [number] = await openRows("hierarchy_numbers", ws, [n as Record<string, unknown>]);
      for (const s of complete) {
        const itemId = s.item_id as string;
        const at = s.period_start as string;
        if (done.has(`${itemId} ${at}`)) continue;
        const { data: item } = await db().from("hierarchy_items").select("owner_id").eq("workspace_id", ws).eq("id", itemId).maybeSingle().throwOnError();
        const lead = item?.owner_id as string | null | undefined;
        if (!lead) continue;
        // The lead may see the item, and the sum is up to date and whole, or nothing is said.
        const sum = await sumFor(ws, lead, n.id as string, itemId, at);
        if (!sum || sum.value === null || (sum.countIn ?? 0) < sum.countOf) continue;
        const { data: claimed } = await db().from("hierarchy_lead_tells").upsert({ workspace_id: ws, number_id: n.id, item_id: itemId, period_start: at }, { onConflict: "number_id,item_id,period_start", ignoreDuplicates: true }).select("item_id").throwOnError();
        if (!claimed?.length) continue;
        const name = await itemName(ws, itemId);
        const words = `${String(number.name)}, ${periodLabel(at, period, yearStart)}`;
        await deliverNotice(ws, { recipientId: lead, senderId: null, subject: `Everything below ${name} is in (${words})`, text: `${name}: everything below is in for ${words} (${sum.countOf} of ${sum.countOf}).`, link: `/hierarchies/items/${itemId}`, quiet: true });
        told += 1;
      }
    } catch (e) {
      console.error("A Hierarchy's leads could not be told:", e instanceof Error ? e.message : "unknown");
    }
  }
  return told;
}
