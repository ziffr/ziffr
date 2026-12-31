// "How are we doing" in chat: a condensed Home (spec 0119 step 4; GLOSSARY: Home, Pin, Metric Owner, Round-up, Ask Ziffr):
// up to six Metrics with their latest value and change, then two or three lines of what needs attention. No model is used.
// Which Metrics: the person's pins (table `pinned_metrics`), else the Metrics they own, else the most recently updated they
// may see, as Home's Key numbers choose. The existing Round-up stays under its own words ("round-up", "week", "month").
// Security (AGENTS.md rules 2 to 4): the Metrics come only from `visibleFigures` (what the person sees, in use, not hidden
// from lists) and their series from `allSeriesFor` as this reader; a pin of a Metric that is no longer visible is skipped.
// The pins are read for this person and Workspace only, with ids the database holds, never from the message. Only a name,
// a figure, its period and a change leave here, and counts of the person's own waiting items and Schedule.
import { allSeriesFor, provisionalFor } from "./access";
import { earlyWords } from "./chat-answers";
import type { Actor } from "./actor";
import type { CaptureReply } from "./capture-chat";
import { contextOf } from "./capture";
import { siteOf, visibleFigures } from "./chat-answers";
import { waitingItems } from "./chat-waiting";
import { db } from "./db";
import { latestOfEach } from "./display-periods";
import { changePct, difference } from "./exact";
import { yearStartOf } from "./fiscal-year";
import { changesInPoints, formatChange, formatPoints, formatValue } from "./format";
import { byRecency } from "./home-key-numbers";
import { worthALook } from "./home-worth-a-look";
import { periodLabel, shiftPeriod } from "./periods";
import { scaleOf, stepLabel } from "./rating-scale";
import { schedule } from "./schedule";
import type { Metric } from "./types";

type Language = "en" | "de";
const say = (language: Language, en: string, de: string) => (language === "de" ? de : en);
/** The most Metrics the answer shows, as Home does. */
const MOST = 6;

/** The person's pinned Metric ids in their order. A table that is not there yet, or any read that fails, means no pins (the owned and recent fallback then applies). */
async function pinnedIds(actor: Actor): Promise<number[]> {
  try {
    const { data, error } = await db().from("pinned_metrics").select("metric_id, position").eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).order("position", { ascending: true }).limit(MOST);
    if (error || !Array.isArray(data)) return [];
    return data.map((r: { metric_id: unknown }) => Number(r.metric_id)).filter((id) => Number.isInteger(id));
  } catch { return []; }
}

/** The answer to "how are we doing": the pinned (else owned, else recently updated) Metrics with latest value and change, then what needs attention. */
export async function homeAnswer(actor: Actor, language: Language): Promise<CaptureReply[]> {
  const { metrics } = await visibleFigures(actor);
  const pins = await pinnedIds(actor);
  const byId = new Map(metrics.map((m) => [m.id, m]));
  let chosen = pins.map((id) => byId.get(id)).filter((m): m is Metric => Boolean(m));
  if (!chosen.length) {
    const mine = metrics.filter((m) => m.owner_id === actor.personId && m.kind !== "rating");
    chosen = (await byRecency(actor.workspaceId, mine.length ? mine : metrics.filter((m) => m.kind !== "rating"))).slice(0, MOST);
  }
  chosen = chosen.slice(0, MOST);
  const [{ series }, context, yearStart, site, s, worth, early] = await Promise.all([
    chosen.length ? allSeriesFor(actor, { points: 6, slugs: chosen.map((m) => m.slug) }) : Promise.resolve({ series: {} as Record<string, { period: string; value: number }[]> }),
    contextOf(actor.workspaceId),
    yearStartOf(actor.workspaceId),
    siteOf(),
    schedule(actor),
    worthALook(actor).catch(() => ({ items: [] as { kind: string }[] })),
    provisionalFor(actor, chosen.map((m) => m.id)),
  ]);
  const ok = new Set(metrics.map((m) => m.id));
  const lines: string[] = [];
  for (const m of chosen) {
    const points = latestOfEach(series[m.slug] ?? []);
    const at = points.at(-1);
    const soon = early[m.id] ? earlyWords(m, early[m.id], context.style, language, yearStart) : "";
    if (!at) { lines.push(`- ${m.name}: ${soon || say(language, "no value yet", "noch kein Wert")}`); continue; }
    const scale = m.kind === "rating" ? scaleOf(m.scale) : null;
    const shown = scale ? stepLabel(scale, at.value) : formatValue(m, at.value, context.style);
    const before = scale ? undefined : points.find((p) => p.period === shiftPeriod(at.period, m.period, -1));
    let change = "";
    if (before) {
      const pct = changePct(at.value, before.value);
      const c = changesInPoints(m) ? formatPoints(difference(at.value, before.value), m.decimals, context.style) : pct === null ? null : formatChange(pct, context.style);
      if (c) change = `, ${c} ${say(language, "on the period before", "gegenüber der Vorperiode")}`;
    }
    lines.push(`- ${m.name}: ${shown} (${periodLabel(at.period, m.period, yearStart)})${change}${soon ? ` · ${soon}` : ""}`);
  }
  // At most three attention lines: what waits, what is late, what is worth a look.
  const waiting = (await waitingItems(actor, s)).total;
  const late = s.overdue.filter((e) => e.kind === "value_due" && e.metric !== null && ok.has(e.metric.id)).length;
  const look = worth.items.filter((i) => i.kind !== "heads-up").length;
  const attention: string[] = [];
  if (waiting) attention.push(say(language, `${waiting === 1 ? "1 thing is" : `${waiting} things are`} waiting for you (send "waiting")`, `${waiting === 1 ? "1 Sache wartet" : `${waiting} Sachen warten`} auf dich (schick "waiting")`));
  if (late) attention.push(say(language, `${late === 1 ? "1 value of yours is" : `${late} values of yours are`} late`, `${late === 1 ? "1 Wert von dir ist" : `${late} Werte von dir sind`} überfällig`));
  if (look) attention.push(say(language, `${look === 1 ? "1 Metric is" : `${look} Metrics are`} worth a look`, `${look === 1 ? "1 Metrik ist" : `${look} Metriken sind`} einen Blick wert`));
  const text = [
    ...(lines.length ? [say(language, "Where you stand:", "So stehst du da:"), ...lines] : [say(language, "There are no numbers to show yet.", "Es gibt noch keine Zahlen zu zeigen.")]),
    ...(attention.length ? ["", say(language, "Needs your attention:", "Braucht deine Aufmerksamkeit:"), ...attention.map((a) => `- ${a}`)] : ["", say(language, "Nothing needs your attention.", "Nichts braucht gerade deine Aufmerksamkeit.")]),
    `${site}/`,
  ].join("\n");
  return [{ text, buttons: [] }];
}
