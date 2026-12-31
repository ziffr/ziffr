// Feed Proposals (spec 0142 section 2; GLOSSARY: Feed Proposal, Feed, Feed Key): an assistant proposes a Feed, the person
// who proposed it confirms it on screen, and the stack helper on their machine claims a keyless template and, separately,
// the Feed Key with a one-time code and its own verifier. Proposing makes nothing. Confirming makes the Feed and its place
// among the Metrics' Submitters, and the key is made only when the code is claimed, so an unclaimed code leaves no live key.
// Visibility: an assistant gets ids, statuses and the confirm page's address, never a code, a verifier or a key.
import { scheduleWarnings, UNCHECKED_TIMING } from "./feed-frequency";
import { templateUsesFeedSchedule } from "./feed-template-download";
import { workspaceToday } from "./workspace-clock";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { unsetLogin } from "./kit-connect-fill";
import { joinKitWorkflows, kitWorkflowsToJoin } from "./pack-join-workflow";
import { visibleMetricIds } from "./access";
import { assertKeysAllowed } from "./access-keys";
import { type Actor, Forbidden, type KeyActor, Refused } from "./actor";
import { recordAudit } from "./audit-log";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { deliverEmailNotice } from "./deliveries";
import {
  assertSiteAddress, automationTemplateFor, checkedFigures, checkedMetrics, feedTemplates,
} from "./feed-template-download";
import { checkedSheet, type TemplateSheet } from "./feed-template-slots";
import { addFeedToMetric, createFeed, createFeedKey, deleteFeed, liveFeed, removeFeedFromMetric, retireFeedKey } from "./feeds";
import { cleanFeedSchedule, type FeedSchedule, knownTimeZone, scheduleSentence } from "./feed-schedule-rules";
import { feedScheduleOf, setFeedSchedule } from "./feed-schedule";
import { mailName } from "./mail-links";
import { assertNotMadeUp } from "./made-up-person";
import { getMetrics } from "./workspace-data";
import { openNames } from "./sealed-columns";
import { personBlockedIn } from "./user-block";
import { trialLimitsNow } from "./trial-limits-in-effect";

/** At most this many Metrics in one Feed proposal: less than a download takes, as the table `feed_proposals` holds no more. */
const PROPOSAL_METRICS_MAX = 50;

/** The scope a connection needs to propose a Feed. */
export const FEED_PROPOSE_SCOPE = "feeds:propose" as const;
/** Days a proposal can be confirmed (or its code asked for again). */
export const FEED_PROPOSAL_DAYS = 7;
/** Open proposals and proposals a day, per person (the database holds both too). */
export const MAX_OPEN_FEED_PROPOSALS = 10;
/** How many a person may make in 24 hours (the database holds both limits). */
export const FEED_PROPOSALS_PER_DAY = 30;
/** Minutes a code lasts. */
export const FEED_CODE_MINUTES = 10;
/** Wrong tries after which a proposal's code is dropped. */
export const FEED_CLAIM_TRIES = 5;
/** Refused claims per network address in an hour. */
export const FEED_CLAIMS_PER_NETWORK = 20;
/** Refused claims an hour on the whole Installation. */
export const FEED_CLAIMS_PER_HOUR = 600;

/** Refused tries written to the Audit Log for one issued code; later ones are not recorded. */
export const FEED_CLAIM_AUDITS = 3;
/** The one answer to every claim that fails, whatever the reason. */
export class FeedClaimRefused extends Refused {
  constructor() { super("That code cannot be claimed. Confirm again in Ziffr for a new one."); }
}

/** What an assistant proposes. `metric` is a Metric's slug; `figure` a figure setting of the template. */
export type FeedProposalInput = {
  feed: { name: string } | { id: string };
  metrics: { metric: string; figure?: string | null }[];
  template: string;
  sheet?: TemplateSheet | null;
  /** When the Feed runs (the shape the Feed's schedule takes), with its time zone; left out, the Feed keeps its own. */
  schedule?: unknown;
  timeZone?: string | null;
  codeChallenge: string;
  /** The helper's port on 127.0.0.1; left out, the person types the code. */
  returnPort?: number | null;
};

/** What the proposing connection may know about its proposal. */
export type FeedProposalStatus = { id: number; status: "open" | "confirmed" | "declined" | "claimed" | "expired"; feed: string; url: string; expiresAt: string };

/** What the confirm screen shows. Proposed text is the assistant's and is drawn as plain text. */
export type FeedProposalView = {
  id: number; status: FeedProposalStatus["status"]; proposedBy: string; workspace: string;
  feed: { isNew: boolean; name: string };
  /** `joins`: the Workflow confirming would put the Metric on, whose Approvers then see its values, else null. */
  metrics: { id: number; name: string; figure: string | null; submitters: string[]; joins: string | null }[];
  /** Other Metrics an existing Feed already writes: a new key of it writes them too. */
  alsoWrites: { id: number; name: string }[];
  schedule: string; template: string; sheet: { label: string; value: string }[]; keyExpiresOn: string;
  returnPort: number | null; expiresAt: string;
  /** Why it cannot be confirmed now, or null. */
  problem: string | null;
  /** A sentence per proposed Metric the schedule is too slow for, or that the timing is unchecked; it never blocks. */
  timing: string[];
};

type Row = {
  id: number; workspace_id: string; proposer_id: string; access_key_id: number | null; proposed_by: string; name: string | null; feed_id: string | null;
  items: { metricId: number; figure: string | null }[]; template: string; sheet: TemplateSheet | null; schedule: unknown; time_zone: string | null;
  key_expires_on: string; code_challenge: string; return_port: number | null; status: "open" | "confirmed" | "declined" | "claimed";
  feed_key_id?: number | null;
  expires_at: string; code_hash: string | null; code_expires_at: string | null; claim_failures: number; feed_writes: number[] | null;
};

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const expired = (r: Row) => new Date(r.expires_at).getTime() <= Date.now();
const statusOf = (r: Row): FeedProposalStatus["status"] => (r.status !== "claimed" && r.status !== "declined" && expired(r) ? "expired" : r.status);
const pathOf = (id: number) => `/actions/feed/${id}`;
const SEEN_GONE = "What you see has changed since this page was drawn. Look again, then confirm.";

/** Only a signed-in Owner or Admin in their own person: a key, a connection and a key's creator (`viaKey`) are all refused. */
function assertPersonManages(actor: Actor): void {
  if (actor.key || (actor as { viaKey?: boolean }).viaKey) throw new Forbidden("Only a signed-in person may do this.");
  if (actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("Only an Owner or Admin may confirm a Feed.");
  refuseInDemo(actor);
}

/** The person's own proposal in this Workspace, or the same Forbidden whatever is wrong. */
async function ownRow(actor: Actor, id: number): Promise<Row> {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Forbidden();
  const { data } = await db().from("feed_proposals").select("*").eq("id", id).eq("workspace_id", actor.workspaceId).eq("proposer_id", actor.personId).maybeSingle();
  if (!data) throw new Forbidden();
  return data as Row;
}

/** A schedule checked by the Feed's own rule, with its zone; null when none is proposed. */
function checkedSchedule(schedule: unknown, timeZone: string | null | undefined): { schedule: FeedSchedule; timeZone: string | null } | null {
  if (schedule === undefined || schedule === null) return null;
  const zone = timeZone || null;
  if (zone !== null && !knownTimeZone(zone)) throw new Refused("Pick a time zone from the list.");
  return { schedule: refusing(() => cleanFeedSchedule(schedule)), timeZone: zone };
}

/** The checks shared with the screens throw plain errors; a program gets the same words as a refusal. */
function refusing<T>(check: () => T): T {
  try {
    return check();
  } catch (e) {
    throw e instanceof Refused || e instanceof Forbidden ? e : new Refused(e instanceof Error ? e.message : "That was refused.");
  }
}

/** A trial's limits, before anything is made: its Feeds, and a Feed's keys. The database holds them too. */
async function assertWithinTrial(workspaceId: string, feedId: string | null): Promise<void> {
  const { data } = await db().from("workspaces").select("trial_ends_at").eq("id", workspaceId).maybeSingle().throwOnError();
  if (!data?.trial_ends_at) return;
  const n = trialLimitsNow();
  if (!feedId) {
    const { count } = await db().from("feeds").select("person_id", { count: "exact", head: true }).eq("workspace_id", workspaceId).is("deleted_at", null).throwOnError();
    if ((count ?? 0) >= n.feeds) throw new Refused(`A trial has at most ${n.feeds} Feeds. Delete one to make another.`);
  } else {
    const { count } = await db().from("access_keys").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("feed_id", feedId).is("revoked_at", null).gte("expires_on", new Date().toISOString().slice(0, 10)).throwOnError();
    if ((count ?? 0) >= 2) throw new Refused("A Feed in a trial has at most 2 keys that work. Revoke one to make another.");
  }
}

// One answer for a slug nobody has and a Metric this person cannot see: telling them apart would give it away.
const NOT_FOUND = "One of the Metrics was not found. Use the slugs from the list of Metrics.";

/** The ids of the Metrics the person sees. */
const seenBy = async (person: Actor) => visibleMetricIds(person.workspaceId, person.personId, await getMetrics(person.workspaceId));

/** The Metrics' ids by slug, among those this person sees; one they see but cannot change is refused by `checkedMetrics`. */
async function metricIds(actor: Actor, slugs: string[]): Promise<number[]> {
  const { data } = await db().from("metrics").select("id, slug").eq("workspace_id", actor.workspaceId).in("slug", slugs).is("archived_at", null).throwOnError();
  const by = new Map((data ?? []).map((m) => [String(m.slug), Number(m.id)]));
  const seen = await seenBy(actor);
  return slugs.map((s) => {
    const id = by.get(s);
    if (!id || !seen.has(id)) throw new Refused(NOT_FOUND);
    return id;
  });
}

const CONNECTION_GONE = "The connection that proposed this was removed. Ask your assistant to propose it again.";

/** Whether what proposed this was removed since: then nothing it asked for is made. */
async function connectionGone(row: Row): Promise<boolean> {
  if (row.access_key_id === null) return true;
  const { data } = await db().from("access_keys").select("revoked_at").eq("id", row.access_key_id).maybeSingle().throwOnError();
  return !data || data.revoked_at !== null;
}

/** The person may not be blocked here, and what proposed must still be connected. A check that cannot be read refuses. */
async function assertStillStands(row: Row): Promise<void> {
  if (await personBlockedIn(row.proposer_id, row.workspace_id)) throw new Refused("You can't do that in this Workspace right now.");
  if (await connectionGone(row)) throw new Refused(CONNECTION_GONE);
}

/** Every Metric the Feed submits to as itself: what a new key of it may write. */
async function writtenBy(workspaceId: string, feedId: string): Promise<number[]> {
  const { data } = await db().from("tokens").select("metric_id").eq("workspace_id", workspaceId).eq("submitter_id", feedId).is("stands_in_for", null).throwOnError();
  return [...new Set((data ?? []).map((t) => Number(t.metric_id)))].sort((a, b) => a - b);
}

/** Everything a proposal names, checked as the person's to do; used when proposing, showing and confirming. */
async function checkAll(person: Actor, p: { feedId: string | null; items: { metricId: number; figure: string | null }[]; template: string; sheet: TemplateSheet | null }) {
  const template = feedTemplates().find((t) => t.id === p.template);
  if (!template) throw new Refused("Pick one of the templates offered.");
  // Only figures the template lists: anything else would be the assistant's own words, shown as a figure.
  if (p.items.some((i) => i.figure && !template.figures.some((f) => f.setting === i.figure))) throw new Refused("Pick a figure the template lists, or none.");
  const seen = await seenBy(person);
  if (p.items.some((i) => !seen.has(i.metricId))) throw new Refused(NOT_FOUND);
  const metrics = await checkedMetrics(person, p.items.map((i) => i.metricId));
  const figures = Object.fromEntries(p.items.filter((i) => i.figure).map((i) => [String(i.metricId), i.figure as string]));
  await checkedFigures(person, template, figures, metrics).catch((e) => refusing(() => { throw e; }));
  const sheet = refusing(() => checkedSheet(p.template, p.sheet ?? undefined));
  let feedName: string | null = null;
  if (p.feedId) {
    const f = await liveFeed(person.workspaceId, p.feedId).catch(() => { throw new Refused("Pick one of this Workspace's Feeds."); });
    const { data } = await db().from("feeds").select("keyless").eq("workspace_id", person.workspaceId).eq("person_id", p.feedId).single().throwOnError();
    if (data.keyless) throw new Refused("Ziffr fills this Feed itself. It takes no key.");
    feedName = f.name;
  }
  return { template, metrics, figures, sheet, feedName };
}

/**
 * Records a proposed Feed for the person `actor` acts for, and makes nothing. The caller checks the scope
 * `feeds:propose` (the API and MCP); the person must be an Owner or Admin who may change who submits to every Metric.
 */
export async function proposeFeed(actor: KeyActor, input: FeedProposalInput, siteUrl: string): Promise<FeedProposalStatus> {
  if (!actor.key.scopes.includes(FEED_PROPOSE_SCOPE)) throw new Forbidden("This connection may not propose Feeds.");
  const person: Actor = { personId: actor.personId, workspaceId: actor.workspaceId, role: actor.role };
  if (person.role !== "owner" && person.role !== "admin") throw new Forbidden("Only an Owner or Admin may propose a Feed.");
  refuseInDemo(person);
  await assertNotMadeUp(person, "propose a Feed");
  await assertKeysAllowed(person.workspaceId);
  assertSiteAddress(siteUrl);

  const feed = input?.feed as { id?: unknown; name?: unknown } | undefined;
  const feedId = typeof feed?.id === "string" ? feed.id : null;
  const name = feedId === null && typeof feed?.name === "string" ? feed.name.trim().replace(/\s+/g, " ").slice(0, 80) : null;
  if (!feedId && !name) throw new Refused("Pick a Feed, or name a new one.");
  const asked = Array.isArray(input.metrics) ? input.metrics : [];
  if (!asked.length || asked.length > PROPOSAL_METRICS_MAX) throw new Refused(`Pick 1 to ${PROPOSAL_METRICS_MAX} Metrics.`);
  const ids = await metricIds(person, asked.map((a) => String(a?.metric)));
  const items = ids.map((metricId, i) => ({ metricId, figure: typeof asked[i].figure === "string" && asked[i].figure ? (asked[i].figure as string).slice(0, 80) : null }));
  if (typeof input.codeChallenge !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(input.codeChallenge)) throw new Refused("Send a code_challenge: the S256 of the verifier, 43 characters.");
  const port = input.returnPort ?? null;
  if (port !== null && (!Number.isInteger(port) || port < 1024 || port > 65535)) throw new Refused("The return port is a number from 1024 to 65535.");
  const schedule = checkedSchedule(input.schedule, input.timeZone);
  const checked = await checkAll(person, { feedId, items, template: String(input.template), sheet: input.sheet ?? null });
  await assertWithinTrial(person.workspaceId, feedId);

  const { data: key } = await db().from("access_keys").select("name").eq("id", Number(actor.key.id)).maybeSingle();
  const proposedBy = String(key?.name ?? "A connection").slice(0, 200);
  // A year at most, the rule for every Feed Key: 364 days leaves room for a clock that is a day out.
  const keyExpires = new Date(Date.now() + 364 * 86_400_000).toISOString().slice(0, 10);
  const { data, error } = await db().from("feed_proposals").insert({
    workspace_id: person.workspaceId, proposer_id: person.personId, access_key_id: Number(actor.key.id), proposed_by: proposedBy,
    name, feed_id: feedId, items, template: checked.template.id, sheet: checked.sheet, schedule: schedule?.schedule ?? null, time_zone: schedule?.timeZone ?? null,
    key_expires_on: keyExpires, code_challenge: input.codeChallenge, return_port: port,
    expires_at: new Date(Date.now() + FEED_PROPOSAL_DAYS * 86_400_000).toISOString(),
  }).select("*").single();
  if (error?.code === "ZF3A1") throw new Refused(`You already have ${MAX_OPEN_FEED_PROPOSALS} Feed Proposals open. Confirm or decline one first.`);
  if (error?.code === "ZF3A2") throw new Refused(`That is ${FEED_PROPOSALS_PER_DAY} Feed Proposals today. Try again tomorrow.`);
  if (error) throw new Error("The proposal could not be saved.");
  const row = data as Row;
  await recordAudit(person.workspaceId, person.personId, { kind: "feed_proposal.proposed", object: { type: "feed_proposal", id: String(row.id), name: name ?? checked.feedName }, details: { by: proposedBy, metrics: items.length, template: row.template } });
  return toStatus(row, name ?? checked.feedName ?? "", siteUrl);
}

const toStatus = (r: Row, feed: string, siteUrl: string): FeedProposalStatus => ({ id: r.id, status: statusOf(r), feed, url: new URL(pathOf(r.id), siteUrl).toString(), expiresAt: r.expires_at });

/** The status of a proposal this connection made itself; no code, key or challenge, ever. */
export async function feedProposalStatus(actor: KeyActor, id: number, siteUrl: string): Promise<FeedProposalStatus> {
  if (!actor.key.scopes.includes(FEED_PROPOSE_SCOPE) || !Number.isSafeInteger(id) || id <= 0) throw new Forbidden();
  refuseInDemo(actor);
  const { data } = await db().from("feed_proposals").select("*").eq("id", id).eq("workspace_id", actor.workspaceId).eq("proposer_id", actor.personId).eq("access_key_id", Number(actor.key.id)).maybeSingle();
  if (!data) throw new Forbidden();
  const row = data as Row;
  const name = row.name ?? (await liveFeed(actor.workspaceId, row.feed_id!).then((f) => f.name, () => ""));
  return toStatus(row, name, siteUrl);
}

/** The person's proposals that still wait for them, newest first. */
export async function openFeedProposals(actor: Actor): Promise<{ id: number; name: string; proposedBy: string }[]> {
  if (actor.key || (actor as { viaKey?: boolean }).viaKey || (actor.role !== "owner" && actor.role !== "admin")) return [];
  const { data } = await db().from("feed_proposals").select("id, name, feed_id, proposed_by").eq("workspace_id", actor.workspaceId).eq("proposer_id", actor.personId).eq("status", "open").gt("expires_at", new Date().toISOString()).order("id", { ascending: false }).throwOnError();
  const names = await Promise.all((data ?? []).map((r) => r.name ?? liveFeed(actor.workspaceId, r.feed_id as string).then((f) => f.name, () => "A Feed")));
  return (data ?? []).map((r, i) => ({ id: Number(r.id), name: String(names[i]), proposedBy: String(r.proposed_by) }));
}

async function viewOf(actor: Actor, row: Row): Promise<FeedProposalView> {
  const ws = actor.workspaceId;
  let problem: string | null = null;
  let checked: Awaited<ReturnType<typeof checkAll>> | null = null;
  try {
    checked = await checkAll(actor, { feedId: row.name === null ? row.feed_id : null, items: row.items, template: row.template, sheet: row.sheet });
    if (row.status === "open") await assertWithinTrial(ws, row.name === null ? row.feed_id : null);
  } catch (e) {
    problem = e instanceof Error ? e.message : "This proposal can no longer be confirmed.";
  }
  const [{ data: w }, { data: tokens }] = await Promise.all([
    db().from("workspaces").select("name, trial_ends_at").eq("id", ws).single().throwOnError(),
    db().from("tokens").select("metric_id, submitter_id").eq("workspace_id", ws).in("metric_id", row.items.map((i) => i.metricId)).is("stands_in_for", null).throwOnError(),
  ]);
  const people = [...new Set((tokens ?? []).map((t) => String(t.submitter_id)))];
  const profiles: { id: string; name: string }[] = people.length ? (await db().from("profiles").select("id, name").in("id", people).throwOnError()).data ?? [] : [];
  const personName = new Map((await openNames(ws, profiles)).map((p) => [String(p.id), String(p.name)]));
  if (await connectionGone(row)) problem = CONNECTION_GONE;
  // An existing Feed's new key writes all its Metrics, not only the ones proposed: the person sees each of them.
  const asked = new Set(row.items.map((i) => i.metricId));
  const others = row.name === null && row.feed_id ? (await writtenBy(ws, row.feed_id)).filter((id) => !asked.has(id)) : [];
  const alsoWrites = await Promise.all(others.map(async (id) => ({
    id,
    // Named only to someone who may change it.
    name: await checkedMetrics(actor, [id]).then((m) => m[0].name, () => "A Metric you cannot see"),
  })));
  // Only a Metric the Feed is not connected to yet joins anything.
  const connected = new Set((tokens ?? []).filter((t) => row.name === null && String(t.submitter_id) === row.feed_id).map((t) => Number(t.metric_id)));
  const joins = row.status === "open" && checked ? await kitWorkflowsToJoin(actor, row.items.map((i) => i.metricId).filter((id) => !connected.has(id))) : new Map<number, string>();
  const metricName = new Map((checked?.metrics ?? []).map((m) => [m.id, m.name]));
  const template = feedTemplates().find((t) => t.id === row.template);
  const feedName = row.name ?? checked?.feedName ?? "A Feed";
  const proposed = checkedSchedule(row.schedule, row.time_zone);
  const zone = proposed?.timeZone ?? "the Workspace’s time zone";
  const schedule = proposed ? `${scheduleSentence(proposed.schedule)}, ${zone}` : row.feed_id && row.name === null
    ? await feedScheduleOf(actor, row.feed_id).then((s) => (s ? `${scheduleSentence(s.schedule)}, ${s.timeZone} (as the Feed has it)` : "As the template is made"), () => "As the Feed has it")
    : "As the template is made";
  const sheet = Object.entries({ "Sheet": row.sheet?.id, "Tab": row.sheet?.tab, "Table": row.sheet?.table }).filter(([, v]) => v).map(([label, value]) => ({ label, value: String(value) }));
  const trialEnd = w.trial_ends_at ? String(w.trial_ends_at).slice(0, 10) : null;
  const timing = await proposalTiming(actor, row, checked ? checked.metrics.map((m) => m.id) : [], template?.id);
  return {
    timing,
    id: row.id, status: statusOf(row), proposedBy: row.proposed_by, workspace: String(w.name),
    feed: { isNew: row.name !== null, name: feedName },
    metrics: row.items.map((i) => ({
      id: i.metricId, name: metricName.get(i.metricId) ?? "A Metric you can no longer change",
      figure: template?.figures.find((f) => f.setting === i.figure)?.label ?? null,
      // Names of who submits, to an Owner or Admin who may change it.
      submitters: metricName.has(i.metricId) ? (tokens ?? []).filter((t) => Number(t.metric_id) === i.metricId).map((t) => personName.get(String(t.submitter_id)) ?? "Someone") : [],
      joins: joins.get(i.metricId) ?? null,
    })),
    alsoWrites, schedule, template: template?.label ?? row.template, sheet, keyExpiresOn: trialEnd && trialEnd < row.key_expires_on ? trialEnd : row.key_expires_on,
    returnPort: row.return_port, expiresAt: row.expires_at, problem,
  };
}

/** What to say about the proposed timing. SECURITY: only for Metrics the person was just checked to change. */
async function proposalTiming(actor: Actor, row: Row, metricIds: number[], templateId: string | undefined): Promise<string[]> {
  if (!metricIds.length) return [];
  if (templateId && !templateUsesFeedSchedule(templateId)) return [UNCHECKED_TIMING];
  const schedule = checkedSchedule(row.schedule, row.time_zone)?.schedule
    ?? (row.name === null && row.feed_id ? await feedScheduleOf(actor, row.feed_id).then((s) => s?.schedule, () => undefined) : undefined);
  if (!schedule) return [];
  return (await scheduleWarnings(actor.workspaceId, schedule, metricIds, await workspaceToday(actor.workspaceId))).map((w) => w.words);
}

/** The confirm screen's content, for the person who proposed it only. */
export async function viewFeedProposal(actor: Actor, id: number): Promise<FeedProposalView> {
  assertPersonManages(actor);
  return viewOf(actor, await ownRow(actor, id));
}

/** A fingerprint of everything the screen showed; a change since then refuses the confirmation. */
export function feedProposalFingerprint(v: FeedProposalView): string {
  // What the person was shown to decide on; what only says where the proposal stands is left out.
  const shown = Object.fromEntries(Object.entries(v).filter(([k]) => !["status", "returnPort", "expiresAt", "problem", "timing"].includes(k)));
  return sha(JSON.stringify(shown)).slice(0, 32);
}

/** A code of 130 random bits in Crockford-like letters and digits, in groups so it can be typed. */
function newCode(): string {
  const alphabet = "ABCDEFGHJKMNPQRSTVWXYZ0123456789";
  const chars = [...randomBytes(26)].map((b) => alphabet[b & 31]).join("");
  return chars.match(/.{1,5}/g)!.join("-");
}

const normalCode = (code: string) => code.toUpperCase().replace(/[\s-]/g, "");
const codeHash = (r: Row, code: string) => sha(`ziffr-feed-claim|${r.id}|${r.workspace_id}|${r.proposer_id}|${r.code_challenge}|${normalCode(code)}`);

/** The code as the person may carry it: to the helper's own address on this machine, or typed. */
export type FeedCode = { code: string; redirect: string | null; minutes: number; /** The Workflows confirming put Metrics on. */ joined?: string[] };

/** Stores a new code over any before it, so the older one stops working. */
async function issueCode(row: Row): Promise<FeedCode> {
  const code = newCode();
  const { data } = await db().from("feed_proposals").update({ code_hash: codeHash(row, code), code_expires_at: new Date(Date.now() + FEED_CODE_MINUTES * 60_000).toISOString(), claim_failures: 0, claim_audits: 0 })
    .eq("id", row.id).eq("status", "confirmed").select("id").throwOnError();
  if (!data?.length) throw new Refused("This proposal can no longer be claimed.");
  return { code, redirect: row.return_port ? `http://127.0.0.1:${row.return_port}/ziffr-feed?proposal=${row.id}&code=${code}` : null, minutes: FEED_CODE_MINUTES };
}

/** Makes the Feed, its place among the Metrics' Submitters and its schedule, all or nothing. */
async function makeFeed(actor: Actor, row: Row): Promise<{ feedId: string; added: number[] }> {
  const isNew = row.name !== null;
  const schedule = checkedSchedule(row.schedule, row.time_zone);
  // What an existing Feed had, to give back if a step fails.
  let feedId = row.feed_id;
  const added: number[] = [];
  const before = !isNew && schedule ? await feedScheduleOf(actor, feedId!) : null;
  try {
    if (isNew) feedId = (await createFeed(actor, row.name!, "state")).id;
    const { data: had } = await db().from("tokens").select("metric_id").eq("workspace_id", actor.workspaceId).eq("submitter_id", feedId!).is("stands_in_for", null).throwOnError();
    const already = new Set((had ?? []).map((t) => Number(t.metric_id)));
    for (const i of row.items) {
      // Joined by the caller once every step here has succeeded: a failure below takes the Feed off again.
      await addFeedToMetric(actor, i.metricId, feedId!, { join: false });
      if (!already.has(i.metricId)) added.push(i.metricId);
    }
    if (schedule) await setFeedSchedule(actor, feedId!, { schedule: schedule.schedule, timeZone: schedule.timeZone });
    return { feedId: feedId!, added };
  } catch (e) {
    if (isNew && feedId) await deleteFeed(actor, feedId);
    else {
      for (const m of added) await removeFeedFromMetric(actor, m, feedId!);
      if (before) await setFeedSchedule(actor, feedId!, { schedule: before.schedule, timeZone: before.timeZone });
    }
    throw e;
  }
}

/**
 * The person confirms on screen: the role, Metrics and template are checked again, a change since `seen` refuses, the
 * Feed is made once (a second click finds nothing open), and a one-time code is returned. The key is not made yet.
 */
export async function confirmFeedProposal(actor: Actor, id: number, proof: { seen: string }): Promise<FeedCode> {
  assertPersonManages(actor);
  await assertNotMadeUp(actor, "make a Feed");
  await assertKeysAllowed(actor.workspaceId);
  const row = await ownRow(actor, id);
  if (row.status !== "open" || expired(row)) throw new Refused("This proposal can no longer be confirmed.");
  await assertStillStands(row);
  const view = await viewOf(actor, row);
  if (view.problem) throw new Refused(view.problem);
  if (feedProposalFingerprint(view) !== proof.seen) throw new Refused(SEEN_GONE);
  // Taken before anything is made: of two clicks at once, one finds it no longer open.
  const { data: taken } = await db().from("feed_proposals").update({ status: "confirmed", decided_at: new Date().toISOString() }).eq("id", row.id).eq("status", "open").select("id").throwOnError();
  if (!taken?.length) throw new Refused("This proposal can no longer be confirmed.");
  let feedId: string;
  let added: number[];
  try {
    ({ feedId, added } = await makeFeed(actor, row));
  } catch (e) {
    await db().from("feed_proposals").update({ status: "open", decided_at: null }).eq("id", row.id);
    throw e;
  }
  // From the view the person confirmed, not read again: a Metric added since then stops the claim.
  const writes = [...row.items.map((i) => i.metricId), ...view.alsoWrites.map((m) => m.id)];
  await db().from("feed_proposals").update({ feed_id: feedId, feed_writes: writes }).eq("id", row.id).throwOnError();
  const joined = await joinKitWorkflows(actor, added);
  await recordAudit(actor.workspaceId, actor.personId, { kind: "feed_proposal.confirmed", object: { type: "feed_proposal", id: String(row.id), name: view.feed.name }, details: { by: row.proposed_by, metrics: row.items.length } });
  return { ...(await issueCode({ ...row, feed_id: feedId })), joined };
}

/**
 * A new code for a confirmed, unclaimed proposal: another click, and the code before it stops working. A claimed one gets a
 * new code only when the key it made has been revoked (the helper's answer was lost), so at most one key lives.
 */
export async function newFeedProposalCode(actor: Actor, id: number): Promise<FeedCode> {
  assertPersonManages(actor);
  await assertNotMadeUp(actor, "make a Feed Key");
  const row = await ownRow(actor, id);
  if ((row.status !== "confirmed" && row.status !== "claimed") || expired(row)) throw new Refused("This proposal can no longer be claimed.");
  await assertStillStands(row);
  if (row.status === "claimed") {
    const { data: made } = row.feed_key_id ? await db().from("access_keys").select("revoked_at").eq("id", row.feed_key_id).maybeSingle().throwOnError() : { data: null };
    if (!made?.revoked_at) throw new Refused("The helper has collected the key. If it was lost, revoke that key on the Feed’s page first.");
    const { data: again } = await db().from("feed_proposals").update({ status: "confirmed", claimed_at: null, feed_key_id: null }).eq("id", row.id).eq("status", "claimed").eq("feed_key_id", row.feed_key_id!).select("id").throwOnError();
    if (!again?.length) throw new Refused("This proposal can no longer be claimed.");
  }
  const code = await issueCode(row);
  await recordAudit(actor.workspaceId, actor.personId, { kind: "feed_proposal.new_code", object: { type: "feed_proposal", id: String(row.id), name: row.name } });
  return code;
}

/** Declines an open proposal; nothing was made. */
export async function declineFeedProposal(actor: Actor, id: number): Promise<void> {
  assertPersonManages(actor);
  const row = await ownRow(actor, id);
  const { data } = await db().from("feed_proposals").update({ status: "declined", decided_at: new Date().toISOString() }).eq("id", row.id).eq("status", "open").select("id").throwOnError();
  if (!data?.length) throw new Refused("This proposal is no longer open.");
  await recordAudit(actor.workspaceId, actor.personId, { kind: "feed_proposal.declined", object: { type: "feed_proposal", id: String(row.id), name: row.name } });
}

/** What the helper gets for a code: the workflow with no key in it and, apart from it, the key for one n8n credential. */
export type FeedClaim = {
  template: { tool: "n8n"; fileName: string; workflow: string; startSheet: string | null };
  credential: { name: string; type: "httpHeaderAuth"; header: "Authorization"; value: string; allowedDomain: string };
  key: { secret: string; expiresOn: string };
  feed: { id: string; name: string };
  /** The Workspace the key writes to: the helper installs only the one its settings name. */
  workspace: { id: string; name: string };
};

/**
 * A refused try on a waiting, unexpired code. It counts against the code only when the code was right and the verifier
 * wrong: someone who knows neither cannot spoil another's code by guessing. Only the first few of a code are audited.
 */
async function claimFailed(row: Row, why: "code" | "verifier", mayAudit: boolean): Promise<void> {
  // Before the count below, whose last one drops the code.
  const audit = mayAudit && (await db().rpc("count_feed_claim_audit", { p_id: row.id, p_code_hash: row.code_hash, p_max: FEED_CLAIM_AUDITS }).throwOnError()).data === true;
  if (why === "verifier") await db().rpc("count_feed_claim_failure", { p_id: row.id, p_code_hash: row.code_hash, p_max: FEED_CLAIM_TRIES }).throwOnError();
  if (audit) await recordAudit(row.workspace_id, row.proposer_id, { kind: "feed_proposal.claim_failed", object: { type: "feed_proposal", id: String(row.id), name: row.name }, details: { why } });
}

/**
 * The stack helper exchanges a code and its verifier. The caller (the claim endpoint) takes no key or token: whoever holds
 * both the code and the verifier is the helper. The confirmer must still be Owner or Admin. Every failure answers the same.
 * Only failures count towards the hourly limits, and a right claim passes them: strangers cannot block anyone's helper.
 */
export async function claimFeedProposal(input: { proposal?: unknown; code?: unknown; codeVerifier?: unknown }, network: string | null, siteUrl: string): Promise<FeedClaim> {
  const id = Number(input?.proposal);
  const code = typeof input?.code === "string" && input.code.length <= 80 ? input.code : "";
  const verifier = typeof input?.codeVerifier === "string" && /^[A-Za-z0-9._~-]{43,128}$/.test(input.codeVerifier) ? input.codeVerifier : "";
  const asked = Number.isSafeInteger(id) && id > 0 && code && verifier;
  const row = asked ? ((await db().from("feed_proposals").select("*").eq("id", id).maybeSingle()).data as Row | null) : null;
  const waiting = row && row.status === "confirmed" && row.code_hash && row.feed_id && !expired(row) && row.code_expires_at && new Date(row.code_expires_at).getTime() > Date.now() ? row : null;
  const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const rightCode = !!waiting && same(codeHash(waiting, code), waiting.code_hash!);
  const rightVerifier = !!waiting && same(createHash("sha256").update(verifier).digest("base64url"), waiting.code_challenge);
  if (!waiting || !rightCode || !rightVerifier) {
    const { data: within } = await db().rpc("claim_feed_try", { p_network_key: sha(`ziffr-feed-claim:${(network ?? "unknown").toLowerCase().slice(0, 64)}`), p_per_network: FEED_CLAIMS_PER_NETWORK, p_total: FEED_CLAIMS_PER_HOUR });
    // Over a limit nothing more is recorded; a wrong verifier for the right code still counts against that code.
    if (waiting) await claimFailed(waiting, rightCode ? "verifier" : "code", within === true);
    throw new FeedClaimRefused();
  }
  // Used once: taken off the row before anything is made.
  const { data: taken } = await db().from("feed_proposals").update({ status: "claimed", code_hash: null, claimed_at: new Date().toISOString() }).eq("id", waiting.id).eq("status", "confirmed").eq("code_hash", waiting.code_hash!).select("id").throwOnError();
  if (!taken?.length) throw new FeedClaimRefused();
  try {
    const claim = await handOver(waiting, siteUrl);
    await recordAudit(waiting.workspace_id, waiting.proposer_id, { kind: "feed_proposal.claimed", object: { type: "feed_proposal", id: String(waiting.id), name: claim.feed.name } });
    await tellClaimed(waiting, claim);
    return claim;
  } catch (e) {
    console.error("A Feed claim failed:", e instanceof Error ? e.message : e);
    await db().from("feed_proposals").update({ status: "confirmed", claimed_at: null }).eq("id", waiting.id);
    await recordAudit(waiting.workspace_id, waiting.proposer_id, { kind: "feed_proposal.claim_failed", object: { type: "feed_proposal", id: String(waiting.id), name: waiting.name }, details: { why: "not made" } });
    throw new FeedClaimRefused();
  }
}

/** Builds the template without a key, then makes the key: as the confirmer, with their role as it is now. */
async function handOver(row: Row, siteUrl: string): Promise<FeedClaim> {
  await assertStillStands(row);
  const { data: member } = await db().from("memberships").select("role").eq("workspace_id", row.workspace_id).eq("user_id", row.proposer_id).maybeSingle().throwOnError();
  const actor: Actor = { personId: row.proposer_id, workspaceId: row.workspace_id, role: (member?.role ?? "guest") as Actor["role"] };
  assertPersonManages(actor);
  await assertNotMadeUp(actor, "make a Feed Key");
  const feedId = row.feed_id!;
  const checked = await checkAll(actor, { feedId, items: row.items, template: row.template, sheet: row.sheet });
  await assertWithinTrial(actor.workspaceId, feedId);
  // Its Metrics are exactly the ones confirmed: none taken off since, and none added that the key would also write.
  const confirmed = [...(row.feed_writes ?? [])].map(Number).sort((a, b) => a - b);
  if (String(await writtenBy(actor.workspaceId, feedId)) !== String(confirmed)) throw new Refused("The Feed’s Metrics changed since you confirmed.");
  const made = await automationTemplateFor(actor, siteUrl, { template: row.template, tool: "n8n", metrics: row.items.map((i) => i.metricId), feed: { id: feedId }, makeKey: false, figures: checked.figures, sheet: row.sheet ?? undefined });
  const workspace = (await db().from("workspaces").select("name, trial_ends_at").eq("id", actor.workspaceId).single().throwOnError()).data;
  const trial = workspace.trial_ends_at;
  const expiresOn = trial && String(trial).slice(0, 10) < row.key_expires_on ? String(trial).slice(0, 10) : row.key_expires_on;
  const { id: keyId, secret } = await createFeedKey(actor, feedId, { name: `n8n: ${checked.template.label}`.slice(0, 80), expiresOn });
  const saved = await db().from("feed_proposals").update({ feed_key_id: keyId }).eq("id", row.id);
  if (saved.error) {
    // A key the proposal does not name could not be given a new code after: it must not stay alive.
    await retireFeedKey(actor, keyId);
    throw new Error("The key could not be saved.");
  }
  return {
    // The helper makes the login itself and finds its steps by the name, so here the file carries the name it will have.
    template: { tool: "n8n", fileName: made.fileName, workflow: made.workflow.replaceAll(JSON.stringify(unsetLogin(made.credential!)), JSON.stringify(made.credential)), startSheet: made.startSheet },
    credential: { name: made.credential!, type: "httpHeaderAuth", header: "Authorization", value: `Bearer ${secret}`, allowedDomain: new URL(siteUrl).host },
    key: { secret, expiresOn },
    feed: made.feed,
    workspace: { id: actor.workspaceId, name: String(workspace.name) },
  };
}

/** Tells the confirmer that the key was fetched. A notice that cannot go out changes nothing. */
async function tellClaimed(row: Row, claim: FeedClaim): Promise<void> {
  try {
    await deliverEmailNotice(row.workspace_id, {
      recipientId: row.proposer_id,
      subject: `A program has fetched the key of the Feed “${mailName(claim.feed.name)}”`,
      text: `The key of the Feed “${mailName(claim.feed.name)}” in ${mailName(claim.workspace.name)} was made and fetched by a program on your machine, after you confirmed it. From now on that program can write values to the Feed’s Metrics. If this was not you, or you did not expect it, revoke the key under Connections, Coming in, Feeds.`,
      link: "/connectors/coming-in/feeds",
      ref: `feed-claim:${row.id}`,
      queue: true,
    });
  } catch (e) {
    console.error("A Feed claim notice could not be sent:", e instanceof Error ? e.message : e);
  }
}

/** What an assistant needs to know to propose: the templates, their figures and the sheet they read. */
export async function feedProposalTemplates(actor: KeyActor) {
  if (!actor.key.scopes.includes(FEED_PROPOSE_SCOPE)) throw new Forbidden();
  return feedTemplates().map((t) => ({ id: t.id, label: t.label, reads: t.reads, needs: t.needs, period: t.period, sheet: t.sheet, figures: t.figures.map((f) => ({ setting: f.setting, label: f.label, period: f.period })) }));
}
