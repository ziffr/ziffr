// The answers of step 4 of Ask Ziffr (spec 0119; GLOSSARY: Ask Ziffr, Round-up, Quick add, Chat Connection): the one text
// builder per question shape, in English and German, that every chat app only sends. Words come from here and the data
// from core loaders (roundupFor, schedule, othersOwedOnMyMetrics), so no app decides or words anything.
// Visibility: everything is made as the asker. A Metric is found by its name in the person's own visible, listable, not
// archived Metrics, compared in memory, never as a query filter; a Hidden Metric or one the person may not see is
// "unknown" and nothing is offered from it. "Who has not answered" names people only for Metrics the asker owns.
import { offerRule } from "./metric-choices";
import { allSeriesFor, provisionalFor, visibleMetricIds } from "./access";
import type { ShownProvisional } from "./provisional-words";
import type { Actor } from "./actor";
import { candidatesOf, contextOf } from "./capture";
import { pressUndo, type CaptureChat, type CaptureReply } from "./capture-chat";
import { figuresMentioned, periodsNamed, periodWordsIn, type CaptureFigure } from "./capture-reading";
import { attainment, attainmentShown, attainmentText, targetFor } from "./compare";
import { db } from "./db";
import { latestOfEach } from "./display-periods";
import { changePct, difference } from "./exact";
import { yearStartOf } from "./fiscal-year";
import { changesInPoints, formatChange, formatPoints, formatValue } from "./format";
import { listable } from "./hidden-filter";
import { periodLabel, shiftPeriod } from "./periods";
import { scaleOf, stepLabel } from "./rating-scale";
import type { Roundup, RoundupWindow } from "./roundup";
import { entryTitle, othersOwedOnMyMetrics, schedule, type ScheduleEntry } from "./schedule";
import { openNames } from "./sealed-columns";
import { settingsInEffect } from "./settings-in-effect";
import type { Metric } from "./types";
import { undoOffers } from "./undo-offer";
import { attainmentMethodOf } from "./workspace-settings";

type Language = "en" | "de";
const plain = (text: string): CaptureReply[] => [{ text, buttons: [] }];
const say = (language: Language, en: string, de: string) => (language === "de" ? de : en);

/** The Workspace's address without a closing slash, or "" where none is set (links then stay paths). */
export async function siteOf(): Promise<string> {
  return String((await settingsInEffect()).ZIFFR_SITE_URL ?? "").replace(/\/+$/, "");
}

/** The Metrics the person may name in a question: those they see, in use and not hidden from lists, as the figures the
 * router reads, with the Other Names they gave where they submit to it. */
export async function visibleFigures(actor: Actor): Promise<{ figures: CaptureFigure[]; metrics: Metric[] }> {
  const { metrics, mine } = await candidatesOf(actor);
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, metrics);
  const own = listable(metrics.filter((m) => seen.has(m.id) && !m.archived_at));
  const others = new Map(mine.map((c) => [c.metric.id, c.otherNames]));
  return {
    metrics: own,
    figures: own.map((m) => ({ id: m.id, name: m.name, otherNames: others.get(m.id) ?? [], unit: m.unit, format: m.format, period: m.period, rule: offerRule(m) })),
  };
}

/** Whether a short message holds period words ("revenue august"), as the lookup of a Metric the person does not know does. */
export async function looksLikeLookup(actor: Actor, text: string): Promise<boolean> {
  if (text.length > 80 || /\p{Nd}/u.test(text)) return false;
  return periodWordsIn(text, await contextOf(actor.workspaceId)).length > 0;
}

/** The Round-up as chat text, cut as `roundupFor` cuts it. */
export function roundupText(r: Roundup, language: Language, site: string): string {
  const out: string[] = [];
  const window = r.window === "week" ? say(language, " (this week)", " (diese Woche)") : r.window === "month" ? say(language, " (this month)", " (dieser Monat)") : "";
  out.push(`${say(language, "Round-up", "Rückblick")}${r.workspace ? `, ${r.workspace}` : ""}${window}`);
  if (r.moved.items.length) {
    out.push(say(language, "Moved:", "Bewegt:"));
    for (const m of r.moved.items) {
      const att = m.attainment === null ? "" : say(language, `, ${Math.round(m.attainment)} % of Target`, `, ${Math.round(m.attainment)} % vom Ziel`);
      const way = m.way === "good" ? say(language, ", the good way", ", in die gute Richtung") : m.way === "wrong" ? say(language, ", the wrong way", ", in die falsche Richtung") : "";
      out.push(`- ${m.name}: ${m.valueText}${m.changeText ? ` (${m.changeText}${way})` : ""}${att}`);
    }
    if (r.moved.more) out.push(say(language, `and ${r.moved.more} more`, `und ${r.moved.more} weitere`));
  }
  if (r.missing.count) {
    const names = r.missing.items.map((m) => m.name).join(", ");
    out.push(say(language, `Missing a value: ${r.missing.count} (${names}${r.missing.more ? ", and more" : ""})`, `Es fehlt ein Wert: ${r.missing.count} (${names}${r.missing.more ? " und mehr" : ""})`));
  }
  if (r.unusual.items.length) {
    out.push(say(language, "Unusual:", "Auffällig:"));
    for (const u of r.unusual.items) out.push(`- ${u.name}: ${u.valueText}${u.reasons[0] ? ` (${u.reasons[0]})` : ""}`);
    if (r.unusual.more) out.push(say(language, `and ${r.unusual.more} more`, `und ${r.unusual.more} weitere`));
  }
  for (const h of r.headsUps.items) if (h.sentence) out.push(`${say(language, "Heads-up", "Hinweis")}: ${h.sentence}`);
  for (const t of r.takeaways.items) if (t.sentence) out.push(`${say(language, "Takeaway", "Erkenntnis")}: ${t.sentence}`);
  if (out.length === 1) out.push(say(language, "Nothing moved and nothing is missing.", "Nichts hat sich bewegt und nichts fehlt."));
  out.push(`${say(language, "More in Ziffr", "Mehr in Ziffr")}: ${site}${r.links.front}`);
  return out.join("\n");
}

/** The fixed help text. */
export function helpText(language: Language): string {
  return say(
    language,
    "What you can send me: how are we doing; my week; who has not answered; a Metric’s name with a month, such as Revenue August; why a Metric changed; a value such as Orders 42; my Metrics, to list the Metrics you may see; undo, to take back your last value from here.",
    "Das kannst du mir schicken: wie läuft es; meine Woche; wer hat noch nicht geantwortet; der Name einer Metrik mit einem Monat, etwa Umsatz August; warum sich eine Metrik geändert hat; ein Wert wie Bestellungen 42; meine Metriken, um die Metriken aufzulisten, die du sehen darfst; undo, um deinen letzten Wert von hier zurückzunehmen.",
  );
}

/** The most Metrics "my Metrics" lists; the rest is "and N more". */
export const MY_METRICS_SHOWN = 15;

/** A Provisional value as a chat answer words it, marked inside the value: "October 2026: 1,240 (provisional, 14 Oct)"
 * (spec 0149). `p` comes from `provisionalFor`, which returns only what the asker sees. */
export function earlyWords(metric: Metric, p: ShownProvisional, style: Parameters<typeof formatValue>[2], language: Language, yearStart: Parameters<typeof periodLabel>[2]): string {
  const day = new Date(`${p.asOf.slice(0, 10)}T00:00:00Z`).toLocaleDateString(language === "de" ? "de-DE" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return `${periodLabel(p.period, metric.period, yearStart)}: ${shownValue(metric, p.value, style)} (${say(language, "provisional", "vorläufig")}, ${day})`;
}

/** The answer to "my Metrics": the Metrics the person may see (in use, not hidden from lists), each with its period and latest value, cut at 15, with a link. Read as the asker only. */
export async function myMetricsAnswer(actor: Actor, language: Language): Promise<CaptureReply[]> {
  const [{ metrics }, site, context, yearStart] = await Promise.all([visibleFigures(actor), siteOf(), contextOf(actor.workspaceId), yearStartOf(actor.workspaceId)]);
  if (!metrics.length) return plain(say(language, "You do not see any Metric yet. To add one, open Ziffr and choose New metric, or ask your Workspace’s Owner or Admin to share one with you.", "Du siehst noch keine Metrik. Um eine anzulegen, öffne Ziffr und wähle „New metric“, oder bitte Owner oder Admin deines Workspace, eine mit dir zu teilen."));
  const shown = [...metrics].sort((a, b) => a.name.localeCompare(b.name)).slice(0, MY_METRICS_SHOWN);
  // Latest values of the listed Metrics only, read as the asker (a value they may not see is not returned by the loader).
  const [{ series }, early] = await Promise.all([allSeriesFor(actor, { points: 3, slugs: shown.map((m) => m.slug) }), provisionalFor(actor, shown.map((m) => m.id))]);
  const lines = shown.map((m) => {
    const also = early[m.id] ? ` · ${earlyWords(m, early[m.id], context.style, language, yearStart)}` : "";
    const last = latestOfEach(series[m.slug] ?? []).at(-1);
    // The period of the value shown, so a stale value does not look current.
    return last
      ? `- ${m.name} (${periodLabel(last.period, m.period, yearStart)}): ${shownValue(m, last.value, context.style)}${also}`
      : `- ${m.name}: ${early[m.id] ? also.slice(3) : say(language, "no value yet", "noch kein Wert")}`;
  });
  const more = metrics.length - shown.length;
  const link = site ? { label: say(language, "Open in Ziffr", "In Ziffr öffnen"), url: `${site}/metrics` } : undefined;
  // The address is also a text line: only Slack shows `link`; Telegram, Teams and WhatsApp get the text.
  const text = [say(language, `Your Metrics (${metrics.length}):`, `Deine Metriken (${metrics.length}):`), ...lines, ...(more > 0 ? [say(language, `and ${more} more`, `und ${more} weitere`)] : []), ...(link ? [link.url] : [])].join("\n");
  return [{ text, buttons: [], ...(link ? { link } : {}) }];
}

/** The answer to "How are we doing": the Round-up of the person as text. */
export async function roundupAnswer(actor: Actor, period: RoundupWindow | null, language: Language): Promise<CaptureReply[]> {
  const { roundupFor } = await import("./roundup"); // dynamic: roundup reaches heads-ups and their delivery, and a static import makes a load cycle through the chat
  const [r, site] = await Promise.all([roundupFor(actor, period ?? undefined), siteOf()]);
  // An absolute address only: with no site address set the text holds a path and no button is offered.
  const link = site ? { label: say(language, "Open in Ziffr", "In Ziffr öffnen"), url: `${site}${r.links.front}` } : undefined;
  return [{ text: roundupText(r, language, site), buttons: [], ...(link ? { link } : {}), rich: { kind: "roundup", roundup: r, language, site } }];
}

/** The answer to "My week": what the person is asked for, late ones first; Metrics hidden from lists are left out. */
export async function weekAnswer(actor: Actor, language: Language): Promise<CaptureReply[]> {
  const [s, { metrics }, site] = await Promise.all([schedule(actor), visibleFigures(actor), siteOf()]);
  const ok = new Set(metrics.map((m) => m.id));
  const keep = (e: ScheduleEntry) => e.metric === null || ok.has(e.metric.id);
  const entries = [
    ...s.overdue.filter(keep).map((e) => ({ e, late: true })),
    ...s.days.flatMap((d) => d.entries.filter(keep).map((e) => ({ e, late: false }))),
    ...s.undated.filter(keep).map((e) => ({ e, late: false })),
  ];
  if (!entries.length) return plain(`${say(language, "Nothing is due for you this week.", "Diese Woche ist nichts für dich fällig.")}\n${site}/schedule`);
  const shown = entries.slice(0, 8).map(({ e, late }) => `- ${entryTitle(e)}${late ? say(language, " (late)", " (überfällig)") : ""}`);
  const more = entries.length - shown.length;
  return plain([say(language, "Your week:", "Deine Woche:"), ...shown, ...(more > 0 ? [say(language, `and ${more} more`, `und ${more} weitere`)] : []), `${site}/schedule`].join("\n"));
}

/** The answer to "Who has not answered": only people who owe a value on Metrics the asker owns (others get nothing). */
export async function notAnsweredAnswer(actor: Actor, language: Language): Promise<CaptureReply[]> {
  const [{ owed }, { metrics }] = await Promise.all([othersOwedOnMyMetrics(actor), visibleFigures(actor)]);
  const ok = new Set(metrics.map((m) => m.id));
  const rows = owed.filter((o) => ok.has(o.metricId));
  if (!rows.length) return plain(say(language, "Nobody owes a value on your Metrics now.", "Auf deinen Metriken schuldet gerade niemand einen Wert."));
  const ids = [...new Set(rows.map((o) => o.submitterId))];
  const { data: people } = await db().from("profiles").select("id, name").in("id", ids);
  const names = new Map((await openNames(actor.workspaceId, people)).map((p) => [p.id as string, String(p.name ?? "")]));
  const lines = rows.slice(0, 10).map((o) => `- ${names.get(o.submitterId) || say(language, "A colleague", "Eine Kollegin oder ein Kollege")}: ${o.metricName} (${say(language, "due", "fällig")} ${o.due})`);
  const more = rows.length - lines.length;
  return plain([say(language, "Still owed on your Metrics:", "Noch offen auf deinen Metriken:"), ...lines, ...(more > 0 ? [say(language, `and ${more} more`, `und ${more} weitere`)] : [])].join("\n"));
}

/** What a Metric the person does not know says: the same for one that is hidden, archived or not theirs to see. */
export const unknownMetric = (language: Language): CaptureReply[] =>
  plain(say(language, "I do not know a Metric called that.", "Eine Metrik mit diesem Namen kenne ich nicht."));

/** The answer when a name fits several of the person's Metrics: their names, to be sent again in full. */
export function severalMetrics(language: Language, names: readonly string[]): CaptureReply[] {
  return plain(say(language, `That fits more than one Metric: ${names.join(", ")}. Send the name of one of them.`, `Das passt auf mehrere Metriken: ${names.join(", ")}. Schick den Namen einer davon.`));
}

/** The names of the visible Metrics that a message names, when it names two or more (never more than five are given). */
export async function namedSeveral(actor: Actor, text: string): Promise<string[]> {
  const { figures } = await visibleFigures(actor);
  const found = figuresMentioned(text, figures);
  return found.length >= 2 ? found.slice(0, 5).map((f) => f.name) : [];
}

/** A figure as the person reads it: a Rating is its Step's label (its Scale), never a raw number (spec 0122). */
function shownValue(metric: Metric, value: number, style: Parameters<typeof formatValue>[2]): string {
  const scale = metric.kind === "rating" ? scaleOf(metric.scale) : null;
  return scale ? stepLabel(scale, value) : formatValue(metric, value, style);
}

/** The answer for one Metric and a period: its figure, the period before, Target and Attainment, and a link. */
export async function oneMetricAnswer(actor: Actor, metricId: number | null, periodWords: string, language: Language): Promise<CaptureReply[]> {
  const { metrics } = await visibleFigures(actor);
  const metric = metrics.find((m) => m.id === metricId);
  if (!metric) return unknownMetric(language);
  const [{ series, targets }, context, yearStart, method, site, early] = await Promise.all([
    allSeriesFor(actor, { points: 120, slugs: [metric.slug] }),
    contextOf(actor.workspaceId),
    yearStartOf(actor.workspaceId),
    attainmentMethodOf(actor.workspaceId),
    siteOf(),
    provisionalFor(actor, [metric.id]),
  ]);
  const points = latestOfEach(series[metric.slug] ?? []);
  const named = periodWords ? periodsNamed([periodWords], metric.period, context)[0] : undefined;
  const at = named ? points.find((p) => p.period === named) : points.at(-1);
  const link = `${site}/metrics/${metric.slug}`;
  const period = named ?? at?.period;
  // The early number of the running period, unless another period was asked for.
  const held = early[metric.id];
  const soon = held && (!named || named === held.period) ? earlyWords(metric, held, context.style, language, yearStart) : null;
  if (!at || !period) {
    if (soon) return plain(`${metric.name}, ${soon}\n${link}`);
    const when = named ? periodLabel(named, metric.period, yearStart) : "";
    return plain(say(language, `${metric.name} has no value yet${when ? ` for ${when}` : ""}.\n${link}`, `${metric.name} hat noch keinen Wert${when ? ` für ${when}` : ""}.\n${link}`));
  }
  const lines = [`${metric.name}, ${periodLabel(period, metric.period, yearStart)}: ${shownValue(metric, at.value, context.style)}`];
  // A Rating's Steps are labels, not amounts: it has no change, Target or Attainment (spec 0122).
  if (metric.kind !== "rating") {
    const before = points.find((p) => p.period === shiftPeriod(period, metric.period, -1));
    if (before) {
      const pct = changePct(at.value, before.value);
      const change = changesInPoints(metric) ? formatPoints(difference(at.value, before.value), metric.decimals, context.style) : pct === null ? null : formatChange(pct, context.style);
      const text = `${formatValue(metric, before.value, context.style)}${change === null ? "" : ` (${change})`}`;
      lines.push(`${say(language, "Period before", "Vorperiode")}: ${text}`);
    }
    const aim = targetFor(metric, period, targets[metric.id]);
    if (aim.value !== null && aim.value !== undefined) {
      const a = attainment(metric, at.value, aim, method);
      lines.push(`${say(language, "Target", "Ziel")}: ${formatValue(metric, Number(aim.value), context.style)}${a !== null && attainmentShown(a) ? ` (${attainmentText(a, context.style)})` : ""}`);
    }
  }
  if (soon) lines.push(soon);
  lines.push(link);
  return plain(lines.join("\n"));
}

/** The answer to "Why did it change": the Analysis runs in Ziffr (spec 0116 plan gates), so chat names the Metric and points there. */
export async function whyAnswer(actor: Actor, metricId: number | null, language: Language): Promise<CaptureReply[] | null> {
  const { metrics } = await visibleFigures(actor);
  const metric = metrics.find((m) => m.id === metricId);
  if (!metric) return null;
  const site = await siteOf();
  return plain(say(language, `Why ${metric.name} changed is answered in Ziffr, with its Analysis: ${site}/metrics/${metric.slug}`, `Warum sich ${metric.name} geändert hat, beantwortet Ziffr mit seiner Analyse: ${site}/metrics/${metric.slug}`));
}

/** Typed "undo": takes back the person's last value sent from this chat while its Undo is still offered, by the checks of the Undo button. */
export async function undoAnswer(actor: Actor, app: CaptureChat, language: Language): Promise<CaptureReply[]> {
  const none = plain(say(language, "I find no value of yours from here that can be taken back now.", "Ich finde keinen Wert von dir von hier, der sich jetzt zurücknehmen lässt."));
  if (actor.key || !actor.personId) return none;
  const { data: last } = await db().from("value_recordings").select("id, metric_id, period_start, observation_id").eq("workspace_id", actor.workspaceId).eq("sender_id", actor.personId).is("undone_at", null).order("id", { ascending: false }).limit(1);
  const r = last?.[0];
  if (!r) return none;
  const { data: seen } = await db().from("observations").select("source").eq("id", Number(r.observation_id)).limit(1);
  if (seen?.[0]?.source !== app) return none;
  const offers = await undoOffers(actor, Number(r.metric_id), String(r.period_start));
  if (!offers.some((o) => o.recording === Number(r.id))) return none;
  const done = await pressUndo(actor, app, { kind: "undo", metricId: Number(r.metric_id), period: String(r.period_start), recording: Number(r.id) });
  return plain(done.outcome === "undone" ? done.said : done.notice);
}
