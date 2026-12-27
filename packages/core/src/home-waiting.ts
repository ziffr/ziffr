// Home's "Give all" and "Approve" on a row (spec 0080, ticket #1672; GLOSSARY: Home, Approval, Token, Schedule, Unusual
// Value): what a row of Waiting for you needs to be done in place. Nothing here is a new way to do or see anything. Giving
// values sends each number through the person's own form link, `submitFormLink`, as the Schedule's form does; approving is
// `approveValue` (workflows.ts), which this file does not wrap, so its refusals are the Approval page's own. What is new is
// two reads for the row and the combined send, each checked against what this person is asked for.
// Security (AGENTS.md rules 2 to 4): both functions take the Actor first and refuse a key or a Feed. A number is named by
// its slug and the period's first day, and only a pair the person's own Schedule lists as a value due is taken: another
// Metric, a period nobody asked for and a teammate's number are refused alike, whatever a browser sends. The Token code, a
// credential, is looked up here and never leaves; the form link's intake still checks the period and the In-period Aggregation
// on every send. The Approval's words go only to its assignee, only while it is open, and hold what the Approval page shows
// them: the Metric, the period, the value, who submitted it and why it waits.
import { addDays, parseISO } from "date-fns";
import { Forbidden, type Actor } from "./actor";
import { yearStartOf } from "./fiscal-year";
import { submitFormLink } from "./form-submit";
import { formatExact, formatValue } from "./format";
import { actionThread } from "./page-data";
import { latestOfPeriod } from "./late-values";
import { approvalQuestionForWeb } from "./approval-question";
import { getState } from "./workflow-engine";
import { periodLabel } from "./periods";
import { ownFormCode, schedule } from "./schedule";
import { calendarSpan } from "./schedule-calendar";
import { undoOffers, type UndoOffer } from "./undo-offer";
import { peopleIn, submissionEffects, type SubmissionEffects } from "./submissions";
import { WAITING_DAYS_AHEAD } from "./waiting-for-you";
import { getOrdinaryMetrics } from "./workspace-data";
import { localTime, workspaceClock } from "./workspace-clock";
import { numberStyleOf } from "./workspace-settings";
import { isoDay } from "./iso-day";

/** The most numbers one row asks for in one go. */
const GIVE_ALL_MOST = 50;
const MAX_VALUE = 200;
const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** One field of the combined form: the number, the period it is for and the hint shown in the field. */
export type GiveAllField = { slug: string; period: string; name: string; periodLabel: string; placeholder: string };

/** What was said of one number that was sent. */
export type GiveAllRow = { slug: string; period: string; ok: boolean; detail: string; /** The value just sent, when the person may still take it back (GLOSSARY: Undo); the same offer the Metric's page makes. */ undo?: UndoOffer };

const notAPerson = (a: Actor) => (a as { feed?: boolean }).feed || a.key || typeof a.personId !== "string";

/** The numbers this person is asked for now, by slug and period: the Schedule's values due, as Home lists them. */
async function dueValues(actor: Actor) {
  const { timeZone, weekStart } = await workspaceClock(actor);
  const now = new Date();
  const today = localTime(now, timeZone).day;
  const last = isoDay(addDays(parseISO(today), WAITING_DAYS_AHEAD - 1));
  const s = await schedule(actor, calendarSpan(today, weekStart), now);
  const entries = [...s.overdue, ...s.days.filter((d) => d.date <= last).flatMap((d) => d.entries), ...s.undated];
  const due = new Map<string, NonNullable<(typeof entries)[number]["metric"]> & { label: string; forToken: string | null }>();
  for (const e of entries) if (e.kind === "value_due" && e.metric) due.set(`${e.metric.slug}|${e.period.start}`, { ...e.metric, label: e.period.label, forToken: new URLSearchParams(e.path.split("?")[1]).get("for") });
  return due;
}

/** The Metrics behind those values: a Workspace with thousands of Hierarchy cells has only the asked ones loaded. */
const dueMetrics = (actor: Actor, due: Awaited<ReturnType<typeof dueValues>>) => getOrdinaryMetrics(actor.workspaceId, { ids: [...due.values()].map((d) => d.id) });

/** The fields of the combined form for the numbers a row names, in the order asked. A number that is not this person's
 * to give now is left out, so a browser learns nothing of a Metric it was not asked about. */
export async function giveAllFields(actor: Actor, wanted: unknown): Promise<GiveAllField[]> {
  if (notAPerson(actor)) throw new Forbidden();
  if (!Array.isArray(wanted) || wanted.length > GIVE_ALL_MOST) throw new Error("Those numbers could not be read.");
  const asked = wanted.filter((w): w is { slug: string; period: string } => !!w && typeof w === "object" && SLUG.test((w as { slug?: string }).slug ?? "") && DAY.test((w as { period?: string }).period ?? ""));
  const due = await dueValues(actor);
  const metrics = await dueMetrics(actor, due);
  const out: GiveAllField[] = [];
  for (const w of asked) {
    const d = due.get(`${w.slug}|${w.period}`);
    const m = d && metrics.find((x) => x.id === d.id);
    if (!d || !m || out.some((o) => o.slug === w.slug && o.period === w.period)) continue;
    out.push({ slug: w.slug, period: w.period, name: d.name, periodLabel: d.label, placeholder: m.unit || (m.format === "currency" ? "€" : m.format === "percent" ? "%" : "Value") });
  }
  return out;
}

/** Sends the numbers typed into a row's combined form, each through the person's own form link, and says what became of
 * each. A field left empty is not sent. Each number is its own try: one that is refused does not stop the others. */
export async function giveAll(actor: Actor, entries: unknown, effects: SubmissionEffects = submissionEffects): Promise<GiveAllRow[]> {
  if (notAPerson(actor)) throw new Forbidden();
  if (!Array.isArray(entries) || entries.length > GIVE_ALL_MOST) throw new Error("Those numbers could not be read.");
  const typed: { slug: string; period: string; value: string }[] = [];
  for (const e of entries) {
    const r = (e ?? {}) as Record<string, unknown>;
    if (typeof r.slug !== "string" || !SLUG.test(r.slug) || typeof r.period !== "string" || !DAY.test(r.period) || typeof r.value !== "string") throw new Error("Those numbers could not be read.");
    if (typed.some((t) => t.slug === r.slug && t.period === r.period)) throw new Error("Those numbers could not be read.");
    const value = r.value.trim();
    if (value.length > MAX_VALUE) throw new Error("A number was too long.");
    if (value) typed.push({ slug: r.slug, period: r.period, value });
  }
  if (!typed.length) throw new Error("Give at least one number.");
  const due = await dueValues(actor);
  const metrics = await dueMetrics(actor, due);
  const rows: GiveAllRow[] = [];
  for (const t of typed) {
    // Only what this person is asked for; the same words for a number that does not exist, is not theirs or is not due.
    const code = due.has(`${t.slug}|${t.period}`) ? await ownFormCode(actor, t.slug, due.get(`${t.slug}|${t.period}`)!.forToken) : null;
    if (!code) { rows.push({ slug: t.slug, period: t.period, ok: false, detail: "This number is not asked of you now." }); continue; }
    const r = await submitFormLink(code, { value: t.value, period: t.period }, effects);
    // The form link's period refusal speaks of a link; here the row is the form, so it says what the form says elsewhere.
    const notNow = r.outcome === "rejected_period";
    const ok = !r.outcome.startsWith("rejected");
    if (!ok) { rows.push({ slug: t.slug, period: t.period, ok, detail: notNow ? "This number is not asked of you now." : r.detail }); continue; }
    // The row already names the number, so the answer is short and without the Workflow's inner words: what the Workflow
    // did next ("sent for approval") stays; a plain "published" is the normal case and is not repeated.
    const next = r.detail.split(" Workflow: ")[1]?.replace(/\.$/, "");
    const label = due.get(`${t.slug}|${t.period}`)?.label ?? t.period;
    const detail = `Recorded ${t.value} for ${label}.${next && next !== "published" ? ` ${next.charAt(0).toUpperCase()}${next.slice(1)}.` : ""}`;
    // Undo is offered only for the actor's own latest value, by the same checks as the Metric's page.
    const m = metrics.find((x) => x.slug === t.slug);
    const [undo] = m ? await undoOffers(actor, m.id, t.period).catch(() => []) : [];
    rows.push({ slug: t.slug, period: t.period, ok, detail, ...(undo ? { undo } : {}) });
  }
  return rows;
}

/** What an Approval says before it is approved on the row. */
export type ApprovalToConfirm = { metric: string; period: string; value: string; submittedBy: string; reason: string | null };

/** What the person is about to approve: only an open Approval assigned to them, with a value to show. Reads what the
 * Approval page reads (`actionThread`, which refuses what the person may not read); approving itself stays the core's
 * `approveValue`, which refuses a value that is the person's own. */
export async function approvalToConfirm(actor: Actor, actionId: unknown): Promise<ApprovalToConfirm> {
  if (notAPerson(actor)) throw new Forbidden();
  const id = Number(actionId);
  const refused = new Error("This approval is not yours, or it is done.");
  if (!Number.isSafeInteger(id) || id < 1) throw refused;
  const t = await actionThread(actor, id);
  const a = t?.action;
  if (!t || !a || a.purpose !== "approval" || a.assignee_id !== actor.personId || a.status !== "open" || !t.metric) throw refused;
  const [yearStart, style, people] = await Promise.all([yearStartOf(actor.workspaceId), numberStyleOf(actor.workspaceId), peopleIn(actor.workspaceId)]);
  const label = periodLabel(a.period_start, t.metric.period, yearStart);
  // An Approval waiting is not tied to a value row by the engine (a Self-check is): its question names the value it was
  // opened for, so that is what is shown. A newer value (a Correction, a late one) is not shown as if it were that one.
  const words = approvalQuestionForWeb(a.question);
  const head = `Approve ${t.metric.name} for ${label}: `;
  // A question opened before it named the exact number has it rounded; it stands for the value only while it is that
  // value rounded. The number ends at ", " or at the full stop, so "3" is not found in "3.5" or "3,5".
  const names = (n: string) => words.startsWith(head + n) && /^($|, |\.($|\s))/.test(words.slice((head + n).length));
  const namedIn = (v: number) => [formatExact(t.metric!, v, style), formatValue(t.metric!, v, style)].find(names);
  let value: string;
  /** The number as the question writes it: what the reasons come after. */
  let written: string;
  let submitterId: string | null;
  if (t.observation) {
    if (t.observation.value === null) throw refused;
    value = formatExact(t.metric, t.observation.value, style);
    written = namedIn(t.observation.value) ?? value;
    submitterId = t.observation.submitter_id;
  } else {
    const latest = await latestOfPeriod(actor.workspaceId, t.metric.id, a.period_start, "display");
    if (!latest || latest.value === null) throw refused;
    const named = namedIn(latest.value);
    if (!named) throw new Error("A newer value came in. Open the Approval.");
    value = formatExact(t.metric, latest.value, style);
    written = named;
    // Whom the round is about, as `approve` names them, not whoever sent the latest value.
    submitterId = (await getState(t.metric.id, a.period_start))?.approval_for ?? latest.submitter_id;
  }
  const submitter = submitterId ? people.find((p) => p.id === submitterId)?.name ?? "Someone who left" : "A program";
  // The question reads "Approve <Metric> for <period>: <value>, <reasons>. Reply ..."; the reasons are what follows the value.
  const rest = words.startsWith(head + written) ? words.slice((head + written).length).replace(/^,\s*/, "").replace(/\.\s*$/, "").trim() : "";
  return { metric: t.metric.name, period: label, value, submittedBy: submitter, reason: rest ? rest.slice(0, 300) : "Its Workflow asks for an Approval." };
}
