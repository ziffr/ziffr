// Paste values (spec 0026; GLOSSARY: Observation, Token, In-period Aggregation, Lock, Unusual Value, Approval, Import): a
// signed-in person's paste from a spreadsheet, previewed without writing and then recorded value by value through
// submitValue, on the web form, through a Token they hold. Only Metrics they may see are read, so one they cannot
// see is never named; only Metrics they submit for are recorded. "Record as history" makes a paste an Import, only
// for its Metric Owner or an Owner or Admin who submits for it, and only for past periods without a value.
import { choiceOf, FIGURE_WORDS } from "./metric-choices";
import { Forbidden, type Actor, can } from "./actor";
import { condensedRefusal, condensedSpans } from "./condensed-values";
import { visibleMetricIds } from "./access";
import { targetFor } from "./compare";
import { db } from "./db";
import { sendingLimit } from "./sending-limit";
import { sendingLimitDefault } from "./sending-limits";
import { yearStartOf } from "./fiscal-year";
import { formatValue } from "./format";
import { periodLabel, periodStart, shiftPeriod, type YearStart } from "./periods";
import { PASTE_LIMITS, pasteProblemText, pasteReadingText, readPaste, type PasteLayout, type PasteMetric, type PasteValue } from "./paste-reader";
import { aggregationOf } from "./record-value";
import { openRows } from "./sealed-columns";
import { peopleIn, submissionEffects, submitValue, type SubmissionEffects, type SubmissionResult } from "./submissions";
import { assertSeesMetrics } from "./sharing";
import { DEMO_WORKSPACE_ID } from "./team";
import { oneToken, tokenValid, type TokenRow } from "./tokens";
import type { Metric, Observation, ValueSource } from "./types";
import { valueOutlook, type ValueOutlook } from "./workflow-engine";
import { unusualReasons } from "./workflow-rules";
import { getLatestObservations, getMetrics } from "./workspace-data";
import { answerReadingOf, numberStyleOf } from "./workspace-settings";
import type { NumberStyle } from "./number-style";
import { cellsByNewName, newNumbers, type NewNumber } from "./paste-new";
import { admitSubmitted } from "./value-admission";
import { refuseInDemo } from "./demo";
import { DEMO_VALUE_LIMITS } from "./demo-limits";
import { visitHeaders } from "./demo-visit-scope";
import { DEMO_VALUE_WORDS } from "./demo-words";
import { workspaceToday } from "./workspace-clock";

/** The most values one person may paste in any 24 hours, across all their pastes (spec 0026, "Limits"). */
export const PASTED_VALUES_PER_DAY = sendingLimitDefault("valuesPerFeed");

/** The same in the demo, where every visitor acts as the same made-up people: one visitor cannot use up a day for all
 * the others, nor fill the shared Workspace with values. */
export const PASTED_VALUES_PER_DAY_IN_DEMO = 500;

/** The day's limit for the actor's Workspace. */
const dailyLimit = async (actor: Actor) => (actor.workspaceId === DEMO_WORKSPACE_ID ? PASTED_VALUES_PER_DAY_IN_DEMO : await sendingLimit("valuesPerFeed"));

/** What a value of a paste does, or did: recorded as it stands, recorded as history (an Import), replacing, added to
 * or kept beside the value there, a proposed Correction for a Locked period, refused by the In-period Aggregation or for
 * being in the paste twice, skipped as a total, or refused for another reason. Whether it asks for Approval is said beside it. */
export type PasteOutcome = "recorded" | "history" | "replaces" | "adds_up" | "kept_beside" | "unchanged" | "locked" | "duplicate" | "skipped" | "refused";

const OUTCOMES: readonly PasteOutcome[] = ["recorded", "history", "replaces", "adds_up", "kept_beside", "unchanged", "locked", "duplicate", "skipped", "refused"];

/** One value of a paste and what it does. Metric, period and earlier value are named only for a Metric the person
 * may see; for any other the row holds the cell's place and text and nothing more. */
export type PasteRow = {
  place: string;
  /** The value cell as it was pasted. */
  text: string;
  metric: { id: number; slug: string; name: string } | null;
  period: string | null;
  periodLabel: string | null;
  value: number | null;
  /** The value as Ziffr will store and show it, in the Workspace's Number Style and the Metric's unit. */
  valueText: string | null;
  /** The value there now, shown when this one replaces it, adds to it or is kept beside it. */
  before: string | null;
  outcome: PasteOutcome;
  /** Why, in words. */
  detail: string;
  /** The Workflow asks for Approval: the Unusual Value check's reasons (none when every value is approved), and who
   * is asked first (null: nobody but the person pasting could approve it, so it waits). */
  approval: { reasons: string[]; approver: string | null } | null;
  /** Left out by the person: neither counted nor recorded. */
  leftOut: boolean;
  /** The name the cell gave, when it is no number the person can see: the page may offer to create it (spec 0146). */
  name?: string;
  /** At recording: the outcome is not the one the preview gave, since something changed in between. */
  changed?: boolean;
};

/** A paste previewed or recorded: the layout read, the other readings that fit, every value with what it does, the
 * counts by outcome, who would be asked for Approval how often, the Metrics the person may record as history, and
 * how many values they may still paste today. */
export type PasteReport = {
  ok: true;
  layout: PasteLayout;
  alternatives: PasteLayout[];
  metrics: number;
  periods: number;
  rows: PasteRow[];
  counts: Record<PasteOutcome, number>;
  approvals: { approver: string | null; name: string | null; count: number }[];
  historyMetrics: { id: number; name: string }[];
  leftToday: number;
  /** Names Ziffr does not know, each with what creating it would take (spec 0146). They are the person's own cells, so
   * someone who may not create is told them too (`mayNotCreate`). */
  unknown: NewNumber[];
  /** Names are unknown, and the person may not create numbers here. */
  mayNotCreate: boolean;
};

/** A paste that was not read, or not recorded because it would cross the day's limit; `detail` says why. */
export type PasteRefusal = { ok: false; reason: string; detail: string };

/** What the browser sends: the pasted text, the Metric the page was opened for, the layout picked, the places left
 * out, the Metrics to record as history, and (at recording) the outcomes the preview showed, to say what changed. */
export type PasteInput = { text: string; metricId?: number | null; layout?: string | null; leaveOut?: string[]; asHistory?: number[]; expected?: Record<string, string>;
  /** The Workspace the screen shows the person; the paste is refused when they are in another one by now. */
  workspaceId?: string };

/** A PasteInput checked for shape and size: it comes from a browser. */
type Checked = { text: string; metricId: number | null; layout: PasteLayout | null; leaveOut: Set<string>; asHistory: Set<number>; expected: Map<string, PasteOutcome> };

const LAYOUTS: readonly PasteLayout[] = ["wide", "wide_transposed", "long", "one_metric"];
const PLACE = /^[A-Z]{1,3}[1-9]\d{0,6}$/;

/** The refusal when the screen showed another Workspace than the one the person is in now: switched in another tab. */
function otherWorkspace(actor: Actor, input: PasteInput): PasteRefusal | null {
  const shown = input?.workspaceId;
  return shown === undefined || shown === actor.workspaceId ? null : { ok: false, reason: "other_workspace", detail: "You are in another Workspace now. Reload the page and check where these numbers go. Nothing was recorded." };
}

/** Checks what a browser sent: a string within the size limit, ids as integers, places as cell names, at most as
 * many of each as a paste may hold. Anything else is refused, never cut or guessed. */
function check(input: unknown): Checked {
  const i = (input ?? {}) as Record<string, unknown>;
  if (typeof i.text !== "string") throw new Error("Paste the cells as text.");
  // Counted in bytes of UTF-8, as the limit is: "€" is three.
  if (new TextEncoder().encode(i.text).length > PASTE_LIMITS.bytes) throw new Error(pasteReadingText({ ok: false, reason: "too_large" }));
  const metricId = i.metricId === null || i.metricId === undefined ? null : Number(i.metricId);
  if (metricId !== null && !Number.isSafeInteger(metricId)) throw new Error("That is not a Metric.");
  const layout = i.layout === null || i.layout === undefined ? null : (LAYOUTS as readonly unknown[]).includes(i.layout) ? (i.layout as PasteLayout) : undefined;
  if (layout === undefined) throw new Error("That is not a layout Ziffr reads.");
  const list = (v: unknown, max: number): unknown[] => {
    if (v === undefined || v === null) return [];
    if (!Array.isArray(v) || v.length > max) throw new Error("The paste could not be read. Paste it again.");
    return v;
  };
  const leaveOut = list(i.leaveOut, PASTE_LIMITS.values).map((p) => (typeof p === "string" && PLACE.test(p) ? p : null));
  const asHistory = list(i.asHistory, PASTE_LIMITS.values).map((x) => (Number.isSafeInteger(x) ? (x as number) : null));
  const expectedIn = i.expected === undefined || i.expected === null ? [] : typeof i.expected === "object" && !Array.isArray(i.expected) ? Object.entries(i.expected as object) : null;
  if (!expectedIn || expectedIn.length > PASTE_LIMITS.values) throw new Error("The paste could not be read. Paste it again.");
  const expected = expectedIn.map(([p, o]) => (PLACE.test(p) && (OUTCOMES as readonly unknown[]).includes(o) ? ([p, o as PasteOutcome] as const) : null));
  if (leaveOut.includes(null) || asHistory.includes(null) || expected.includes(null)) throw new Error("The paste could not be read. Paste it again.");
  return { text: i.text, metricId, layout, leaveOut: new Set(leaveOut as string[]), asHistory: new Set(asHistory as number[]), expected: new Map(expected as [string, PasteOutcome][]) };
}

/** Everything a paste is read and judged with, for this person in their Workspace. */
export type Setting = {
  ws: string;
  actorId: string;
  /** An Owner or Admin of the Workspace. */
  elevated: boolean;
  /** A Guest: shown no value waiting for approval or rejected, not even the one a paste would replace (ticket #2595). */
  guest: boolean;
  style: NumberStyle;
  yearStart: YearStart;
  reading: { languages: string[]; monthFirst: boolean };
  /** Metrics the person may see, by id. */
  visible: Map<number, Metric>;
  /** The Token each Metric they submit for is recorded through: their own, else one they hold as a Stand-in. */
  tokens: Map<number, string>;
  /** Metrics they may record as history: they submit for it, and own it or are an Owner or Admin. */
  history: Set<number>;
  leftToday: number;
  /** The day it is in the Workspace (yyyy-mm-dd). */
  today: string;
  /** Whether they may create a Metric here. */
  mayCreate: boolean;
};

/** Loads the setting: only a signed-in person, never a key; only their Workspace's Metrics they may see. */
export async function settingFor(actor: Actor): Promise<Setting> {
  if (actor.key || !actor.personId) throw new Forbidden();
  const ws = actor.workspaceId;
  const metrics = await getMetrics(ws);
  const [ids, style, yearStart, reading, { data: mine }, leftToday] = await Promise.all([
    visibleMetricIds(ws, actor.personId, metrics),
    numberStyleOf(ws),
    yearStartOf(ws),
    answerReadingOf(ws),
    db().from("tokens").select("code, metric_id, submitter_id, stand_in_id, stands_in_for, expires_at, id").eq("workspace_id", ws).eq("submitter_id", actor.personId).order("id"),
    leftTodayFor(actor),
  ]);
  const visible = new Map(metrics.filter((m) => ids.has(m.id)).map((m) => [m.id, m]));
  // A Stand-in's Token counts only while they still stand in on the submitter's own Token (tokens.ts): those are read
  // for the Metrics the person holds a Token for, and nothing else.
  const held = ((mine ?? []) as (TokenRow & { code: string })[]).filter((t) => visible.has(t.metric_id));
  const { data: others } = held.some((t) => t.stands_in_for)
    ? await db().from("tokens").select("metric_id, submitter_id, stand_in_id, stands_in_for").eq("workspace_id", ws).in("metric_id", [...new Set(held.map((t) => t.metric_id))]).is("stands_in_for", null)
    : { data: [] };
  const all = [...held, ...((others ?? []) as TokenRow[])];
  const tokens = new Map<number, string>();
  // Their own Token first: a Stand-in's is used only for a Metric they hold no Token of their own for, and stand in on for one person.
  for (const id of new Set(held.map((t) => t.metric_id))) {
    const token = oneToken(held.filter((t) => t.metric_id === id && tokenValid(t, all)));
    if (token) tokens.set(id, token.code);
  }
  const elevated = actor.role === "owner" || actor.role === "admin";
  const history = new Set([...tokens.keys()].filter((id) => elevated || visible.get(id)!.owner_id === actor.personId));
  return { ws, actorId: actor.personId, elevated, guest: actor.role === "guest", style, yearStart, reading, visible, tokens, history, leftToday, today: await workspaceToday(ws), mayCreate: can(actor, "create") && ws !== DEMO_WORKSPACE_ID };
}

/** How many more values the person may paste today, in any of their Workspaces: the limit less what their pastes
 * claimed in the last 24 hours (claimPasted, in the database). */
async function leftTodayFor(actor: Actor): Promise<number> {
  return claimPasted(actor, 0);
}

/** Claims `count` values of the person's daily limit in one locked step in the database, so two pastes at once never
 * both pass on the same count. Returns how many are left after it, or, when the claim would cross the limit, a
 * negative number: -1 minus how many were left, and nothing is claimed. */
export async function claimPasted(actor: Actor, count: number): Promise<number> {
  const { data, error } = await db().rpc("claim_pasted_values", { p_person: actor.personId, p_count: count, p_limit: await dailyLimit(actor) });
  if (error || typeof data !== "number") {
    console.error("claim_pasted_values failed:", error?.message ?? "no answer");
    throw new Error("The paste could not be checked. Try again in a moment.");
  }
  return data;
}

/** The paste read for the person: only Metrics they may see are matched. */
function readFor(s: Setting, c: Checked) {
  const metrics: PasteMetric[] = [...s.visible.values()].map((m) => ({ id: m.id, slug: m.slug, name: m.name, period: m.period, unit: m.unit, format: m.format, accepts_future: m.accepts_future }));
  return readPaste(c.text, { ...readContext(s), metrics, metricId: c.metricId, layout: c.layout });
}

/** What the person's cells are read with, apart from their Metrics. */
const readContext = (s: Setting) => ({ style: s.style, today: s.today, yearStart: s.yearStart, ...s.reading });

/** A row for a value refused before any rule of its Metric was asked. */
function refusedRow(v: PasteValue, s: Setting, detail: string, leftOut: boolean, outcome: PasteOutcome = "refused"): PasteRow {
  const m = v.metricId === null ? undefined : s.visible.get(v.metricId);
  return {
    place: v.place, text: v.text, metric: m ? { id: m.id, slug: m.slug, name: m.name } : null,
    period: v.period, periodLabel: m && v.period ? periodLabel(v.period, m.period, metricYearStart(m, s)) : null,
    value: v.value, valueText: m && v.value !== null ? formatValue(m, v.value, s.style) : null, before: null, outcome, detail, approval: null, leftOut,
    ...(v.problem?.reason === "not_visible" ? { name: v.problem.text } : {}),
  };
}

/** A day, week or month is the same whatever the year start; quarters and years follow the Workspace's. */
const metricYearStart = (m: Metric, s: Setting): YearStart => (m.period === "quarter" || m.period === "year" ? s.yearStart : 1);

/** Why a value the reader took is refused before its Metric's rules are asked: the person does not submit for it, it
 * is derived, or it does not take values on the web form. Null when nothing stands in its way. */
function refusalOf(v: PasteValue, s: Setting): string | null {
  if (v.problem) return pasteProblemText(v.problem, v.metricId === null ? undefined : s.visible.get(v.metricId)?.period);
  const m = s.visible.get(v.metricId!)!;
  if (!s.tokens.has(m.id)) return notSender(m, mayNameSelf(m, s));
  return takesPaste(m);
}

/** How the refusal for someone not named as a Submitter begins, for a caller that says more about where to add them. */
export const NOT_NAMED = "You are not named to send values for";

/** The sentence for a Metric the person sees but is not named to send values for. With takesPaste, the one source of
 * the words, for the refusal of a value and for pasteReasons, so they never differ. */
const notSender = (m: Metric, mayEdit: boolean) =>
  `${NOT_NAMED} ${m.name}. ` + (mayEdit ? "Add yourself under Who submits in its settings." : "Ask its owner to add you.");

/** Whether the person may add themselves under Who submits: an Owner or Admin, or the Metric's own owner (the same
 * people the paste's "record as history" already trusts). Decides only which hint they read; nothing about the Metric
 * beyond what they already see. */
const mayNameSelf = (m: Metric, s: Setting) => s.elevated || m.owner_id === s.actorId;

/** How each way into a Metric reads in "gets its values from …". */
const VIA: Record<ValueSource, string> = { spreadsheet: "a spreadsheet file", api: "a Feed", slack: "Slack", mail: "email", telegram: "Telegram", teams: "Teams", whatsapp: "WhatsApp", web_form: "the web form" };

/** Why a Metric takes no pasted values whoever asks, or null: archived, derived, or the web form turned off. The one
 * rule both the refusal of a value and the page's offer of Metrics use, so they never differ. */
function takesPaste(m: Metric): string | null {
  if (m.archived_at) return `${m.name} is archived. Bring it back to paste values for it.`;
  if (m.formula) return `${m.name} is a Derived Metric: it is computed, never submitted.`;
  if (!m.sources.includes("web_form")) {
    const via = m.sources.map((x) => VIA[x]);
    const from = via.length === 0 ? "elsewhere" : via.length === 1 ? via[0] : `${via.slice(0, -1).join(", ")} or ${via[via.length - 1]}`;
    return `${m.name} gets its values from ${from}, so nothing can be pasted into it.`;
  }
  return null;
}

/** The outcome of a value refused before its Metric's rules are asked. */
const refusedOutcome = (v: PasteValue): PasteOutcome => (v.problem?.reason === "duplicate" ? "duplicate" : v.problem?.reason === "total" ? "skipped" : "refused");

/** The values to judge, in the order they are recorded: per Metric, oldest period first, so the Unusual Value check
 * compares each with the one before as it stands by then. */
function inRecordingOrder(values: PasteValue[]): PasteValue[] {
  return [...values].sort((a, b) => (a.metricId ?? 0) - (b.metricId ?? 0) || String(a.period).localeCompare(String(b.period)));
}

/** The cells of a paste that carry a name the person sees no number for, with what they are read with: for creating
 * those numbers (paste-create.ts). Only the person's own pasted cells; nothing about a Metric leaves here. */
export async function newNumberCells(actor: Actor, input: PasteInput): Promise<{ cells: Map<string, PasteValue[]>; ctx: ReturnType<typeof readContext> } | PasteRefusal> {
  const c = check(input);
  const s = await settingFor(actor);
  const read = readFor(s, c);
  if (!read.ok) return { ok: false, reason: read.reason, detail: pasteReadingText(read) };
  return { cells: cellsByNewName(read.values.filter((v) => !c.leaveOut.has(v.place))), ctx: readContext(s) };
}

/** Previews a paste for the actor (spec 0026, "The preview"): every value with what it would do under the Metric's
 * In-period Aggregation, Locks, Unusual Value check and Approvals, as of now, without writing anything. */
export async function previewValues(actor: Actor, input: PasteInput): Promise<PasteReport | PasteRefusal> {
  const elsewhere = otherWorkspace(actor, input);
  if (elsewhere) return elsewhere;
  const c = check(input);
  const s = await settingFor(actor);
  const read = readFor(s, c);
  if (!read.ok) return { ok: false, reason: read.reason, detail: pasteReadingText(read) };
  const rows = await judge(s, c, read.values);
  return report(s, read, rows);
}

/** The stored values a paste of the same number need not write again: the person's own, sent by the web form or a paste, of a
 * Metric where a new value replaces the old one and the period's figure is its Last value. Writing it again would change
 * nothing and only take the Undo of the first recording away. Never another person's, another way in's or a Filled-in
 * Value (spec 0046): theirs would be left without a recording, and the earlier Undo would take the number with it. */
async function repeatable(s: Setting, latest: Observation[]): Promise<Set<number>> {
  const mine = latest.filter((o) => o.submitter_id === s.actorId && (o.source === "web_form" || o.source === "spreadsheet") && !o.access_key_id && s.visible.get(o.metric_id)?.submission_rule === "overwrite");
  const metricIds = [...new Set(mine.map((o) => o.metric_id))];
  const last = new Set((await Promise.all(metricIds.map(async (id) => ((await aggregationOf(id)) === "last" ? id : null)))).filter((id) => id !== null));
  const ids = mine.filter((o) => last.has(o.metric_id)).map((o) => o.id);
  const own = new Set<number>();
  // In parts, so that the list of ids stays short enough to ask for. A part that cannot be read skips nothing.
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await db().from("observations").select("id").eq("workspace_id", s.ws).in("id", ids.slice(i, i + 200)).is("entered_by", null);
    for (const r of data ?? []) own.add(Number(r.id));
  }
  return own;
}

/** Whether a pasted value is such a repeat: one sent back may be sent again. */
function sameAsThere(own: Set<number>, value: number, there: Observation | undefined, sentBack: boolean): boolean {
  return there !== undefined && own.has(there.id) && !sentBack && Number(there.value) === value;
}
const unchangedWords = (there: string): string => `Already ${there}: nothing to record.`;

/** What each value would do, simulated in recording order against the values there now. */
async function judge(s: Setting, c: Checked, values: PasteValue[]): Promise<PasteRow[]> {
  const byPlace = new Map<string, PasteRow>();
  const go: PasteValue[] = [];
  for (const v of values) {
    const leftOut = c.leaveOut.has(v.place);
    const why = refusalOf(v, s);
    if (why) byPlace.set(v.place, refusedRow(v, s, why, leftOut, refusedOutcome(v)));
    else if (leftOut) byPlace.set(v.place, refusedRow(v, s, "Left out.", true));
    else go.push(v);
  }
  const ids = [...new Set(go.map((v) => v.metricId!))];
  if (ids.length) {
    const [latest, { data: states }, { data: targetRows }, outlooks, spans] = await Promise.all([
      getLatestObservations(s.ws, { metricIds: ids, withHeld: !s.guest }),
      db().from("period_states").select("metric_id, period_start, state, rejected").eq("workspace_id", s.ws).in("metric_id", ids).or("state.eq.locked,rejected.eq.true"),
      db().from("series_values").select("metric_id, kind, period_start, value, value_sealed").eq("workspace_id", s.ws).in("metric_id", ids).eq("kind", "target"),
      // Values are recorded under the person pasting, also through a Token they hold as a Stand-in.
      Promise.all(ids.map(async (id) => [id, await valueOutlook(id, s.actorId)] as const)),
      // Periods condensed (spec 0033) take no more values: a row for one is refused, row by row, with the day.
      condensedSpans(s.ws, ids),
    ]);
    // Target Series points are sealed with the Workspace Key; one that does not open is left out.
    const targets = (await openRows("series_values", s.ws, (targetRows ?? []) as Record<string, unknown>[], "display")).filter((t) => typeof t.value === "number") as { metric_id: number; period_start: string; value: number }[];
    // The values as they will stand while the paste is recorded, period by period.
    const now = new Map(latest.map((o) => [`${o.metric_id} ${o.period_start}`, Number(o.value)]));
    const stored = new Map(latest.map((o) => [`${o.metric_id} ${o.period_start}`, o]));
    const where = (is: (x: { state: string; rejected: boolean }) => boolean) => new Set((states ?? []).filter(is).map((x) => `${x.metric_id} ${x.period_start}`));
    const locked = where((x) => x.state === "locked");
    const sentBack = where((x) => x.rejected);
    const outlook = new Map(outlooks);
    const own = await repeatable(s, latest);
    for (const v of inRecordingOrder(go)) {
      const m = s.visible.get(v.metricId!)!;
      const ys = metricYearStart(m, s);
      const key = `${m.id} ${v.period}`;
      const row: PasteRow = { ...refusedRow(v, s, "", false, "recorded") };
      const there = now.get(key);
      const fv = (x: number) => formatValue(m, x, s.style);
      const condensed = spans.find((c) => c.metric_id === m.id && v.period! >= c.period_start && v.period! <= c.period_end);
      if (condensed) {
        byPlace.set(v.place, { ...row, outcome: "refused", detail: condensedRefusal(condensed.condensed_on) });
        continue;
      }
      if (sameAsThere(own, v.value!, stored.get(key), sentBack.has(key))) {
        byPlace.set(v.place, { ...row, outcome: "unchanged", before: fv(there!), detail: unchangedWords(fv(there!)) });
        continue;
      }
      if (locked.has(key)) {
        byPlace.set(v.place, { ...row, outcome: "locked", detail: `${row.periodLabel} is locked: the value would go to the Metric Owner as a proposed Correction.` });
        continue;
      }
      let after = v.value!;
      if (there === undefined) {
        const current = periodStart(s.today, m.period, ys);
        const history = c.asHistory.has(m.id) && s.history.has(m.id) && v.period! < current && v.period! >= shiftPeriod(current, m.period, -1000);
        Object.assign(row, history ? { outcome: "history", detail: "Will be recorded as history: imported, without the Unusual Value check." } : { outcome: "recorded", detail: "Will be recorded." });
      } else {
        row.before = fv(there);
        switch (choiceOf(m)) {
          case "reject":
            byPlace.set(v.place, { ...row, outcome: "duplicate", detail: `${row.periodLabel} already has ${fv(there)}, and the Metric's rule rejects a second value.` });
            continue;
          case "overwrite": Object.assign(row, { outcome: "replaces", detail: `Replaces ${fv(there)}.` }); break;
          // Another value of an Average, Min or Max counts with the others; an average's new figure is not worked out here.
          case "average": case "min": case "max": if (m.in_period_aggregation !== "average") after = m.in_period_aggregation === "min" ? Math.min(there, v.value!) : Math.max(there, v.value!);
            Object.assign(row, { outcome: "replaces", detail: `Counts towards ${FIGURE_WORDS[choiceOf(m)]} (now ${fv(there)}).` }); break;
          case "add": after = Math.round((there + v.value!) * 1e6) / 1e6; Object.assign(row, { outcome: "adds_up", detail: `Adds up: ${fv(there)} + ${fv(v.value!)} = ${fv(after)}.` }); break;
          default: Object.assign(row, { outcome: "kept_beside", detail: `Kept beside ${fv(there)}.` });
        }
      }
      row.approval = approvalFor(m, v.period!, after, now, outlook.get(m.id) ?? null, row.outcome === "history", s, targets.filter((t) => t.metric_id === m.id));
      now.set(key, after);
      byPlace.set(v.place, row);
    }
  }
  return values.map((v) => byPlace.get(v.place)!);
}

/** Whether the Workflow would ask for Approval of this value as it will stand, and why (onValue, without writing). */
function approvalFor(m: Metric, period: string, value: number, now: Map<string, number>, o: ValueOutlook | null, imported: boolean, s: Setting, targets: { period_start: string; value: number | string }[]): PasteRow["approval"] {
  // A total that is still running is checked and asked about only once it is final.
  if (!o || !o.approves || o.soFar?.(period)) return null;
  let reasons: string[] = [];
  if (o.check && !imported) {
    const before = shiftPeriod(period, m.period, -1);
    const t = targetFor(m, period, targets.map((x) => ({ period: x.period_start, value: Number(x.value) })));
    reasons = unusualReasons(m, value, now.get(`${m.id} ${before}`), before, o.check, o.yearStart, s.style, t);
  }
  const every = o.every && (!imported || period >= o.working);
  return reasons.length || every ? { reasons, approver: o.approver } : null;
}

/** The report of a paste's rows: counts, approvals by approver, and the Metrics offered as history. */
async function report(s: Setting, read: Extract<ReturnType<typeof readPaste>, { ok: true }>, rows: PasteRow[]): Promise<PasteReport> {
  const counts = Object.fromEntries(OUTCOMES.map((o) => [o, 0])) as Record<PasteOutcome, number>;
  const asked = new Map<string | null, number>();
  for (const r of rows) {
    if (r.leftOut) continue;
    counts[r.outcome]++;
    if (r.approval) asked.set(r.approval.approver, (asked.get(r.approval.approver) ?? 0) + 1);
  }
  const people = asked.size ? await peopleIn(s.ws) : [];
  const approvals = [...asked].map(([approver, count]) => ({ approver, name: people.find((p) => p.id === approver)?.name ?? null, count }));
  const inPaste = new Set(rows.map((r) => r.metric?.id).filter((id): id is number => id !== undefined));
  const historyMetrics = [...s.history].filter((id) => inPaste.has(id)).map((id) => ({ id, name: s.visible.get(id)!.name }));
  const found = newNumbers(read.values, readContext(s));
  const mayNotCreate = found.length > 0 && !s.mayCreate;
  return { ok: true, layout: read.layout, alternatives: read.alternatives, metrics: read.metrics, periods: read.periods, rows, counts, approvals, historyMetrics, leftToday: s.leftToday, unknown: found, mayNotCreate };
}

/** The outcome a recorded value got, from submitValue's. */
const RECORDED: Record<string, PasteOutcome> = { recorded: "recorded", overwritten: "replaces", added: "adds_up", kept_both: "kept_beside", rejected_duplicate: "duplicate", proposed_locked: "locked" };

/** Records a paste for the actor (spec 0026, "Confirming"): reads the text again, leaves out the places asked, and
 * records each value through submitValue on the web form, per Metric in period order, each with the outcome it gets
 * now. Record as history is honoured only for Metrics the person may record as history; for any other it is
 * ignored and the values are checked. A paste that would cross the day's limit is refused whole, before anything is
 * recorded. */
export async function recordPastedValues(actor: Actor, input: PasteInput, effects: SubmissionEffects = submissionEffects, hooks: { chargeValues?: (values: number) => Promise<void> } = {}): Promise<PasteReport | PasteRefusal> {
  // The day's limit is claimed outside the demo's rows, before any value: refused before it (#271), unless visitors may change the demo (spec 0051).
  refuseInDemo(actor, "paste-actions:recordPaste");
  const elsewhere = otherWorkspace(actor, input);
  if (elsewhere) return elsewhere;
  const c = check(input);
  const s = await settingFor(actor);
  const read = readFor(s, c);
  if (!read.ok) return { ok: false, reason: read.reason, detail: pasteReadingText(read) };
  const rows = new Map<string, PasteRow>();
  let go: PasteValue[] = [];
  for (const v of read.values) {
    const leftOut = c.leaveOut.has(v.place);
    const why = leftOut ? "Left out." : refusalOf(v, s);
    if (why) rows.set(v.place, refusedRow(v, s, why, leftOut, leftOut ? "refused" : refusedOutcome(v)));
    else go.push(v);
  }
  // The values there now, kept up to date while recording, so a row names the value it replaced or added to.
  const ids = [...new Set(go.map((v) => v.metricId!))];
  const [latest, { data: back }] = ids.length
    ? await Promise.all([
        getLatestObservations(s.ws, { metricIds: ids, withHeld: !s.guest }),
        db().from("period_states").select("metric_id, period_start").eq("workspace_id", s.ws).in("metric_id", ids).eq("rejected", true),
      ])
    : [[], { data: [] }];
  const stored = new Map(latest.map((o) => [`${o.metric_id} ${o.period_start}`, o]));
  const sentBack = new Set((back ?? []).map((x) => `${x.metric_id} ${x.period_start}`));
  const own = await repeatable(s, latest);
  // What is there already is not written again: it takes nothing of the day's limit.
  go = go.filter((v) => {
    const m = s.visible.get(v.metricId!)!;
    const key = `${m.id} ${v.period}`;
    const there = stored.get(key);
    if (!sameAsThere(own, v.value!, there, sentBack.has(key))) return true;
    const words = formatValue(m, Number(there!.value), s.style);
    rows.set(v.place, { ...refusedRow(v, s, unchangedWords(words), false, "unchanged"), before: words, ...(c.expected.has(v.place) && c.expected.get(v.place) !== "unchanged" ? { changed: true } : {}) });
    return false;
  });
  // A visitor of the demo pastes at most 100 values at a time (spec 0051), refused whole before anything is claimed or recorded.
  if (visitHeaders() && go.length > DEMO_VALUE_LIMITS.pasteRows) return { ok: false, reason: "demo_rows", detail: `${DEMO_VALUE_WORDS.paste} Nothing was recorded.` };
  // A visit's pastes are held by the demo's write budget (counted by the values), and never claim the person's day: the demo's people are
  // shared, so one visitor could use up the day for everyone, and the claims outlive a Demo Reset.
  // The values it really holds are charged to the demo's budget before anything is recorded: a refusal leaves nothing half-done.
  if (visitHeaders() && go.length) {
    if (!hooks.chargeValues) throw new Forbidden(DEMO_VALUE_WORDS.paste);
    await hooks.chargeValues(go.length);
  }
  // The daily limit on a Workspace's values: asked for the whole paste first, so a paste that would cross it records nothing (the room is checked first; each value is counted again as it is taken).
  if (go.length) {
    const room = await admitSubmitted({ workspaceId: s.ws, personId: null, link: null, bulk: true }, go.length, true);
    if (!room.ok) return { ok: false, reason: "daily_limit", detail: room.detail };
  }
  const claimed = go.length && !visitHeaders() ? await claimPasted(actor, go.length) : s.leftToday;
  if (claimed < 0) {
    const left = (-1 - claimed).toLocaleString("en");
    return { ok: false, reason: "daily_limit", detail: `You may paste ${(await dailyLimit(actor)).toLocaleString("en")} values a day; ${left} are left today, and this paste holds ${go.length.toLocaleString("en")}. Nothing was recorded.` };
  }
  const now = new Map(latest.map((o) => [`${o.metric_id} ${o.period_start}`, Number(o.value)]));
  for (const v of inRecordingOrder(go)) {
    const m = s.visible.get(v.metricId!)!;
    const key = `${m.id} ${v.period}`;
    const there = now.get(key);
    const history = c.asHistory.has(m.id) && s.history.has(m.id);
    const r: SubmissionResult = await submitValue({
      source: "web_form", sender: s.tokens.get(m.id)!, workspaceId: s.ws, text: v.text.slice(0, 200),
      value: { value: v.value! }, period: v.period!, paste: { import: history },
    }, effects);
    // The reply's Workflow part names people by id; the row says who approves in its own field.
    const row = refusedRow(v, s, r.detail.replace(/ Workflow: [\s\S]*$/, ""), false, r.imported ? "history" : (RECORDED[r.outcome] ?? "refused"));
    if (there !== undefined && ["replaces", "adds_up", "kept_beside", "duplicate"].includes(row.outcome)) row.before = formatValue(m, there, s.style);
    if (r.ok) {
      now.set(key, row.outcome === "adds_up" && there !== undefined ? there + v.value! : v.value!);
      const { data: found } = await db().from("period_states").select("row_key, state, note").eq("metric_id", m.id).eq("period_start", v.period!).maybeSingle();
      const state = found ? (await openRows("period_states", s.ws, [found]))[0] : null;
      if (state?.state === "approval") {
        const { data: task } = await db().from("actions").select("assignee_id").eq("metric_id", m.id).eq("period_start", v.period!).eq("purpose", "approval").eq("kind", "task").eq("status", "open").order("id", { ascending: false }).limit(1);
        row.approval = { reasons: String(state.note ?? "").startsWith("Waits for Approval") ? [] : String(state.note ?? "").split("; ").filter(Boolean), approver: (task?.[0]?.assignee_id as string | undefined) ?? null };
      }
    }
    const expected = c.expected.get(v.place);
    if (expected && expected !== row.outcome) row.changed = true;
    rows.set(v.place, row);
  }
  for (const [place, outcome] of c.expected) {
    const row = rows.get(place);
    if (row && !row.leftOut && row.outcome !== outcome) row.changed = true;
  }
  return report({ ...s, leftToday: claimed }, read, read.values.map((v) => rows.get(v.place)!));
}

/** Which of a Metric's values came from a paste (spec 0026), among the ones given: the intake log marks each pasted
 * value and names the value it became. Only for someone who sees the Metric, and only ids of its own values. */
export async function pastedValueIds(actor: Actor, metricId: number, observationIds: number[]): Promise<number[]> {
  await assertSeesMetrics(actor, [metricId]);
  const ids = observationIds.filter((id) => Number.isSafeInteger(id)).slice(0, PASTE_LIMITS.values);
  if (!ids.length) return [];
  const { data, error } = await db().from("intake_log").select("observation_id").eq("workspace_id", actor.workspaceId).eq("metric_id", metricId).contains("marks", ["paste"]).in("observation_id", ids);
  if (error) throw new Error("The values could not be read. Try again in a moment.");
  return [...new Set((data ?? []).map((r) => Number(r.observation_id)))];
}

/** The Metrics the actor may paste values for: those they see and submit for on the web form, not archived, through their own Token
 * or one they hold as a Stand-in. For the page's choice of Metric for a two-column paste. */
export async function pasteMetrics(actor: Actor): Promise<{ id: number; slug: string; name: string }[]> {
  const s = await settingFor(actor);
  return [...s.tokens.keys()]
    .map((id) => s.visible.get(id)!)
    .filter((m) => takesPaste(m) === null)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((m) => ({ id: m.id, slug: m.slug, name: m.name }));
}

/** Why a Metric cannot be pasted into: the person is not named to send for it, or it is archived, derived or fed
 * another way. */
export type PasteReason = { id: number; slug: string; name: string; kind: "not_sender" | "closed"; text: string; mayEdit: boolean };

/** The most reasons one query returns, and the longest query read. */
const REASONS_MAX = 5;
const QUERY_MAX = 100;

/** For the Metric picker: the Metrics the actor may SEE, whose name or slug holds the typed text, that cannot be
 * pasted into, each with one sentence why. A Metric the actor cannot see is never matched, so nothing about it (that
 * it exists, its name, its sources) leaves here; the sentence names only the Metric, how it is fed and whether it is
 * archived or derived, which anyone who sees it already sees. At most REASONS_MAX, the query cut to QUERY_MAX letters. */
export async function pasteReasons(actor: Actor, query: unknown): Promise<PasteReason[]> {
  if (typeof query !== "string") throw new Error("Type a name to look for.");
  const q = query.trim().slice(0, QUERY_MAX).toLowerCase();
  const s = await settingFor(actor);
  if (!q) return [];
  const out: PasteReason[] = [];
  for (const m of [...s.visible.values()].sort((a, b) => a.name.localeCompare(b.name))) {
    if (out.length >= REASONS_MAX) break;
    if (!m.name.toLowerCase().includes(q) && !m.slug.toLowerCase().includes(q)) continue;
    const closed = takesPaste(m);
    const text = closed ?? (s.tokens.has(m.id) ? null : notSender(m, mayNameSelf(m, s)));
    if (text) out.push({ id: m.id, slug: m.slug, name: m.name, kind: closed ? "closed" : "not_sender", text, mayEdit: mayNameSelf(m, s) });
  }
  return out;
}
