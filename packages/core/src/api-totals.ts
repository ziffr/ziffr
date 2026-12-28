// A Total for programs (GLOSSARY: Total; spec 0058; #3809), so that its definition can be moved from one Ziffr into
// another. It reads the list of Metrics it adds up, makes a Total and adds to one, all as the key's creator. Nothing is
// taken away here: ending or removing a part changes past totals, and opening a Total shows numbers to more people, so
// those stay on its page.
import { assertScope, can, creatorOf, Forbidden, Refused, type Actor, type KeyActor } from "./actor";
import { visibleToPrograms } from "./access";
import { auditedAsActor } from "./audit-log";
import { isAssistants, type AppearanceCall } from "./api-appearance";
import { describeMetric, type ApiMetricDetail } from "./api";
import { MetricChangeRefused, nameOf } from "./api-metrics";
import { db } from "./db";
import { editableMetric, metricEffects, type MetricEffects } from "./metrics";
import { openOne } from "./sealed-columns";
import { addTotalPart, checkTotalAdditions, createTotal, setTotalTargets } from "./total-changes";
import { readParts } from "./total-parts";
import { firstValueMark } from "./total-rules";
import type { Metric, Period, Polarity } from "./types";
import { normalizeMetric } from "./metric-row";
import { withVersionNote } from "./versions";
import { getMetrics, getSeriesValues } from "./workspace-data";
import { workspaceToday } from "./workspace-clock";
import { yearStartFor } from "./fiscal-year";

/** One Metric a Total adds up: `from` is its first period counted (null: from its first value), `until` its last (null: still counted). */
export type ApiTotalPart = { metric: string; name: string; from: string | null; until: string | null };

/** A Total's definition as programs see it. `parts` names only the Metrics the key's creator sees, and nothing says how
 * many others there are. */
export type ApiTotal = { metric: string; targets: "own" | "parts"; open: boolean; parts: ApiTotalPart[] };

/** A Metric to add to a Total, by slug, counted from the period of the day `from` (left out: the current period, as on
 * the Total's page), or from its first value, which changes past sums and is therefore said with "first_value". */
export type ApiTotalPartInput = { metric: string; from?: string };

/** What a program may say when it makes a Total. */
export type ApiTotalInput = {
  name: string; parts: string[]; from?: string; targets?: "own" | "parts"; description?: string; calculation_note?: string;
  other_names?: string[]; decimals?: number; polarity?: "higher" | "lower" | "target"; target_min?: number | null; target_max?: number | null;
};

/** The Metric with this slug among those the key's creator sees; a missing and a hidden one are refused alike. */
async function seenMetrics(actor: KeyActor) {
  const all = await getMetrics(actor.workspaceId);
  const seen = await visibleToPrograms(actor.workspaceId, actor.personId, all);
  return { all, seen, bySlug: new Map(all.filter((m) => seen.has(m.id)).map((m) => [m.slug, m])) };
}

async function listed(actor: KeyActor, total: Metric, all: Metric[], seen: ReadonlySet<number>): Promise<ApiTotal> {
  if (!total.total) throw new Refused("That Metric is not a Total.");
  const mark = firstValueMark(total.period as Period, await yearStartFor(actor.workspaceId, total.period as Period));
  const byId = new Map(all.map((m) => [m.id, m]));
  const parts = ((await readParts(actor.workspaceId))[total.id as number] ?? []).flatMap((p) => {
    const m = seen.has(p.part) ? byId.get(p.part) : undefined;
    return m ? [{ metric: m.slug, name: m.name, from: p.first <= mark ? null : p.first, until: p.last }] : [];
  });
  return { metric: total.slug, targets: total.total.targets, open: total.total.open, parts: parts.sort((a, b) => a.name.localeCompare(b.name)) };
}

/** A Total's definition (scope metrics:read). */
export async function getTotalWithKey(actor: KeyActor, slug: string): Promise<ApiTotal> {
  assertScope(actor, "metrics:read");
  const { all, seen, bySlug } = await seenMetrics(actor);
  const total = bySlug.get(String(slug));
  if (!total) throw new Forbidden();
  return listed(actor, total, all, seen);
}

/** The key's creator as a person's Actor, only while their role may create: a Guest's key changes no Total. */
function creatorWhoMayCreate(actor: KeyActor): Actor {
  const creator = creatorOf(actor);
  if (!can(creator, "create")) throw new Forbidden("The key's creator's role may not change Metrics.");
  return creator;
}

/** Makes a Total owned by the key's creator (scopes metrics:write and metrics:read), from Metrics they own or edit, not
 * open. It counts towards the key's daily limit of new Metrics. */
export async function createTotalWithKey(actor: KeyActor, input: ApiTotalInput, effects: MetricEffects = metricEffects): Promise<ApiMetricDetail> {
  assertScope(actor, "metrics:write");
  assertScope(actor, "metrics:read");
  const creator = creatorWhoMayCreate(actor);
  const { bySlug } = await seenMetrics(actor);
  const parts = input.parts.map((s) => idOf(bySlug, s));
  const made = await auditedAsActor(actor, () => createTotal(creator, {
    name: input.name, parts, from: input.from, targets: input.targets, description: input.description, calculationNote: input.calculation_note,
    otherNames: input.other_names, decimals: input.decimals, polarity: input.polarity as Polarity | undefined, targetMin: input.target_min, targetMax: input.target_max,
  }, effects, { accessKeyId: Number(actor.key.id) })).catch((e) => { throw e instanceof Refused ? new MetricChangeRefused(e.message) : e; });
  const data = await openOne("metrics", actor.workspaceId, (await db().from("metrics").select("*").eq("id", made.id).eq("workspace_id", actor.workspaceId).single()).data);
  return describeMetric(actor, normalizeMetric(data as Metric) as Metric);
}

function idOf(bySlug: ReadonlyMap<string, Metric>, slug: string): number {
  const m = bySlug.get(String(slug));
  if (!m) throw new MetricChangeRefused(`There is no Metric “${String(slug).slice(0, 100)}” that you see.`);
  return m.id as number;
}

/** Adds Metrics to a Total and chooses where its target comes from (scopes metrics:edit and metrics:read, since it answers
 * with the Total), for its owner and Editors. A change that names nothing is refused.
 * A Metric already listed is left as it is, so a repeated run changes nothing, and every Metric is checked before any
 * is added. An open Total is changed on its page only, where its owner confirms it. An assistant may not switch to the
 * parts' targets while the Total has a target range or a Target Series of its own, which that would take away. */
export async function changeTotalWithKey(actor: KeyActor, slug: string, change: { add?: ApiTotalPartInput[]; targets?: "own" | "parts" }, call: AppearanceCall = {}): Promise<ApiTotal> {
  assertScope(actor, "metrics:edit");
  assertScope(actor, "metrics:read");
  const creator = creatorWhoMayCreate(actor);
  const { bySlug } = await seenMetrics(actor);
  const total = bySlug.get(String(slug));
  if (!total) throw new Forbidden();
  // The edit right is checked before any slug is looked up or anything is told back, also when nothing changes.
  await editableMetric(creator, total.id as number, "this Total");
  if (!total.total) throw new MetricChangeRefused("That Metric is not a Total.");
  if (!change.add?.length && change.targets === undefined) throw new MetricChangeRefused("Say which Metrics to add, or where the target comes from.");
  const adding = (change.add ?? []).map((a) => ({ id: idOf(bySlug, a.metric), from: a.from }));
  if (change.targets === "parts" && total.total.targets !== "parts" && (await isAssistants(actor, call))) {
    const series = (await getSeriesValues(actor.workspaceId, [total.id as number])).targets[total.id as number];
    if ((total.target_min ?? total.target_max ?? null) !== null || series?.length)
      throw new MetricChangeRefused("This Total has a target of its own, which the parts' targets would take away. That is chosen on its page.");
  }
  const have = new Set(((await readParts(actor.workspaceId))[total.id as number] ?? []).map((p) => p.part));
  const [today, yearStart] = await Promise.all([workspaceToday(actor.workspaceId), yearStartFor(actor.workspaceId, total.period as Period)]);
  // A Metric named twice is added once, with what was said last.
  const fresh = [...new Map(adding.filter((a) => !have.has(a.id)).map((a) => [a.id, a])).values()]
    .map((a) => ({ partId: a.id, from: a.from === "first_value" ? firstValueMark(total.period as Period, yearStart) : a.from ?? today }));
  const keyName = await nameOf(actor);
  await auditedAsActor(actor, () => withVersionNote(keyName ? `Changed through the API (key “${keyName}”)` : "Changed through the API", async () => {
    await checkTotalAdditions(creator, total.id as number, fresh);
    for (const a of fresh) await addTotalPart(creator, total.id as number, a.partId, a.from);
    if (change.targets !== undefined) await setTotalTargets(creator, total.id as number, change.targets);
  })).catch((e) => { throw e instanceof Refused ? new MetricChangeRefused(e.message) : e; });
  return getTotalWithKey(actor, total.slug);
}
