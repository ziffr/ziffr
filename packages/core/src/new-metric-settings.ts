// What a new Metric may be given beyond its description (GLOSSARY: Metric, Allowed range, Tag, Workflow, Stand-in, Feed
// figure, Retention, Target Series, Projection, Share, Offer, Metric Owner, Pinned Metric, Alert, Source, Calculation
// Note, Other Names): the same settings its page offers, set while it is made. Every one goes through the operation the page uses, with its rules and permissions;
// when one is refused the new Metric is deleted again, so creating is all or nothing. The exception is the hand-over to another
// owner, which cannot be taken back: once it has happened the Metric stays and the caller gets a warning. Called before the first Prompt.
import { visibleMetricIds } from "./access";
import { can, Forbidden, Refused, type Actor } from "./actor";
import { checkAlert, createAlert, type AlertDelivery } from "./alerts";
import type { AlertCondition } from "./alert-rules";
import { placeWidget } from "./dashboards";
import { DemoReadOnly } from "./demo";
import { chargeNewRows } from "./demo-creation";
import { DemoTextRefused, inDemoVisit } from "./demo-visitor-words";
import { DEMO_METRIC_WORDS } from "./demo-words";
import { db } from "./db";
import { withheldDerived } from "./derived-owner";
import { addFeedToMetric, setFeedFigure } from "./feeds";
import { yearStartOf } from "./fiscal-year";
import { setMetricHidden } from "./hidden-metrics";
import { deliverNotice, waysFor } from "./deliveries";
import { nextAskingRun } from "./asking-schedule";
import { localTime, workspaceClock } from "./workspace-clock";
import { deleteMetric, saveSeriesRows, setMetricSources, updateMetricDetails } from "./metrics";
import { handOverMetric } from "./metric-owner";
import type { NumberStyle } from "./number-style";
import { makeOffer, setOfferAllowCalculations, setOfferAnonymousStanding, setOfferBeyondMembers, withdrawOffer } from "./offers";
import { pinMetric } from "./pinned-metrics";
import { announceRetentions, setRetentionOnNew } from "./retention-setting";
import { parseSeriesText } from "./series-lines";
import { share, shareWithGroup } from "./sharing";
import { changeMetricTags } from "./tags";
import { openOne } from "./sealed-columns";
import { openWorkflowRows } from "./workflow-rows";
import { getMetrics } from "./workspace-data";
import type { ConnectorId } from "./connectors/index";
import type { Period, ShareRole, WorkflowConfig } from "./types";
import { setMetricWorkflow, setStandIn } from "./workflows";

/** The settings sent with a new Metric. Everything is optional; what is left out stays as a new Metric starts. */
export type NewMetricSettings = {
  /** One exact Target: From and Up to are both this. */
  targetValue?: number;
  allowedMin?: number;
  allowedMax?: number;
  acceptsFuture?: boolean;
  tags?: string[];
  /** What the Rating, calculated or Total form does not ask itself; each is stored as the Metric's page stores it. */
  calculationNote?: string;
  otherNames?: string[];
  format?: string;
  unitPosition?: string;
  decimals?: number;
  polarity?: string;
  aggregation?: string;
  attainmentMethod?: string;
  submissionRule?: string;
  askNote?: string;
  sources?: string[];
  /** Hide from lists. */
  hidden?: boolean;
  workflowId?: number;
  /** Submitter id to the Stand-in's id. */
  standIns?: Record<string, string>;
  /** Feed id to the figure it brings. */
  feedFigures?: Record<string, string>;
  retention?: { keep_months: number; then: "delete" | "condense"; into?: string };
  /** The Metric's name (or the delete word) typed to confirm a Retention that deletes. */
  retentionTyped?: string;
  /** Pasted lines, one period and number each. */
  targets?: string;
  projections?: string;
  people?: { id: string; role: ShareRole }[];
  groups?: { id: number; role: ShareRole }[];
  offers?: { workspaceId: string; beyond?: boolean; calculations?: boolean; anonymous?: boolean }[];
  ownerId?: string;
  pin?: boolean;
  dashboardId?: number;
  alert?: { condition: AlertCondition; delivery?: AlertDelivery; includeUnapproved?: boolean };
};

const MAX_ENTRIES = 200;
const TEXTS = ["calculationNote", "format", "unitPosition", "polarity", "aggregation", "attainmentMethod", "submissionRule", "askNote"] as const;
const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Only the Alert fields this form has: nothing else a browser sends (a metricId, Webhooks) reaches the Alert. */
const alertFields = ({ condition, delivery, includeUnapproved }: NonNullable<NewMetricSettings["alert"]>) => ({
  condition,
  ...(delivery !== undefined ? { delivery } : {}),
  ...(includeUnapproved !== undefined ? { includeUnapproved } : {}),
});

/** Reads the settings a browser sent as JSON text: the shape and sizes only; each value is checked again by the
 * operation that stores it. Nothing sent, or an empty object, is undefined. */
export function parseNewMetricSettings(text: unknown): NewMetricSettings | undefined {
  if (typeof text !== "string" || !text.trim()) return undefined;
  const bad = () => new Refused("The extra settings could not be read. Nothing was created.");
  if (text.length > 200_000) throw bad();
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw bad(); }
  if (!record(raw)) throw bad();
  const out: NewMetricSettings = {};
  const num = (k: "targetValue" | "allowedMin" | "allowedMax" | "workflowId" | "dashboardId" | "decimals") => {
    if (raw[k] === undefined) return;
    if (typeof raw[k] !== "number" || !Number.isFinite(raw[k])) throw bad();
    out[k] = raw[k];
  };
  const str = (k: (typeof TEXTS)[number] | "retentionTyped" | "targets" | "projections" | "ownerId") => {
    if (raw[k] === undefined) return;
    if (typeof raw[k] !== "string") throw bad();
    if (raw[k].trim()) out[k] = raw[k];
  };
  num("targetValue"); num("allowedMin"); num("allowedMax"); num("workflowId"); num("dashboardId"); num("decimals");
  str("retentionTyped"); str("targets"); str("projections"); str("ownerId");
  for (const k of TEXTS) str(k);
  if (raw.acceptsFuture !== undefined) { if (typeof raw.acceptsFuture !== "boolean") throw bad(); out.acceptsFuture = raw.acceptsFuture; }
  if (raw.pin === true) out.pin = true;
  if (raw.hidden === true) out.hidden = true;
  const list = (v: unknown) => { if (!Array.isArray(v) || v.length > MAX_ENTRIES) throw bad(); return v as unknown[]; };
  if (raw.tags !== undefined) out.tags = list(raw.tags).map(String);
  if (raw.otherNames !== undefined) out.otherNames = list(raw.otherNames).map(String);
  if (raw.sources !== undefined) out.sources = list(raw.sources).map(String);
  for (const k of ["standIns", "feedFigures"] as const) {
    const v = raw[k];
    if (v === undefined) continue;
    if (!record(v) || Object.keys(v).length > MAX_ENTRIES || !Object.values(v).every((x) => typeof x === "string")) throw bad();
    out[k] = v as Record<string, string>;
  }
  const role = (v: unknown): ShareRole => { if (v !== "viewer" && v !== "editor") throw bad(); return v; };
  if (raw.people !== undefined) out.people = list(raw.people).map((p) => { if (!record(p) || typeof p.id !== "string") throw bad(); return { id: p.id, role: role(p.role) }; });
  if (raw.groups !== undefined) out.groups = list(raw.groups).map((g) => { if (!record(g) || !Number.isSafeInteger(g.id)) throw bad(); return { id: g.id as number, role: role(g.role) }; });
  if (raw.offers !== undefined) out.offers = list(raw.offers).map((o) => { if (!record(o) || typeof o.workspaceId !== "string") throw bad(); return { workspaceId: o.workspaceId, beyond: o.beyond === true, calculations: o.calculations === true, anonymous: o.anonymous === true }; });
  if (raw.retention !== undefined) { if (!record(raw.retention)) throw bad(); out.retention = raw.retention as NewMetricSettings["retention"]; }
  if (raw.alert !== undefined) {
    if (!record(raw.alert) || !record(raw.alert.condition)) throw bad();
    out.alert = alertFields(raw.alert as NonNullable<NewMetricSettings["alert"]>);
  }
  return Object.keys(out).length ? out : undefined;
}

/** In a demo visit, what the Metric's page does not open is not opened by creating either (demo-changes.ts). */
function refuseClosedInDemo(actor: Actor, s: NewMetricSettings) {
  if (!inDemoVisit(actor)) return;
  if (s.workflowId !== undefined) throw new DemoTextRefused(DEMO_METRIC_WORDS.workflow);
  if (Object.values(s.feedFigures ?? {}).some((f) => f.trim()) || s.retention || s.offers?.length || s.pin || s.alert || (s.ownerId && s.ownerId !== actor.personId)) throw new DemoReadOnly();
}

/** Asks what the hand-over and the Alert would refuse, before anything is shared with or shown to anyone. */
async function preflight(actor: Actor, metricId: number, s: NewMetricSettings) {
  if (s.alert) await checkAlert(actor, { ...alertFields(s.alert), metricId });
  const groups = [...new Set((s.groups ?? []).map((g) => g.id))];
  if (groups.length) {
    const { data } = await db().from("groups").select("id").eq("workspace_id", actor.workspaceId).in("id", groups);
    if (data?.length !== groups.length) throw new Refused("One of the Groups is not in this Workspace. Nothing was created.");
  }
  const to = s.ownerId;
  if (!to || to === actor.personId) return;
  const no = () => new Refused("It can only be handed to another Member who sees it, and for a calculated one owns or edits what it is calculated from. Nothing was created.");
  if (actor.key || actor.role === "guest") throw new Forbidden();
  const member = (await db().from("memberships").select("role").eq("workspace_id", actor.workspaceId).eq("user_id", to).maybeSingle()).data;
  if (!member || member.role === "guest") throw no();
  const all = await getMetrics(actor.workspaceId);
  if (actor.role !== "owner" && actor.role !== "admin" && !s.people?.some((p) => p.id === to)) {
    const inGroup = groups.length > 0 && ((await db().from("group_members").select("user_id").eq("workspace_id", actor.workspaceId).in("group_id", groups).eq("user_id", to)).data ?? []).length > 0;
    if (!inGroup && !(await visibleMetricIds(actor.workspaceId, to, all)).has(metricId)) throw no();
  }
  const moved = all.map((x) => (x.id === metricId ? { ...x, owner_id: to } : x));
  if (all.find((x) => x.id === metricId)?.formula && (await withheldDerived(actor.workspaceId, moved)).has(metricId)) throw no();
}

/** Takes away everything that shares or shows a Metric being given up, whatever its own deletion may refuse. */
async function unshare(actor: Actor, metricId: number) {
  const ws = actor.workspaceId;
  // Offers end the normal way, so both Audit Logs say so.
  const live = await db().from("offers").select("id").eq("source_workspace_id", ws).eq("metric_id", metricId).is("withdrawn_at", null);
  if (live.error) console.error("A new Metric with refused settings kept something shared:", live.error.message);
  for (const o of live.data ?? []) await withdrawOffer(actor, o.id).catch((e) => console.error("A new Metric with refused settings kept an Offer:", e instanceof Error ? e.message : e));
  const done = await Promise.all([
    db().from("widgets").delete().eq("workspace_id", ws).contains("metric_ids", [metricId]),
    db().from("alerts").delete().eq("workspace_id", ws).eq("metric_id", metricId),
    db().from("shares").delete().eq("workspace_id", ws).eq("object_type", "metric").eq("object_id", metricId),
  ]);
  for (const { error } of done) if (error) console.error("A new Metric with refused settings kept something shared:", error.message);
}

/** What is only done once the settings are in: the notices of the hand-over and of the Retention, and whether the
 * hand-over, which cannot be taken back, was begun. */
type After = { notices: Parameters<typeof deliverNotice>[1][]; retention: string | null; handing: boolean };

/** Applies the settings to a Metric just made by `actor`, who owns it. Order matters: who sees it comes before the
 * Workflow and the hand-over, which need it; the widget is placed late, and the hand-over comes last, since only the
 * owner sets the rest. */
async function apply(actor: Actor, m: { id: number; period: Period }, s: NewMetricSettings, numberStyle: NumberStyle, after: After) {
  const details = {
    ...(s.targetValue !== undefined ? { targetMin: s.targetValue, targetMax: s.targetValue } : {}),
    ...(s.allowedMin !== undefined ? { allowedMin: s.allowedMin } : {}),
    ...(s.allowedMax !== undefined ? { allowedMax: s.allowedMax } : {}),
    ...(s.acceptsFuture !== undefined ? { acceptsFuture: s.acceptsFuture } : {}),
  };
  const words = {
    calculationNote: s.calculationNote, otherNames: s.otherNames, format: s.format, unitPosition: s.unitPosition, decimals: s.decimals,
    polarity: s.polarity, aggregation: s.aggregation, attainmentMethod: s.attainmentMethod, submissionRule: s.submissionRule, askNote: s.askNote,
  };
  const all = { ...details, ...Object.fromEntries(Object.entries(words).filter(([, v]) => v !== undefined)) };
  if (Object.keys(all).length) await updateMetricDetails(actor, m.id, all);
  if (s.sources) await setMetricSources(actor, m.id, s.sources);
  if (s.tags?.length) await changeMetricTags(actor, m.id, "set", s.tags);
  // Before a dashboard is chosen: a hidden Metric is in no list, and the dashboard says so itself.
  if (s.hidden) await setMetricHidden(actor, m.id, true);
  await preflight(actor, m.id, s);
  // A demo visit pays one `shares` unit per Share, as sharing from the Metric's page does (demo-changes.ts).
  for (const p of s.people ?? []) {
    await chargeNewRows(actor, "shares", 1);
    await share(actor, "metric", m.id, p.id, p.role);
  }
  for (const g of s.groups ?? []) {
    await chargeNewRows(actor, "shares", 1);
    await shareWithGroup(actor, "metric", m.id, g.id, g.role);
  }
  if (s.workflowId !== undefined) await setMetricWorkflow(actor, m.id, s.workflowId);
  const standIns = Object.entries(s.standIns ?? {}).filter(([, to]) => to);
  if (standIns.length) {
    const { data } = await db().from("tokens").select("submitter_id").eq("metric_id", m.id);
    const asked = new Set((data ?? []).map((t) => t.submitter_id));
    for (const [submitter, standIn] of standIns) {
      if (!asked.has(submitter)) throw new Refused("A Stand-in is set for someone who is asked for the value. Nothing was created.");
      await setStandIn(actor, m.id, submitter, standIn);
    }
  }
  for (const [feed, figure] of Object.entries(s.feedFigures ?? {})) {
    if (!figure.trim()) continue;
    await addFeedToMetric(actor, m.id, feed);
    await setFeedFigure(actor, m.id, feed, figure);
  }
  for (const [kind, text] of [["target", s.targets], ["projection", s.projections]] as const) {
    if (!text) continue;
    const read = parseSeriesText(text, m.period, await yearStartOf(actor.workspaceId), numberStyle);
    if (read.skipped.length) throw new Refused(`This ${kind === "target" ? "Target" : "planned value"} line could not be read: "${read.skipped[0].slice(0, 60)}". Nothing was created.`);
    await saveSeriesRows(actor, m.id, kind, read.rows, "");
  }
  if (s.retention) after.retention = await setRetentionOnNew(actor, m.id, s.retention, s.retentionTyped);
  if (s.pin) await pinMetric(actor, m.id);
  if (s.alert) await createAlert(actor, { ...alertFields(s.alert), metricId: m.id });
  if (s.dashboardId !== undefined) await placeWidget(actor, s.dashboardId, { type: "metric", id: m.id });
  // Last of what can be taken back: an Offer leaves the Workspace.
  for (const o of s.offers ?? []) {
    const { offerId } = await makeOffer(actor, { metricId: m.id, targetWorkspaceId: o.workspaceId });
    if (o.beyond) await setOfferBeyondMembers(actor, offerId, true);
    if (o.calculations) await setOfferAllowCalculations(actor, offerId, true);
    if (o.anonymous) await setOfferAnonymousStanding(actor, offerId, true);
  }
  if (s.ownerId && s.ownerId !== actor.personId) {
    after.handing = true;
    await handOverMetric(actor, m.id, s.ownerId, { tell: (n) => after.notices.push(n) });
  }
}

/** The Workspace's Workflows by id and name, for the choice on the new-Metric form; nothing for a Guest. */
export async function newMetricWorkflows(actor: Actor): Promise<{ id: number; name: string; asks: string | null }[]> {
  if (!can(actor, "create") || inDemoVisit(actor)) return [];
  const { data } = await db().from("workflows").select("*").eq("workspace_id", actor.workspaceId).order("id");
  const { timeZone, runHour } = await workspaceClock(actor);
  const local = localTime(new Date(), timeZone);
  // `asks` is the next day the Workflow asks; one without an Asking Schedule of its own asks with the daily run.
  return (await openWorkflowRows(actor.workspaceId, data)).map((w) => ({ id: Number(w.id), name: String(w.name), asks: nextAskingRun((w.config as WorkflowConfig).asking ?? { hour: null, days: { kind: "every_day" } }, runHour, local) }));
}

/** The ways a request for a value would reach the acting person, for the words beside "Ask me now"; empty when nothing was chosen. */
export async function newMetricAskWays(actor: Actor): Promise<ConnectorId[]> {
  if (!can(actor, "create")) return [];
  return waysFor(actor.workspaceId, actor.personId, "prompt");
}

/** Said when the Metric was handed over and something after that failed. */
export const NEW_METRIC_PARTLY = "The Metric was handed over, but a last step could not be finished: open it and check its settings.";

/** Applies the settings to a Metric `actor` made a moment ago, or deletes it and rethrows: it is never left half set.
 * Once handed over it stays, and the warning is returned instead. */
export async function applyNewMetricSettings(actor: Actor, metricId: number, settings: NewMetricSettings, numberStyle: NumberStyle): Promise<string | undefined> {
  const ws = actor.workspaceId;
  const m = await openOne("metrics", ws, (await db().from("metrics").select("id, name, period, owner_id, target_min, target_max").eq("id", metricId).eq("workspace_id", ws).maybeSingle()).data);
  if (!m || m.owner_id !== actor.personId) throw new Forbidden();
  const after: After = { notices: [], retention: null, handing: false };
  let warning: string | undefined;
  try {
    if (settings.targetValue !== undefined && (m.target_min !== null || m.target_max !== null)) throw new Refused("Fill in either Target value or Target from and to, not both. Nothing was created.");
    refuseClosedInDemo(actor, settings);
    await apply(actor, { id: metricId, period: m.period as Period }, settings, numberStyle, after);
  } catch (e) {
    // The hand-over is the point of no return: the Metric is someone else's now, so nothing is taken away from it.
    const now = after.handing ? (await db().from("metrics").select("owner_id").eq("id", metricId).eq("workspace_id", ws).maybeSingle()).data : null;
    if (!after.handing || now?.owner_id === actor.personId) await giveUp(actor, metricId, String(m.name), e);
    console.error("A new Metric was handed over, then a step failed:", e instanceof Error ? e.message : e);
    warning = NEW_METRIC_PARTLY;
  }
  // Best effort from here: the settings are stored, and a message that cannot go undoes none of them.
  for (const notice of after.notices) await deliverNotice(ws, notice).catch((e) => console.error("A new Metric's notice could not be written:", e instanceof Error ? e.message : e));
  if (after.retention) await announceRetentions(actor, [{ metricId, pendingId: after.retention }]).catch((e) => console.error("A new Metric's Retention could not be told:", e instanceof Error ? e.message : e));
  return warning;
}

/** Deletes a new Metric whose settings were refused and rethrows why. */
async function giveUp(actor: Actor, metricId: number, name: string, e: unknown): Promise<never> {
  await unshare(actor, metricId);
  try {
    await deleteMetric(actor, metricId, name);
  } catch (d) {
    console.error("A new Metric with refused settings could not be deleted:", d instanceof Error ? d.message : d);
    // It stays, so it must at least ask nobody: no Workflow and no Submitter Tokens.
    const ws = actor.workspaceId;
    const stopped = await Promise.all([
      db().from("metrics").update({ workflow_id: null }).eq("id", metricId).eq("workspace_id", ws),
      db().from("tokens").delete().eq("metric_id", metricId).eq("workspace_id", ws),
    ]);
    for (const { error } of stopped) if (error) console.error("A new Metric that could not be deleted may still ask:", error.message);
    throw new Refused(`${e instanceof Refused ? e.message.replace(" Nothing was created.", "") : "A setting was refused."} The Metric "${name}" was created all the same and could not be removed: open it and check its settings.`);
  }
  throw e;
}
