// What a new Metric may be given beyond its description (GLOSSARY: Metric, Allowed range, Tag, Workflow, Stand-in, Feed
// figure, Retention, Target Series, Projection, Share, Offer, Metric Owner, Pinned Metric, Alert): the same settings its
// page offers, set while it is made. Every one goes through the operation the page uses, with its rules and permissions;
// when one is refused the new Metric is deleted again, so creating is all or nothing. Called before the first Prompt.
import { can, Forbidden, Refused, type Actor } from "./actor";
import { createAlert, type AlertDelivery } from "./alerts";
import type { AlertCondition } from "./alert-rules";
import { placeWidget } from "./dashboards";
import { db } from "./db";
import { addFeedToMetric, setFeedFigure } from "./feeds";
import { yearStartOf } from "./fiscal-year";
import { deleteMetric, saveSeriesRows, updateMetricDetails } from "./metrics";
import { handOverMetric } from "./metric-owner";
import type { NumberStyle } from "./number-style";
import { makeOffer, setOfferAllowCalculations, setOfferAnonymousStanding, setOfferBeyondMembers } from "./offers";
import { pinMetric } from "./pinned-metrics";
import { setRetentionOnNew } from "./retention-setting";
import { parseSeriesText } from "./series-lines";
import { share, shareWithGroup } from "./sharing";
import { changeMetricTags } from "./tags";
import { openOne } from "./sealed-columns";
import { openWorkflowRows } from "./workflow-rows";
import type { Period, ShareRole } from "./types";
import { setMetricWorkflow, setStandIn } from "./workflows";

/** The settings sent with a new Metric. Everything is optional; what is left out stays as a new Metric starts. */
export type NewMetricSettings = {
  /** One exact Target: From and Up to are both this. */
  targetValue?: number;
  allowedMin?: number;
  allowedMax?: number;
  acceptsFuture?: boolean;
  tags?: string[];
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
const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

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
  const num = (k: "targetValue" | "allowedMin" | "allowedMax" | "workflowId" | "dashboardId") => {
    if (raw[k] === undefined) return;
    if (typeof raw[k] !== "number" || !Number.isFinite(raw[k])) throw bad();
    out[k] = raw[k];
  };
  const str = (k: "retentionTyped" | "targets" | "projections" | "ownerId") => {
    if (raw[k] === undefined) return;
    if (typeof raw[k] !== "string") throw bad();
    if (raw[k].trim()) out[k] = raw[k];
  };
  num("targetValue"); num("allowedMin"); num("allowedMax"); num("workflowId"); num("dashboardId");
  str("retentionTyped"); str("targets"); str("projections"); str("ownerId");
  if (raw.acceptsFuture !== undefined) { if (typeof raw.acceptsFuture !== "boolean") throw bad(); out.acceptsFuture = raw.acceptsFuture; }
  if (raw.pin === true) out.pin = true;
  const list = (v: unknown) => { if (!Array.isArray(v) || v.length > MAX_ENTRIES) throw bad(); return v as unknown[]; };
  if (raw.tags !== undefined) out.tags = list(raw.tags).map(String);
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
    out.alert = raw.alert as NewMetricSettings["alert"];
  }
  return Object.keys(out).length ? out : undefined;
}

/** Applies the settings to a Metric just made by `actor`, who owns it. Order matters: who sees it comes before the
 * Workflow and the hand-over, which need it, and the hand-over comes last, since only the owner sets the rest. */
async function apply(actor: Actor, m: { id: number; period: Period }, s: NewMetricSettings, numberStyle: NumberStyle) {
  const details = {
    ...(s.targetValue !== undefined ? { targetMin: s.targetValue, targetMax: s.targetValue } : {}),
    ...(s.allowedMin !== undefined ? { allowedMin: s.allowedMin } : {}),
    ...(s.allowedMax !== undefined ? { allowedMax: s.allowedMax } : {}),
    ...(s.acceptsFuture !== undefined ? { acceptsFuture: s.acceptsFuture } : {}),
  };
  if (Object.keys(details).length) await updateMetricDetails(actor, m.id, details);
  if (s.tags?.length) await changeMetricTags(actor, m.id, "set", s.tags);
  for (const p of s.people ?? []) await share(actor, "metric", m.id, p.id, p.role);
  for (const g of s.groups ?? []) await shareWithGroup(actor, "metric", m.id, g.id, g.role);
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
  if (s.retention) await setRetentionOnNew(actor, m.id, s.retention, s.retentionTyped);
  for (const o of s.offers ?? []) {
    const { offerId } = await makeOffer(actor, { metricId: m.id, targetWorkspaceId: o.workspaceId });
    if (o.beyond) await setOfferBeyondMembers(actor, offerId, true);
    if (o.calculations) await setOfferAllowCalculations(actor, offerId, true);
    if (o.anonymous) await setOfferAnonymousStanding(actor, offerId, true);
  }
  if (s.pin) await pinMetric(actor, m.id);
  if (s.dashboardId !== undefined) await placeWidget(actor, s.dashboardId, { type: "metric", id: m.id });
  if (s.alert) await createAlert(actor, { metricId: m.id, ...s.alert });
  if (s.ownerId && s.ownerId !== actor.personId) await handOverMetric(actor, m.id, s.ownerId);
}

/** The Workspace's Workflows by id and name, for the choice on the new-Metric form; nothing for a Guest. */
export async function newMetricWorkflows(actor: Actor): Promise<{ id: number; name: string }[]> {
  if (!can(actor, "create")) return [];
  const { data } = await db().from("workflows").select("*").eq("workspace_id", actor.workspaceId).order("id");
  return (await openWorkflowRows(actor.workspaceId, data)).map((w) => ({ id: Number(w.id), name: String(w.name) }));
}

/** Applies the settings to a Metric `actor` made a moment ago, or deletes it and rethrows: it is never left half set. */
export async function applyNewMetricSettings(actor: Actor, metricId: number, settings: NewMetricSettings, numberStyle: NumberStyle): Promise<void> {
  const m = await openOne("metrics", actor.workspaceId, (await db().from("metrics").select("id, name, period, owner_id, target_min, target_max").eq("id", metricId).eq("workspace_id", actor.workspaceId).maybeSingle()).data);
  if (!m || m.owner_id !== actor.personId) throw new Forbidden();
  try {
    if (settings.targetValue !== undefined && (m.target_min !== null || m.target_max !== null)) throw new Refused("Fill in either Target value or Target from and to, not both. Nothing was created.");
    await apply(actor, { id: metricId, period: m.period as Period }, settings, numberStyle);
  } catch (e) {
    await deleteMetric(actor, metricId, String(m.name)).catch((d) => console.error("A new Metric with refused settings could not be deleted:", d instanceof Error ? d.message : d));
    throw e;
  }
}
