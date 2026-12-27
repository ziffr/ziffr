// What the form link's page adds for its own person once they are signed in (spec 0055, ticket #1134; GLOSSARY: Token,
// Submitter, Schedule): earlier values, the period an address may name, and the next value due. It only reads, and adds
// no right: everything comes from the Record a value offer and the person's own Schedule. A link holder who is not that
// signed-in person gets nothing from here.
import type { Actor } from "./actor";
import { db } from "./db";
import { recordingOffer, recordingOffers, recordingToken } from "./record-own-value";
import { schedule } from "./schedule";
import type { TokenRow } from "./tokens";

/** A value the person still owes and can record: no Token code, only what leads to it through a signed-in address. */
export type NextValueDue = { slug: string; name: string; period: string; periodLabel: string };

/** What the page may show the signed-in person whose form link it is. */
export type FormLinkExtras = {
  metricId: number;
  /** An earlier period the address names and the person may record, with the value it holds; null when it names none. */
  named: { start: string; label: string; has: string | null } | null;
  /** True when the address names the running period, which the form then shows even while an earlier one waits. */
  running: boolean;
  /** The values held by the periods the Record a value form offers, newest first: the page picks the last one before the period on screen. */
  recent: { start: string; value: string; periodLabel: string }[];
  next: NextValueDue | null;
};

/** The next value of the person's Schedule that is due and that Record a value takes, other than the one on screen:
 * the most overdue first, then the coming days. */
async function nextValueDue(actor: Actor, metricId: number, shown: string): Promise<NextValueDue | null> {
  const mine = await schedule(actor);
  const due = [...mine.overdue, ...mine.days.flatMap((d) => d.entries)].flatMap((e) => (e.kind === "value_due" && e.metric && !(e.metric.id === metricId && e.period.start === shown) ? [{ metric: e.metric, period: e.period }] : []));
  if (!due.length) return null;
  // The Schedule reaches further back than the form does, and lists Metrics that take no web form value.
  const offers = await recordingOffers(actor, due.map((d) => d.metric.id));
  const next = due.find((d) => offers[d.metric.id]?.periods.some((p) => p.start === d.period.start));
  return next ? { slug: next.metric.slug, name: next.metric.name, period: next.period.start, periodLabel: next.period.label } : null;
}

/** The extras for the form link `code`, only when it is the actor's own Token in the actor's Workspace and they may
 * record the Metric (Record a value's own check: a Metric they see, a valid Token); null for everyone else. `code` and
 * `period` come from the address and are untrusted: a period is taken only when the form offers it. */
export async function formLinkExtras(actor: Actor, code: unknown, period?: unknown): Promise<FormLinkExtras | null> {
  if (actor.key || !actor.personId || typeof code !== "string" || !/^[A-Za-z0-9_-]{4,80}$/.test(code)) return null;
  const { data: token } = await db().from("tokens").select("metric_id").eq("workspace_id", actor.workspaceId).eq("code", code).eq("submitter_id", actor.personId).maybeSingle();
  if (!token) return null;
  const metricId = token.metric_id as number;
  const offer = await recordingOffer(actor, metricId);
  if (!offer) return null;
  const current = offer.periods.find((p) => p.start === offer.current)!;
  // Security: a named period is saved by Record a value, which picks a Token itself. A person may hold several on one Metric
  // (their own, and one for each person they stand in for), so it is offered only when the Token picked is this link's;
  // else the link's own submission records, under the name the page says.
  const { data: held } = await db().from("tokens").select("code, metric_id, submitter_id, stand_in_id, stands_in_for, expires_at").eq("workspace_id", actor.workspaceId).eq("metric_id", metricId);
  const recordsByThisLink = recordingToken((held ?? []) as (TokenRow & { code: string })[], actor.personId)?.code === code;
  const named = recordsByThisLink ? (offer.periods.find((p) => p.start === period && p.start !== current.start) ?? null) : null;
  const recent = offer.periods.flatMap((p) => (p.has === null ? [] : [{ start: p.start, value: p.has, periodLabel: p.label }]));
  return { metricId, named, running: period === current.start, recent, next: await nextValueDue(actor, metricId, (named ?? current).start) };
}
