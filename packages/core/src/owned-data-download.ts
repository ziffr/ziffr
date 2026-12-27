// "Download what you own in <Workspace>" (issue #2946; GLOSSARY: Personal Data Download, Workspace Export): while a Workspace
// waits to be deleted with its only Owner's account, each person in it can take what they own. Per Metric they own: its
// definition and the whole history of its values with periods and notes, as one JSON file or one CSV per Metric; and the
// names of the dashboards and decks they own with their Metrics. A Guest gets only the values they submitted themselves.
// It reuses the checks of the Personal Data Download (a sign-in from the last 10 minutes, an audit line recorded before
// counting, three an hour). Only for a Workspace that is closing, and only to someone who belongs to it.
// Security: whose data is decided by the session alone; nothing of another person's Metrics is read; the file is not stored.
import { Forbidden, Refused } from "./actor";
import { db } from "./db";
import { recordInstallationEventStrict } from "./installation-admins";
import { closingWorkspacesOf } from "./account-and-workspaces-deletion";
import { assertOwnAccount, DATA_DOWNLOADS_PER_HOUR, DataDownloadLimit, type Myself } from "./personal-data";
import { visibleMetricIdsStrict } from "./access";
import { combinesValues } from "./metric-choices";
import { openRows } from "./sealed-columns";
import { getMetrics, getObservations } from "./workspace-data";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AUDIT_KIND = "person.owned_downloaded";
const FAILED = "Ziffr could not make your file. Try again.";
/** The most values one file holds, so a download never needs more than a bounded amount of memory. */
export const OWNED_VALUES_PER_FILE = 200_000;
const TOO_MANY = `There are more than ${OWNED_VALUES_PER_FILE.toLocaleString("en-GB")} values to put in one file. Download one Metric at a time as a CSV file; each holds up to ${OWNED_VALUES_PER_FILE.toLocaleString("en-GB")} values.`;

/** A cell of a CSV: quoted, and a leading = + - @ made harmless so a spreadsheet never runs it as a formula. */
const cell = (v: unknown, number = false): string => {
  let t = v === null || v === undefined ? "" : String(v);
  // A plain number such as -5 stays what it is; only text is made harmless.
  const plain = number && (typeof v === "number" ? Number.isFinite(v) : /^-?\d+(\.\d+)?$/.test(t));
  if (!plain && /^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return `"${t.replace(/"/g, '""')}"`;
};

/** The file: its name, its type and its bytes as text. */
export type OwnedFile = { filename: string; contentType: string; body: string };

/** The Workspaces this person may download from (those closing, that they belong to), for the notice and the page. */
export async function ownedDownloadsOpenTo(personId: string) { return closingWorkspacesOf(personId); }

/** Makes the file for one closing Workspace: the JSON of everything the person owns there, or, with `metricId`, one CSV. */
export async function downloadOwnedInWorkspace(me: Myself, input: { workspaceId: unknown; metricId?: unknown }, options: { sessionStartedAt: Date | null; now?: Date }): Promise<OwnedFile> {
  const { personId, now } = await assertOwnAccount(me, options);
  const ws = typeof input.workspaceId === "string" && UUID.test(input.workspaceId) ? input.workspaceId : null;
  if (!ws) throw new Forbidden("There is nothing to download here.");
  const open = (await closingWorkspacesOf(personId)).find((w) => w.workspaceId === ws);
  if (!open) throw new Forbidden("There is nothing to download here.");
  const { data: mine, error: unread } = await db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", personId).maybeSingle();
  if (unread) throw new Error(FAILED);
  if (!mine) throw new Forbidden("There is nothing to download here.");
  // Recorded before it is counted, so requests that arrive together count each other.
  await recordInstallationEventStrict(personId, AUDIT_KIND, ws);
  const { count, error: uncounted } = await db().from("installation_audit_events").select("id", { count: "exact", head: true })
    .eq("actor_id", personId.slice(0, 64)).eq("kind", AUDIT_KIND).gte("at", new Date(now.getTime() - 3_600_000).toISOString());
  if (uncounted || count === null) throw new Error(FAILED);
  if (count > DATA_DOWNLOADS_PER_HOUR) throw new DataDownloadLimit();

  const guest = mine.role === "guest";
  const metrics = await getMetrics(ws);
  const owned = guest ? [] : metrics.filter((m) => m.owner_id === personId);
  const ownedIds = owned.map((m) => m.id);
  const wanted = input.metricId !== undefined && input.metricId !== null && input.metricId !== "" ? [Number(input.metricId)].filter((id) => ownedIds.includes(id)) : ownedIds;
  // Counted before anything is read: a file of more values than the cap is refused with a sentence, never cut silently.
  const counted = async (narrow: (q: any) => any): Promise<number> => { // eslint-disable-line @typescript-eslint/no-explicit-any
    const { count: n, error: e } = await narrow(db().from("observations").select("id", { count: "exact", head: true }).eq("workspace_id", ws));
    if (e || n === null) throw new Error(FAILED);
    return n as number;
  };
  if (wanted.length && (await counted((q) => q.in("metric_id", wanted))) > OWNED_VALUES_PER_FILE) throw new Refused(TOO_MANY);
  if (guest && (await counted((q) => q.eq("submitter_id", personId))) > OWNED_VALUES_PER_FILE) throw new Refused(TOO_MANY);
  const values = wanted.length ? await getObservations(ws, wanted, undefined, { forExport: true }) : [];
  // A Guest (or Contact) takes only the values they sent themselves, on any Metric; chosen in the query, not in memory.
  // A figure made from several people's values (Add up, Average, Min, Max) is not one they sent, so it is left out.
  const single = new Set(metrics.filter((m) => !combinesValues(m)).map((m) => m.id));
  const own = guest ? (await getObservations(ws, undefined, personId, { forExport: true })).filter((o) => single.has(o.metric_id)) : [];
  type NoteRow = { metric_id: number; period_start: string; kind: string; words: string | null };
  const noteRows: { data: NoteRow[] | null; error: unknown } = ownedIds.length ? await db().from("value_notes").select("metric_id, period_start, kind, words").in("metric_id", ownedIds) : { data: [], error: null };
  if (noteRows.error) throw new Error(FAILED);
  const notes = await openRows("value_notes", ws, noteRows.data);
  const notesOf = (metricId: number, period: string) => notes.filter((n) => n.metric_id === metricId && n.period_start === period).map((n) => String(n.words ?? "")).filter(Boolean);

  if (input.metricId !== undefined && input.metricId !== null && input.metricId !== "") {
    const id = Number(input.metricId);
    const m = owned.find((x) => x.id === id);
    if (!Number.isInteger(id) || !m) throw new Forbidden("There is nothing to download here.");
    const lines = [["Period", "Value", "Notes"].map((h) => cell(h)).join(",")];
    for (const o of values.filter((v) => v.metric_id === id)) lines.push([cell(o.period_start), cell(o.value, true), cell(notesOf(id, o.period_start).join(" | "))].join(","));
    return { filename: `${m.slug || `metric-${id}`}.csv`, contentType: "text/csv; charset=utf-8", body: lines.join("\r\n") + "\r\n" };
  }

  type NamedRow = { id: number; name: string };
  const { data: dashRows, error: e1 }: { data: NamedRow[] | null; error: unknown } = guest ? { data: [], error: null } : await db().from("dashboards").select("id, name").eq("workspace_id", ws).eq("owner_id", personId);
  const { data: deckRows, error: e2 }: { data: NamedRow[] | null; error: unknown } = guest ? { data: [], error: null } : await db().from("decks").select("id, name").eq("workspace_id", ws).eq("owner_id", personId);
  if (e1 || e2) throw new Error(FAILED);
  const dashboards = await openRows("dashboards", ws, dashRows);
  const decks = deckRows ?? [];
  const widgets = dashboards.length ? await db().from("widgets").select("dashboard_id, metric_ids").in("dashboard_id", dashboards.map((d) => d.id)) : { data: [], error: null };
  if (widgets.error) throw new Error(FAILED);
  // A Metric is named only if the person sees it right now: a dashboard they own may show another person's Metric they cannot see.
  const seen = await visibleMetricIdsStrict(ws, personId, metrics);
  const nameOf = new Map(metrics.filter((m) => seen.has(m.id) || m.owner_id === personId).map((m) => [m.id, m.name]));
  const file = {
    about: { file: "What you own in a Workspace that is going to be deleted", made: now.toISOString(), workspace: open.name, deletedOn: open.runAt, holds: guest ? "The values you sent yourself." : "The Metrics you own with their definitions and the whole history of their values and notes, and the dashboards and decks you own." },
    metrics: owned.map((m) => ({
      name: m.name, unit: m.unit, period: m.period, targetMin: m.target_min, targetMax: m.target_max, howItIsDefined: m.calculation_note ?? m.description ?? null,
      values: values.filter((v) => v.metric_id === m.id).map((o) => ({ period: o.period_start, value: o.value, notes: notesOf(m.id, o.period_start) })),
    })),
    yourValues: own.map((o) => ({ metric: nameOf.get(o.metric_id) ?? "A Metric", period: o.period_start, value: o.value })),
    dashboards: dashboards.map((d) => ({ name: d.name, metrics: [...new Set((widgets.data ?? []).filter((w) => w.dashboard_id === d.id).flatMap((w) => (w.metric_ids as number[] | null) ?? []))].map((id) => nameOf.get(id) ?? "A Metric") })),
    decks: decks.map((d) => ({ name: d.name })),
  };
  return { filename: "what-you-own.json", contentType: "application/json; charset=utf-8", body: JSON.stringify(file, null, 2) };
}
