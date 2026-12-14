// The Ziffr Cloud API and the handover for Owners (spec 0029, ticket #267; ADR 0013; GLOSSARY: Ziffr Cloud, Workspace
// Limit, plan). Hosted Ziffr's billing service sets each Workspace's limit through /api/cloud/v1 and nothing else: it
// reads a Workspace's count of Metrics, limit and trial dates, never a name, Metric, value or person, and it cannot
// make, delete or stop anything but new Metrics. Every call is signed with a key derived from ZIFFR_CLOUD_KEY, which
// lives only in the server's environment. Without it the API answers 404 and the handover buttons do not show.
// Owners reach Ziffr Cloud with a short-lived token signed by a second key derived from the same secret, so a handover
// token can never sign an API call.
import { createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { Forbidden, type Actor } from "./actor";
import { recordAudit } from "./audit-log";
import { billingOwnerOf } from "./billing-owner";
import { managingWorkspaceName, planManagedElsewhere } from "./paid-plan";
import { billingAtOrganisationOn } from "./billing-at-organisation";
import { db } from "./db";
import { recordServiceEvent } from "./installation-admins";
import { DEMO_WORKSPACE_ID } from "./team";
import { keepTrial } from "./trials";
import { organisationOfWorkspaceId } from "./organisations";
import { assertWorkspaceRoom } from "./workspace-allowance";
import { closeCancelledWorkspace, reopenCancelledWorkspace } from "./trial-end";
import { forgetStoredSettings, settingSources, settingsInEffectStrict } from "./settings-in-effect";
import { TRIAL_LIMITS, trialLimitNumberProblem, trialLimitOf, trialLimitProblem, trialLimitsFrom, type TrialLimitKey } from "./trial-limits";
import { trialLimitEnvironment } from "./trial-limits-in-effect";
import { LABEL_MAX, LIMIT_MAX, limitLabel, limitOf, metricCount, roomOf, syncDefaultLimit } from "./workspace-limits";
import { assertMayLeave, isPracticeOrShowcase } from "./practice";

/** The header a call carries: `t=<unix time>, v1=<hex HMAC-SHA256>`. */
export const CLOUD_SIGNATURE_HEADER = "ziffr-cloud-signature";
/** How old a signed call may be, in seconds, either way. */
export const CLOUD_MAX_AGE_SECONDS = 300;
/** Calls the API takes in any minute; Ziffr Cloud needs far fewer. */
export const CLOUD_CALLS_PER_MINUTE = 60;
/** Largest body a call may send. */
export const CLOUD_BODY_MAX = 4096;
/** How long a handover token works, in seconds. */
export const HANDOVER_SECONDS = 300;

type Env = Record<string, string | undefined>;

/** The secret, when it is set and long enough (32 bytes); else null and the API is off. */
function cloudSecret(env: Env): Buffer | null {
  const raw = env.ZIFFR_CLOUD_KEY;
  if (!raw) return null;
  const secret = Buffer.from(raw, "utf8");
  return secret.length >= 32 ? secret : null;
}

/** One of the two keys derived from the secret, each with a label of its own (shared with the v2 handover, `cloud-handover.ts`). */
export function derived(env: Env, label: "ziffr/cloud-api/v1" | "ziffr/cloud-handover/v1"): Buffer | null {
  const secret = cloudSecret(env);
  return secret ? Buffer.from(hkdfSync("sha256", secret, Buffer.alloc(0), label, 32)) : null;
}

/** Whether this Installation talks to Ziffr Cloud: the key is set (the API answers) and, for the handover, where to. */
export function cloudEnabled(env: Env = process.env): boolean {
  return cloudSecret(env) !== null;
}

/** Where Owners are handed over to, when the key and an https address (http only for this computer) are set. */
export function cloudUrl(env: Env = process.env): string | null {
  if (!cloudEnabled(env) || !env.ZIFFR_CLOUD_URL) return null;
  try {
    const url = new URL(env.ZIFFR_CLOUD_URL);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    return url.protocol === "https:" || (url.protocol === "http:" && local) ? url.toString().replace(/\/+$/, "") : null;
  } catch {
    return null;
  }
}

/** The text a call's signature covers: time, method, path with its query, and the SHA-256 of the body. */
const signed = (t: string, method: string, path: string, body: string) =>
  `${t}\n${method.toUpperCase()}\n${path}\n${createHash("sha256").update(body, "utf8").digest("hex")}`;

/** The header value for a call, as Ziffr Cloud computes it (and the tests do). */
export function signCloudCall(input: { method: string; path: string; body?: string; at?: number }, env: Env = process.env): string {
  const key = derived(env, "ziffr/cloud-api/v1");
  if (!key) throw new Error("ZIFFR_CLOUD_KEY is not set.");
  const t = String(Math.floor((input.at ?? Date.now()) / 1000));
  return `t=${t}, v1=${createHmac("sha256", key).update(signed(t, input.method, input.path, input.body ?? "")).digest("hex")}`;
}

/** Ziffr Cloud, proven by a signed call. Only the functions below take it; it is nobody and has no Workspace. */
export type CloudCaller = { cloud: true };

/** What checking a call gives: the caller, or the status to answer with. */
export type CloudCheck = { ok: true; caller: CloudCaller } | { ok: false; status: 401 | 404 | 429 };

/** Checks a call: the key is set (else 404, as if nothing were here), the signature is well formed, at most five
 * minutes old or ahead, matches in constant time, and was not seen before (a replay); at most 60 calls a minute. */
export async function checkCloudCall(input: { header: string | null; method: string; path: string; body: string; now?: number }, env: Env = process.env): Promise<CloudCheck> {
  const key = derived(env, "ziffr/cloud-api/v1");
  if (!key) return { ok: false, status: 404 };
  const m = /^t=(\d{9,11}),\s*v1=([0-9a-f]{64})$/.exec((input.header ?? "").trim());
  if (!m) return { ok: false, status: 401 };
  const [, t, given] = m;
  if (Math.abs((input.now ?? Date.now()) / 1000 - Number(t)) > CLOUD_MAX_AGE_SECONDS) return { ok: false, status: 401 };
  const wanted = createHmac("sha256", key).update(signed(t, input.method, input.path, input.body)).digest();
  const sent = Buffer.from(given, "hex");
  if (sent.length !== wanted.length || !timingSafeEqual(sent, wanted)) return { ok: false, status: 401 };
  const { data, error } = await db().rpc("claim_cloud_call", { p_signature: given, p_limit: CLOUD_CALLS_PER_MINUTE });
  if (error) throw new Error("The call could not be claimed.");
  if (data === "replay") return { ok: false, status: 401 };
  if (data === "limit") return { ok: false, status: 429 };
  return { ok: true, caller: { cloud: true } };
}

/** A Workspace as Ziffr Cloud sees it: whether it exists, how many Metrics it holds (Archived Metrics not counted),
 * its limit, the name to show and the room over it, since when it is over, its trial's end and who set its limit.
 * Nothing else: no name, Metric, value or person (a test lists these keys). */
export type CloudWorkspace = {
  id: string; exists: boolean; metrics: number | null; limit: number | null; label: string | null; room: number | null;
  over_limit_since: string | null; trial_ends_at: string | null; set_by: "installation_admin" | "cloud" | null; next: { label: string; on: string } | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Thrown for a Workspace that does not exist (or is the demo): the API answers 404. */
export class CloudNotFound extends Error {}

/** Thrown for a call the Workspace's state refuses (cancelling a trial or a Workspace without a plan Ziffr Cloud sold,
 * reopening one that was not cancelled): the API answers 409. */
export class CloudConflict extends Error {}

/** A Workspace's numbers for Ziffr Cloud. A missing one, the demo or an id that is not one says only `exists: false`. */
export async function cloudWorkspace(_caller: CloudCaller, workspaceId: string): Promise<CloudWorkspace> {
  const id = String(workspaceId ?? "").toLowerCase();
  const none: CloudWorkspace = { id, exists: false, metrics: null, limit: null, label: null, room: null, over_limit_since: null, trial_ends_at: null, set_by: null, next: null };
  if (!UUID.test(id) || id === DEMO_WORKSPACE_ID) return none;
  const [{ data: w }, { data: own }] = await Promise.all([
    db().from("workspaces").select("id, over_limit_since, trial_ends_at").eq("id", id).maybeSingle(),
    db().from("workspace_limits").select("set_by, next_label, next_on").eq("workspace_id", id).maybeSingle(),
  ]);
  // Ziffr Cloud is told of no Practice Workspace (spec 0063).
  if (!w || (await isPracticeOrShowcase(id))) return none;
  const [metrics, limit] = await Promise.all([metricCount(id), limitOf(id)]);
  return {
    id, exists: true, metrics, limit: limit?.metrics ?? null, label: limit?.label ?? null, room: limit ? roomOf(limit.metrics) : null,
    over_limit_since: (w.over_limit_since as string | null) ?? null, trial_ends_at: (w.trial_ends_at as string | null) ?? null,
    set_by: own?.set_by === "cloud" || own?.set_by === "installation_admin" ? own.set_by : null,
    next: own?.next_label && own.next_on ? { label: own.next_label as string, on: own.next_on as string } : null,
  };
}

/** The Workspaces whose limit Ziffr Cloud set, by id, one page after `after`, for reconciling with its payments. */
export async function cloudLimits(caller: CloudCaller, page: { after?: string | null; limit: number }): Promise<{ items: CloudWorkspace[]; next: string | null }> {
  const size = Math.min(Math.max(Math.trunc(page.limit) || 1, 1), 100);
  let q = db().from("workspace_limits").select("workspace_id").eq("set_by", "cloud").order("workspace_id").limit(size + 1);
  if (page.after && UUID.test(page.after)) q = q.gt("workspace_id", page.after);
  const { data, error } = await q;
  if (error) throw new Error("The limits could not be read.");
  const ids = (data ?? []).map((r) => r.workspace_id as string);
  const items = await Promise.all(ids.slice(0, size).map((id) => cloudWorkspace(caller, id)));
  return { items, next: ids.length > size ? ids[size - 1] : null };
}

/** What Ziffr Cloud sets: `metrics` (1 to 1,000,000, or null to fall back to the Installation's default, which also
 * drops its label and coming change), the name to show, an optional coming change, and `endTrial` to turn a Trial
 * Workspace into an ordinary one at once (an Owner booked a plan during the trial). Checked by the route's
 * schema; checked again here. */
export type CloudLimitInput = { metrics: number | null; label?: string | null; next?: { label: string; on: string } | null; endTrial?: boolean };

/** Sets a Workspace's limit as Ziffr Cloud, or gives it back to the default. The last write wins, whether it was Ziffr
 * Cloud's or an Installation Admin's. The Workspace's Audit Log and the Installation's audit record it. Answers the
 * Workspace as it is now. */
export async function setCloudLimit(caller: CloudCaller, workspaceId: string, input: CloudLimitInput): Promise<CloudWorkspace> {
  const before = await cloudWorkspace(caller, workspaceId);
  if (!before.exists) throw new CloudNotFound();
  const metrics = input.metrics;
  if (metrics !== null && (!Number.isInteger(metrics) || metrics < 1 || metrics > LIMIT_MAX)) throw new Error("metrics is a whole number from 1 to 1,000,000, or null.");
  const label = limitLabel(input.label ?? null);
  const next = input.next ? { label: limitLabel(input.next.label), on: input.next.on } : null;
  if (next && (!next.label || !isDay(next.on))) throw new Error(`next is a label of 1 to ${LABEL_MAX} characters and a day.`);
  // Ending the trial makes a counted Workspace, which a full Organisation refuses: check the room before anything is written,
  // so a refusal leaves no limit and no audit row behind (keepTrial checks again, as the guard).
  const endsTrial = input.endTrial === true && !!before.trial_ends_at;
  if (endsTrial) await assertWorkspaceRoom((await organisationOfWorkspaceId(before.id)).id);
  await syncDefaultLimit();
  const { error } = metrics === null
    ? await db().from("workspace_limits").delete().eq("workspace_id", before.id)
    : await db().from("workspace_limits").upsert({
      workspace_id: before.id, metrics, label, next_label: next?.label ?? null, next_on: next?.on ?? null,
      set_by: "cloud", set_by_person: null, set_at: new Date().toISOString(),
    });
  if (error) throw new Error("The limit could not be saved.");
  await recordAudit(before.id, null, {
    kind: "workspace.limit_changed", object: { type: "workspace", id: before.id },
    details: { from_limit: before.limit, from_label: before.label, to_limit: metrics, to_label: metrics === null ? null : label, by: "cloud", default: metrics === null },
  }, "Ziffr Cloud");
  await recordServiceEvent("Ziffr Cloud", metrics === null ? "workspace_limit.removed" : "workspace_limit.set", before.id);
  // Booking a plan during the trial ends it at once (spec 0029): the Workspace becomes ordinary with this limit.
  if (endsTrial) await keepTrial(before.id, { subscribed: true });
  return cloudWorkspace(caller, before.id);
}

/** Ziffr Cloud tells that a Workspace's plan was cancelled, or its payment failed for good (spec 0040): the Workspace
 * closes as an ended trial does, read-only for the grace days with the Workspace Export offered, then it is deleted.
 * Only a Workspace whose limit Ziffr Cloud set can be closed so: a trial, the demo and any other is refused
 * (CloudConflict, 409). A second call changes nothing. The Workspace's Audit Log and the Installation's audit record it.
 * Answers the Workspace as it is now; its `trial_ends_at` is then the day it closed. */
export async function cancelCloudWorkspace(caller: CloudCaller, workspaceId: string): Promise<CloudWorkspace> {
  const before = await cloudWorkspace(caller, workspaceId);
  if (!before.exists) throw new CloudNotFound();
  const result = await closeCancelledWorkspace(before.id);
  if (result === "refused") throw new CloudConflict();
  if (result === "closed") {
    await recordAudit(before.id, null, { kind: "workspace.closed_cancelled", object: { type: "workspace", id: before.id }, details: { by: "cloud" } }, "Ziffr Cloud");
    await recordServiceEvent("Ziffr Cloud", "workspace.cancelled", before.id);
  }
  return cloudWorkspace(caller, before.id);
}

/** Ziffr Cloud undoes a cancellation during the grace days: the Workspace is ordinary again, with its data. Its keys and
 * its Slack, Telegram and Calendar connections stay revoked (the Owner makes them again) and closed Actions stay
 * closed. CloudConflict (409) for a Workspace that was not closed by a cancellation; one already deleted does not exist. */
export async function reopenCloudWorkspace(caller: CloudCaller, workspaceId: string): Promise<CloudWorkspace> {
  const before = await cloudWorkspace(caller, workspaceId);
  if (!before.exists) throw new CloudNotFound();
  if (!(await reopenCancelledWorkspace(before.id))) throw new CloudConflict();
  await recordAudit(before.id, null, { kind: "workspace.reopened", object: { type: "workspace", id: before.id }, details: { by: "cloud" } }, "Ziffr Cloud");
  await recordServiceEvent("Ziffr Cloud", "workspace.reopened", before.id);
  return cloudWorkspace(caller, before.id);
}

/** Where an Owner is handed over to: changing the plan, billing and invoices, or the step that cancels the plan. */
export type HandoverPurpose = "size" | "billing" | "cancel";

/** A handover for an Owner: the Ziffr Cloud page to open and the signed token. The token goes in that address's FRAGMENT
 * (`<url>#handover=<token>`, see `handoverAddress`), never in a query string or a body, so no server or log ever sees it. Only the Billing Owner of the Workspace, signed in as
 * themselves (never with a key, never in the demo), with a proven email address. The token holds the Workspace's id
 * and name (so the Owner sees which Workspace they book for), the person's id and address, the role, the purpose, a
 * random nonce (Ziffr Cloud takes each once) and an expiry five minutes ahead. */
export async function handover(actor: Actor, purpose: HandoverPurpose, env: Env = process.env): Promise<{ url: string; token: string }> {
  const url = cloudUrl(env);
  const key = derived(env, "ziffr/cloud-handover/v1");
  if (!url || !key) throw new Forbidden();
  if (actor.key || actor.workspaceId === DEMO_WORKSPACE_ID || actor.role !== "owner") throw new Forbidden("Only Owners change the plan.");
  if (purpose !== "size" && purpose !== "billing" && purpose !== "cancel") throw new Forbidden();
  await assertMayLeave(actor.workspaceId, "billing");
  const [{ data: m }, { data: w }, { data: p }] = await Promise.all([
    db().from("memberships").select("role").eq("workspace_id", actor.workspaceId).eq("user_id", actor.personId).maybeSingle(),
    db().from("workspaces").select("id, name, organisation_id, organisations(implicit, name)").eq("id", actor.workspaceId).maybeSingle(),
    db().from("profiles").select("id, email, auth_user_id").eq("id", actor.personId).maybeSingle(),
  ]);
  // Checked against the database too: the role an Actor carries is the one the session found a moment ago.
  if (m?.role !== "owner" || !w) throw new Forbidden("Only Owners change the plan.");
  // With billing at the Organisation (spec 0114a, switch on) an Organisation of its own is handled on its Plan page, by its Organisation Admins and Billing
  // Owner (`organisationHandover`); this Workspace route keeps answering version 1 only for the implicit Organisation, which never holds a Plan.
  if ((w as unknown as { organisations: { implicit: boolean } | null }).organisations?.implicit === false && (await billingAtOrganisationOn())) {
    throw new Forbidden("The plan of this Organisation is changed on the Organisation's Plan page, by an Organisation Admin.");
  }
  // A bought plan is managed in the Workspace that bought it (owner decision 2026-12-08), whatever the purpose. Asked
  // before the Billing Owner here, so nobody is told to take billing over where that would not help.
  const elsewhere = await planManagedElsewhere(actor.workspaceId);
  if (elsewhere) throw new Forbidden(`This plan is managed in ${await managingWorkspaceName(elsewhere, actor.personId)}. Its Billing Owner changes or cancels it there.`);
  // Only the Billing Owner's account pays, so only they change the plan or open billing (owner decision 2026-12-03). With
  // none (never recorded, or they stopped being an Owner) nobody may, until an Owner takes billing over by consent.
  const payer = await billingOwnerOf(actor.workspaceId);
  if (!payer) throw new Forbidden("This Workspace has no Billing Owner. An Owner must first take billing over: open Workspace, Plan, Billing and press Take over billing.");
  if (payer !== actor.personId) throw new Forbidden("Only the Billing Owner changes the plan or opens billing. Ask them, or ask them to offer billing to you. If they cannot be reached, another Owner can change their role under Workspace, Members and Groups; then take over billing under Workspace, Plan, Billing.");
  // Only an address a way of signing in proved: Ziffr Cloud sends invoices there.
  if (!p?.auth_user_id || !p.email) throw new Forbidden("Sign in with your email address to change the plan.");
  const aud = siteOrigin(env);
  if (!aud) throw new Forbidden("This Installation has no address set (ZIFFR_SITE_URL).");
  const organisationName = String((w as unknown as { organisations: { name: string | null } | null }).organisations?.name ?? "").trim().slice(0, 80);
  const payload = {
    v: 1, purpose, workspace: { id: w.id as string, name: String(w.name).slice(0, 80) }, // Never the implicit Organisation's id: it holds the demo and every Workspace without an Owner, so a plan booked against it
    // would reach all of them (such a Workspace keeps following its Billing Owner's account instead).
    ...((w as unknown as { organisations: { implicit: boolean; name: string | null } | null }).organisations?.implicit ? {} : { organisation: { id: w.organisation_id as string, ...(organisationName ? { name: organisationName } : {}) } }), person: { id: p.id as string, email: String(p.email).toLowerCase() },
    role: "owner", nonce: randomBytes(16).toString("base64url"),
    // Which Installation made it (its address), so a key shared by mistake between two cannot carry a token across.
    aud, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + HANDOVER_SECONDS,
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const mac = createHmac("sha256", key).update(body).digest("base64url");
  return { url: `${url}/pricing`, token: `${body}.${mac}` };
}

/** The address the Owner's browser opens: the Cloud page and the token in the fragment, which a browser never sends to a server. */
export function handoverAddress(h: { url: string; token: string }): string {
  return `${h.url}#handover=${h.token}`;
}

/** This Installation's own address, as the handover token names it; null without ZIFFR_SITE_URL. */
export function siteOrigin(env: Env): string | null {
  try { return env.ZIFFR_SITE_URL ? new URL(env.ZIFFR_SITE_URL).origin : null; } catch { return null; }
}

/** A day written YYYY-MM-DD that is a real day of a year from 2000 to 2999. */
const isDay = (s: string) => /^[2]\d{3}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** Whether an Owner sees Change plan, Billing and invoices and Cancel plan: only where Ziffr Cloud is set up. */
export function handoverOffered(actor: Pick<Actor, "role" | "workspaceId">, env: Env = process.env): boolean {
  return cloudUrl(env) !== null && actor.role === "owner" && actor.workspaceId !== DEMO_WORKSPACE_ID;
}

/** The Trial Limits as Ziffr Cloud sees them: each number in effect, where it comes from (Ziffr Cloud, the Installation's
 * page, the server's environment or the default), and `days` as null while trials are switched off. Numbers only: nothing of a trial. */
export type CloudTrialLimits = { limits: Record<TrialLimitKey, number | null>; sources: Record<TrialLimitKey, "cloud" | "page" | "server" | "default" | "invalid"> };

/** The Trial Limits now, for Ziffr Cloud. */
export async function cloudTrialLimits(caller: CloudCaller): Promise<CloudTrialLimits> {
  if (caller?.cloud !== true) throw new Forbidden();
  forgetStoredSettings();
  const [settings, sources] = await Promise.all([settingsInEffectStrict(), settingSources()]);
  const limits = { ...trialLimitsFrom(settings) } as Record<TrialLimitKey, number | null>;
  // Days of 0 switch trials off explicitly: null.
  const rawDays = settings.ZIFFR_TRIAL_DAYS?.trim();
  // A value that is there but wrong makes no Workspace at all (trials.ts): not the default, and its source says so.
  const daysInvalid = !!rawDays && rawDays !== "0" && trialLimitProblem(trialLimitOf("days"), rawDays) !== null;
  if (rawDays === "0" || daysInvalid) limits.days = null;
  // The days and grace days are pinned to Ziffr Cloud, so their source says "cloud" even when nothing is set: only a value counts.
  const source = (l: (typeof TRIAL_LIMITS)[number]) => {
    if (l.key === "days" && daysInvalid) return "invalid";
    if (process.env[l.name]?.trim()) return "server";
    const s = sources[l.name];
    return s === "cloud" ? (settings[l.name] === undefined ? "default" : "cloud") : s === "page" ? "page" : "default";
  };
  return { limits, sources: Object.fromEntries(TRIAL_LIMITS.map((l) => [l.key, source(l)])) as CloudTrialLimits["sources"] };
}

/** Sets Trial Limits as Ziffr Cloud (PATCH semantics): each number given is a whole number within its range; null gives
 * that limit back to its default (the days: no trials at all, as 0); limits left out stay as they are. Written in one step in the
 * database with the row the triggers read, so calls at once never mix. The numbers apply to running trials at once (the
 * days to trials made afterwards), and what a trial already holds is never deleted. The server's environment still wins.
 * Answers the Trial Limits as GET does. */
export async function setCloudTrialLimits(caller: CloudCaller, input: Partial<Record<TrialLimitKey, number | null>>): Promise<CloudTrialLimits> {
  if (caller?.cloud !== true) throw new Forbidden();
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("The Trial Limits are an object of numbers.");
  const values: Record<string, string | null> = {};
  for (const [key, n] of Object.entries(input)) {
    const limit = TRIAL_LIMITS.find((l) => l.key === key);
    if (!limit) throw new Error(`${key} is not a Trial Limit.`);
    // null gives a limit back to its default; for the days it is the explicit "no trials", kept as 0.
    if (n === null) { values[limit.name] = limit.key === "days" ? "0" : null; continue; }
    const problem = trialLimitNumberProblem(limit, n);
    if (problem) throw new Error(problem);
    values[limit.name] = String(n);
  }
  const { error } = await db().rpc("set_cloud_trial_limits", { p_values: values, p_env: trialLimitEnvironment() });
  if (error) throw new Error("The Trial Limits could not be saved.");
  forgetStoredSettings();
  await recordServiceEvent("Ziffr Cloud", "trial_limits.set", `${Object.keys(values).length} changed`);
  return cloudTrialLimits(caller);
}
