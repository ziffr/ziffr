// Keeping and using a Spreadsheet Source (GLOSSARY: Spreadsheet Source, Metric, Submitter; spec 0147): where a person's
// figures are in a file of theirs, the names they paired with Metrics, what they confirmed, the key a workflow hands a
// fetched file over with, and the values recorded from it. The file itself never reaches this module: it keeps and
// records only figures, periods, settings and the anchor labels of confirmed places.
//
// Visibility: a Source is its person's alone (no Owner or Admin sees it), and everything returned or recorded is limited
// to the Metrics that person may submit at that moment; a place or pairing for any other Metric is left out, not deleted.
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { assertKeysAllowed, keysAllowed } from "./access-keys";
import { Forbidden, Refused, type Actor, type WorkspaceRoleName } from "./actor";
import { audit } from "./audit-log";
import { db } from "./db";
import { hash as hashed } from "./internal/key-store";
import { brandedParts, sendMail } from "./mail";
import { assertNotMadeUp } from "./made-up-person";
import { linkTo } from "./deliveries";
import { DEMO_WORKSPACE_ID } from "./team";
import { refuseInDemo } from "./demo";
import { otherNamesFrom } from "./other-names";
import { claimPasted, settingFor, type Setting } from "./paste-values";
import { PASTE_LIMITS } from "./paste-reader";
import { periodLabel, periodStart } from "./periods";
import { isPracticeWorkspace } from "./practice";
import { openNames, openRows, sealRow } from "./sealed-columns";
import type {
  CellAddress, FetchedFilePorts, HeldFigure, HeldReason, NamePairing, Place, PlaceMetric, PlaceSettings, ReadingContext,
  SpreadsheetSource, SpreadsheetValue,
} from "./spreadsheet-source";
import { labelsOf } from "./spreadsheet-reading-places";
import { takeUploadPlace } from "./spreadsheet-upload-places";
import { submissionEffects, submitValue, type SubmissionEffects } from "./submissions";
import { trialEnded } from "./trials";
import type { Metric } from "./types";
import { personBlockedIn, sendingHeldBack } from "./user-block";
import { admitSubmitted } from "./value-admission";
import { workspaceToday } from "./workspace-clock";
import { getLatestObservations } from "./workspace-data";

/** The most one person keeps, so that no request grows without bound. */
export const SPREADSHEET_LIMITS = { sources: 50, places: 200, names: 500, nameLength: 120, anchors: 20, anchorLength: 500, confirmations: 20_000 } as const;

/** One Source in its person's list. */
export type SpreadsheetSourceSummary = {
  id: number;
  name: string;
  updatedAt: string;
  /** Places for Metrics the person may still submit. */
  places: number;
  /** A key a workflow can hand files over with is live. */
  hasKey: boolean;
  /** The last day of the newest key that was not cancelled, past or to come. */
  keyEndsOn: string | null;
  lastFetchedAt: string | null;
  /** What the last fetched file held back, for Metrics the person may still submit. */
  lastHeld: HeldCode[];
};

/** A held figure as it is kept: which and why, never words from the file. */
export type HeldCode = { metricId: number; period: string | null; reason: HeldReason | "adds_up" };

/** What became of one value that was to be recorded. */
export type SpreadsheetRecordResult = { metricId: number; period: string; ok: boolean; outcome: string; detail: string };

const REASON_WORDS: Record<HeldCode["reason"], string> = {
  not_found: "we could not find it in the file any more",
  found_twice: "it is in the file twice, so we do not know which one you mean",
  period_missing: "we could not see which period it is for",
  period_ambiguous: "it is not clear which period it is for",
  broken: "the file shows an error there",
  not_a_number: "what is there is not a number",
  no_value: "there is no figure there",
  struck_through: "it is crossed out, so please confirm it",
  formula_without_result: "the file holds a formula there but no result",
  formula_zero: "a formula shows 0 there while the cells it reads are empty, so please confirm it",
  single_period_unconfirmed: "please confirm which period it is for",
  single_unchanged_without_date: "it has not changed and carries no date, so please confirm it",
  too_complex: "the file is too involved to read safely",
  files_disagree: "two files in the folder say different things",
  adds_up: "there is already a figure for that period and this Metric adds figures up, so we did not add yours on top",
};

const unreadable = () => new Error("This could not be read. Try again.");
const notYours = () => new Forbidden("This Spreadsheet Source was not found.");

/** Only a signed-in person acting as themselves: never a key, a program acting through one, or the demo. */
function assertPerson(actor: Actor): void {
  if (actor.key || actor.viaKey || !actor.personId) throw new Forbidden();
}

/** The person's own Source in this Workspace, or a refusal that does not tell whether another's exists. */
async function ownSource(actor: Actor, sourceId: unknown) {
  assertPerson(actor);
  if (!Number.isSafeInteger(sourceId) || (sourceId as number) <= 0) throw notYours();
  const { data, error } = await db().from("spreadsheet_sources").select("id, name").eq("id", sourceId as number).eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).maybeSingle();
  if (error) throw unreadable();
  if (!data) throw notYours();
  return data as { id: number; name: string };
}

/** The Metrics a value from a Source may go to: seen, submitted by the person through the web form, and taking values. */
function submittable(s: Setting): Map<number, Metric> {
  const out = new Map<number, Metric>();
  for (const id of s.tokens.keys()) {
    const m = s.visible.get(id);
    if (m && !m.archived_at && !m.formula && m.sources.includes("web_form")) out.set(id, m);
  }
  return out;
}

const placeMetric = (m: Metric): PlaceMetric => ({ id: m.id, name: m.name, otherNames: otherNamesFrom(m.other_names) });

/** The Metrics the person may submit, as the reader is given them to suggest places for. */
export async function listSpreadsheetMetrics(actor: Actor): Promise<SpreadsheetMetric[]> {
  assertPerson(actor);
  return [...submittable(await settingFor(actor)).values()].map((m) => ({ ...placeMetric(m), slug: m.slug, period: m.period, unit: m.unit, unit_position: m.unit_position, decimals: m.decimals }));
}

/** A Metric as the reading screens need it: what a Place needs, its period and how its values are written. */
export type SpreadsheetMetric = PlaceMetric & Pick<Metric, "slug" | "period" | "unit" | "unit_position" | "decimals">;

/** When the person's own Spreadsheet Source holding a Place of this Metric was last used, or null. Only their own
 * Sources are looked at, so this says nothing about anyone else's file. */
export async function spreadsheetSourceFor(actor: Actor, metricId: number): Promise<{ id: number; usedAt: string; /** Their Upload Reminder for this Metric is on. */ remind: boolean; /** The tab and the line label the figure is found by; no cell address is kept. */ tab: string | null; line: string | null } | null> {
  assertPerson(actor);
  const { data, error } = await db().from("spreadsheet_places").select("id, metric_id, detail, source_id, remind, spreadsheet_sources!inner(id, updated_at, person_id)").eq("metric_id", metricId).eq("workspace_id", actor.workspaceId).eq("spreadsheet_sources.person_id", actor.personId).order("source_id", { ascending: false });
  if (error) throw unreadable();
  const row = data[0] as unknown as { spreadsheet_sources: { id: number; updated_at: string } } | undefined;
  // A saved Place outlives the right to send: without it the file is not offered.
  if (!row || !submittable(await settingFor(actor)).has(metricId)) return null;
  const [open] = await openRows("spreadsheet_places", actor.workspaceId, [data[0]!]);
  const { anchors } = JSON.parse(open!.detail as string) as { anchors: string[] };
  const tab = anchors.find((a) => a.startsWith("tab\u001f"))?.slice(4) ?? null;
  return { tab, line: labelsOf(anchors)[0] ?? null, id: row.spreadsheet_sources.id, usedAt: row.spreadsheet_sources.updated_at, remind: data.some((p) => (p as { remind?: boolean }).remind) };
}

// ---- Sources ----

const cleanName = (name: unknown): string => {
  const n = typeof name === "string" ? name.replace(/\s+/g, " ").trim() : "";
  if (!n || n.length > SPREADSHEET_LIMITS.nameLength) throw new Refused(`Give the spreadsheet a name of up to ${SPREADSHEET_LIMITS.nameLength} characters.`);
  return n;
};

/** The person's own Sources in this Workspace, newest first. */
export async function listSpreadsheetSources(actor: Actor): Promise<SpreadsheetSourceSummary[]> {
  assertPerson(actor);
  const ws = actor.workspaceId;
  const { data, error } = await db().from("spreadsheet_sources").select("id, name, updated_at, last_fetched_at, last_held").eq("workspace_id", ws).eq("person_id", actor.personId).order("id", { ascending: false });
  if (error) throw unreadable();
  if (!data.length) return [];
  const ids = data.map((r) => r.id as number);
  const [s, rows, places, keys] = await Promise.all([
    settingFor(actor),
    openRows("spreadsheet_sources", ws, data),
    db().from("spreadsheet_places").select("source_id, metric_id").in("source_id", ids),
    db().from("spreadsheet_keys").select("source_id, expires_on").in("source_id", ids).is("revoked_at", null),
  ]);
  const may = submittable(s);
  const ends = new Map((keys.data ?? []).map((k) => [k.source_id as number, k.expires_on as string]));
  return rows.map((r) => ({
    id: r.id as number,
    name: r.name as string,
    updatedAt: r.updated_at as string,
    places: (places.data ?? []).filter((p) => p.source_id === r.id && may.has(p.metric_id as number)).length,
    hasKey: (ends.get(r.id as number) ?? "") >= today(),
    keyEndsOn: ends.get(r.id as number) ?? null,
    lastFetchedAt: (r.last_fetched_at as string | null) ?? null,
    lastHeld: ((r.last_held ?? []) as HeldCode[]).filter((h) => may.has(h.metricId)),
  }));
}

/** A Source's places and pairings, only those for Metrics in `may`. */
async function loadParts(ws: string, sourceId: number, may: Map<number, Metric>): Promise<SpreadsheetSource> {
  const [p, n] = await Promise.all([
    db().from("spreadsheet_places").select("id, metric_id, shape, detail").eq("source_id", sourceId),
    db().from("spreadsheet_names").select("id, metric_id, name").eq("source_id", sourceId),
  ]);
  if (p.error || n.error) throw unreadable();
  const [places, names] = await Promise.all([
    openRows("spreadsheet_places", ws, p.data.filter((r) => may.has(r.metric_id as number))),
    openRows("spreadsheet_names", ws, n.data.filter((r) => may.has(r.metric_id as number))),
  ]);
  return {
    id: sourceId,
    places: places.map((r) => {
      const { settings, anchors } = JSON.parse(r.detail as string) as { settings: PlaceSettings; anchors: string[] };
      return { metricId: r.metric_id as number, shape: r.shape as Place["shape"], settings, anchors };
    }),
    names: names.map((r) => ({ name: r.name as string, metricId: r.metric_id as number })),
  };
}

/** One of the person's own Sources with its name, places and name pairings. */
export async function getSpreadsheetSource(actor: Actor, sourceId: number): Promise<SpreadsheetSource & { name: string }> {
  const row = await ownSource(actor, sourceId);
  const [s, [open]] = await Promise.all([settingFor(actor), openRows("spreadsheet_sources", actor.workspaceId, [row])]);
  return { ...(await loadParts(actor.workspaceId, row.id, submittable(s))), name: open.name as string };
}

/** Starts a new Source for the person. */
export async function createSpreadsheetSource(actor: Actor, name: string): Promise<{ id: number }> {
  assertPerson(actor);
  refuseInDemo(actor);
  const clean = cleanName(name);
  const ws = actor.workspaceId;
  const { count, error: countError } = await db().from("spreadsheet_sources").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("person_id", actor.personId);
  if (countError) throw unreadable();
  if ((count ?? 0) >= SPREADSHEET_LIMITS.sources) throw new Refused(`You have ${SPREADSHEET_LIMITS.sources} spreadsheets here already. Delete one you no longer use.`);
  const { data, error } = await db().from("spreadsheet_sources").insert({ workspace_id: ws, person_id: actor.personId }).select("id").single();
  if (error || !data) throw new Error("This could not be saved. Try again.");
  await writeName(ws, data.id as number, clean);
  return { id: data.id as number };
}

/** Seals and stores a Source's name: the row's id is what it is sealed for, so it is written after the row exists. */
async function writeName(ws: string, id: number, name: string): Promise<void> {
  const row = await sealRow("spreadsheet_sources", ws, { id, name });
  const { error } = await db().from("spreadsheet_sources").update({ name: row.name, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error("This could not be saved. Try again.");
}

/** Gives one of the person's Sources another name. */
export async function renameSpreadsheetSource(actor: Actor, sourceId: number, name: string): Promise<void> {
  const row = await ownSource(actor, sourceId);
  refuseInDemo(actor);
  await writeName(actor.workspaceId, row.id, cleanName(name));
}

/** Deletes one of the person's Sources with its places, pairings and key. Recorded values stay. */
export async function deleteSpreadsheetSource(actor: Actor, sourceId: number): Promise<void> {
  const row = await ownSource(actor, sourceId);
  refuseInDemo(actor);
  const { error } = await db().from("spreadsheet_sources").delete().eq("id", row.id);
  if (error) throw new Error("This could not be deleted. Try again.");
}

// ---- Places and names ----

const obj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const bad = () => new Refused("This place could not be saved. Set it up again.");
const text = (v: unknown, max: number): string => {
  if (typeof v !== "string" || v.length > max) throw bad();
  return v;
};
const oneOf = <T>(v: unknown, allowed: readonly T[]): T => {
  if (!allowed.includes(v as T)) throw bad();
  return v as T;
};
const cell = (v: unknown): CellAddress => {
  if (!obj(v)) throw bad();
  return { tab: text(v.tab, 200), cell: text(v.cell, 20) };
};
const words = (v: unknown): string[] => {
  if (!Array.isArray(v) || v.length > 20) throw bad();
  return v.map((w) => text(w, 100));
};

/** The settings as they are kept: only the known fields, each checked. */
function cleanSettings(v: unknown): PlaceSettings {
  if (!obj(v)) throw bad();
  if (!obj(v.actuals)) throw bad();
  const kind = oneOf(v.actuals.kind, ["up_to_last_completed", "flag_line", "header_words"] as const);
  const actuals: PlaceSettings["actuals"] =
    kind === "flag_line" ? { kind, cell: cell(v.actuals.cell), words: words(v.actuals.words) } : kind === "header_words" ? { kind, words: words(v.actuals.words) } : { kind };
  const out: PlaceSettings = {
    scale: oneOf(v.scale, [1, 1000, 1_000_000] as const),
    sign: oneOf(v.sign, [1, -1] as const),
    percent: oneOf(v.percent, [true, false] as const),
    periodLength: oneOf(v.periodLength, ["day", "week", "month", "quarter", "year"] as const),
    actuals,
  };
  if (v.numberStyle !== undefined) out.numberStyle = oneOf(v.numberStyle, ["de", "en", "fr", "ch"] as const);
  if (v.yearCell !== undefined) out.yearCell = cell(v.yearCell);
  if (v.year !== undefined) {
    if (!Number.isInteger(v.year) || (v.year as number) < 1900 || (v.year as number) > 2200) throw bad();
    out.year = v.year as number;
  }
  if (v.fiscalYear !== undefined) {
    if (!obj(v.fiscalYear)) throw bad();
    out.fiscalYear = { label: text(v.fiscalYear.label, 20), starts: text(v.fiscalYear.starts, 10) };
  }
  if (v.dateRule !== undefined) {
    if (!obj(v.dateRule)) throw bad();
    const rule = oneOf(v.dateRule.kind, ["cell", "last_completed", "current"] as const);
    out.dateRule = rule === "cell" ? { kind: rule, cell: cell(v.dateRule.cell) } : { kind: rule };
  }
  return out;
}

/** The Metric a place or pairing is for, only if the person may submit it now. */
async function mayUse(actor: Actor, metricId: unknown): Promise<number> {
  const may = submittable(await settingFor(actor));
  if (!Number.isSafeInteger(metricId) || !may.has(metricId as number)) throw new Forbidden("You cannot send values for this Metric.");
  return metricId as number;
}

const touch = (id: number) => db().from("spreadsheet_sources").update({ updated_at: new Date().toISOString() }).eq("id", id);

/** Saves where one Metric's figures are in a Source, in place of what was saved for that Metric before. */
export async function saveSpreadsheetPlace(actor: Actor, sourceId: number, place: Place): Promise<void> {
  const source = await ownSource(actor, sourceId);
  refuseInDemo(actor);
  if (!obj(place)) throw bad();
  const shape = oneOf(place.shape, ["across", "down", "single"] as const);
  const settings = cleanSettings(place.settings);
  if (!Array.isArray(place.anchors) || !place.anchors.length || place.anchors.length > SPREADSHEET_LIMITS.anchors) throw bad();
  const anchors = place.anchors.map((a) => text(a, SPREADSHEET_LIMITS.anchorLength));
  const metricId = await mayUse(actor, place.metricId);
  const { data: there, error } = await db().from("spreadsheet_places").select("id, metric_id").eq("source_id", source.id);
  if (error) throw unreadable();
  const old = there.find((r) => r.metric_id === metricId)?.id as string | undefined;
  if (!old && there.length >= SPREADSHEET_LIMITS.places) throw new Refused(`A spreadsheet holds up to ${SPREADSHEET_LIMITS.places} Metrics.`);
  const row = await sealRow("spreadsheet_places", actor.workspaceId, { id: old ?? randomUUID(), detail: JSON.stringify({ settings, anchors }) });
  const saved = old
    ? await db().from("spreadsheet_places").update({ shape, detail: row.detail }).eq("id", old)
    : await db().from("spreadsheet_places").insert({ id: row.id, source_id: source.id, workspace_id: actor.workspaceId, metric_id: metricId, shape, detail: row.detail });
  if (saved.error) throw new Error("This could not be saved. Try again.");
  await touch(source.id);
}

/** Takes a Metric's place out of a Source, with what was confirmed for it. */
export async function removeSpreadsheetPlace(actor: Actor, sourceId: number, metricId: number): Promise<void> {
  const source = await ownSource(actor, sourceId);
  refuseInDemo(actor);
  if (!Number.isSafeInteger(metricId)) throw bad();
  const gone = await db().from("spreadsheet_places").delete().eq("source_id", source.id).eq("metric_id", metricId);
  const forgotten = await db().from("spreadsheet_confirmations").delete().eq("source_id", source.id).eq("metric_id", metricId);
  if (gone.error || forgotten.error) throw new Error("This could not be removed. Try again.");
  await touch(source.id);
}

const sameName = (name: string) => name.replace(/\s+/g, " ").trim().toLocaleLowerCase("en");

/** Remembers that a name written in the file means a Metric, in place of what that name meant before. */
export async function saveSpreadsheetName(actor: Actor, sourceId: number, pairing: NamePairing): Promise<void> {
  const source = await ownSource(actor, sourceId);
  refuseInDemo(actor);
  const name = obj(pairing) && typeof pairing.name === "string" ? pairing.name.trim() : "";
  if (!name || name.length > 500) throw new Refused("This name could not be saved.");
  const metricId = await mayUse(actor, pairing.metricId);
  const { data, error } = await db().from("spreadsheet_names").select("id, name").eq("source_id", source.id);
  if (error) throw unreadable();
  const opened = await openRows("spreadsheet_names", actor.workspaceId, data);
  const old = opened.filter((r) => sameName(r.name as string) === sameName(name)).map((r) => r.id as string);
  if (!old.length && data.length >= SPREADSHEET_LIMITS.names) throw new Refused(`A spreadsheet holds up to ${SPREADSHEET_LIMITS.names} names.`);
  if (old.length && (await db().from("spreadsheet_names").delete().in("id", old)).error) throw new Error("This could not be saved. Try again.");
  const row = await sealRow("spreadsheet_names", actor.workspaceId, { id: randomUUID(), name });
  const added = await db().from("spreadsheet_names").insert({ id: row.id, source_id: source.id, workspace_id: actor.workspaceId, metric_id: metricId, name: row.name });
  if (added.error) throw new Error("This could not be saved. Try again.");
  await touch(source.id);
}

// ---- Reading and recording ----

/** What a file of this Source is compared with: the figures there now and what was confirmed, only for its places. */
async function contextOf(s: Setting, source: SpreadsheetSource): Promise<ReadingContext> {
  const ids = source.places.map((p) => p.metricId);
  if (!ids.length) return { today: s.today, previous: [], confirmed: [] };
  const [latest, confirmed] = await Promise.all([
    getLatestObservations(s.ws, { metricIds: ids, withHeld: !s.guest }),
    db().from("spreadsheet_confirmations").select("metric_id, period_start").eq("source_id", source.id).in("metric_id", ids).limit(SPREADSHEET_LIMITS.confirmations),
  ]);
  if (confirmed.error) throw unreadable();
  return {
    today: s.today,
    previous: latest.map((o) => ({ metricId: o.metric_id, period: o.period_start, value: Number(o.value) })),
    confirmed: confirmed.data.map((r) => ({ metricId: r.metric_id as number, period: r.period_start as string })),
  };
}

/** What the reader needs for one of the person's Sources; without a Source (a first file), only the day it is. */
export async function spreadsheetReadingContext(actor: Actor, sourceId?: number): Promise<ReadingContext> {
  assertPerson(actor);
  if (sourceId === undefined) return { today: await workspaceToday(actor.workspaceId), previous: [], confirmed: [] };
  const row = await ownSource(actor, sourceId);
  const s = await settingFor(actor);
  return contextOf(s, await loadParts(actor.workspaceId, row.id, submittable(s)));
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The figures of a request, checked for shape and size. */
function cleanValues(v: unknown): SpreadsheetValue[] {
  if (!Array.isArray(v) || v.length > PASTE_LIMITS.values) throw new Refused("These values could not be read, or there are too many at once.");
  return v.map((x) => {
    if (!obj(x) || !Number.isSafeInteger(x.metricId) || typeof x.period !== "string" || !DAY.test(x.period) || typeof x.value !== "number" || !Number.isFinite(x.value) || Math.abs(x.value) >= 1e15) {
      throw new Refused("These values could not be read.");
    }
    return { metricId: x.metricId as number, period: x.period, value: x.value };
  });
}

const addsUp = (m: Metric): boolean => !["overwrite", "reject", "keep_both"].includes(m.submission_rule);
const ADDS_UP = "There is already a figure for this period and the Metric adds values up. Change it on the Metric's page.";
/** Said where the figure there may not be known to the sender. */
const FAILED = "This did not work. Look at the Metric's page for whether it was recorded, then send the file again.";
const NOT_RECORDED = "Nothing was recorded for this period. Look at it on the Metric's page.";

/** One recording at a time in a Workspace, so that two deliveries cannot both find a period empty. Per server process. */
const recording = new Map<string, Promise<unknown>>();
async function inTurn<T>(workspaceId: string, work: () => Promise<T>): Promise<T> {
  const mine = (recording.get(workspaceId) ?? Promise.resolve()).catch(() => {}).then(work);
  recording.set(workspaceId, mine);
  try {
    return await mine;
  } finally {
    if (recording.get(workspaceId) === mine) recording.delete(workspaceId);
  }
}

/**
 * Records figures from a Source the way values typed by hand are recorded, through the person's own Token or one they
 * stand in with. A Source states a period's figure: the same figure again writes nothing, and a different one is never
 * added on top of a figure of a Metric that adds values up.
 */
function recordFor(actor: Actor, source: SpreadsheetSource, s: Setting, values: SpreadsheetValue[], effects: SubmissionEffects) {
  return inTurn(s.ws, () => recordNow(actor, source, s, values, effects));
}

async function recordNow(actor: Actor, source: SpreadsheetSource, s: Setting, values: SpreadsheetValue[], effects: SubmissionEffects): Promise<SpreadsheetRecordResult[] | { refused: string }> {
  const may = submittable(s);
  const placed = new Set(source.places.map((p) => p.metricId));
  const results: SpreadsheetRecordResult[] = [];
  const no = (v: SpreadsheetValue, outcome: string, detail: string, ok = false) => results.push({ metricId: v.metricId, period: v.period, ok, outcome, detail });
  const ids = [...new Set(values.map((v) => v.metricId).filter((id) => may.has(id) && placed.has(id)))];
  const [latest, everything, back] = ids.length
    ? await Promise.all([
        getLatestObservations(s.ws, { metricIds: ids, withHeld: !s.guest }),
        // A Guest is not shown a figure awaiting approval, but nothing may be added on top of it either.
        s.guest ? getLatestObservations(s.ws, { metricIds: ids, withHeld: true }) : null,
        db().from("period_states").select("metric_id, period_start").eq("workspace_id", s.ws).in("metric_id", ids).eq("rejected", true),
      ])
    : [[], null, { data: [] }];
  const stored = new Map(latest.map((o) => [`${o.metric_id} ${o.period_start}`, Number(o.value)]));
  const taken = new Set((everything ?? latest).map((o) => `${o.metric_id} ${o.period_start}`));
  const sentBack = new Set((back.data ?? []).map((x) => `${x.metric_id} ${x.period_start}`));
  const seen = new Set<string>();
  const go: SpreadsheetValue[] = [];
  for (const v of values) {
    const m = may.get(v.metricId);
    const key = `${v.metricId} ${v.period}`;
    // The same words whether the Metric is unknown, hidden or not theirs to send to.
    if (!m || !placed.has(v.metricId)) no(v, "not_allowed", "Nothing was recorded: you cannot send this value from here.");
    else if (periodStart(v.period, m.period, s.yearStart) !== v.period) no(v, "wrong_period", "Nothing was recorded: this is not the first day of a period of this Metric.");
    else if (seen.has(key)) no(v, "twice", "Nothing was recorded: this period was sent twice.");
    else if (!sentBack.has(key) && stored.get(key) === v.value) no(v, "unchanged", "Already there: nothing to record.", true);
    else if (!sentBack.has(key) && taken.has(key) && addsUp(m)) no(v, "adds_up", stored.has(key) ? ADDS_UP : NOT_RECORDED);
    else go.push(v);
    seen.add(key);
  }
  if (!go.length) return results;
  const room = await admitSubmitted({ workspaceId: s.ws, personId: null, link: null, bulk: true }, go.length, true);
  if (!room.ok) return { refused: room.detail };
  if ((await claimPasted(actor, go.length)) < 0) return { refused: "That is more than you may send in a day. Nothing was recorded. Try again tomorrow." };
  // Oldest first, so that what follows from a value sees the periods before it.
  for (const v of [...go].sort((a, b) => (a.period < b.period ? -1 : 1))) {
    // Where nothing was there just now, the database refuses to add, should a figure have arrived since.
    const onlyIfNone = addsUp(may.get(v.metricId)!) && !sentBack.has(`${v.metricId} ${v.period}`);
    // A write beside the value can fail by itself: that period is reported, and the others are still sent.
    try {
      const r = await submitValue({ source: "web_form", sender: s.tokens.get(v.metricId)!, workspaceId: s.ws, text: String(v.value), value: { value: v.value }, period: v.period, typed: true, onlyIfNone, fromFile: true }, effects);
      if (onlyIfNone && r.outcome === "rejected_duplicate") no(v, "adds_up", NOT_RECORDED);
      else no(v, r.outcome, r.detail, r.ok);
    } catch (e) {
      console.error(`Spreadsheet Source: a value could not be sent (${(e as { code?: string }).code ?? "no code"}).`);
      no(v, "failed", FAILED);
    }
  }
  return results;
}

/**
 * Records the figures the person checked and sent from one of their Sources, new ones and corrections alike.
 * `confirmed` names the figures they confirmed although they were held (crossed out, a formula's 0, a single cell
 * without a date), so that a later fetched file may send them by itself; a single cell's period is kept in any case.
 */
export async function recordSpreadsheetValues(
  actor: Actor,
  sourceId: number,
  input: { values: SpreadsheetValue[]; confirmed?: { metricId: number; period: string }[] },
  effects: SubmissionEffects = submissionEffects,
): Promise<{ ok: true; results: SpreadsheetRecordResult[]; recorded: number } | { ok: false; detail: string }> {
  const row = await ownSource(actor, sourceId);
  refuseInDemo(actor);
  if (!obj(input)) throw new Refused("These values could not be read.");
  const values = cleanValues(input.values);
  const asked = input.confirmed ?? [];
  if (!Array.isArray(asked) || asked.length > PASTE_LIMITS.values) throw new Refused("These values could not be read.");
  const s = await settingFor(actor);
  const source = await loadParts(actor.workspaceId, row.id, submittable(s));
  const results = await recordFor(actor, source, s, values, effects);
  if ("refused" in results) return { ok: false, detail: results.refused };
  const stands = new Set(results.filter((r) => r.ok).map((r) => `${r.metricId} ${r.period}`));
  const single = new Set(source.places.filter((p) => p.shape === "single").map((p) => p.metricId));
  const confirmed = new Set(asked.filter(obj).map((c) => `${c.metricId} ${c.period}`));
  const keep = values.filter((v) => stands.has(`${v.metricId} ${v.period}`) && (single.has(v.metricId) || confirmed.has(`${v.metricId} ${v.period}`)));
  if (keep.length) {
    const { error } = await db().from("spreadsheet_confirmations").upsert(
      keep.map((v) => ({ source_id: row.id, workspace_id: actor.workspaceId, metric_id: v.metricId, period_start: v.period })),
      { onConflict: "source_id,metric_id,period_start" },
    );
    if (error) console.error("Spreadsheet Source: a confirmation could not be kept.");
  }
  await touch(row.id);
  return { ok: true, results, recorded: results.filter((r) => r.ok && r.outcome !== "unchanged").length };
}

// ---- The key ----

/** How long a key lasts, as an Access Key at the most. */
const KEY_DAYS = 365;
const today = () => new Date().toISOString().slice(0, 10);

const KEY = /^zs_([0-9a-f]{12})_[A-Za-z0-9_-]{43}$/;

/** Whether the person may have a key for their Sources here: not a Guest, and not where nothing is reached from outside. */
export async function spreadsheetKeyAllowed(actor: Actor): Promise<boolean> {
  assertPerson(actor);
  return actor.role !== "guest" && actor.workspaceId !== DEMO_WORKSPACE_ID && (await keysAllowed(actor.workspaceId));
}

/** The most a yearly Source's key is given on top: its looks are the first days of a year, a year after the last ones. */
const KEY_EXTRA_DAYS = 14;
const dayAfter = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

/** Makes the key a workflow hands fetched files over with, ending the one before. Shown once: only its hash is kept.
 * `until` (yyyy-mm-dd) keeps it a little longer than a year, for a yearly Source; never more than two weeks longer. */
export async function createSpreadsheetKey(actor: Actor, sourceId: number, until?: string): Promise<{ secret: string }> {
  const row = await ownSource(actor, sourceId);
  refuseInDemo(actor);
  if (actor.role === "guest") throw new Forbidden("A Guest cannot make a key.");
  await assertNotMadeUp(actor, "make a key");
  await assertKeysAllowed(actor.workspaceId);
  if (await trialEnded(actor.workspaceId)) throw new Forbidden("This trial has ended.");
  await endKeys(row.id);
  const prefix = randomBytes(6).toString("hex");
  const secret = `zs_${prefix}_${randomBytes(32).toString("base64url")}`;
  const { error } = await db().from("spreadsheet_keys").insert({ source_id: row.id, workspace_id: actor.workspaceId, prefix, secret_hash: hashed(secret), expires_on: expiresOn(until) });
  if (error) throw new Error("The key could not be created.");
  await audit(actor, { kind: "spreadsheet_key.made", object: { type: "person", id: actor.personId } });
  return { secret };
}

/** A year from today, or `until` when that is later, up to the extra days. */
function expiresOn(until: string | undefined): string {
  const usual = dayAfter(KEY_DAYS);
  if (!until || until <= usual) return usual;
  const most = dayAfter(KEY_DAYS + KEY_EXTRA_DAYS);
  return until < most ? until : most;
}

/** Ends a Source's live key, if it has one. */
async function endKeys(sourceId: number): Promise<number> {
  const { data, error } = await db().from("spreadsheet_keys").update({ revoked_at: new Date().toISOString() }).eq("source_id", sourceId).is("revoked_at", null).select("id");
  if (error) throw new Error("The key could not be revoked. Try again.");
  return data.length;
}

/** Ends the key of one of the person's Sources: a workflow holding it is refused from then on. */
export async function revokeSpreadsheetKey(actor: Actor, sourceId: number): Promise<void> {
  const row = await ownSource(actor, sourceId);
  if (await endKeys(row.id)) await audit(actor, { kind: "spreadsheet_key.revoked", object: { type: "person", id: actor.personId } });
}

/** The person a live key acts for, checked as an Access Key is each time it is used. Null says nothing about why. */
async function keyHolder(key: unknown): Promise<{ actor: Actor; sourceId: number } | null> {
  const prefix = typeof key === "string" ? KEY.exec(key)?.[1] : undefined;
  if (!prefix) return null;
  const { data: k } = await db().from("spreadsheet_keys").select("id, source_id, workspace_id, secret_hash, revoked_at, expires_on").eq("prefix", prefix).maybeSingle();
  if (!k || k.revoked_at || (k.expires_on as string) < today() || !timingSafeEqual(Buffer.from(hashed(key as string)), Buffer.from(k.secret_hash as string))) return null;
  const ws = k.workspace_id as string;
  if (ws === DEMO_WORKSPACE_ID || (await isPracticeWorkspace(ws)) || (await trialEnded(ws))) return null;
  const { data: source } = await db().from("spreadsheet_sources").select("person_id").eq("id", k.source_id).eq("workspace_id", ws).maybeSingle();
  if (!source) return null;
  const personId = source.person_id as string;
  const { data: membership } = await db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", personId).maybeSingle();
  if (!membership || membership.role === "guest" || (await personBlockedIn(personId, ws))) return null;
  await db().from("spreadsheet_keys").update({ last_used_at: new Date().toISOString() }).eq("id", k.id);
  return { actor: { personId, workspaceId: ws, role: membership.role as WorkspaceRoleName }, sourceId: k.source_id as number };
}

/** A live key as an Owner or Admin sees it: whose it is and its dates, nothing of the Spreadsheet Source. */
export type SpreadsheetKeyRow = { id: string; personId: string; createdAt: string; lastUsedAt: string | null; endsOn: string };

function assertKeyKeeper(actor: Actor): void {
  assertPerson(actor);
  if (actor.role !== "owner" && actor.role !== "admin") throw new Forbidden();
}

/** The Workspace's keys that still work, for Owners and Admins. A Source is its person's alone, so neither its name nor
 * anything in it is read. */
export async function listSpreadsheetKeys(actor: Actor): Promise<SpreadsheetKeyRow[]> {
  assertKeyKeeper(actor);
  const { data, error } = await db().from("spreadsheet_keys").select("id, created_at, last_used_at, expires_on, spreadsheet_sources!inner(person_id)")
    .eq("workspace_id", actor.workspaceId).is("revoked_at", null).gte("expires_on", today()).order("created_at", { ascending: false });
  if (error) throw unreadable();
  return data.map((k) => ({
    id: k.id as string,
    personId: (k.spreadsheet_sources as unknown as { person_id: string }).person_id,
    createdAt: k.created_at as string,
    lastUsedAt: (k.last_used_at as string | null) ?? null,
    endsOn: k.expires_on as string,
  }));
}

/** Ends a key of anyone in the Workspace, by an Owner or Admin. */
export async function revokeWorkspaceSpreadsheetKey(actor: Actor, keyId: string): Promise<void> {
  assertKeyKeeper(actor);
  refuseInDemo(actor);
  if (typeof keyId !== "string" || !/^[0-9a-f-]{36}$/.test(keyId)) throw new Refused("That key could not be found.");
  const { data, error } = await db().from("spreadsheet_keys").update({ revoked_at: new Date().toISOString() })
    .eq("id", keyId).eq("workspace_id", actor.workspaceId).is("revoked_at", null).select("source_id");
  if (error) throw new Error("The key could not be revoked. Try again.");
  if (!data.length) throw new Refused("That key could not be found.");
  const { data: source } = await db().from("spreadsheet_sources").select("person_id").eq("id", data[0].source_id).maybeSingle();
  if (source) await audit(actor, { kind: "spreadsheet_key.revoked", object: { type: "person", id: source.person_id as string } });
}

// ---- The automatic way ----

/** How often one key may hand files over in an hour. A workflow calls once a day. */
export const SPREADSHEET_UPLOADS_AN_HOUR = 30;
/** How often all keys of one person together may, in every Workspace. */
export const SPREADSHEET_UPLOADS_AN_HOUR_PER_PERSON = 60;

/** Whether an upload with this key may be read at all, asked before its body is: the key is checked as each time it is
 * used, a place for holding the delivery is taken (`busy` when there is none) and the call counted against its hour and
 * its person's. An admitted caller gives the place back with `release`. `wrong_key` says nothing about why. */
export async function admitSpreadsheetUpload(key: unknown): Promise<{ release: () => void } | "wrong_key" | "limited" | "busy"> {
  const found = await keyHolder(key);
  if (!found) return "wrong_key";
  const release = takeUploadPlace(found.actor);
  if (!release) return "busy";
  let admitted = false;
  try {
    const { data, error } = await db().rpc("count_spreadsheet_call", {
      p_prefix: KEY.exec(key as string)![1],
      p_limit: SPREADSHEET_UPLOADS_AN_HOUR,
      p_person_limit: SPREADSHEET_UPLOADS_AN_HOUR_PER_PERSON,
    });
    if (error) throw unreadable();
    admitted = data === true;
  } finally {
    if (!admitted) release();
  }
  return admitted ? { release } : "limited";
}

/** A held list as it is kept: known reasons for Metrics of the Source, without `no_value`, which is not a problem. */
function heldCodes(held: { metricId: number; period: string | null; reason: string }[], allowed: Set<number>): HeldCode[] {
  const out = new Map<string, HeldCode>();
  for (const h of held.slice(0, PASTE_LIMITS.values)) {
    if (!allowed.has(h.metricId) || h.reason === "no_value" || !Object.hasOwn(REASON_WORDS, h.reason)) continue;
    const period = typeof h.period === "string" && DAY.test(h.period) ? h.period : null;
    out.set(`${h.metricId} ${period} ${h.reason}`, { metricId: h.metricId, period, reason: h.reason as HeldCode["reason"] });
  }
  return [...out.keys()].sort().map((k) => out.get(k)!);
}

/** How many mails about figures left out one Source may set off in a day. */
export const SPREADSHEET_MAILS_A_DAY = 3;
/** How much of the list of figures left out is kept; the digest beside it stands for the whole list. */
const HELD_KEPT = 200;

/** Mails the person who looks after a Source what was not recorded, in our own words: nothing from the file is sent.
 * False when the day's mails are used up, so that it is said with a later file. */
async function tell(actor: Actor, sourceId: number, name: string, s: Setting, held: HeldCode[], send: typeof sendMail): Promise<boolean> {
  const ws = actor.workspaceId;
  if (await sendingHeldBack(ws, actor.personId)) return true;
  const { data: who } = await db().from("profiles").select("id, name, email").eq("id", actor.personId).maybeSingle();
  const to = (who as { email?: string | null } | null)?.email;
  if (!to) return true;
  const { data: within, error } = await db().rpc("count_spreadsheet_mail", { p_source: sourceId, p_limit: SPREADSHEET_MAILS_A_DAY });
  if (error) throw unreadable();
  if (within !== true) return false;
  const first = String((await openNames(ws, who ? [who] : []))[0]?.name ?? "").split(" ")[0];
  const lines = held.slice(0, 30).map((h) => {
    const m = s.visible.get(h.metricId)!;
    const when = h.period ? ` (${periodLabel(h.period, m.period, s.yearStart)})` : "";
    return `- ${m.name}${when}: ${REASON_WORDS[h.reason]}.`;
  });
  if (held.length > lines.length) lines.push(`- and ${held.length - lines.length} more.`);
  const action = { label: "Look at your spreadsheet", url: linkTo(`/sources/spreadsheet?source=${sourceId}`) };
  const body = `Hello${first ? ` ${first}` : ""},\n\nwe read the newest file for "${name}". Some figures were left out, so that nothing wrong gets in:\n\n${lines.join("\n")}\n\nOpen the spreadsheet in Ziffr and drop the file there to sort these out.`;
  await send({ to, subject: `Some figures from "${name}" need a look`, text: `${body}\n\n${action.url}`, action, ...(await brandedParts(ws, { text: body, action })) }, ws);
  return true;
}

/**
 * The ports the automatic way works through (`ReceiveSpreadsheetFile`), made anew for each request. Only a Source whose
 * key was given to `sourceForKey` of these ports can be recorded to or reported on, always as the person it belongs to.
 * The endpoint that uses them limits how often it may be called and how large a file may be.
 */
export function spreadsheetPorts(options: { log?: (line: string) => void; effects?: SubmissionEffects; send?: typeof sendMail } = {}): FetchedFilePorts {
  const { log = (line: string) => console.log(line), effects = submissionEffects, send = sendMail } = options;
  const open = new Set<number>();
  const holders = new Map<number, Actor>();
  /** The person, their setting and the Source as it is now, for a Source these ports were opened for. */
  const session = async (sourceId: number) => {
    const actor = holders.get(sourceId);
    if (!actor || !open.has(sourceId)) throw new Forbidden();
    const row = await ownSource(actor, sourceId);
    const s = await settingFor(actor);
    return { actor, row, s, source: await loadParts(actor.workspaceId, row.id, submittable(s)) };
  };
  return {
    async sourceForKey(key) {
      const found = await keyHolder(key);
      if (!found) return null;
      holders.set(found.sourceId, found.actor);
      open.add(found.sourceId);
      const { s, source } = await session(found.sourceId);
      await db().from("spreadsheet_sources").update({ last_fetched_at: new Date().toISOString() }).eq("id", source.id);
      return { source, context: await contextOf(s, source), owner: { personId: found.actor.personId, workspaceId: found.actor.workspaceId } };
    },
    async record(sourceId, values) {
      const { actor, row, s, source } = await session(sourceId);
      const results = await recordFor(actor, source, s, cleanValues(values), effects);
      if ("refused" in results) throw new Refused(results.refused);
      // Figures that may not be added on top are told apart from the reader's held ones, and once only.
      const left = heldCodes(results.filter((r) => r.outcome === "adds_up").map((r) => ({ ...r, reason: "adds_up" })), new Set(source.places.map((p) => p.metricId)));
      if (!left.length) return;
      const digest = hashed(JSON.stringify(left));
      const { data } = await db().from("spreadsheet_sources").select("held_digest").eq("id", row.id).maybeSingle();
      if (data?.held_digest === digest) return;
      const [named] = await openRows("spreadsheet_sources", actor.workspaceId, [row]);
      if (!(await tell(actor, row.id, named.name as string, s, left, send))) return;
      const { error } = await db().from("spreadsheet_sources").update({ held_digest: digest }).eq("id", row.id);
      if (error) console.error("Spreadsheet Source: what was mailed about could not be kept.");
    },
    async report(sourceId, held: HeldFigure[]) {
      const { actor, row, s, source } = await session(sourceId);
      const codes = heldCodes(Array.isArray(held) ? held : [], new Set(source.places.map((p) => p.metricId)));
      const digest = hashed(JSON.stringify(codes));
      const { data, error } = await db().from("spreadsheet_sources").select("last_held_digest").eq("id", row.id).maybeSingle();
      if (error) throw unreadable();
      if (data?.last_held_digest === digest) return;
      let told = true;
      if (codes.length) {
        const [named] = await openRows("spreadsheet_sources", actor.workspaceId, [row]);
        told = await tell(actor, row.id, named.name as string, s, codes, send);
      }
      // Kept after the mail went, so that a mail that failed is tried again with the next file; without the digest when
      // the day's mails are used up. The day's limit bounds the repeats should this fail.
      const { error: unkept } = await db().from("spreadsheet_sources").update({ last_held: codes.slice(0, HELD_KEPT), ...(told ? { last_held_digest: digest } : {}) }).eq("id", row.id);
      if (unkept) console.error("Spreadsheet Source: what was held could not be kept.");
    },
    log,
  };
}
