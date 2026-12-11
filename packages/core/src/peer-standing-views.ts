// The anonymous standing views of a fund (GLOSSARY: Peer standing, Offer, Offered Metric, Audit Log; spec 0097 Part B, ticket 7): the fund
// Workspace's Owner publishes to one company Workspace of the same Organisation the question "where do I stand among these peers?", and
// withdraws it. This file stores WHICH Metrics are the peers and the view's own settings and reads no number: the reduced result is
// ticket 8. The gate (the paid key) is the job of ee/peer-standing, which calls these functions after asking it; nothing else imports them
// (a guard test lists the callers), so a route cannot publish past the gate.
//
// Visibility is the product: a view carries the question across a Workspace boundary, so every peer must be a live Offer TO the fund with
// the company's switch on, the fund's Owner must see it as an Offered Metric (one function, `readOfferedMetrics`, decides), each peer must
// come from a company of its own (two Metrics of one company would count it twice and make the group look larger than it is), and at least
// the floor of 5 companies (the fund may ask for more, never fewer). The database repeats these rules and locks the Offers it checks.
// Who may publish: an Owner of the fund Workspace, read from the membership now (never the Actor's word), never a Guest or a key.
// What is told to a company: its own log says that the fund published or withdrew a view for it, never a peer, a count or a minimum.
import { Forbidden, type Actor } from "./actor";
import { offersAreOn } from "./accepts-offers";
import { sealedAuditRowIn } from "./audit-log";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { isOrdinaryWorkspace, memberRoles, readOfferedMetrics, workspaceRows } from "./offered-metrics";

/** The fewest companies a view may show (spec 0097 Part B, rule 2): below this a middle or a place would identify a neighbour. */
export const ANONYMOUS_FLOOR = 5;
/** The most peers one view may hold (the top of every allowance of the Analysis). */
export const ANONYMOUS_MOST = 50;
/** The words for a group below the minimum: shown only to the fund's Owner, who is publishing. */
export const TOO_FEW_WORDS = "Too few companies to show this without naming one.";

const READ_FAILED = "Anonymous views could not be read. Try again in a moment.";
const NOT_ALLOWED = "Only an Owner of this Workspace may publish or withdraw an anonymous view.";
const NOT_OFFERED = "Each Metric must be offered to this Workspace with \"May count in the fund's anonymous view\" switched on, and each from a company of its own.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0 && n < 2 ** 31;

/** What a fund's Owner asks to publish: the company's own Metric, the peers (it among them), the fewest companies to show and a day inside the period. */
export type ViewInput = { companyMetricId: number; peers: number[]; minPeers: number; on: string | null };

/** Reads what the browser sent, with limits. Throws Forbidden in words. Never builds a filter from a string: ids are whole numbers, the day a date. */
export function readViewInput(raw: unknown): ViewInput {
  const r = (typeof raw === "object" && raw !== null && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  if (!isId(r.companyMetricId)) throw new Forbidden("Pick the company's Metric.");
  if (!Array.isArray(r.peers) || r.peers.length > ANONYMOUS_MOST || !r.peers.every(isId)) throw new Forbidden("Pick the Metrics to compare.");
  const peers = [...new Set(r.peers as number[])];
  if (peers.length !== r.peers.length) throw new Forbidden("Pick each Metric once.");
  if (!peers.includes(r.companyMetricId)) throw new Forbidden("The company's own Metric must be one of the peers.");
  if (peers.length < ANONYMOUS_FLOOR) throw new Forbidden(TOO_FEW_WORDS);
  const minPeers = r.minPeers === undefined || r.minPeers === null || r.minPeers === "" ? ANONYMOUS_FLOOR : r.minPeers;
  if (typeof minPeers !== "number" || !Number.isInteger(minPeers) || minPeers < ANONYMOUS_FLOOR || minPeers > peers.length) throw new Forbidden(`Show this with at least ${ANONYMOUS_FLOOR} companies, and no more than the peers you picked.`);
  let on: string | null = null;
  if (r.on !== undefined && r.on !== null && r.on !== "") {
    if (typeof r.on !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.on) || new Date(`${r.on}T00:00:00Z`).toISOString().slice(0, 10) !== r.on) throw new Forbidden("Give the day as year-month-day.");
    on = r.on;
  }
  return { companyMetricId: r.companyMetricId, peers, minPeers, on };
}

/** The fund's Owner now (the role is read again from the membership), with the fund Workspace row; one answer for every refusal. */
async function fundOwner(actor: Actor): Promise<Record<string, unknown>> {
  refuseInDemo(actor);
  const refused = new Forbidden(NOT_ALLOWED);
  if (actor.key !== undefined || typeof actor.personId !== "string" || typeof actor.workspaceId !== "string") throw refused;
  if (!(await offersAreOn())) throw refused;
  const [roles, rows] = await Promise.all([memberRoles(actor.workspaceId, [actor.personId]), workspaceRows([actor.workspaceId])]);
  const fund = rows.get(actor.workspaceId);
  if (roles.get(actor.personId) !== "owner" || !fund || fund.accepts_offers !== true || !isOrdinaryWorkspace(fund)) throw refused;
  return fund;
}

type LiveOffer = { metric_id: number; source_workspace_id: string };

/** The live Offers to the fund among these Metrics whose switch is ON, as stored. */
async function switchedOn(fundId: string, ids: number[]): Promise<LiveOffer[]> {
  const { data, error } = await db().from("offers").select("metric_id, source_workspace_id").eq("target_workspace_id", fundId).eq("anonymous_standing", true).is("withdrawn_at", null).in("metric_id", ids);
  if (error) throw new Error(READ_FAILED);
  return (data ?? []) as LiveOffer[];
}

/** The Metrics a fund's Owner may pick as peers of an anonymous view: Offered Metrics of this Workspace with the switch on that the
 * Owner may read, with the company's name. Empty for anyone but an Owner. Names only: no value, no id of a Workspace. */
export async function viewCandidates(actor: Actor): Promise<{ id: number; name: string; company: string }[]> {
  let fund: Record<string, unknown>;
  try { fund = await fundOwner(actor); } catch (e) { if (e instanceof Forbidden) return []; throw e; }
  const { data, error } = await db().from("offers").select("metric_id").eq("target_workspace_id", fund.id as string).eq("anonymous_standing", true).is("withdrawn_at", null).limit(ANONYMOUS_MOST * 4);
  if (error) throw new Error(READ_FAILED);
  const ids = [...new Set((data ?? []).map((o) => o.metric_id as number))];
  const read = ids.length ? await readOfferedMetrics(actor, ids, "member") : {};
  return ids.flatMap((id) => (read[id] ? [{ id, name: read[id]!.name, company: read[id]!.source_workspace_name }] : [])).sort((a, b) => a.company.localeCompare(b.company) || a.name.localeCompare(b.name));
}

/** A published view as its fund's Owner sees it: the company by name, how many peers, the minimum. No peer is named here. */
export type PublishedView = { id: string; company: string; peers: number; minPeers: number; on: string | null; publishedAt: string };

/** The live views of this Workspace as a fund, for an Owner; empty for anyone else. */
export async function listViews(actor: Actor): Promise<PublishedView[]> {
  let fund: Record<string, unknown>;
  try { fund = await fundOwner(actor); } catch (e) { if (e instanceof Forbidden) return []; throw e; }
  const { data, error } = await db().from("peer_standing_views").select("id, company_workspace_id, peers, min_peers, period_on, created_at").eq("fund_workspace_id", fund.id as string).is("withdrawn_at", null).order("created_at", { ascending: false }).limit(200);
  if (error) throw new Error(READ_FAILED);
  const names = await workspaceRows([...new Set((data ?? []).map((v) => v.company_workspace_id as string))].concat(fund.id as string));
  return (data ?? []).map((v) => ({ id: v.id as string, company: String(names.get(v.company_workspace_id as string)?.name ?? "A Workspace"), peers: (v.peers as number[]).length, minPeers: v.min_peers as number, on: (v.period_on as string | null) ?? null, publishedAt: v.created_at as string }));
}

/** Publishes a view (ticket 7; the caller has passed the gate). Refuses in words: not an Owner, a Metric that is not offered with the
 * switch on, two Metrics of one company, a Metric the Owner may not read, or fewer companies than the minimum (TOO_FEW_WORDS). */
export async function publishView(actor: Actor, raw: unknown): Promise<{ id: string }> {
  const fund = await fundOwner(actor);
  const input = readViewInput(raw);
  const on = await switchedOn(fund.id as string, input.peers);
  const company = on.find((o) => o.metric_id === input.companyMetricId);
  if (!company || on.length !== input.peers.length) throw new Forbidden(NOT_OFFERED);
  if (new Set(on.map((o) => o.source_workspace_id)).size !== on.length) throw new Forbidden(NOT_OFFERED);
  // Offered Metrics the Owner may read now: the one function that judges the Offer, its maker and the Metric (never a copy of its rules).
  const read = await readOfferedMetrics(actor, input.peers, "member");
  const served = input.peers.filter((id) => read[id]);
  if (served.length !== input.peers.length) throw new Forbidden(NOT_OFFERED);
  if (served.length < input.minPeers) throw new Forbidden(TOO_FEW_WORDS);
  const rows = await workspaceRows([company.source_workspace_id, ...on.map((o) => o.source_workspace_id)]);
  if (![...new Set(on.map((o) => o.source_workspace_id))].every((id) => rows.get(id) && isOrdinaryWorkspace(rows.get(id)!))) throw new Forbidden(NOT_OFFERED);
  const companyRow = rows.get(company.source_workspace_id)!;
  let fundEvent: Record<string, unknown>, companyEvent: Record<string, unknown>;
  try {
    fundEvent = await sealedAuditRowIn(actor.workspaceId, actor.personId, { kind: "peer_standing.published", object: { type: "workspace", id: company.source_workspace_id, name: String(companyRow.name) }, details: { to: String(companyRow.name), peers: input.peers.length, min: input.minPeers } });
    // The company's log names the fund and nothing of the group: not a peer, not a count, not the minimum.
    companyEvent = await sealedAuditRowIn(company.source_workspace_id, null, { kind: "peer_standing.received_published", object: { type: "workspace", id: company.source_workspace_id, name: String(companyRow.name) }, details: { from: String(fund.name) } }, "Another Workspace of your Organisation");
  } catch {
    throw new Error("This could not be recorded in the Audit Log, so nothing was published. Try again in a moment.");
  }
  const { data, error } = await db().rpc("publish_peer_standing_view", { p_fund: actor.workspaceId, p_company: company.source_workspace_id, p_company_metric: input.companyMetricId, p_peers: input.peers, p_min: input.minPeers, p_on: input.on, p_by: actor.personId, p_fund_event: fundEvent, p_company_event: companyEvent });
  if (error) {
    // The database repeats the rules and locks the Offers: a switch turned off a moment ago lands here.
    if (error.message.includes("Too few")) throw new Forbidden(TOO_FEW_WORDS);
    if (error.code === "23505") throw new Forbidden("This view is already published.");
    if (error.message.includes("Not a view")) throw new Forbidden(NOT_OFFERED);
    throw new Error("The view could not be published. Nothing was changed.");
  }
  return { id: String(data) };
}

/** Withdraws a live view of this Workspace (an Owner only); the company loses it from its next read. Answers whether anything changed. */
export async function withdrawView(actor: Actor, viewId: unknown): Promise<{ changed: boolean }> {
  const fund = await fundOwner(actor);
  if (typeof viewId !== "string" || !UUID.test(viewId)) throw new Forbidden(NOT_ALLOWED);
  const { data: view, error } = await db().from("peer_standing_views").select("company_workspace_id").eq("id", viewId.toLowerCase()).eq("fund_workspace_id", fund.id as string).is("withdrawn_at", null).maybeSingle();
  if (error) throw new Error(READ_FAILED);
  if (!view) return { changed: false };
  const company = (await workspaceRows([view.company_workspace_id as string])).get(view.company_workspace_id as string);
  const name = String(company?.name ?? "A Workspace");
  let fundEvent: Record<string, unknown>, companyEvent: Record<string, unknown>;
  try {
    fundEvent = await sealedAuditRowIn(actor.workspaceId, actor.personId, { kind: "peer_standing.withdrawn", object: { type: "workspace", id: view.company_workspace_id as string, name }, details: { to: name } });
    companyEvent = await sealedAuditRowIn(view.company_workspace_id as string, null, { kind: "peer_standing.received_withdrawn", object: { type: "workspace", id: view.company_workspace_id as string, name }, details: { from: String(fund.name) } }, "Another Workspace of your Organisation");
  } catch {
    throw new Error("This could not be recorded in the Audit Log, so nothing was changed. Try again in a moment.");
  }
  const { data, error: failed } = await db().rpc("withdraw_peer_standing_view", { p_view: viewId.toLowerCase(), p_fund: actor.workspaceId, p_fund_event: fundEvent, p_company_event: companyEvent });
  if (failed) throw new Error("The view could not be withdrawn. Nothing was changed.");
  return { changed: data === true };
}
