// The kinds of bulk change for a Metric's numbers (GLOSSARY: Metric, Aggregation, Polarity, Target Range, Allowed range,
// Retention, Hide from lists; spec 0138). Each writes only through the operation the Metric page uses (updateMetricDetails,
// setMetricHidden, setRetention), so it grants nobody anything; a preview runs that operation's checks and writes nothing.
import { Forbidden, Refused, type Actor } from "./actor";
import { db } from "./db";
import { HideRefused, setMetricHidden } from "./hidden-metrics";
import type { ChangeKind, ChangePlan } from "./metric-bulk-kinds";
import { AGGREGATIONS, FORMATS, POLARITIES } from "./metric-choices";
import { CHANGED_SINCE, updateMetricDetails, type MetricDetails } from "./metrics";
import { DELETE_WORD, needsConfirmation, retentionWords, storedPending, storedRetention } from "./retention-words";
import { parseRetention, type Retention } from "./retention-rules";
import { announceRetentions, cancelRetention, retentionFor, retentionPreview, setRetention } from "./retention-setting";
import type { Metric } from "./types";
import { UNIT_POSITIONS } from "./units";
import { workspaceNumberStyle } from "./workspace-settings";

/** A refusal the operation words itself becomes the reason this Metric cannot take the change; anything else is passed on. */
function refusal(e: unknown): ChangePlan {
  if (e instanceof Refused || e instanceof Forbidden || e instanceof HideRefused) return { outcome: "cannot", reason: e.message || "Not found, or you may not change it." };
  throw e;
}

// ---- Fields of the Metric page's "Edit details" ----

type Field = "unit" | "unitPosition" | "format" | "decimals" | "polarity" | "aggregation" | "targetMin" | "targetMax" | "allowedMin" | "allowedMax";
type Values = Partial<Record<Field, string | number | null>>;
/** `confirmed` holds the ids the person was named and said yes for: a unit, format or direction change on Metrics with values. */
type DetailsInput = { patch: Values; confirmed: number[] };
type DetailsRecord = { before: Values; after: Values };

const COLUMN: Record<Field, keyof Metric> = { unit: "unit", unitPosition: "unit_position", format: "format", decimals: "decimals", polarity: "polarity", aggregation: "aggregation", targetMin: "target_min", targetMax: "target_max", allowedMin: "allowed_min", allowedMax: "allowed_max" };
/** What needs the yes when a Metric has values: it changes what those values say. */
const NEEDS_YES: readonly Field[] = ["unit", "format", "polarity"];
const CHOICES: Partial<Record<Field, readonly string[]>> = { unitPosition: UNIT_POSITIONS, format: FORMATS, polarity: POLARITIES, aggregation: AGGREGATIONS };

const current = (m: Metric, f: Field): string | number | null => {
  const v = m[COLUMN[f]] as string | number | null | undefined;
  if (f === "unit") return String(v ?? "");
  if (v === null || v === undefined) return null;
  return f === "decimals" || f.startsWith("target") || f.startsWith("allowed") ? Number(v) : String(v);
};
const differing = (m: Metric, patch: Values): Field[] => (Object.keys(patch) as Field[]).filter((f) => current(m, f) !== patch[f]);
const pickValues = (m: Metric, fields: Field[]): Values => Object.fromEntries(fields.map((f) => [f, current(m, f)]));

function cleanValue(f: Field, v: unknown): string | number | null {
  if (f === "unit" && typeof v === "string") return v.slice(0, 20);
  if (CHOICES[f] && typeof v === "string" && CHOICES[f]!.includes(v)) return v;
  if (f === "decimals" && Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 6) return v as number;
  if ((f.startsWith("target") || f.startsWith("allowed")) && (v === null || (typeof v === "number" && Number.isFinite(v)))) return v;
  throw new Refused("That is not a value this field takes.");
}

async function hasValues(actor: Actor, metricId: number): Promise<boolean> {
  const { count, error } = await db().from("observations").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId).eq("metric_id", metricId);
  if (error) throw new Error("The values could not be read.");
  return Boolean(count);
}

/** Writes through the Metric page operation; with `from`, only while the Metric still holds those values. */
const write = (actor: Actor, metricId: number, values: Values, opts: { dryRun?: boolean; from?: Values } = {}) => updateMetricDetails(actor, metricId, values as MetricDetails, opts as { dryRun?: boolean; from?: MetricDetails });

/** False when the Metric no longer holds `from`, so it is left alone. */
async function writeIfStill(actor: Actor, metricId: number, from: Values, to: Values): Promise<boolean> {
  try {
    await write(actor, metricId, to, { from });
    return true;
  } catch (e) {
    if (e instanceof Refused && e.message === CHANGED_SINCE) return false;
    throw e;
  }
}

/** One kind that writes some of the Metric's details; only the fields that were set are touched, so "Mixed" ones stay. */
function details(fields: readonly Field[]): ChangeKind<DetailsInput, null, DetailsRecord> {
  return {
    parse(input) {
      const i = input as { patch?: unknown; confirmed?: unknown } | null;
      if (!i?.patch || typeof i.patch !== "object") throw new Refused("Say what to change.");
      const sent = i.patch as Record<string, unknown>;
      const patch: Values = {};
      for (const f of fields) if (sent[f] !== undefined) patch[f] = cleanValue(f, sent[f]);
      if (!Object.keys(patch).length) throw new Refused("Say what to change.");
      const confirmed = Array.isArray(i.confirmed) ? i.confirmed.slice(0, 200).filter((x): x is number => Number.isSafeInteger(x)) : [];
      return { patch, confirmed };
    },
    load: async () => null,
    // What the fields start with: the value all of them share, or "mixed"; only Metrics the actor sees come here.
    describe: async (actor, _c, metrics) => ({
      numberStyle: (await workspaceNumberStyle(actor)).style,
      common: Object.fromEntries(fields.map((f) => [f, metrics.every((m) => current(m, f) === current(metrics[0], f)) ? (metrics[0] ? current(metrics[0], f) : null) : "mixed"])),
    }),
    async plan(actor, _c, m, { patch }) {
      const changed = differing(m, patch);
      if (!changed.length) return { outcome: "already" };
      try { await write(actor, m.id, patch, { dryRun: true }); } catch (e) { return refusal(e); }
      const ask = changed.some((f) => NEEDS_YES.includes(f)) && (await hasValues(actor, m.id));
      return ask ? { outcome: "change", ask } : { outcome: "change" };
    },
    async apply(actor, _c, m, { patch, confirmed }) {
      const changed = differing(m, patch);
      if (!changed.length) return null;
      if (!confirmed.includes(m.id) && changed.some((f) => NEEDS_YES.includes(f)) && (await hasValues(actor, m.id))) throw new Refused("It has values, so changing its unit or direction needs your yes.");
      // Only the changed fields, and only while they hold what was compared: an edit made meanwhile is not overwritten.
      const before = pickValues(m, changed);
      const after: Values = Object.fromEntries(changed.map((f) => [f, patch[f]!]));
      await write(actor, m.id, after, { from: before });
      return { before, after };
    },
    async found(_actor, _c, before, now, { patch }) {
      const changed = differing(before, patch).filter((f) => current(now, f) === patch[f]);
      return changed.length ? { before: pickValues(before, changed), after: pickValues(now, changed) } : null;
    },
    undo: (actor, _c, m, record) => writeIfStill(actor, m.id, record.after, record.before),
    redo: async (actor, _c, m, record) => ((await writeIfStill(actor, m.id, record.before, record.after)) ? record : null),
  };
}

// ---- Hide from lists ----

type ListsRecord = { on: boolean };

async function hide(actor: Actor, metricId: number, on: boolean, dryRun = false): Promise<boolean> {
  try { return (await setMetricHidden(actor, metricId, on, { dryRun })).changed; }
  catch (e) { throw e instanceof HideRefused ? new Refused(e.message) : e; }
}

const lists: ChangeKind<ListsRecord, null, ListsRecord> = {
  /** Checks what the browser sent. */
  parse(input) {
    const on = (input as { on?: unknown } | null)?.on;
    if (typeof on !== "boolean") throw new Refused("Say whether to hide or show.");
    return { on };
  },
  /** Nothing is read for all of them. */
  load: async () => null,
  /** What it would do to this one. */
  async plan(actor, _c, m, { on }) {
    if (Boolean(m.hidden_from_lists) === on) return { outcome: "already" };
    try { await hide(actor, m.id, on, true); } catch (e) { return refusal(e); }
    return { outcome: "change" };
  },
  /** Changes it through the Metric page operation. */
  apply: async (actor, _c, m, { on }) => ((await hide(actor, m.id, on)) ? { on } : null),
  /** What a failed step changed all the same. */
  found: async (_actor, _c, before, now, { on }) => (Boolean(before.hidden_from_lists) !== on && Boolean(now.hidden_from_lists) === on ? { on } : null),
  /** Puts it back if unchanged since. */
  undo: async (actor, _c, m, { on }) => (Boolean(m.hidden_from_lists) === on ? hide(actor, m.id, !on) : false),
  /** Does it again if unchanged since. */
  redo: async (actor, _c, m, { on }) => (Boolean(m.hidden_from_lists) !== on && (await hide(actor, m.id, on)) ? { on } : null),
};

// ---- Retention ----

/** `shown` (per Metric id) and `typed` come with Apply only: what the person was shown and, for a delete, the word typed. */
type RetentionInput = { setting: Retention | null; shown: Record<string, string>; typed: string };
type State = { retention: Retention | null; pending: { retention: Retention | null; starts_on: string } | null };
/** `pendingId` is the confirmation this batch made: Undo cancels that one and no newer one. */
type RetentionRecord = { before: State; setting: Retention | null; startsOn: string | null; pendingId: string | null };
const LOST_WAITING = "The Retention that was waiting before this change is not put back. Set it again on the Metric's page.";

const same = (a: Retention | null, b: Retention | null) => JSON.stringify(a && [a.keep_months, a.then, "into" in a ? a.into : null]) === JSON.stringify(b && [b.keep_months, b.then, "into" in b ? b.into : null]);
const stateOf = async (actor: Actor, id: number): Promise<State & { canSet: boolean }> => {
  const r = await retentionFor(actor, id);
  return { retention: storedRetention(r.retention), pending: r.pending ? { retention: storedPending({ ...r.pending, id: "x" })?.retention ?? r.pending.retention, starts_on: r.pending.starts_on } : null, canSet: r.canSet };
};
/** As stored, in one read: what a failed step is later compared with. Only for a Metric the actor was found to see. */
type Held = State & { pendingBy: string | null; pendingId: string | null };
const held = async (actor: Actor, id: number): Promise<Held> => {
  const { data, error } = await db().from("metrics").select("retention, retention_pending").eq("workspace_id", actor.workspaceId).eq("id", id).maybeSingle();
  if (error || !data) throw new Error("The Retention could not be read.");
  const p = storedPending(data.retention_pending);
  return { retention: storedRetention(data.retention), pending: p && { retention: p.retention, starts_on: p.starts_on }, pendingBy: p?.set_by ?? null, pendingId: p?.id ?? null };
};
const stateBefore = ({ retention, pending }: Held): State => ({ retention, pending });
const already = (now: State, setting: Retention | null) => (now.pending ? same(now.pending.retention, setting) : same(now.retention, setting));

const retention: ChangeKind<RetentionInput, Map<number, Held>, RetentionRecord> = {
  /** Checks what the browser sent. */
  parse(input) {
    const i = input as { setting?: unknown; shown?: unknown; typed?: unknown } | null;
    const p = parseRetention(i?.setting === undefined ? "" : i.setting);
    if (!p.ok) throw new Refused(p.reason);
    const shown = Object.fromEntries(Object.entries((i?.shown && typeof i.shown === "object" ? i.shown : {}) as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === "string" && e[1].length <= 64).slice(0, 200));
    return { setting: p.retention, shown, typed: typeof i?.typed === "string" ? i.typed.slice(0, 20).trim() : "" };
  },
  /** Where `apply` keeps each Metric's state before the write: the Metric rows do not carry Retention. */
  load: async () => new Map(),
  /** What it would do to this one. */
  async plan(actor, _c, m, { setting }) {
    try {
      const now = await stateOf(actor, m.id);
      if (!now.canSet) return { outcome: "cannot", reason: "Only the Metric's owner, an Owner or an Admin sets its Retention." };
      if (already(now, setting)) return { outcome: "already" };
      const waiting = now.pending ? " This replaces the change that is waiting." : "";
      if (!setting) return { outcome: "change", note: `Keeps everything from now on.${waiting}` };
      const p = await retentionPreview(actor, m.id, setting);
      if (p.problem) return { outcome: "cannot", reason: p.problem };
      if (!needsConfirmation(now.retention, setting)) return { outcome: "change", note: `${retentionWords(setting)}.${waiting}` };
      const what = setting.then === "delete" ? `${p.values} values in ${p.periods} periods are deleted` : `${p.values} values in ${p.periods} periods become ${p.condensedValues} condensed values`;
      const gone = [p.periods, p.forecasts, p.provisional, p.projections, p.targets, p.breakdownRows, p.supersededValues, p.valueNotes, p.lockedPeriods].some((x) => x > 0);
      const says = p.periods ? `${what}, after 7 days.` : gone ? "Older records are removed, after 7 days." : "Nothing is old enough yet. Starts after 7 days.";
      // The counts go to the browser as the Metric page's preview does: the core gave them to someone who may set it.
      return { outcome: "change", ask: true, shown: p.fingerprint, preview: p, note: `${says}${waiting}` };
    } catch (e) { return refusal(e); }
  },
  /** Changes it through the Metric page operation. */
  async apply(actor, had, m, { setting, shown, typed }) {
    const now = await held(actor, m.id);
    if (already(now, setting)) return null;
    had.set(m.id, now);
    if (setting?.then === "delete" && needsConfirmation(now.retention, setting) && typed !== DELETE_WORD) throw new Refused(`Type "${DELETE_WORD}" to confirm deleting.`);
    // The operation asks for the Metric's name before a delete; the one word typed for all of them stands for it.
    // Quietly: `finish` tells each person once for the whole batch.
    const { starts_on, pending_id } = await setRetention(actor, m.id, setting, shown[String(m.id)] ?? null, typed === DELETE_WORD ? m.name : null, { quiet: true });
    return { before: stateBefore(now), setting, startsOn: starts_on, pendingId: pending_id ?? null };
  },
  /** One notice per recipient for every Retention now waiting from this batch. */
  finish: (actor, _context, changed) => announceRetentions(actor, changed.flatMap(({ id, record }) => (record.pendingId ? [{ metricId: id, pendingId: record.pendingId }] : []))),
  /** What a failed step changed all the same. */
  async found(actor, had, m, _now, { setting }) {
    const before = had.get(m.id);
    if (!before) return null; // The write was never reached.
    const now = await held(actor, m.id);
    // A waiting one is this step's only if the actor set it and it was not there before; one without a wait only if this
    // change needed none. Anything else is someone else's, and Undo must not touch it.
    const mine = now.pendingId
      ? now.pendingBy === actor.personId && now.pendingId !== before.pendingId && same(now.pending!.retention, setting)
      : same(now.retention, setting) && !needsConfirmation(before.retention, setting) && (!same(before.retention, setting) || Boolean(before.pending));
    return mine ? { before: stateBefore(before), setting, startsOn: now.pending?.starts_on ?? null, pendingId: now.pendingId } : null;
  },
  /** Puts it back if unchanged since. */
  async undo(actor, _c, m, record) {
    const now = await stateOf(actor, m.id);
    if (record.startsOn) {
      // Still waiting: cancelling it leaves everything as it was. Once it has started, values are gone for good.
      if (!now.pending || !record.pendingId || !same(now.pending.retention, record.setting)) return false;
      if (!(await cancelRetention(actor, m.id, record.pendingId)).cancelled) return false;
      return record.before.pending ? { note: LOST_WAITING } : true;
    }
    if (now.pending || !same(now.retention, record.setting)) return false;
    if (needsConfirmation(now.retention, record.before.retention)) throw new Refused("Putting back the stricter Retention needs your yes again. Set it here or on the Metric's page.");
    await setRetention(actor, m.id, record.before.retention);
    return record.before.pending ? { note: LOST_WAITING } : true;
  },
  /** Does it again if unchanged since. */
  async redo(actor, _c, m, record) {
    const now = await stateOf(actor, m.id);
    if (now.pending || !same(now.retention, record.before.retention)) return null;
    if (needsConfirmation(now.retention, record.setting)) throw new Refused("A Retention that removes values needs your yes again. Set it once more.");
    await setRetention(actor, m.id, record.setting);
    return record;
  },
};

/** The kinds this file adds to CHANGE_KINDS. */
export const NUMBER_KINDS = {
  numbers: details(["unit", "unitPosition", "format", "decimals", "polarity", "aggregation"]),
  targets: details(["targetMin", "targetMax"]),
  allowed: details(["allowedMin", "allowedMax"]),
  lists,
  retention,
};
