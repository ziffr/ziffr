// Spreadsheet Links (spec 0092; GLOSSARY: Spreadsheet Link): a secret address a spreadsheet fetches, giving the values of
// the Metrics one person picked. Anyone with the address sees them, so every read checks again that the link stands and
// that its person may still use the Workspace, and reads as that person, with what they may see now. A check that cannot
// be made refuses the read. It ends when it is revoked, when an Owner switches the links off, when its person leaves,
// is blocked or erased, with a Trial, and after SPREADSHEET_UNUSED_DAYS without a read.
import { holdsBack } from "./held-sending";
import { visibleMetricIdsStrict } from "./access";
import { Forbidden, Refused, type Actor } from "./actor";
import { audit } from "./audit-log";
import { inCondensed, partOfCondensed, valueOfParts } from "./condensed-parts";
import { condensedFor } from "./condensed-values";
import { storedValueCell, textCell } from "./csv-cells";
import { db } from "./db";
import { settingsChanged, workspaceSettingsOf } from "./workspace-row";
import { assertNotMadeUp } from "./made-up-person";
import { refuseInDemo } from "./demo";
import { isSecret, newSecret, secretHash } from "./link-secret";
import { assertMayLeave } from "./practice";
import { DEMO_WORKSPACE_ID } from "./team";
import { unapprovedTotals } from "./total-parts";
import type { Metric } from "./types";
import { personBlockedIn } from "./user-block";
import { NOT_FINAL_STATES, valueStateWords } from "./value-state";
import { allRows, getMetrics, getSeriesOf, mustRead } from "./workspace-data";

/** Most Metrics one link gives. */
export const SPREADSHEET_METRICS = 50;
/** Most links one person has in one Workspace. */
export const SPREADSHEET_LINKS_PER_PERSON = 5;
/** Most reads of one link in an hour; more are refused (429) until the hour is over. */
export const SPREADSHEET_READS_PER_HOUR = 120;
/** Most periods of one Metric in the file: the newest. */
export const SPREADSHEET_PERIODS = 120;
/** A link nobody read for this long ends. */
export const SPREADSHEET_UNUSED_DAYS = 180;

/** The file's first line. */
export const SPREADSHEET_HEADER = "metric,unit,period,period_start,value,status";

const UNREAD = "The values could not be read. Try again in a moment.";
const SAVE_FAILED = "That did not work. Try again in a moment.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const unusedSince = () => new Date(Date.now() - SPREADSHEET_UNUSED_DAYS * 86_400_000).toISOString();

/** Access Keys and assistants (an Actor with a `key`) never make, see or change these addresses: one would outlive them. */
function assertSignedIn(actor: Actor): void {
  if (actor.key) throw new Forbidden("Spreadsheet Links are managed by a person who is signed in.");
}

/** Ends the Workspace's links that went unused too long, so no list shows one that no longer works. */
async function endUnused(workspaceId: string): Promise<void> {
  const since = unusedSince();
  const never = await db().from("spreadsheet_links").delete().eq("workspace_id", workspaceId).is("last_read_at", null).lt("created_at", since);
  const stale = await db().from("spreadsheet_links").delete().eq("workspace_id", workspaceId).lt("last_read_at", since);
  if (never.error || stale.error) throw new Error(SAVE_FAILED);
}

/** Makes a link for the person themselves, for Metrics they see now. The secret is answered this once only. The picked
 * Metrics are fixed: another choice is another link. */
export async function makeSpreadsheetLink(actor: Actor, name: unknown, metricIds: unknown): Promise<{ id: string; secret: string }> {
  assertSignedIn(actor);
  refuseInDemo(actor);
  await assertNotMadeUp(actor, "make a Spreadsheet Link");
  await assertMayLeave(actor.workspaceId, "spreadsheet_link");
  const called = typeof name === "string" ? name.trim() : "";
  if (!called || called.length > 80) throw new Refused("Give the link a name of up to 80 characters.");
  if (!Array.isArray(metricIds) || !metricIds.every((id) => Number.isSafeInteger(id) && (id as number) > 0)) throw new Refused("Pick the Metrics for the link.");
  const ids = [...new Set(metricIds as number[])];
  if (!ids.length || ids.length > SPREADSHEET_METRICS) throw new Refused(`Pick between 1 and ${SPREADSHEET_METRICS} Metrics.`);
  const visible = await visibleMetricIdsStrict(actor.workspaceId, actor.personId, await getMetrics(actor.workspaceId));
  // The same words for a Metric that is not there and one the person may not see.
  if (!ids.every((id) => visible.has(id))) throw new Forbidden("You can pick only Metrics you see.");
  const secret = newSecret();
  const { data, error } = await db().rpc("make_spreadsheet_link", {
    p_workspace: actor.workspaceId, p_person: actor.personId, p_name: called, p_metrics: ids, p_hash: secretHash(secret),
    p_limit: SPREADSHEET_LINKS_PER_PERSON, p_unused_days: SPREADSHEET_UNUSED_DAYS,
  });
  if (error) throw new Error(SAVE_FAILED);
  if (data === "off") throw new Refused("An Owner switched Spreadsheet Links off for this Workspace.");
  if (data === "not_member") throw new Forbidden("You are not a member of this Workspace.");
  if (data === "full") throw new Refused(`You have ${SPREADSHEET_LINKS_PER_PERSON} Spreadsheet Links here already. Revoke one first.`);
  await audit(actor, { kind: "spreadsheet_link.made", object: { type: "person", id: actor.personId }, details: { metrics: ids.length } });
  return { id: String(data), secret };
}

/** One of the person's own links; `metrics` names only those they still see. Never the secret. */
export type SpreadsheetLink = { id: string; name: string; madeAt: string; lastReadAt: string | null; metrics: { id: number; name: string }[] };

/** The person's own links in this Workspace, newest first. */
export async function mySpreadsheetLinks(actor: Actor): Promise<SpreadsheetLink[]> {
  assertSignedIn(actor);
  await endUnused(actor.workspaceId);
  const { data, error } = await db().from("spreadsheet_links").select("id, name, metric_ids, created_at, last_read_at").eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).order("created_at", { ascending: false });
  if (error) throw new Error(UNREAD);
  if (!data.length) return [];
  const metrics = await getMetrics(actor.workspaceId);
  const visible = await visibleMetricIdsStrict(actor.workspaceId, actor.personId, metrics);
  const names = new Map(metrics.filter((m) => visible.has(m.id)).map((m) => [m.id, m.name]));
  return data.map((l) => ({
    id: l.id as string, name: l.name as string, madeAt: l.created_at as string, lastReadAt: (l.last_read_at as string | null) ?? null,
    metrics: (l.metric_ids as (number | string)[]).map(Number).filter((id) => names.has(id)).map((id) => ({ id, name: names.get(id)! })),
  }));
}

/** Who has a link: no address, no name of the link and no Metric, which are the person's own. */
export type SpreadsheetLinkHolder = { id: string; personId: string; person: string; madeAt: string; lastReadAt: string | null };

/** Every link of the Workspace, for Owners and Admins, so they can revoke one. */
export async function listSpreadsheetLinks(actor: Actor): Promise<SpreadsheetLinkHolder[]> {
  assertSignedIn(actor);
  if (actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("Only Owners and Admins see who has a Spreadsheet Link.");
  await endUnused(actor.workspaceId);
  const { data, error } = await db().from("spreadsheet_links").select("id, person_id, created_at, last_read_at, profiles(name)").eq("workspace_id", actor.workspaceId).order("created_at", { ascending: false });
  if (error) throw new Error(UNREAD);
  return (data as unknown as { id: string; person_id: string; created_at: string; last_read_at: string | null; profiles: { name: string } | null }[])
    .map((l) => ({ id: l.id, personId: l.person_id, person: l.profiles?.name ?? "", madeAt: l.created_at, lastReadAt: l.last_read_at }));
}

/** Revokes a link for good: one's own, or anyone's by an Owner or Admin. */
export async function revokeSpreadsheetLink(actor: Actor, id: unknown): Promise<void> {
  assertSignedIn(actor);
  refuseInDemo(actor);
  if (typeof id !== "string" || !UUID.test(id)) return;
  let gone = db().from("spreadsheet_links").delete().eq("workspace_id", actor.workspaceId).eq("id", id);
  // Someone else's is not found rather than refused, so an id tells nothing.
  if (actor.role !== "owner" && actor.role !== "admin") gone = gone.eq("person_id", actor.personId);
  const { data, error } = await gone.select("person_id");
  if (error) throw new Error(SAVE_FAILED);
  const personId = data[0]?.person_id as string | undefined;
  if (personId) await audit(actor, { kind: "spreadsheet_link.revoked", object: { type: "person", id: personId }, details: { own: personId === actor.personId } });
}

/** Whether this Workspace allows Spreadsheet Links. */
export async function spreadsheetLinksOn(actor: Actor): Promise<boolean> {
  assertSignedIn(actor);
  const data = await workspaceSettingsOf(actor.workspaceId);
  if (!data) throw new Error(UNREAD);
  return !data.spreadsheet_links_off;
}

/** An Owner switches Spreadsheet Links on or off; off ends every address of the Workspace (a trigger). */
export async function setSpreadsheetLinks(actor: Actor, on: boolean): Promise<void> {
  assertSignedIn(actor);
  refuseInDemo(actor);
  if (actor.role !== "owner") throw new Forbidden("Only an Owner switches Spreadsheet Links on or off.");
  if (actor.checkOnly) return;
  const { count, error: unread } = await db().from("spreadsheet_links").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId);
  if (unread) throw new Error(SAVE_FAILED);
  const { data, error } = await db().from("workspaces").update({ spreadsheet_links_off: !on }).eq("id", actor.workspaceId).eq("spreadsheet_links_off", Boolean(on)).select("id");
  settingsChanged();
  if (error) throw new Error(SAVE_FAILED);
  if (data.length) await audit(actor, { kind: "spreadsheet_link.switched", object: { type: "workspace", id: actor.workspaceId }, details: { on: Boolean(on), ended: on ? 0 : (count ?? 0) } });
}

/** What a read of an address gets. */
export type SpreadsheetRead = { status: "ok"; csv: string } | { status: "not_found" } | { status: "rate_limited" };

const NOT_FOUND: SpreadsheetRead = { status: "not_found" };

/** Whether the person may use the Workspace at this moment; throws when that cannot be told. */
async function mayUse(workspaceId: string, personId: string): Promise<boolean> {
  const [member, workspace, account, deletion, blocked] = await Promise.all([
    db().from("memberships").select("role").eq("workspace_id", workspaceId).eq("user_id", personId).maybeSingle(),
    db().from("workspaces").select("trial_ends_at, closed_by_admin_at, spreadsheet_links_off").eq("id", workspaceId).maybeSingle(),
    db().from("account_deletions").select("person_id").eq("person_id", personId).not("confirmed_at", "is", null).limit(1),
    db().from("workspace_deletions").select("workspace_id").eq("workspace_id", workspaceId).limit(1),
    personBlockedIn(personId, workspaceId),
  ]);
  if (member.error || workspace.error || account.error || deletion.error) throw new Error(UNREAD);
  const w = workspace.data;
  if (!member.data || !w || blocked || account.data.length || deletion.data.length) return false;
  const trialOver = w.trial_ends_at !== null && new Date(w.trial_ends_at as string).getTime() <= Date.now();
  return workspaceId !== DEMO_WORKSPACE_ID && !trialOver && !w.closed_by_admin_at && !w.spreadsheet_links_off;
}

type Line = { start: string; period: string; value: number; status: string };

/** The file of the picked Metrics as the person sees them now: in picked order, each oldest first. A Metric that is gone
 * or that they do not see has no line and is not named. */
async function spreadsheetCsv(workspaceId: string, personId: string, picked: number[]): Promise<string> {
  const metrics = await getMetrics(workspaceId);
  const visible = await visibleMetricIdsStrict(workspaceId, personId, metrics);
  const byId = new Map(metrics.map((m) => [m.id, m]));
  const shown = picked.filter((id) => visible.has(id)).map((id) => byId.get(id)).filter((m): m is Metric => Boolean(m));
  const ids = shown.map((m) => m.id);
  const lines = [SPREADSHEET_HEADER];
  if (ids.length) {
    // A Total is worked out for what this person sees; only the series of the shown Metrics go into the file.
    const series = await getSeriesOf(workspaceId, metrics, ids, {}, { sees: (id) => visible.has(id) });
    const condensed = await condensedFor(workspaceId, ids, "display", UNREAD);
    const unapproved = await unapprovedTotals(workspaceId, shown.map((metric) => ({ metric, points: series[metric.slug] ?? [] })));
    for (const m of shown) {
      // Read after the values, so a value that arrived while they were read is not written as final.
      const states = await allRows<{ period_start: string; state: string; so_far: boolean }>((from, to) => mustRead(db().from("period_states").select("period_start, state, so_far").eq("workspace_id", workspaceId).eq("metric_id", m.id).in("state", [...NOT_FINAL_STATES]).order("period_start").range(from, to), UNREAD));
      const stateOf = new Map(states.map((s) => [s.period_start, s]));
      const waiting = new Set(unapproved[m.id] ?? []);
      const spans = condensed[m.id] ?? [];
      const rows: Line[] = (series[m.slug] ?? []).filter((p) => !inCondensed(spans, p.period)).map((p) => {
        const s = stateOf.get(p.period);
        // A Total is added up here: 15 digits drop the binary noise (0.1 + 0.2). A stored value is served as it is.
        const value = m.formula ? Number(p.value.toPrecision(15)) : p.value;
        return { start: p.period, period: m.period, value, status: valueStateWords(waiting.has(p.period) ? "approval" : s?.state, s?.so_far) };
      });
      for (const c of spans) {
        const value = valueOfParts(m.aggregation, [partOfCondensed(c)], c.of);
        // Only finished periods are ever condensed, so a Condensed Value is final.
        if (value !== undefined) rows.push({ start: c.period, period: c.into, value, status: valueStateWords(null) });
      }
      rows.sort((a, b) => a.start.localeCompare(b.start));
      for (const r of rows.slice(-SPREADSHEET_PERIODS)) {
        lines.push([textCell(m.name), textCell(m.unit ?? ""), r.period, r.start.slice(0, 10), storedValueCell(r.value), r.status].join(","));
      }
    }
  }
  return `${lines.join("\r\n")}\r\n`;
}

/** One read of an address, authorised by the secret alone. Every reason for not answering is the same "not found". */
export async function readSpreadsheetLink(secret: unknown): Promise<SpreadsheetRead> {
  if (!isSecret(secret)) return NOT_FOUND;
  const { data, error } = await db().rpc("read_spreadsheet_link", { p_hash: secretHash(secret), p_limit: SPREADSHEET_READS_PER_HOUR, p_unused_days: SPREADSHEET_UNUSED_DAYS });
  if (error) throw new Error(UNREAD);
  const link = (data as { workspace_id: string; person_id: string; metric_ids: (number | string)[]; allowed: boolean }[])[0];
  if (!link || !(await mayUse(link.workspace_id, link.person_id))) return NOT_FOUND;
  // A held Workspace serves only the links its testers made for themselves (spec 0136).
  if (await holdsBack(link.workspace_id, "spreadsheet_link", { recipientId: link.person_id })) return NOT_FOUND;
  // After the checks, so an address that has ended never answers as anything but not found.
  if (!link.allowed) return { status: "rate_limited" };
  return { status: "ok", csv: await spreadsheetCsv(link.workspace_id, link.person_id, link.metric_ids.map(Number)) };
}
