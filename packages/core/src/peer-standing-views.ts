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
//
// Reading (ticket 8): `loadView` and `readViewValues` hand the peers' values, unnamed and unordered, to ee/peer-standing, which works out the
// reduced result; nothing outside it imports them. At EVERY read the peers are counted afresh from the live Offers (a stored list is only
// what was asked for at publish time), one per company, and compared with the view's own minimum.
import { HELD_REFUSED, holdOf } from "./held-sending";
import { Forbidden, type Actor } from "./actor";
import { offersAreOn } from "./accepts-offers";
import { sealedAuditRowIn } from "./audit-log";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { isOrdinaryWorkspace, memberRoles, readOfferedMetrics, workspaceRows } from "./offered-metrics";
import { visibleMetricIds } from "./access";
import { yearStartOf } from "./fiscal-year";
import { periodStart, type Span } from "./periods";
import type { Period, UnitPosition, Format } from "./types";
import { getMetrics } from "./workspace-data";

/** The fewest companies a view may show (spec 0097 Part B, rule 2): below this a middle or a place would identify a neighbour. */
export const ANONYMOUS_FLOOR = 5;
/** The most peers one view may hold (the top of every allowance of the Analysis). */
export const ANONYMOUS_MOST = 50;
/** A fund may publish to one company at most this often in 24 hours, withdrawn views counted: publishing and withdrawing again and again
 * with a changing group would let a fund probe the middle (review of ticket 7). */
export const REPUBLISH_LIMIT = 3;
/** The words for a group below the minimum: shown only to the fund's Owner, who is publishing. */
export const TOO_FEW_WORDS = "Too few companies to show this without naming one.";

/** The republish limit in words; the database judges it again under a lock. */
const TOO_OFTEN = "This company has been given a view several times today already. Try again tomorrow.";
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
 * Owner may read, with the company's name. Empty for anyone but an Owner. Names only: no value, no id of a Workspace. Reads at most 200
 * Offers, in the order of their Metric ids, so a fund with more is shown the first part, the same part every time. */
export async function viewCandidates(actor: Actor): Promise<{ id: number; name: string; company: string }[]> {
  let fund: Record<string, unknown>;
  try { fund = await fundOwner(actor); } catch (e) { if (e instanceof Forbidden) return []; throw e; }
  const { data, error } = await db().from("offers").select("metric_id").eq("target_workspace_id", fund.id as string).eq("anonymous_standing", true).is("withdrawn_at", null).order("metric_id").limit(ANONYMOUS_MOST * 4);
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
  if ((await holdOf(fund.id as string)).on) throw new Forbidden(HELD_REFUSED);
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
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const recent = await db().from("peer_standing_views").select("id", { count: "exact", head: true }).eq("fund_workspace_id", fund.id as string).eq("company_workspace_id", company.source_workspace_id).gte("created_at", since);
  if (recent.error) throw new Error(READ_FAILED);
  if ((recent.count ?? 0) >= REPUBLISH_LIMIT) throw new Forbidden(TOO_OFTEN);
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
    if (error.message.includes("Too often")) throw new Forbidden(TOO_OFTEN);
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

/** What a view shows, worked out once at its first read and kept (migration 20270712090000): rounded numbers only. Reading again never moves it, so a company cannot probe it by changing its own value; it moves only when the fund publishes anew (rate-limited). */
export type Shown = { period: string; set: string; /** The company's own value and its band when the view was first read: the band is never worked out again from a later value. */ own: number; band: string; count: number; middle: number; q1: number; q3: number };

/** A live view, loaded for one reader: ids included, so it never leaves ee/peer-standing. */
export type LoadedView = { id: string; /** Null while nothing was kept; "unreadable" when something is stored that is not of the current shape (never recomputed over). */ shown: Shown | "unreadable" | null; fund: string; company: string; companyMetric: number; peers: number[]; minPeers: number; on: string | null; audience: "company" | "fund"; /** A current Owner of the fund, in whose context the peers are read. */ fundActor: Actor };

/** The Owner of a fund now, preferring the person who published; null when it has none. */
async function ownerOf(fundId: string, prefer: string | null): Promise<string | null> {
  const { data, error } = await db().from("memberships").select("user_id").eq("workspace_id", fundId).eq("role", "owner").limit(100);
  if (error) throw new Error(READ_FAILED);
  const ids = (data ?? []).map((r) => r.user_id as string).sort();
  return prefer !== null && ids.includes(prefer) ? prefer : ids[0] ?? null;
}

/** Loads a LIVE view for the person asking: the fund's Owner (the fund Workspace) or a member of the company who sees the company's own
 * Metric (never a Guest, a key, a link or a message). The same null for every refusal: not there, withdrawn, someone else's. Reads no value. */
export async function loadView(actor: Actor, viewId: unknown): Promise<LoadedView | null> {
  if (typeof viewId !== "string" || !UUID.test(viewId) || actor.key !== undefined || actor.viaKey !== undefined || typeof actor.personId !== "string" || typeof actor.workspaceId !== "string") return null;
  if (!(await offersAreOn())) return null;
  const { data: v, error } = await db().from("peer_standing_views").select("fund_workspace_id, company_workspace_id, company_metric_id, peers, min_peers, period_on, created_by, shown").eq("id", viewId.toLowerCase()).is("withdrawn_at", null).maybeSingle();
  if (error) throw new Error(READ_FAILED);
  const peers = v && Array.isArray(v.peers) && v.peers.every(isId) ? (v.peers as number[]) : null;
  if (!v || !peers || (actor.workspaceId !== v.fund_workspace_id && actor.workspaceId !== v.company_workspace_id)) return null;
  const audience = actor.workspaceId === v.fund_workspace_id ? "fund" : "company";
  // The role is read again from the membership: the Actor's word is not trusted.
  const role = (await memberRoles(actor.workspaceId, [actor.personId])).get(actor.personId);
  if (audience === "fund" ? role !== "owner" : role !== "owner" && role !== "admin" && role !== "member") return null;
  const rows = await workspaceRows([v.fund_workspace_id as string, v.company_workspace_id as string]);
  const fund = rows.get(v.fund_workspace_id as string), company = rows.get(v.company_workspace_id as string);
  if (!fund || !company || fund.accepts_offers !== true || !isOrdinaryWorkspace(fund) || !isOrdinaryWorkspace(company) || company.organisation_id === null || company.organisation_id !== fund.organisation_id) return null;
  // What a fund shows a company goes out of the fund: not while the fund holds what goes out (spec 0136). A held company's
  // own numbers are kept back by `readOfferedMetrics`.
  if (audience === "company" && (await holdOf(fund.id as string)).on) return null;
  if (audience === "company") {
    const metrics = await getMetrics(company.id as string);
    if (!(await visibleMetricIds(company.id as string, actor.personId, metrics)).has(v.company_metric_id as number)) return null;
  }
  const owner = audience === "fund" ? actor.personId : await ownerOf(fund.id as string, v.created_by as string | null);
  if (owner === null) return null;
  return { id: viewId.toLowerCase(), shown: v.shown === null || v.shown === undefined ? null : isShown(v.shown) ? v.shown : "unreadable", fund: fund.id as string, company: company.id as string, companyMetric: v.company_metric_id as number, peers, minPeers: v.min_peers as number, on: (v.period_on as string | null) ?? null, audience, fundActor: { personId: owner, workspaceId: fund.id as string, role: "owner" } };
}

const isShown = (x: unknown): x is Shown => typeof x === "object" && x !== null && typeof (x as Shown).period === "string" && typeof (x as Shown).set === "string" && typeof (x as Shown).band === "string" && ["own", "count", "middle", "q1", "q3"].every((k) => Number.isFinite((x as Record<string, unknown>)[k]));

/** Keeps what a view shows, once, and answers what is kept: null when what is kept cannot be read (fail closed, never the fresh copy). */
export async function freezeShown(view: LoadedView, shown: Shown): Promise<Shown | null> {
  if (view.shown !== null) return view.shown === "unreadable" ? null : view.shown;
  await db().from("peer_standing_views").update({ shown } as never).eq("id", view.id).is("shown", null);
  const { data, error } = await db().from("peer_standing_views").select("shown").eq("id", view.id).maybeSingle();
  if (error) throw new Error(READ_FAILED);
  return isShown(data?.shown) ? data.shown : null;
}

/** How the peers' numbers are written, and what the Metrics are. Shared by all of them (a view with peers that differ is not shown). */
export type ViewMeasure = { unit: string; unit_position: UnitPosition; format: Format; decimals: number; polarity: "higher" | "lower"; period: Period };

/** What a read of a view found. `values` are the contributing companies' values, one per company, unnamed and in no meaningful order. */
export type ViewValues =
  | { kind: "values"; period: string; /** The contributing Workspaces, for a fingerprint only: never shown. */ sources: string[]; values: number[]; own: number; ownName: string; measure: ViewMeasure }
  | { kind: "too_few" }
  | { kind: "none" };

/** The peers of a view as they stand NOW (spec 0097 Part B, rules 2, 4, 6): counted afresh from live Offers to the fund with the company's
 * switch on, a Metric not archived (`readOfferedMetrics` judges the Offer, its maker and the Metric), one Metric per source Workspace, and
 * a value in the period. The count is compared with the view's own minimum, never with the stored list. The caller has passed the gate. */
export async function readViewValues(view: LoadedView, frozenPeriod?: string): Promise<ViewValues> {
  const { data: offers, error } = await db().from("offers").select("metric_id, source_workspace_id").eq("target_workspace_id", view.fund).eq("anonymous_standing", true).is("withdrawn_at", null).in("metric_id", view.peers);
  if (error) throw new Error(READ_FAILED);
  const read = await readOfferedMetrics(view.fundActor, view.peers, "member");
  // One Metric per company: the company's own for itself, else the lowest id. A company counts once however many it was given.
  const chosen = new Map<string, number>();
  for (const o of [...(offers ?? [])].sort((a, b) => (a.metric_id as number) - (b.metric_id as number))) {
    const src = o.source_workspace_id as string;
    if (read[o.metric_id as number] && !chosen.has(src)) chosen.set(src, o.metric_id as number);
  }
  const mine = (offers ?? []).find((o) => o.metric_id === view.companyMetric);
  const own = read[view.companyMetric];
  if (!mine || mine.source_workspace_id !== view.company || !own) return { kind: "none" };
  chosen.set(view.company, view.companyMetric);
  const metrics = [...chosen.values()].map((id) => read[id]!);
  const same = (get: (m: (typeof metrics)[number]) => unknown) => metrics.every((m) => get(m) === get(own));
  if (!same((m) => m.unit) || !same((m) => m.unit_position) || !same((m) => m.format) || !same((m) => m.period) || !same((m) => m.polarity) || (own.polarity !== "higher" && own.polarity !== "lower")) return { kind: "none" };
  const levels = new Map(metrics.map((m) => [m.id, new Map(m.series.map((p) => [p.period, p.value]))]));
  const have = (at: string) => metrics.filter((m) => levels.get(m.id)!.has(at));
  let period: string;
  if (frozenPeriod !== undefined) period = frozenPeriod;
  else if (view.on !== null) period = periodStart(view.on, own.period as Span, await yearStartOf(view.fund));
  else {
    // The newest period the company has a value in and enough companies share.
    const found = [...levels.get(own.id)!.keys()].sort().reverse().find((at) => have(at).length >= view.minPeers);
    if (found === undefined) return { kind: "too_few" };
    period = found;
  }
  const valued = have(period);
  if (!levels.get(own.id)!.has(period) || valued.length < view.minPeers) return { kind: "too_few" };
  return { kind: "values", period, sources: [...chosen.entries()].filter(([, id]) => levels.get(id)!.has(period)).map(([src]) => src).sort(), values: valued.map((m) => levels.get(m.id)!.get(period)!).sort((a, b) => a - b), own: levels.get(own.id)!.get(period)!, ownName: own.name, measure: { unit: own.unit, unit_position: own.unit_position, format: own.format, decimals: Math.min(...metrics.map((m) => m.decimals)), polarity: own.polarity, period: own.period } };
}

/** The ids of the live views given to this person's Workspace as a company, for them to be read one by one (`loadView` judges each again).
 * Empty for a Guest, a key, a link, and anyone who is not a member now. At most 20. */
export async function viewIdsForCompany(actor: Actor): Promise<string[]> {
  if (actor.key !== undefined || actor.viaKey !== undefined || typeof actor.personId !== "string" || typeof actor.workspaceId !== "string" || !(await offersAreOn())) return [];
  const role = (await memberRoles(actor.workspaceId, [actor.personId])).get(actor.personId);
  if (role !== "owner" && role !== "admin" && role !== "member") return [];
  const { data, error } = await db().from("peer_standing_views").select("id").eq("company_workspace_id", actor.workspaceId).is("withdrawn_at", null).order("created_at", { ascending: false }).limit(20);
  if (error) throw new Error(READ_FAILED);
  return (data ?? []).map((v) => String(v.id));
}
