// Home's "Worth a look" (spec 0080, ticket #1674; GLOSSARY: Home, Alert, Heads-up, Target Range, Metric Owner): what is
// worth a person's attention but is not theirs to do, so it is never counted: a missed target of a Metric they are Metric
// Owner of, an Alert of their own that fired, and their Heads-ups. A missed target and an Alert can be dismissed; a
// Heads-up keeps its own "Not useful" (heads-up-state.ts).
// Security (AGENTS.md rules 2 to 4): both functions take the Actor first and refuse a key or a Feed. Every item comes
// out of a read that already holds back what the person may not see: Metrics through `visibleMetricIds` (Share, Group,
// Token, Stand-in, Guest rules as the Metrics list), Alerts through `listMyAlerts` (their own, on Metrics they see) and
// Heads-ups through `myHeadsUps`. A dismissal is the person's own row: it is read and written only with their id, so
// another person's is neither visible nor changeable, and it only takes an item off their own list. What the browser
// sends to dismiss is one opaque key; it is checked for its shape and then against the items shown to this person now,
// so a key of a Metric they do not see, of an Alert that is not theirs or of a miss that has since changed is refused
// in the same words. Only the words and the address of each item leave here. The dismissal key names only the person's own Metric or Alert (ids the person already sees elsewhere: Heads-up keys and the API carry them too); nothing about another person's Metrics or Alerts reaches the browser.
import { allSeriesFor, visibleMetricIds } from "./access";
import { Forbidden, type Actor } from "./actor";
import type { AlertCondition } from "./alert-rules";
import { listMyAlerts } from "./alerts";
import { refuseInDemo } from "./demo";
import { db } from "./db";
import { yearStartOf } from "./fiscal-year";
import { formatValue, targetStatus } from "./format";
import { myHeadsUps } from "./heads-up-state";
import { isArchived } from "./metric-row";
import { periodLabel } from "./periods";
import { targetInEffect } from "./target-in-effect";
import { workspaceToday } from "./workspace-clock";
import { allRows, getSeriesValues } from "./workspace-data";
import { numberStyleOf } from "./workspace-settings";

/** The most items of each kind Home shows. */
const MOST_PER_KIND = 3;
/** The most dismissals a person keeps in a Workspace (the database counts it too). */
const MAX_WORTH_DISMISSED = 1000;

/** One thing worth a look: what kind, the key to dismiss it by (a Heads-up's own key, for Not useful), the Metric's name,
 * a sentence and where Look leads (`phoneLook`: where it leads on a phone instead, for a Heads-up about one Metric). */
export type WorthItem = { kind: "target" | "alert" | "heads-up"; key: string; title: string; words: string; look: string; phoneLook?: string };

/** The list Home draws. */
export type WorthALook = { items: WorthItem[] };

type Candidate = WorthItem & { metricId: number };

const KEY = /^(t:[0-9]{1,15}:\d{4}-\d{2}-\d{2}|a:[0-9]{1,15}:[0-9]{1,15})$/;
const GONE = "That is not there any more.";

const notAPerson = (a: Actor) => (a as { feed?: boolean }).feed || a.key || typeof a.personId !== "string";

/** An Alert's condition in a few words, as the person set it. */
function conditionWords(c: AlertCondition): string {
  switch (c.kind) {
    case "share_of_target": return `reached ${c.share} % of its target`;
    case "at_or_above": return `reached ${c.value} or more`;
    case "below": return `fell below ${c.value}`;
    case "changed_more": return `changed more than ${c.share} % against the period before`;
    case "missing_after_due": return "still had no value the day after its Due Date";
  }
}

/** The shown items before the person's dismissals are taken off: missed targets, fired Alerts and Heads-ups, each kind in its order. */
async function candidates(actor: Actor): Promise<{ target: Candidate[]; alert: Candidate[]; heads: WorthItem[] }> {
  const ws = actor.workspaceId;
  const [{ metrics, series, targets: aimed }, yearStart, style, today] = await Promise.all([allSeriesFor(actor, { points: 1 }), yearStartOf(ws), numberStyleOf(ws), workspaceToday(ws)]);
  const seen = await visibleMetricIds(ws, actor.personId, metrics);
  const mine = metrics.filter((m) => m.owner_id === actor.personId && seen.has(m.id) && !isArchived(m) && series[m.slug]?.length);
  const own = mine.length ? (await getSeriesValues(ws, mine.map((m) => m.id))).targets : {};
  const target: Candidate[] = [];
  for (const m of [...mine].sort((a, b) => a.name.localeCompare(b.name))) {
    const last = series[m.slug].at(-1)!;
    const aim = targetInEffect(m, { latest: last.period, today, yearStart }, (m.total?.targets === "parts" ? aimed : own)[m.id], style);
    const status = targetStatus({ target_min: aim.min, target_max: aim.max }, last.value);
    if (status === "on" || status === null) continue;
    target.push({
      kind: "target", key: `t:${m.id}:${last.period}`, title: m.name, metricId: m.id,
      words: `Missed its target: ${formatValue(m, last.value, style)} for ${periodLabel(last.period, m.period, yearStart, true)}, target ${aim.words}.`,
      look: `/metrics/${encodeURIComponent(m.slug)}`,
    });
  }
  const visible = new Set(metrics.filter((m) => seen.has(m.id)).map((m) => m.id));
  const alert: Candidate[] = (await listMyAlerts(actor))
    .filter((a) => a.state === "fired" && !a.pausedByPerson && !a.paused && visible.has(a.metric.id))
    .sort((a, b) => (b.firedAt ?? "").localeCompare(a.firedAt ?? "") || b.id - a.id)
    .map((a) => ({ kind: "alert", key: `a:${a.id}:${a.firedAt ? Date.parse(a.firedAt) : 0}`, title: a.metric.name, metricId: a.metric.id, words: `Your Alert fired: it ${conditionWords(a.condition)}.`, look: `/metrics/${encodeURIComponent(a.metric.slug)}` }));
  const heads: WorthItem[] = [];
  // A Heads-up that cannot be read just now is left out, not explained: nothing says why.
  const mineHeads = await myHeadsUps(actor).catch(() => null);
  for (const h of mineHeads?.items ?? []) {
    if (h.takeaway.kind !== "answer" || !h.takeaway.sentence) continue;
    const named = h.named.filter(Boolean);
    heads.push({ kind: "heads-up", key: h.key, title: named.map((n) => n.name).join(" and "), words: h.takeaway.sentence, look: `/analyze?headsup=${encodeURIComponent(h.key)}`, ...(named.length === 1 && { phoneLook: `/metrics/${encodeURIComponent(named[0].slug)}` }) });
  }
  return { target, alert, heads };
}

/** What the person has dismissed here, as keys. Their own rows only. */
async function dismissedBy(actor: Actor): Promise<Set<string>> {
  const rows = await allRows<{ key: string }>((from, to) => db().from("worth_a_look_dismissed").select("key").eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).order("key").range(from, to));
  return new Set(rows.map((r) => r.key));
}

/** The person's Worth a look: their fired Alerts and missed targets not dismissed, and their Heads-ups, at most three of
 * each, newest or strongest first. Nothing here is counted anywhere else. */
export async function worthALook(actor: Actor): Promise<WorthALook> {
  if (notAPerson(actor)) throw new Forbidden();
  const [c, gone] = await Promise.all([candidates(actor), dismissedBy(actor)]);
  const left = (xs: Candidate[]): WorthItem[] => xs.filter((x) => !gone.has(x.key)).slice(0, MOST_PER_KIND).map((x): WorthItem => ({ kind: x.kind, key: x.key, title: x.title, words: x.words, look: x.look }));
  return { items: [...left(c.alert), ...left(c.target), ...c.heads.slice(0, MOST_PER_KIND)] };
}

/** Takes a missed target or a fired Alert off the person's own list. Only what the list can show them can be dismissed:
 * anything else (a Metric or Alert that is not theirs or not seen, a miss that has since changed, a Heads-up) is refused
 * in the same words. A new miss or a new firing has another key, so it shows again. Refused in the demo. */
export async function dismissWorth(actor: Actor, key: unknown): Promise<void> {
  if (notAPerson(actor)) throw new Forbidden();
  refuseInDemo(actor);
  if (typeof key !== "string" || key.length > 60 || !KEY.test(key)) throw new Error(GONE);
  const c = await candidates(actor);
  const item = [...c.target, ...c.alert].find((x) => x.key === key);
  if (!item) throw new Error(GONE);
  const gone = await dismissedBy(actor);
  if (!gone.has(key) && gone.size >= MAX_WORTH_DISMISSED) throw new Error("You have dismissed as many as Ziffr keeps.");
  const { error } = await db().from("worth_a_look_dismissed").upsert({ workspace_id: actor.workspaceId, person_id: actor.personId, key, metric_id: item.metricId }, { onConflict: "workspace_id,person_id,key" });
  if (error?.message.includes("worth_a_look_cap")) throw new Error("You have dismissed as many as Ziffr keeps.");
  if (error) throw new Error("That could not be saved.");
}
