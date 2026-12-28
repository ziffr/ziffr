// Creating Metrics and uploading their Target Series and Projections (GLOSSARY: Metric, Token, Target Series,
// Projection). Every function takes the Actor first and works only inside the actor's Workspace.
import { assertKitOpen, markKitCopy } from "./kit-lock";
import { DEFAULT_NUMBER_STYLE, type NumberStyle } from "./number-style";
import { applyNewMetricSettings, type NewMetricSettings } from "./new-metric-settings";
import { deleteForecasts } from "./forecast-values";
import { REMOVED_NUMBER_CELL, cellsOfRemovedNumbers } from "./archived-metrics";
import { personBlockedIn } from "./user-block";
import { track } from "./analytics";
import { closeForSystem } from "./system-closes";
import { randomBytes } from "node:crypto";
import { db } from "./db";
import { forgetInCombined, holdCombined } from "./internal/combined-delivery";
import { openNames, openOne, openRows, reserveIds, sealedNumberColumn, sealRow, sealedPatch, SEALED_NUMBERS } from "./sealed-columns";
import { ASK_NOTE, ASK_NOTE_DEFAULT, ASK_NOTE_MANY, ASK_NOTE_SETTING, isAskNote } from "./ask-note";
import { refuseInDemo } from "./demo";
import { CONNECTORS } from "./connectors/index";
import type { FirstAsk } from "./asked-message";
import { assertCan, Forbidden, Refused, type Actor } from "./actor";
import { parseSeriesLine } from "./series-lines";
import { assertSeesMetrics } from "./sharing";
import type { PeriodChoice, Aggregation, MetricDescription, Period, SourceId } from "./types";
import { recordVersion } from "./versions";
import { tagMetricFromEntry } from "./pack-tags";
import { deliverPrompt, type PromptOutcome } from "./deliveries";
import { audit, auditMany } from "./audit-log";
import { cleanAllowedRange, hasRange, rangeOf } from "./allowed-range";
import { assertRangeFitsTargets, assertTargetRangeInside, assertTargetSeriesInside, RANGE_CHANGED_WORDS } from "./allowed-range-check";
import { formulaInputs } from "./formula";
import { widgetMetricIds } from "./widget-metrics";
import { allDeckMetricIds } from "./visibility";
import { allRows, getMetrics, metricRow, mustRead } from "./workspace-data";
import { keepForSnapshots, readersNow } from "./deleted-metrics";
import { getShares, visibilityOfMany, type ExpandedShares } from "./access";
import { feedIdsAmong } from "./feed-people";
import { periodStart } from "./periods";
import { yearStartFor } from "./fiscal-year";
import { moneyUnit, UNIT_POSITIONS } from "./units";
import { AGGREGATIONS, FORMATS, PERIOD_CHOICES, PERIODS, POLARITIES, SOURCES, choiceOf, storedChoice } from "./metric-choices";
import { workspaceProfile } from "./workspace-settings";
import { isAttainmentMethod } from "./attainment-method";
import { limitReachedFrom, syncDefaultLimit } from "./workspace-limits";
import { refreshMetricLimitsOfWorkspace } from "./metric-limit-grants";
import { trialLimitMessage } from "./trials";
import { assertKeepsTotals } from "./total-parts";
import { announceDefaultRetention, assertRetentionFits, defaultRetentionFor } from "./retention-setting";
import { chargeNewRows } from "./demo-creation";
import { DemoTextRefused, inDemoVisit, visitorOptionalText, visitorText } from "./demo-visitor-words";
import { visitorMembersOnly, visitorNumber, visitorSeries, visitorSlug } from "./demo-visitor-metrics";
import { DEMO_METRIC_WORDS } from "./demo-words";
import { calculationNoteFrom } from "./calculation-note";
import { cleanOtherNames, otherNameKey, OTHER_NAMES_MAX, otherNamesFrom, storedOtherNames } from "./other-names";
import { otherNamesFromEntry, releaseKitWords } from "./pack-other-names";
import { REMOVED_BEFORE_SENT } from "./asked-message";
import { assertFeature } from "./feature-access";
import { ratingChangeRefusal, ratingTargetRefusal, RATING_SUBMISSION_RULES, readScale, scaleFromChoice, scaleOf, type Scale } from "./rating-scale";

const ALL_SOURCES: string[] = SOURCES;

/** How many Feeds one new Metric may name. */
export const FEEDS_PER_NEW_METRIC = 20;

/** A new Metric as described in the form, before it is checked. */
export type MetricInput = {
  name: string; description?: string; calculationNote?: string | null;
  /** Its Other Names (spec 0077), a list of texts; too many or too long is refused. */
  otherNames?: string[];
  unit?: string; unitPosition?: string; format?: string; decimals?: number; period?: string; submissionRule?: string;
  polarity?: string; aggregation?: string; targetMin?: number | null; targetMax?: number | null; sources?: string[]; submitters?: string[];
  /** Feeds of the Workspace that submit to it (GLOSSARY: Feed), at most FEEDS_PER_NEW_METRIC; the same checks as adding one to a Metric: signed-in person, the Workspace's own live Feed. */
  feeds?: string[];
  fromCatalogId?: number | null;
  /** "ratio" or "distance" for an Attainment method of its own; anything else follows the Workspace. */
  attainmentMethod?: string | null;
  /** When it asks for a Value Note (spec 0064); anything else is the default, "always". */
  askNote?: string;
  /** It takes values for periods not yet begun (GLOSSARY: Forecast; spec 0131). */
  acceptsFuture?: boolean;
  /** The Workflow its values take; must be one of the workspace's. */
  workflowId?: number | null;
  /** What its page offers beyond this (new-metric-settings.ts), set before the first Prompt; `numberStyle` reads pasted lines. */
  settings?: NewMetricSettings;
  numberStyle?: NumberStyle;
  /** The Metric this one duplicates; the actor must see it. */
  duplicateOf?: number | null;
  /** Hide it from lists from the start (GLOSSARY: Hidden Metric); only `true` sets it, anything else leaves it off. */
  hidden?: boolean;
  /** Made as a Hierarchy cell (spec 0131), as a Workspace Export file carries it. */
  hierarchyCell?: boolean;
  /** "rating" makes a Rating (spec 0122; a paid feature): its values are Steps of `scale`, a list of `{ label, value }`, or of the
   * preset named by `scalePreset`. Anything else is a Number Metric. The Scale cannot be changed afterwards. A Rating's Target Range
   * is a Step number (one bound); unit, format, decimals and aggregation are not offered for one. */
  kind?: string;
  scale?: unknown;
  scalePreset?: string;
};

/** What creating a Metric sets off: its first version, and a first Prompt to each submitter. */
export type MetricEffects = {
  /** Records the first version of the Metric's description. */
  recordCreated: (metricId: number, by: string, message: string) => Promise<void>;
  /** Sends a submitter their first Prompt. */
  promptSubmitter: (metricId: number, submitterId: string, by: string) => Promise<void | false | PromptOutcome>;
  /** Hears which Submitter rows (Tokens) `addSubmitters` inserted, so that an Undo takes away only those. */
  inserted?: (tokens: { id: number; submitter_id: string }[]) => void;
};

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
// An Attainment method of the Metric's own, or null to follow the Workspace: nothing else is stored.
const methodOrNull = (v: unknown) => (isAttainmentMethod(v) ? v : null);
const numOrNull = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
/** The Other Names a person or program sent, checked, or a refusal in words. In a visit of the demo each name that is
 * new passes the text rules; the ones the Metric already has (`kept`) stay as they are. */
function otherNamesSent(actor: Pick<Actor, "workspaceId">, input: unknown, metricName: string, kept: readonly string[] = []): string[] {
  const cleaned = cleanOtherNames(input ?? [], metricName);
  if ("error" in cleaned) throw new Refused(cleaned.error);
  return cleaned.names.map((n) => (kept.includes(n) ? n : visitorText(actor, n, "name")));
}

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Refuses anyone who is neither a member nor a Contact of the actor's workspace (submitters and stand-ins). */
export async function assertSubmittersIn(actor: Actor, personIds: string[]) {
  const ids = [...new Set(personIds.map(String))];
  if (!ids.length) return;
  const [{ data: m }, { data: c }] = await Promise.all([
    db().from("memberships").select("user_id").eq("workspace_id", actor.workspaceId).in("user_id", ids),
    db().from("contacts").select("person_id").eq("workspace_id", actor.workspaceId).in("person_id", ids),
  ]);
  const known = new Set([...(m ?? []).map((x) => x.user_id as string), ...(c ?? []).map((x) => x.person_id as string)]);
  if (!ids.every((id) => known.has(id))) throw new Forbidden("Submitters must be members or Contacts of this workspace.");
}

/** Who owns a Metric being made: the actor, unless the import (spec 0115) names a Member. Only an Owner or Admin acting as
 * a person may name one, never through a key, and the Member must belong to this Workspace and not be a Guest (the
 * database refuses a Guest too). Checked here, again, whatever the caller already looked at. */
async function ownerOfNew(actor: Actor, origin: { accessKeyId?: number; ownerId?: string }): Promise<string> {
  if (origin.ownerId === undefined) return actor.personId;
  if (actor.viaKey || actor.key || origin.accessKeyId !== undefined || (actor.role !== "owner" && actor.role !== "admin")) throw new Forbidden();
  if (typeof origin.ownerId !== "string" || !origin.ownerId) throw new Forbidden("Pick a Member to own it.");
  const { data } = await db().from("memberships").select("role").eq("workspace_id", actor.workspaceId).eq("user_id", origin.ownerId).maybeSingle();
  if (!data || data.role === "guest") throw new Forbidden("Pick a Member, not a Guest, to own it.");
  // Blocked in the Organisation (spec 0114) counts as no Member at all; a block that cannot be read counts as blocked.
  if (await personBlockedIn(origin.ownerId, actor.workspaceId).catch(() => true)) throw new Forbidden("Pick a Member, not a Guest, to own it.");
  return origin.ownerId;
}

/** Thrown when an Access Key created as many Metrics as it may in 24 hours (the database keeps the count). */
export class TooManyMetrics extends Error {
  constructor() {
    super("This key created as many Metrics as it may in 24 hours.");
    this.name = "TooManyMetrics";
  }
}

/** Creates a Metric owned by the actor, with a random Token and a first Prompt for each submitter. Guests create
 * nothing; every field is checked against what Ziffr knows, never passed through. `accessKeyId` names the key a
 * program created it with (spec 0003); the database then holds the key to its daily limit. `ownerId` and `fromFile` are
 * for the Metric File import only (spec 0115; never from a browser or a program): the Metric is made owned by that Member
 * at once, with no hand-over, Share or notice, and only an Owner or Admin acting as a person may do it. `installationFigures`
 * is for the operations set-up only (usage-set-up.ts; never from a browser or a program): the Metric is made holding the
 * Installation's figures, so that in the Operations Workspace it counts towards no limit. */
export async function createMetric(actor: Actor, input: MetricInput, effects: MetricEffects = metricEffects, origin: { accessKeyId?: number; ownerId?: string; fromFile?: boolean; installationFigures?: boolean } = {}): Promise<{ id: number; slug: string; submitters: number; asked: FirstAsk[]; tagsLeftOut: string[]; otherNamesLeftOut: string[]; otherNamesHidden: number; warning?: string }> {
  assertCan(actor, "create");
  const ownerId = await ownerOfNew(actor, origin);
  // A Rating (spec 0122) is a paid feature: the gate is here, in the open code, so no way in (form, API, MCP, import, Pack) skips it.
  // The Scale is read in full and the target must be one of its Steps before anything is written.
  const isRating = input.kind === "rating";
  let scale: Scale | null = null;
  if (isRating) {
    await assertFeature(actor, "goals_ratings");
    scale = scaleFromChoice(input.scalePreset ?? (input.scale === undefined ? undefined : "custom"), input.scale);
    const targetWhy = ratingTargetRefusal(scale, pick(input.polarity, POLARITIES, "higher"), numOrNull(input.targetMin), numOrNull(input.targetMax));
    if (targetWhy) throw new Refused(targetWhy);
    // A visitor of the demo types Step labels like any other words: they pass the text rules (nothing outside a visit).
    scale = readScale(scale.map((st) => ({ ...st, label: visitorText(actor, st.label, "name") })));
    // Steps are never added up or kept as a sum: a Rating replaces the period's Step or refuses a second one.
    if (input.submissionRule !== undefined && !(RATING_SUBMISSION_RULES as readonly unknown[]).includes(input.submissionRule)) throw new Refused("A Rating takes one check-in per period: its rule is to replace the value or to refuse a second one.");
  } else if (input.kind !== undefined && input.kind !== "number") throw new Refused("A Metric is a Number or a Rating.");
  // A visitor of the demo (spec 0051, ticket 11): every text passes the text rules, the people asked are the demo's made-up Members, no
  // Workflow takes the Metric (the showcase Workflow's period stays as it is), and a target is a reasonable number. Nothing outside a visit.
  const name = visitorText(actor, String(input.name ?? ""), "name").trim().slice(0, 120);
  if (!name) throw new Error("Give the Metric a name.");
  const submitters = [...new Set((input.submitters ?? []).map(String))];
  await visitorMembersOnly(actor, submitters);
  visitorNumber(actor, numOrNull(input.targetMin));
  visitorNumber(actor, numOrNull(input.targetMax));
  const description = String(visitorOptionalText(actor, String(input.description ?? ""), "description"));
  const note = calculationNoteFrom(visitorOptionalText(actor, String(input.calculationNote ?? ""), "description"));
  const ownOtherNames = otherNamesSent(actor, input.otherNames, name);
  const unitText = input.unit === undefined ? undefined : String(visitorOptionalText(actor, String(input.unit ?? ""), "name"));
  if (inDemoVisit(actor) && numOrNull(input.workflowId) !== null) throw new DemoTextRefused(DEMO_METRIC_WORDS.workflow);
  await assertSubmittersIn(actor, submitters);
  // Feeds (same rule as addFeedToMetric: the Workspace's own, not deleted). The creator owns the new Metric, so may name its Submitters; a key never does.
  const feedIds = [...new Set((input.feeds ?? []).map(String))];
  if (feedIds.length > FEEDS_PER_NEW_METRIC) throw new Refused(`Choose at most ${FEEDS_PER_NEW_METRIC} Feeds.`);
  if (feedIds.length) {
    if (actor.key || isRating || inDemoVisit(actor)) throw new Forbidden();
    const { data: live } = await db().from("feeds").select("person_id").eq("workspace_id", actor.workspaceId).in("person_id", feedIds).is("deleted_at", null);
    if ((live ?? []).length !== feedIds.length) throw new Forbidden();
  }
  const workflowId = numOrNull(input.workflowId);
  if (workflowId !== null && !(await db().from("workflows").select("id").eq("id", workflowId).eq("workspace_id", actor.workspaceId).maybeSingle()).data) throw new Forbidden();
  if (workflowId !== null) await assertKitOpen(actor.workspaceId, "workflow", workflowId);
  // A duplicate names its original in the first Version, so only someone who sees the original may claim it.
  const duplicateOf = numOrNull(input.duplicateOf);
  const original = duplicateOf === null ? null : await duplicable(actor, duplicateOf);
  // A copy of a Rating is a Rating with a Scale chosen again (ee/goals); a Number Metric is never made from one, nor the other way round.
  if (original && (original.kind === "rating") !== isRating) throw new Refused(isRating ? "Only a Rating is copied into a Rating." : "A Rating is copied with a Scale of its own: use Create a copy with a different Scale.");
  // A catalog entry is named only when this Workspace has it: one every Workspace has, or its own from a Pack.
  const catalogId = original || isRating ? null : numOrNull(input.fromCatalogId);
  const fromCatalog = catalogId === null ? null : (await db().from("catalog_metrics").select("id, workspace_id, tags, other_names").eq("id", catalogId).maybeSingle()).data;
  const fromCatalogId = fromCatalog && (fromCatalog.workspace_id === null || fromCatalog.workspace_id === actor.workspaceId) ? catalogId : null;
  // The words a Pack's author gave the entry (#2507): taken unless another Metric of the Workspace answers to them already.
  const fromEntry = fromCatalog && fromCatalogId !== null ? await otherNamesFromEntry(actor, name, fromCatalog.other_names) : { names: [], leftOut: [], hidden: 0 };
  const otherNames = storedOtherNames([...ownOtherNames, ...fromEntry.names.filter((n) => !ownOtherNames.some((o) => otherNameKey(o) === otherNameKey(n)))].slice(0, OTHER_NAMES_MAX));
  let slug = slugify(name) || "metric";
  if (inDemoVisit(actor)) slug = visitorSlug(slug, randomBytes(3).toString("hex"));
  // `offered` and `new` are routes under /metrics (an offered Metric page, the new-Metric form): a Metric never takes them as its slug (a visitor's slug already carries a suffix).
  if (slug === "offered" || slug === "new") slug = `${slug}-metric`;
  const { data: clash } = await db().from("metrics").select("id").eq("slug", slug).eq("workspace_id", actor.workspaceId);
  if (clash?.length) slug = `${slug}-${Date.now().toString(36)}`;
  const format = isRating ? "number" : pick(input.format, FORMATS, "number");
  // A unit left out (a program may) is the one the form proposes: the workspace's currency for money, % for a percent.
  const unit = isRating ? { unit: "", unit_position: "after" } : unitText !== undefined ? { unit: unitText.slice(0, 20), unit_position: pick(input.unitPosition, UNIT_POSITIONS, "after") }
    : format === "currency" ? moneyUnit((await workspaceProfile(actor)).currency)
    : { unit: format === "percent" ? "%" : "", unit_position: pick(input.unitPosition, UNIT_POSITIONS, "after") };
  // The trigger checks the Workspace Limit against the Installation's default in effect.
  await syncDefaultLimit();
  // The Organisation's granted limits are resolved again first: one that ended must not refuse what is allowed now (spec 0087 D9).
  await refreshMetricLimitsOfWorkspace(actor.workspaceId);
  const period = pick(input.period, PERIODS, "month");
  // A Rating shows its latest check-in: Steps are never added up.
  const aggregation = (isRating ? "last" : pick(input.aggregation, AGGREGATIONS, "sum")) as Aggregation;
  // The Workspace's default Retention is copied in, waiting its 7 days like any confirmed one (spec 0033).
  const retentionPending = await defaultRetentionFor(actor.workspaceId, actor.personId, { period, aggregation, kind: isRating ? "rating" : "number" });
  // The description is sealed for its row, so the row's id is taken first (spec 0028).
  const [metricId] = await reserveIds("metrics", 1);
  // The name and the Target Range are sealed with it, for the same row (ticket #248).
  const words = await sealRow("metrics", actor.workspaceId, { id: metricId, name, description: description.slice(0, 2000), calculation_note: note, other_names: otherNames, target_min: numOrNull(input.targetMin), target_max: numOrNull(input.targetMax) });
  const { data: metric, error } = await db().from("metrics").insert({
    id: metricId, slug, name: words.name, workspace_id: actor.workspaceId, owner_id: ownerId, retention_pending: retentionPending,
    description: words.description,
    calculation_note: words.calculation_note,
    other_names: words.other_names,
    ...unit,
    format,
    decimals: isRating ? 0 : Math.min(6, Math.max(0, Math.round(Number(input.decimals) || 0))),
    ...(scale ? { kind: "rating", scale } : {}),
    period,
    ...storedChoice(pick(input.submissionRule, PERIOD_CHOICES, "overwrite")),
    polarity: pick(input.polarity, POLARITIES, "higher"),
    aggregation,
    target_min: words.target_min, target_max: words.target_max, target_min_sealed: words.target_min_sealed, target_max_sealed: words.target_max_sealed,
    attainment_method: methodOrNull(input.attainmentMethod),
    ask_note: pick(input.askNote, ASK_NOTE, ASK_NOTE_DEFAULT),
    // A duplicate takes its original's setting unless told otherwise.
    accepts_future: (input.acceptsFuture ?? original?.accepts_future) === true,
    // Left out, every Source, as the new-Metric form offers: a Metric no way is open for would never be asked or answered.
    // A Feed sends through the API only, so naming one turns that Source on.
    sources: [...new Set([...(input.sources ?? ALL_SOURCES).filter((s): s is SourceId => SOURCES.includes(s as SourceId)), ...(feedIds.length ? ["api" as SourceId] : [])])],
    from_catalog_id: fromCatalogId,
    workflow_id: workflowId,
    access_key_id: Number.isInteger(origin.accessKeyId) ? origin.accessKeyId : null,
    ...(input.hidden === true ? { hidden_from_lists: true } : {}),
    ...(origin.installationFigures === true ? { installation_figures: true } : {}),
    ...(input.hierarchyCell === true ? { hierarchy_cell: true } : {}),
  }).select("id, slug, from_catalog_id").single();
  // A Metric that was not made gives back the words a kit claimed for it.
  if (error || !metric) await releaseKitWords(actor, fromEntry.names);
  if (error?.code === "ZF429") throw new TooManyMetrics();
  if (error?.code === "ZF430") throw new Error(trialLimitMessage("ZF430")!);
  const reached = await limitReachedFrom(error, actor.workspaceId);
  if (reached) throw reached;
  // The Nordwind Workspace's cap, in words for people: a Test says why it stopped.
  if (error?.message.startsWith("A Nordwind Workspace holds at most ")) throw new Error("This Nordwind Workspace holds no more Metrics.");
  if (error || !metric) throw new Error("The Metric could not be created.");
  if (original) await markKitCopy("metric", original.id, metric.id);
  if (retentionPending) await announceDefaultRetention(actor, { id: metric.id, slug: metric.slug, name, owner_id: ownerId }, retentionPending, { quiet: Boolean(origin.fromFile) });
  await effects.recordCreated(metric.id, actor.personId, original ? `Duplicated from “${original.name}”` : metric.from_catalog_id ? "Created from the Metric Catalog" : "Created");
  await audit(actor, { kind: "metric.created", object: { type: "metric", id: metric.id, name }, accessKeyId: Number.isInteger(origin.accessKeyId) ? origin.accessKeyId : null, details: { submitters: submitters.length, ...(isRating ? { kind: "rating" } : {}), from_catalog: Boolean(metric.from_catalog_id), duplicated: Boolean(original), ...(origin.fromFile ? { from_file: true } : {}) } });
  // A Token code is never shown for a Feed: its key is what it presents (as in addFeedToMetric).
  if (feedIds.length) await db().from("tokens").insert(feedIds.map((f) => ({ code: `tk-${randomBytes(18).toString("base64url")}`, metric_id: metric.id, submitter_id: f })));
  const outcomes: ({ personId: string } & PromptOutcome)[] = [];
  if (submitters.length) {
    // A Token code opens the submission form without signing in: random, never derived from names.
    await db().from("tokens").insert(submitters.map((s) => ({ code: `tk-${randomBytes(18).toString("base64url")}`, metric_id: metric.id, submitter_id: s })));
  }
  // Refused settings delete the Metric again, and do so before anyone is asked for a value.
  const warning = input.settings ? await applyNewMetricSettings(actor, metric.id, input.settings, input.numberStyle ?? DEFAULT_NUMBER_STYLE) : undefined;
  if (submitters.length) {
    // Every submitter gets a first Prompt, so the loop can continue right away.
    for (const s of submitters) {
      const r = await effects.promptSubmitter(metric.id, s, actor.personId);
      if (r) outcomes.push({ personId: s, ...r });
    }
  }
  // Who was really asked, by which way and with what result: only these people, whom the creator just named.
  const people = outcomes.length ? await openNames(actor.workspaceId, (await db().from("profiles").select("id, name").in("id", outcomes.map((o) => o.personId))).data) : [];
  const asked = outcomes.map((o) => ({ personId: o.personId, name: String(people.find((p) => p.id === o.personId)?.name ?? "Someone"), connector: o.connector, label: CONNECTORS[o.connector].label, state: o.state, stopped: o.stopped }));
  // A Metric made from a Pack's entry gets the entry's Tags; a limit leaves words out and says which (spec 0038).
  const tagsLeftOut = fromCatalog && fromCatalogId !== null ? await tagMetricFromEntry(actor, metric.id, fromCatalog.tags) : [];
  track(actor, "metric_created", { how: origin.accessKeyId ? "access_key" : "app" });
  return { id: metric.id, slug: metric.slug, submitters: submitters.length, asked, tagsLeftOut, otherNamesLeftOut: fromEntry.leftOut, otherNamesHidden: fromEntry.hidden, ...(warning ? { warning } : {}) };
}

/** What a duplicate of a Metric starts from (GLOSSARY: Metric Description): its description, Workflow and Submitters. */
export type MetricDraft = Omit<MetricDescription, "submission_rule"> & { submission_rule: PeriodChoice; kind: "number" | "rating"; scale: Scale | null; original: string; workflow: { id: number; name: string } | null; submitters: string[]; duplicateOf: number };

/** The Metric to duplicate, if the actor may: someone who creates (not a Guest) and sees it. A Derived Metric's
 * formula cannot be copied into a plain Metric, so it is refused. */
async function duplicable(actor: Actor, metricId: number) {
  assertCan(actor, "create");
  const m = await openOne("metrics", actor.workspaceId, (await metricRow(actor.workspaceId, metricId)).data);
  if (!m) throw new Forbidden();
  await assertSeesMetrics(actor, [m.id]);
  if (m.formula) throw new Forbidden("A Derived Metric cannot be duplicated.");
  await assertKitOpen(actor.workspaceId, "metric", m.id);
  return m;
}

/** A Metric's description, Workflow and Submitters, prefilled for a duplicate the actor reviews before saving.
 * Never its values, Shares, Target Series, Projections or history: those stay with the original. */
export async function metricDraftFrom(actor: Actor, metricId: number): Promise<MetricDraft> {
  const m = await duplicable(actor, metricId);
  // Only the regular Submitters: a stand-in's Token covers one absence, not the Metric.
  const [{ data: tokens }, { data: workflow }] = await Promise.all([
    db().from("tokens").select("submitter_id").eq("metric_id", m.id).is("stands_in_for", null),
    m.workflow_id ? db().from("workflows").select("id, name").eq("id", m.workflow_id).eq("workspace_id", actor.workspaceId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  // A Feed is not copied as a Submitter: it is the workspace's, chosen per Metric by its owner (spec 0012).
  const feeds = await feedIdsAmong((tokens ?? []).map((t) => t.submitter_id as string));
  return {
    kind: m.kind === "rating" ? "rating" : "number", scale: scaleOf(m.scale),
    original: m.name,
    name: `${m.name} (copy)`.slice(0, 120), description: m.description, calculation_note: m.calculation_note ?? null, unit: m.unit, unit_position: m.unit_position, format: m.format, decimals: m.decimals, period: m.period,
    submission_rule: choiceOf(m), polarity: m.polarity, aggregation: m.aggregation,
    target_min: m.target_min === null ? null : Number(m.target_min), target_max: m.target_max === null ? null : Number(m.target_max),
    attainment_method: methodOrNull(m.attainment_method), ask_note: pick(m.ask_note, ASK_NOTE, ASK_NOTE_DEFAULT), accepts_future: m.accepts_future === true,
    sources: m.sources, workflow: workflow ? { id: workflow.id as number, name: workflow.name as string } : null, submitters: [...new Set((tokens ?? []).map((t) => t.submitter_id as string))].filter((s) => !feeds.has(s)), duplicateOf: m.id,
  };
}

/** The core's own effects of a new Metric. */
export const metricEffects: MetricEffects = {
  /** Records the description as the first version. */
  recordCreated: async (metricId, by, message) => { await recordVersion("metric", metricId, by, { message }); },
  /** Sends the first Prompt. */
  promptSubmitter: (metricId, submitterId, by) => deliverPrompt({ metricId, submitterId, senderId: by }),
};

/** Reading series lines is pure and lives in series-lines, so the browser can preview with the same rules. */
export { parseSeriesLine };

/** Why a Metric is not deleted: its name was not repeated, or something still uses it. Its message is for people. */
export class MetricKept extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MetricKept";
  }
}

/** Why some of these Metrics could not be deleted because of what is outside `going` (the Metrics, dashboards and decks
 * that are deleted with them), or null. Asked before a set of things is removed, so that it goes whole or not at all. */
export async function metricsHeldFromOutside(actor: Actor, going: { metrics: number[]; dashboards: number[]; decks: number[] }): Promise<string | null> {
  if (actor.key) throw new Forbidden();
  const ws = actor.workspaceId;
  const ids = new Set(going.metrics);
  if (!ids.size) return null;
  if ((await cellsOfRemovedNumbers(ws, going.metrics)).size) return REMOVED_NUMBER_CELL;
  const today = new Date().toISOString().slice(0, 10);
  const all = await Promise.all([
    db().from("metrics").select("id, slug, owner_id").eq("workspace_id", ws),
    db().from("metrics").select("id, formula").eq("workspace_id", ws).not("formula", "is", null),
    db().from("widgets").select("dashboard_id, metric_ids, settings").eq("workspace_id", ws),
    db().from("decks").select("id, document, made").eq("workspace_id", ws),
    db().from("view_links").select("object_type, object_id, metric_ids").eq("workspace_id", ws).is("revoked_at", null).gte("expires_at", today),
    db().from("total_parts").select("total_id, part_id").eq("workspace_id", ws),
  ]);
  if (all.some((r) => r.error)) throw new Error("What uses these Metrics could not be read.");
  const [metrics, derived, widgets, decks, links, parts] = all.map((r) => r.data ?? []) as [{ id: number; slug: string; owner_id: string }[], Record<string, unknown>[], { dashboard_id: number; metric_ids: number[] | null; settings: Parameters<typeof widgetMetricIds>[1] }[], { id: number; document: Parameters<typeof allDeckMetricIds>[0]; made: Parameters<typeof allDeckMetricIds>[1] }[], { object_type: string; object_id: number; metric_ids: number[] | null }[], { total_id: number; part_id: number }[]];
  const mine = metrics.filter((m) => ids.has(Number(m.id)));
  if (mine.some((m) => m.owner_id !== actor.personId)) return "Some of its Metrics have another owner now.";
  const slugs = new Set(mine.map((m) => m.slug));
  const open = (await openRows("metrics", ws, derived)) as unknown as { id: number; formula: string }[];
  if (open.some((d) => !ids.has(Number(d.id)) && formulaInputs(String(d.formula)).some((s) => slugs.has(s)))) return "Other Metrics are computed from its Metrics. Change their formulas first.";
  if (parts.some((t) => ids.has(Number(t.part_id)) && !ids.has(Number(t.total_id)))) return "A Total adds up one of its Metrics. Remove it from the Total first.";
  const shows = (of: number[]) => of.some((m) => ids.has(Number(m)));
  if (widgets.some((w) => !going.dashboards.includes(Number(w.dashboard_id)) && shows(widgetMetricIds(w.metric_ids ?? [], w.settings)))) return "Another dashboard shows one of its Metrics. Take it out of that dashboard first.";
  if (decks.some((d) => !going.decks.includes(Number(d.id)) && shows(allDeckMetricIds(d.document, d.made)))) return "Another deck shows one of its Metrics. Take it out of that deck first.";
  const goes = (l: { object_type: string; object_id: number }) => (l.object_type === "dashboard" && going.dashboards.includes(Number(l.object_id))) || (l.object_type === "deck" && going.decks.includes(Number(l.object_id)));
  if (links.some((l) => !goes(l) && shows((l.metric_ids ?? []).map(Number)))) return "A View Link that still works shows one of its Metrics. Revoke the link first.";
  return null;
}

/** Deletes a Metric with its values, Tokens, Prompts, Actions, targets and Locks, for its owner only. The owner types
 * its name to confirm. Refused while anything else uses it (a Derived Metric's formula, a widget, a deck, a View Link
 * that still works), so nothing people built breaks or silently shows less; in the demo too, which every visitor shares.
 * Past Snapshots keep their copy for who sees the Metric now (spec 0065); `origin.keptFor` names them instead when the
 * core saw them before it took the Metric off dashboards (metric-delete.ts), and never comes from a browser or a program.
 * The Audit Log keeps who deleted it and its name. Returns how many values went with it. */
export async function deleteMetric(actor: Actor, metricId: number, confirmName: string, origin: { accessKeyId?: number; keptFor?: readonly string[] } = {}): Promise<{ values: number }> {
  if (actor.key || !Number.isInteger(metricId)) throw new Forbidden();
  const ws = actor.workspaceId;
  const m = await openOne("metrics", ws, (await db().from("metrics").select("id, slug, name, owner_id, total_opened_at").eq("id", metricId).eq("workspace_id", ws).maybeSingle()).data);
  if (!m || m.owner_id !== actor.personId) throw new Forbidden("Only the Metric's owner deletes it.");
  if (String(confirmName ?? "").trim() !== m.name) throw new MetricKept("Type the Metric's name to delete it.");
  if ((await cellsOfRemovedNumbers(ws, [metricId])).size) throw new MetricKept(REMOVED_NUMBER_CELL);
  const today = new Date().toISOString().slice(0, 10);
  const [{ data: derived }, { data: widgets }, { data: decks }, { data: links }] = await Promise.all([
    db().from("metrics").select("id, name, formula").eq("workspace_id", ws).not("formula", "is", null),
    db().from("widgets").select("metric_ids, settings").eq("workspace_id", ws),
    db().from("decks").select("document, made").eq("workspace_id", ws),
    db().from("view_links").select("metric_ids").eq("workspace_id", ws).is("revoked_at", null).gte("expires_at", today),
  ]);
  // Names of what blocks it only where the owner may see them: Derived Metrics are named, other things only counted.
  const usedBy = (await openRows("metrics", ws, derived)).filter((d) => formulaInputs(String(d.formula)).includes(m.slug)).map((d) => d.name as string);
  if (usedBy.length) throw new MetricKept(`Other Metrics are computed from it (${usedBy.length}). Change their formulas first.`);
  // A Total keeps the Metrics it adds up, past ones too: deleting one would change what past totals were.
  const { count: addedUp, error: unread } = await db().from("total_parts").select("total_id", { count: "exact", head: true }).eq("workspace_id", ws).eq("part_id", m.id);
  if (unread) throw new Error("The Metric could not be deleted. Try again in a moment.");
  if (addedUp) throw new MetricKept(`Totals add it up (${addedUp}). Remove it from them first.`);
  const inWidgets = (widgets ?? []).filter((w) => widgetMetricIds(w.metric_ids ?? [], w.settings).includes(metricId)).length;
  const inDecks = (decks ?? []).filter((d) => allDeckMetricIds(d.document, d.made).includes(metricId)).length;
  if (inWidgets || inDecks) throw new MetricKept(`It is shown in ${inWidgets} widget${inWidgets === 1 ? "" : "s"} and ${inDecks} deck${inDecks === 1 ? "" : "s"}. Take it out of them first.`);
  if ((links ?? []).some((l) => (l.metric_ids ?? []).map(Number).includes(metricId))) throw new MetricKept("A View Link that still works shows it. Revoke the link first.");
  const { count } = await db().from("observations").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("metric_id", metricId);
  const readers = origin.keptFor ?? (await readersNow(ws, await getMetrics(ws), [metricId])).get(metricId) ?? [];
  await keepForSnapshots(ws, { id: metricId, totalOpen: Boolean(m.total_opened_at) }, readers);
  // Its open Actions are closed first, with their events sent now: the send rows would go with the Metric.
  await closeForSystem(ws, { metricId, statuses: ["open", "answered"] }, "metric_deleted", { beforeDelete: true });
  // The intake log keeps what arrived, without the Metric it was for.
  await db().from("intake_log").update({ metric_id: null }).eq("workspace_id", ws).eq("metric_id", metricId);
  await db().from("shares").delete().eq("workspace_id", ws).eq("object_type", "metric").eq("object_id", metricId);
  await db().from("access_requests").delete().eq("workspace_id", ws).eq("object_type", "metric").eq("object_id", metricId);
  await removeValuesAndHistory(ws, metricId);
  const forget = await forgetInCombined(ws, metricId);
  const { data: gone, error } = await db().from("metrics").delete().eq("id", metricId).eq("workspace_id", ws).select("id");
  if (error || !gone?.length) throw new Error("The Metric could not be deleted.");
  // The Metric is gone: a message that could not be tidied up is logged, and the deletion is still recorded.
  await forget().catch((e) => console.error("Messages that named a deleted Metric could not be tidied up:", e instanceof Error ? e.message : "unknown"));
  await audit(actor, { kind: "metric.deleted", object: { type: "metric", id: metricId, name: m.name }, accessKeyId: Number.isInteger(origin.accessKeyId) ? origin.accessKeyId : null, details: { values: count ?? 0 } });
  return { values: count ?? 0 };
}

/** Removes a Metric's values, Breakdowns and their history, while the Metric still exists. Deleting the Metric first
 * would cascade to them, and the history triggers, which find a row's workspace through its Metric, would then file
 * that history under the default workspace (the demo). Here every row is removed explicitly, in its own workspace.
 * Checks nobody: for the deletion and the operations figures (operations-figures.ts), which have. */
export async function removeValuesAndHistory(ws: string, metricId: number): Promise<void> {
  await deleteForecasts(ws, metricId);
  const live = await allRows<{ id: number }>((from, to) => db().from("observations").select("id").eq("workspace_id", ws).eq("metric_id", metricId).order("id").range(from, to));
  const replaced = await allRows<{ observation_id: number }>((from, to) => db().from("observation_history").select("observation_id").eq("workspace_id", ws).eq("metric_id", metricId).order("observation_id").range(from, to));
  const ids = [...new Set([...live.map((o) => o.id), ...replaced.map((o) => o.observation_id)])];
  const must = (r: { error: unknown }) => { if (r.error) throw new Error("The Metric could not be deleted."); };
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    // Breakdown rows first (their history is written with their value's workspace), then that history.
    must(await db().from("breakdown_rows").delete().eq("workspace_id", ws).in("observation_id", chunk));
    must(await db().from("breakdown_history").delete().eq("workspace_id", ws).in("observation_id", chunk));
  }
  must(await db().rpc("kit_delete_rows", { p_workspace: ws, p_metric: metricId, p_table: "observations" }));
  must(await db().from("observation_history").delete().eq("workspace_id", ws).eq("metric_id", metricId));
}

/** The one rule for a series of a Rating (spec 0122), shared by every way to write one: no forecast and no target by period (its one Target is a Step, set on the Metric). Refused before anything is written. */
export function assertSeriesFitsRating(m: { kind?: string | null }, kind: "target" | "projection"): void {
  if (m.kind !== "rating") return;
  if (kind === "projection") throw new Refused("A Rating has no forecast: its values are Steps.");
  // A Rating has one Target, a Step to reach (spec 0122), not a target for each period.
  throw new Refused("A Rating has one target, a Step to reach, and none for single periods. Set it on the Metric.");
}

/** The Metric owner saves Target Series or Projection rows edited in a table, as period start and value. Rows with a
 * period or value that cannot be read are refused as a whole, since the table checked them already. */
export async function saveSeriesRows(actor: Actor, metricId: number, kind: "target" | "projection", rows: unknown, note: string) {
  const m = await seriesOwnerMetric(actor, metricId, kind);
  assertSeriesFitsRating(m, kind);
  // A visitor of the demo saves at most 60 rows, within two years of today, of reasonable numbers; the note is words (spec 0051, ticket 11).
  visitorSeries(actor, rows);
  note = String(visitorOptionalText(actor, String(note ?? ""), "name"));
  // Rows come from a browser: check the shape, the size and every value before anything is written.
  if (!Array.isArray(rows) || rows.length > 2000) throw new Error("Send at most 2,000 rows.");
  const ys = await yearStartFor(actor.workspaceId, m.period as Period);
  const read = rows.map((r) => {
    const period = typeof r?.period === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.period) ? r.period : null;
    const value = typeof r?.value === "number" && Number.isFinite(r.value) ? r.value : null;
    if (!period || value === null || Number.isNaN(new Date(`${period}T00:00:00`).getTime())) throw new Error("Every row needs a period and a number.");
    // A day inside the period counts as that period, as in pasted lines.
    return { period: periodStart(new Date(`${period}T00:00:00`), m.period as Period, ys), value };
  });
  // In a demo visit only the NEW periods use the visitor's share of rows (final review): a period that already has a value costs nothing.
  // `read` is at most 60 rows here (`visitorSeries`), so this is one count, never a long loop.
  if (inDemoVisit(actor)) {
    const days = [...new Set(read.map((r) => r.period))];
    const { data: have, error } = await db().from("series_values").select("period_start").eq("metric_id", metricId).eq("kind", kind).in("period_start", days);
    if (error) throw new Error("The series could not be saved.");
    const set = new Set((have ?? []).map((h) => String(h.period_start)));
    await chargeNewRows(actor, "series_rows", days.filter((d) => !set.has(d)).length);
  }
  return { saved: await upsertSeries(actor.workspaceId, metricId, kind, read, note) };
}

/** The Metric owner removes Target Series or Projection values for some periods (period starts). Returns how many
 * were removed; a period without a value is left alone. */
export async function removeSeriesRows(actor: Actor, metricId: number, kind: "target" | "projection", periods: unknown) {
  await seriesOwnerMetric(actor, metricId, kind);
  visitorSeries(actor, periods);
  // Periods come from a browser: only real days, at most 2,000; never a filter built from a string.
  if (!Array.isArray(periods) || periods.length > 2000) throw new Error("Send at most 2,000 periods.");
  const days = periods.map((p) => (typeof p === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p) && !Number.isNaN(Date.parse(`${p}T00:00:00Z`)) ? p : null));
  if (days.some((d) => d === null)) throw new Error("Every period must be a day.");
  if (!days.length) return { removed: 0 };
  const { data, error } = await db().from("series_values").delete().eq("metric_id", metricId).eq("kind", kind).in("period_start", days as string[]).select("id");
  if (error) throw new Error("The series could not be changed.");
  return { removed: data?.length ?? 0 };
}

/** The metric, when the actor owns it in their workspace; only its owner sets targets and projections. */
/** The Metric whose Target Series or Projections the actor may write, or the refusal (also asked by the Set-up File check). */
export async function seriesOwnerMetric(actor: Actor, metricId: number, kind: string) {
  if (kind !== "target" && kind !== "projection") throw new Forbidden("Unknown series.");
  const m = await editableMetric(actor, metricId, "targets and projections");
  assertOwnSeries(m, kind);
  return m;
}

/** A Metric whose target is the targets of the Metrics it adds up takes no Target Series of its own (also asked by the
 * Set-up File check). */
export function assertOwnSeries(m: { total_targets?: unknown }, kind: string) {
  if (kind === "target" && m.total_targets === "parts") throw new Refused("Its target is the targets of the Metrics it adds up. Choose its own target first.");
}

/** Who may change a Metric: its owner, or a member it is shared with as Editor, directly or through a Group. Never a
 * Guest or a key. The one rule of `editableMetric` and of the Set-up File check, which asks it of rows it has loaded;
 * `shares` are the actor's own (`getShares`). */
export function mayEditMetric(actor: Actor, m: { id: number; owner_id: string }, shares: ExpandedShares): boolean {
  if (actor.key) return false;
  if (m.owner_id === actor.personId) return true;
  return actor.role !== "guest" && shares.some((s) =>
    s.workspace_id === actor.workspaceId && s.object_type === "metric" && s.object_id === m.id && s.user_id === actor.personId && s.role === "editor");
}

/** What someone who may not change a Metric is told. */
export const notAnEditor = (what: string) => `Only the Metric's owner and its Editors change ${what}.`;

/** The Metric when the actor may change it (its targets, description and Sources): its owner, or a member it is
 * shared with as Editor, directly or through a Group. Never a Guest or a key. Deleting and sharing stay the owner's. */
export async function editableMetric(actor: Actor, metricId: number, what = "it") {
  if (actor.key || !Number.isInteger(metricId)) throw new Forbidden();
  const m = await openOne("metrics", actor.workspaceId, (await metricRow(actor.workspaceId, metricId)).data);
  if (!m) throw new Forbidden();
  if (m.owner_id === actor.personId) return m;
  const shares = actor.role === "guest" ? [] : await getShares(actor.workspaceId, false, actor.personId);
  if (!mayEditMetric(actor, m, shares)) throw new Forbidden(notAnEditor(what));
  return m;
}

/** Writes rows, one value per period: a later row for the same period wins. Returns how many periods were saved. */
async function upsertSeries(ws: string, metricId: number, kind: "target" | "projection", rows: { period: string; value: number }[], note: string) {
  const ok = [...new Map(rows.map((r) => [r.period, r])).values()];
  if (ok.length) {
    // A Target outside the Allowed range is refused before anything is written (spec 0107).
    const stamp = await assertTargetSeriesInside(ws, metricId, kind, ok.map((r) => r.value));
    const { error } = await db().rpc("set_series_values", { p_metric: metricId, p_kind: kind, p_saves: await sealedSeriesSaves(ws, metricId, kind, ok), p_removes: [], p_note: String(note ?? "").slice(0, 120), p_range: stamp });
    if (error?.code === "ZF481") throw new Refused(RANGE_CHANGED_WORDS);
    if (error) throw new Error("The series could not be saved.");
  }
  return ok.length;
}

/** Series points as set_series_values takes them: each value sealed with the Workspace Key for its place (Metric, kind
 * and period), or plain where the Workspace does not seal. */
export async function sealedSeriesSaves(ws: string, metricId: number, kind: "target" | "projection", points: { period: string; value: number }[]): Promise<{ period: string; value: number | null; sealed: string | null }[]> {
  return Promise.all(points.map(async (p) => {
    const row = await sealRow("series_values", ws, { metric_id: metricId, kind, period_start: p.period, value: p.value });
    return { period: p.period, value: (row.value as number | null) ?? null, sealed: (row.value_sealed as string | null) ?? null };
  }));
}

/** Most Submitters one change adds or removes: each one added gets a first Prompt, so a change never floods people. */
export const SUBMITTERS_PER_CHANGE = 20;

/** Reserves a first Prompt for a person and a Metric (claim_first_prompt, one step under a lock): false when they were
 * asked for it in the last day, or had `perDay` first Prompts claimed today in this workspace. So adding someone,
 * removing and adding them again asks them once. */
export async function claimFirstPrompt(workspaceId: string, metricId: number, submitterId: string, perDay: number): Promise<boolean> {
  const { data, error } = await db().rpc("claim_first_prompt", { p_workspace: workspaceId, p_submitter: submitterId, p_metric: metricId, p_limit: perDay });
  if (error) throw new Error("The first Prompt could not be checked.");
  return data === true;
}

/** One Metric's Submitter added or removed, for the Audit Log. */
export type SubmitterChange = { metric: { id: number; name: string }; personId: string; askNow?: boolean };

/** Writes who was added to or removed from Submitters in the Audit Log, a line for each person and Metric, as Shares are.
 * False when not every line could be written; the change itself has happened and stands. */
export async function auditSubmitters(actor: Actor, kind: "metric.submitter_added" | "metric.submitter_removed", changes: SubmitterChange[]) {
  if (!changes.length) return true;
  const { data } = await db().from("profiles").select("id, name").in("id", [...new Set(changes.map((c) => c.personId))]);
  const people = await openNames(actor.workspaceId, (data ?? []) as { id: string; name: string }[]);
  return auditMany(actor, changes.map((c) => ({
    kind, object: { type: "metric", id: c.metric.id, name: c.metric.name },
    details: { person_id: c.personId, person_name: people.find((p) => p.id === c.personId)?.name ?? null, ...(c.askNow === undefined ? {} : { ask_now: c.askNow }) },
  })));
}

/** Said to an Editor who names someone as a Submitter who does not see the Metric. */
export const ONLY_OWNER_ADDS_UNSEEN = "Only the owner can add someone who does not see this Metric yet.";

/** Of these people, those who see the Metric already, by the core's one rule of who sees what. Standing in does not count:
 * that sight is for a time, and naming someone a Submitter would make it last. */
export async function peopleSeeing(ws: string, metricId: number, ids: readonly string[]): Promise<Set<string>> {
  const sees = await visibilityOfMany(ws, await getMetrics(ws), undefined, { standIns: true });
  return new Set(ids.filter((id) => sees(id).metrics.has(metricId)));
}

/** Person ids as a browser or a program sends them: strings, each once, at most SUBMITTERS_PER_CHANGE. */
export function submitterIds(ids: unknown): string[] {
  if (!Array.isArray(ids) || ids.length > SUBMITTERS_PER_CHANGE || !ids.every((x) => typeof x === "string" && x.length > 0 && x.length <= 64)) {
    throw new Error(`Name 1 to ${SUBMITTERS_PER_CHANGE} people.`);
  }
  return [...new Set(ids as string[])];
}

/** Makes people Submitters of a Metric, for its owner and its Editors (GLOSSARY: Submitter): Members, Guests or
 * Contacts of the workspace, each with a Token and a first Prompt, as when a Metric is created with them. Submitting
 * shows a Metric, so only its owner adds someone who does not see it yet: an Editor adds people who see it already, and
 * one who does not among them refuses the whole change. Someone who already submits is left alone. Feeds are added with
 * addFeedToMetric. Returns who was added. */
export async function addSubmitters(actor: Actor, metricId: number, personIds: unknown, effects: MetricEffects = metricEffects): Promise<string[]> {
  const m = await editableMetric(actor, metricId, "who submits");
  if (m.formula) throw new Error("A Derived Metric is computed; it takes no values.");
  const ids = submitterIds(personIds);
  await assertSubmittersIn(actor, ids);
  const { data: has } = await db().from("tokens").select("submitter_id").eq("metric_id", m.id).eq("workspace_id", actor.workspaceId).in("submitter_id", ids).is("stands_in_for", null);
  const already = new Set((has ?? []).map((t) => t.submitter_id as string));
  const added = ids.filter((id) => !already.has(id));
  if (!added.length) return [];
  // Who gets to see a Metric is its owner's to say.
  if (m.owner_id !== actor.personId && (await peopleSeeing(actor.workspaceId, m.id as number, added)).size < added.length) throw new Forbidden(ONLY_OWNER_ADDS_UNSEEN);
  const failed = "The Submitters could not be added.";
  // What was really inserted goes in the Audit Log, also when a later step fails. A Stand-in Token they may hold on it
  // stays as it is: nothing temporary becomes permanent.
  const done: string[] = [];
  const asked = new Set<string>();
  try {
    const inserted = await db().from("tokens").insert(added.map((id) => newSubmitterToken(m.id as number, id))).select("id, submitter_id");
    if (inserted.error) throw new Error(failed);
    done.push(...added);
    effects.inserted?.((inserted.data ?? []) as { id: number; submitter_id: string }[]);
    for (const s of added) if (await effects.promptSubmitter(m.id, s, actor.personId)) asked.add(s);
  } finally {
    await auditSubmitters(actor, "metric.submitter_added", added.filter((id) => done.includes(id)).map((id) => ({ metric: { id: m.id as number, name: m.name as string }, personId: id, askNow: asked.has(id) })));
  }
  await recordVersion("metric", m.id, actor.personId, { message: added.length === 1 ? "Added a Submitter" : `Added ${added.length} Submitters` });
  return added;
}

/** The row that makes a person a Submitter of a Metric. A Token code opens the submission form without signing in:
 * random, never derived from names. */
export const newSubmitterToken = (metricId: number, submitterId: string) => ({ code: `tk-${randomBytes(18).toString("base64url")}`, metric_id: metricId, submitter_id: submitterId });

/** Marks Prompt Deliveries of a Metric that wait to go out, or are kept in the Outbox, as not sent. */
async function holdPrompts(ws: string, by: "form_token_id" | "prompt_id", ids: number[]): Promise<void> {
  for (let i = 0; i < ids.length; i += 500) {
    const { error } = await db().from("deliveries").update({ mail_state: "failed", last_error: REMOVED_BEFORE_SENT })
      .eq("workspace_id", ws).eq("kind", "prompt").in("mail_state", ["queued", "outbox"]).in(by, ids.slice(i, i + 500));
    if (error) throw new Error("The Submitters could not be removed.");
  }
}

/** The Prompts to these people's Tokens, and to anyone standing in for them, are not sent any more. Called before the
 * Tokens go: a Delivery loses the mark of its Token with it. */
async function holdPromptsOfRemoved(ws: string, metricIds: number[], ids: string[]): Promise<void> {
  const tokens = () => db().from("tokens").select("id").in("metric_id", metricIds).eq("workspace_id", ws);
  const found = await Promise.all([tokens().in("submitter_id", ids).is("stands_in_for", null), tokens().in("stands_in_for", ids)]);
  if (found.some((r) => r.error)) throw new Error("The Submitters could not be removed.");
  await holdPrompts(ws, "form_token_id", found.flatMap((r) => (r.data ?? []).map((t) => t.id as number)));
}

/** After the Tokens went: a Prompt made while they were going is found by its own row, as its Delivery has no Token any
 * more. Only those of the last hour: older ones were held with their Token. */
async function holdLatePrompts(ws: string, metricIds: number[], ids: string[]): Promise<void> {
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const prompts = () => db().from("prompts").select("id").eq("workspace_id", ws).in("metric_id", metricIds).is("answered_at", null).gt("sent_at", since);
  // Their own Prompts, and a Stand-in's asked in their place; never one they got as someone else's Stand-in.
  const found = await Promise.all([prompts().in("submitter_id", ids).is("stands_in_for", null), prompts().in("stands_in_for", ids)]);
  if (found.some((r) => r.error)) throw new Error("The Submitters could not be removed.");
  await holdPrompts(ws, "prompt_id", found.flatMap((r) => (r.data ?? []).map((p) => p.id as number)));
}

/** The messages with several figures that listed a removed person's Prompts for this Metric are written again without
 * them, once the Tokens are gone; one with nothing left is not sent. */
async function holdCombinedOfRemoved(ws: string, metricIds: number[], ids: string[]): Promise<void> {
  const prompts = () => db().from("prompts").select("id").eq("workspace_id", ws).in("metric_id", metricIds).is("answered_at", null).order("id");
  // Every one of them: over many Metrics there can be more than one query returns.
  const all = (page: (from: number, to: number) => ReturnType<typeof prompts>) => allRows<{ id: number }>((from, to) => mustRead(page(from, to), "The Submitters could not be removed."));
  const found = await Promise.all([
    all((from, to) => prompts().in("submitter_id", ids).is("stands_in_for", null).range(from, to)),
    all((from, to) => prompts().in("stands_in_for", ids).range(from, to)),
  ]);
  await holdCombined(ws, found.flat().map((p) => p.id), ["queued", "outbox"], REMOVED_BEFORE_SENT);
}

/** Takes the Tokens of these people, and of anyone standing in for them, from these Metrics of the Workspace, and holds
 * back the messages that would still ask them. The caller has checked who may, and passes few enough Metrics that
 * Metrics times people stays well below what one query returns (submitterBatch). Returns what was removed. */
export async function withdrawSubmitters(ws: string, metricIds: number[], ids: string[], onGone: (gone: { metric_id: number; submitter_id: string }[]) => void): Promise<void> {
  await holdPromptsOfRemoved(ws, metricIds, ids);
  const tokens = () => db().from("tokens").delete().in("metric_id", metricIds).eq("workspace_id", ws);
  // A failed delete is never read as nothing to remove: the person would keep their form link.
  const failed = "Not every Submitter could be removed. Run it again: what is gone already stays gone.";
  // Stand-ins' first: while a person's own Token is there, running it again still finds the work.
  if ((await tokens().in("stands_in_for", ids)).error) throw new Error(failed);
  const direct = await tokens().in("submitter_id", ids).is("stands_in_for", null).select("metric_id, submitter_id");
  if (direct.error) throw new Error(failed);
  // Said before the next step can fail, so the caller records what did go.
  onGone((direct.data ?? []) as { metric_id: number; submitter_id: string }[]);
  await holdLatePrompts(ws, metricIds, ids);
  await holdCombinedOfRemoved(ws, metricIds, ids);
}

/** How many Metrics one batch of a change of Submitters takes for this many people. */
export const submitterBatch = (people: number) => Math.max(1, Math.min(100, Math.floor(800 / people)));

/** Stops people submitting to a Metric, for its owner and its Editors: their Tokens go, and those of anyone standing
 * in for them on it, and Prompts to those Tokens that wait or are kept in the Outbox are not sent. Their earlier values
 * stay, as do the Threads, Tasks and Approver steps they are in. Returns who was removed; throws when a Token could not
 * be deleted. */
export async function removeSubmitters(actor: Actor, metricId: number, personIds: unknown): Promise<string[]> {
  const m = await editableMetric(actor, metricId, "who submits");
  let removed: string[] = [];
  try {
    await withdrawSubmitters(actor.workspaceId, [m.id as number], submitterIds(personIds), (gone) => { removed = [...new Set(gone.map((t) => t.submitter_id))]; });
  } finally {
    await auditSubmitters(actor, "metric.submitter_removed", removed.map((id) => ({ metric: { id: m.id as number, name: m.name as string }, personId: id })));
  }
  if (removed.length) await recordVersion("metric", m.id, actor.personId, { message: removed.length === 1 ? "Removed a Submitter" : `Removed ${removed.length} Submitters` });
  return removed;
}

/** The ways values of a Metric may arrive (its Sources), for its owner and its Editors: any of web form, email, Slack and the API (programs and Feeds), at least
 * one. A Derived Metric has none (it is computed). Values arriving another way are refused from then on. */
export async function setMetricSources(actor: Actor, metricId: number, sources: unknown): Promise<SourceId[]> {
  const m = await editableMetric(actor, metricId, "how its values arrive");
  if (m.formula) throw new Error("A Derived Metric is computed; values do not arrive for it.");
  // From a browser: only known Sources count, each once.
  const chosen = Array.isArray(sources) ? [...new Set(sources.filter((s): s is SourceId => SOURCES.includes(s as SourceId)))] : [];
  if (!chosen.length) throw new Error("Pick at least one way for values to arrive.");
  const { error } = await db().from("metrics").update({ sources: chosen }).eq("id", metricId).eq("workspace_id", actor.workspaceId);
  if (error) throw new Error("The change could not be saved.");
  await recordVersion("metric", metricId, actor.personId, { message: "Changed how values arrive" });
  return chosen;
}

/** The parts of a Metric's description its owner may change later. Each one left out stays as it is. */
export type MetricDetails = {
  name?: string; description?: string;
  /** How it is calculated (GLOSSARY: Calculation Note); empty or null takes it away. */
  calculationNote?: string | null;
  /** Its Other Names (spec 0077), the whole list; an empty one takes them away. */
  otherNames?: string[];
  unit?: string; unitPosition?: string; format?: string; decimals?: number; period?: string; submissionRule?: string;
  polarity?: string; aggregation?: string; targetMin?: number | null; targetMax?: number | null;
  /** The lowest and highest value it can hold (GLOSSARY: Allowed range; spec 0107): null takes an end away. Only its owner sets or changes them. */
  allowedMin?: number | null; allowedMax?: number | null;
  /** "ratio" or "distance" for an Attainment method of its own; null (or anything else) follows the Workspace. */
  attainmentMethod?: string | null;
  /** When it asks for a Value Note (spec 0064). Refused for a Derived Metric or Total, which nobody sends values. */
  askNote?: string;
  /** It takes values for periods not yet begun (GLOSSARY: Forecast; spec 0131). Refused for a Derived Metric or Total. */
  acceptsFuture?: boolean;
};

/** What a write that expected other values says, and a bulk Undo or Redo that left a Metric alone. */
export const CHANGED_SINCE = "It was changed since, so it was left as it is.";

// The column each field of MetricDetails is kept in.
const DETAIL_COLUMN: Record<keyof MetricDetails, string> = {
  name: "name", description: "description", calculationNote: "calculation_note", otherNames: "other_names", unit: "unit", unitPosition: "unit_position",
  format: "format", decimals: "decimals", period: "period", submissionRule: "submission_rule", polarity: "polarity", aggregation: "aggregation",
  targetMin: "target_min", targetMax: "target_max", allowedMin: "allowed_min", allowedMax: "allowed_max", attainmentMethod: "attainment_method",
  askNote: "ask_note", acceptsFuture: "accepts_future",
};

// One form for a field as expected and as read, so both compare.
function comparable(field: keyof MetricDetails, v: unknown): string {
  if (field === "targetMin" || field === "targetMax" || field === "allowedMin" || field === "allowedMax" || field === "decimals") return JSON.stringify(numOrNull(v));
  // A Metric without a unit holds null or "", which say the same.
  if (field === "unit") return JSON.stringify(v ?? "");
  if (field === "otherNames") return JSON.stringify(otherNamesFrom(v));
  if (field === "calculationNote") return JSON.stringify(calculationNoteFrom(v));
  if (field === "attainmentMethod") return JSON.stringify(methodOrNull(v));
  return JSON.stringify(v ?? null);
}

/** Checks that the Metric still holds `from`, and answers the stored values of those columns (sealed ones as stored,
 * since sealing the same value twice differs), for the write to require. The caller has checked who may. */
async function stillHolds(ws: string, metricId: number, from: MetricDetails): Promise<[string, unknown][]> {
  const { data: raw, error } = await db().from("metrics").select("*").eq("id", metricId).eq("workspace_id", ws).maybeSingle();
  if (error) throw new Error("The change could not be saved.");
  const now = raw ? ((await openOne("metrics", ws, { ...raw })) as Record<string, unknown>) : null;
  const stored: [string, unknown][] = [];
  for (const field of Object.keys(from) as (keyof MetricDetails)[]) {
    const column = DETAIL_COLUMN[field];
    if (!column || from[field] === undefined) continue;
    // The choice of a period's value is kept in two columns (`storedChoice`): both are compared and both required.
    const two = field === "submissionRule";
    const holds = two && now ? choiceOf(now as Parameters<typeof choiceOf>[0]) : now?.[column];
    if (!now || comparable(field, holds) !== comparable(field, from[field])) throw new Refused(CHANGED_SINCE);
    stored.push([column, raw![column]]);
    if (two) stored.push(["in_period_aggregation", raw!.in_period_aggregation]);
    if ((SEALED_NUMBERS.metrics as readonly string[]).includes(column)) stored.push([sealedNumberColumn(column), raw![sealedNumberColumn(column)]]);
  }
  return stored;
}

/** Changes a Metric's description, for its owner and its Editors: name, description, Calculation Note, Other Names, unit and its side, format, decimals, Polarity, Submission
 * Rule, Aggregation, the target range, the Attainment method, and the period while it has no values yet (later its values would sit in the
 * wrong periods). The slug stays, so links and programs keep finding it. Each change is a Version. `dryRun` runs every
 * check and writes nothing, so a preview gives the reasons a save would (metric-bulk). `from` names values the Metric must
 * still have: otherwise, also when it changes during this call, nothing is written and it is Refused. */
export async function updateMetricDetails(actor: Actor, metricId: number, patch: MetricDetails, opts: { dryRun?: boolean; from?: MetricDetails } = {}): Promise<void> {
  const ws = actor.workspaceId;
  const m = await editableMetric(actor, metricId, "its description");
  await assertKitOpen(ws, "metric", m.id);
  const expected = opts.from ? await stillHolds(ws, metricId, opts.from) : [];
  const p = (patch && typeof patch === "object" ? patch : {}) as MetricDetails;
  const update: Record<string, unknown> = {};
  // A visitor of the demo (spec 0051, ticket 11): a word that is changed passes the text rules (one sent back as it was stays as it
  // is, since the form sends them all), and a target is a reasonable number. The database holds the seed's words as well.
  const changedWord = (next: unknown, now: unknown, kind: "name" | "description") => (String(next ?? "") === String(now ?? "") ? String(next ?? "") : String(visitorOptionalText(actor, String(next ?? ""), kind)));
  visitorNumber(actor, numOrNull(p.targetMin));
  visitorNumber(actor, numOrNull(p.targetMax));
  if (p.name !== undefined) {
    const name = changedWord(p.name, m.name, "name").trim().slice(0, 120);
    if (!name) throw new Error("Give the Metric a name.");
    update.name = name;
  }
  if (p.description !== undefined) update.description = changedWord(p.description, m.description, "description").slice(0, 2000);
  if (p.calculationNote !== undefined) {
    // Written only when it changes, so the history says "how it is defined" exactly when the definition changed.
    const now = calculationNoteFrom(m.calculation_note);
    const sent = calculationNoteFrom(p.calculationNote);
    if (sent !== now) update.calculation_note = calculationNoteFrom(visitorOptionalText(actor, sent ?? "", "description"));
  }
  if (p.otherNames !== undefined) {
    // Checked against the name the Metric will have, and written only when they change.
    const now = otherNamesFrom(m.other_names);
    const sent = otherNamesSent(actor, p.otherNames, String(update.name ?? m.name), now);
    if (storedOtherNames(sent) !== storedOtherNames(now)) update.other_names = storedOtherNames(sent);
  }
  if (p.unit !== undefined) update.unit = changedWord(p.unit, m.unit, "name").slice(0, 20);
  if (p.unitPosition !== undefined) update.unit_position = pick(p.unitPosition, UNIT_POSITIONS, m.unit_position);
  if (p.format !== undefined) update.format = pick(p.format, FORMATS, m.format);
  if (p.decimals !== undefined) update.decimals = Math.min(6, Math.max(0, Math.round(Number(p.decimals) || 0)));
  // Changing it writes both columns. Recorded figures stay: the next value is made the new way, with the figure so far as one value.
  if (p.submissionRule !== undefined) {
    const choice = pick(p.submissionRule, PERIOD_CHOICES, choiceOf(m));
    if (choice !== choiceOf(m)) Object.assign(update, storedChoice(choice));
  }
  if (p.polarity !== undefined) update.polarity = pick(p.polarity, POLARITIES, m.polarity);
  if (p.aggregation !== undefined) update.aggregation = pick(p.aggregation, AGGREGATIONS, m.aggregation);
  if (p.targetMin !== undefined) update.target_min = numOrNull(p.targetMin);
  if (p.targetMax !== undefined) update.target_max = numOrNull(p.targetMax);
  if (p.attainmentMethod !== undefined) update.attainment_method = methodOrNull(p.attainmentMethod);
  // The Allowed range (spec 0107) is the Metric Owner's alone: an Editor changes the description and the targets, not what the Metric can hold.
  // Ends sent back as they are (the form sends every field) change nothing and ask nothing.
  const rangeNow = rangeOf(m);
  let rangeNext = rangeNow;
  if (p.allowedMin !== undefined || p.allowedMax !== undefined) {
    const sent = cleanAllowedRange(p.allowedMin !== undefined ? p.allowedMin : rangeNow.min, p.allowedMax !== undefined ? p.allowedMax : rangeNow.max);
    if (sent.problem !== undefined) throw new Refused(sent.problem);
    if (sent.range.min !== rangeNow.min || sent.range.max !== rangeNow.max) {
      if (m.owner_id !== actor.personId) throw new Forbidden("Only the Metric's owner sets or changes its allowed range.");
      if (takesNoValues(m)) throw new Refused("A Derived Metric or Total has no allowed range: nobody sends it values.");
      visitorNumber(actor, sent.range.min);
      visitorNumber(actor, sent.range.max);
      rangeNext = sent.range;
      update.allowed_min = sent.range.min;
      update.allowed_max = sent.range.max;
    }
  }
  if (p.acceptsFuture !== undefined && p.acceptsFuture !== m.accepts_future) {
    if (typeof p.acceptsFuture !== "boolean") throw new Refused("Accepting future periods is on or off.");
    if (takesNoValues(m)) throw new Refused("A calculated Metric takes no values, so it has no forecasts of its own.");
    update.accepts_future = p.acceptsFuture;
  }
  if (p.askNote !== undefined && p.askNote !== m.ask_note) {
    if (!isAskNote(p.askNote)) throw new Refused(`${ASK_NOTE_SETTING} takes ${ASK_NOTE.join(", ")}.`);
    if (takesNoValues(m)) throw new Refused("Nobody sends this Metric values, so it never asks for a note.");
    update.ask_note = p.askNote;
  }
  // A Rating's description keeps its Scale's meaning: the final targets are Steps, nothing numeric about it changes, and a second check-in never adds up (spec 0122).
  if (m.kind === "rating") { const why = ratingChangeRefusal(m as Record<string, unknown>, update); if (why) throw new Refused(why); }
  // An end sent as null is cleared, so it does not fall back to the old one (a Rating moves its Step from one end to the other).
  const lo = ("target_min" in update ? update.target_min : m.target_min) as number | null;
  const hi = ("target_max" in update ? update.target_max : m.target_max) as number | null;
  if (lo !== null && hi !== null && Number(lo) > Number(hi)) throw new Refused("The lower target is above the upper one.");
  // An expected value cannot lie outside what the Metric can hold: a Target Range and every Target Series value stay inside (spec 0107).
  if (rangeNext !== rangeNow || "target_min" in update || "target_max" in update) assertTargetRangeInside(rangeNext, lo === null ? null : Number(lo), hi === null ? null : Number(hi));
  if (rangeNext !== rangeNow) await assertRangeFitsTargets(ws, m, rangeNext);
  if (p.period !== undefined && p.period !== m.period) {
    const period = pick(p.period, PERIODS, m.period);
    const [{ count }, { count: series }] = await Promise.all([
      db().from("observations").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("metric_id", metricId),
      // A Target Series or Projection is kept by period too: a month's target would not start a quarter.
      db().from("series_values").select("id", { count: "exact", head: true }).eq("metric_id", metricId),
    ]);
    if (count) throw new Error("The period cannot change once the Metric has values: they would sit in the wrong periods. Duplicate it instead.");
    if (series) throw new Error("The period cannot change while the Metric has targets or projections by period: remove them first.");
    update.period = period;
  }
  if (!Object.keys(update).length) return;
  // A change of period or Aggregation that its Retention could not do is refused (a rate cannot be condensed), checked
  // against the final values, after the period above is settled.
  assertRetentionFits(m, { period: (update.period ?? m.period) as Period, aggregation: (update.aggregation ?? m.aggregation) as Aggregation });
  await assertKeepsTotals(ws, m, update);
  // A preview (spec 0138) runs every check above and writes nothing.
  if (opts.dryRun) return;
  // Name, description, Calculation Note, Other Names and Target Range are sealed for the row; a Target set to null clears both its columns.
  let write = db().from("metrics").update(await sealedPatch("metrics", ws, metricId, update)).eq("id", metricId).eq("workspace_id", ws);
  for (const [column, value] of expected) write = value === null ? write.is(column, null) : write.eq(column, value as string);
  const { data: written, error } = await write.select("id");
  if (error) throw new Error("The change could not be saved.");
  if (opts.from && !written?.length) throw new Refused(CHANGED_SINCE);
  // Narrowing the range while an Editor saves a Target: the Target save refuses a range that moved under it (set_series_values),
  // and a Target saved just before this write is found here, so the old range comes back (#2594).
  if (rangeNext !== rangeNow && hasRange(rangeNext)) {
    try { await assertRangeFitsTargets(ws, { id: metricId }, rangeNext); } catch (e) {
      await db().from("metrics").update(await sealedPatch("metrics", ws, metricId, { allowed_min: rangeNow.min, allowed_max: rangeNow.max })).eq("id", metricId).eq("workspace_id", ws);
      throw e;
    }
  }
  await recordVersion("metric", metricId, actor.personId, { message: changeMessage(m, update) });
  if (rangeNext !== rangeNow) await audit(actor, { kind: "metric.allowed_range_changed", object: { type: "metric", id: metricId, name: String(update.name ?? m.name) }, details: { from_lowest: rangeNow.min, from_highest: rangeNow.max, to_lowest: rangeNext.min, to_highest: rangeNext.max } });
}

// A Derived Metric and a Total are computed: nobody sends them values, so they have no **Ask for a note**.
const takesNoValues = (m: { formula?: unknown; total_targets?: unknown }) => Boolean(m.formula) || Boolean(m.total_targets);

/** Sets **Ask for a note** (spec 0064) on several Metrics at once: on each that the actor owns or edits and that takes
 * values. The others are left as they are and only counted, never named, so the answer says nothing about a Metric the
 * actor does not see. Each change is a Version. The ids come from a browser. */
export async function setAskNote(actor: Actor, metricIds: unknown, askNote: unknown): Promise<{ changed: number; leftOut: number }> {
  refuseInDemo(actor);
  if (actor.key) throw new Forbidden();
  if (!isAskNote(askNote)) throw new Refused(`${ASK_NOTE_SETTING} takes ${ASK_NOTE.join(", ")}.`);
  const ids = Array.isArray(metricIds) ? [...new Set(metricIds.filter((id): id is number => typeof id === "number" && Number.isSafeInteger(id) && id > 0))] : [];
  if (!ids.length) throw new Refused("Pick at least one Metric.");
  if (ids.length > ASK_NOTE_MANY) throw new Refused(`Pick at most ${ASK_NOTE_MANY} Metrics at once.`);
  let changed = 0;
  let leftOut = 0;
  for (const id of ids) {
    const m = await editableMetric(actor, id).catch((e) => { if (e instanceof Forbidden) return null; throw e; });
    if (!m || takesNoValues(m)) { leftOut++; continue; }
    changed++;
    if (m.ask_note === askNote) continue;
    const { error } = await db().from("metrics").update({ ask_note: askNote }).eq("id", id).eq("workspace_id", actor.workspaceId);
    if (error) throw new Error("The change could not be saved.");
    await recordVersion("metric", id, actor.personId, { message: "Changed when it asks for a note" });
  }
  return { changed, leftOut };
}

/** What the Version of a change says: whether how the Metric is calculated changed, so a reader of its history sees when
 * the definition changed (spec 0060). */
function changeMessage(before: Record<string, unknown>, update: Record<string, unknown>): string {
  // The edit form sends every field, so only the ones that differ count. The Calculation Note and the Other Names are in
  // the update only when they changed.
  const other = Object.entries(update).some(([k, v]) => k !== "calculation_note" && k !== "other_names" && !k.startsWith("allowed_") && String(v ?? "") !== String(before[k] ?? ""));
  if (!other && !("calculation_note" in update) && !("other_names" in update) && ("allowed_min" in update || "allowed_max" in update)) return "Changed its allowed range";
  if ("calculation_note" in update) return other ? "Changed how it is defined and its description" : "Changed how it is defined";
  return "other_names" in update && !other ? "Changed its other names" : "Changed its description";
}

/** Whether the actor may change the Metric (see editableMetric), for showing the controls; the core checks again. */
export async function canEditMetric(actor: Actor, metricId: number): Promise<boolean> {
  return editableMetric(actor, metricId).then(() => true, () => false);
}
