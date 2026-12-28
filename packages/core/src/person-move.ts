// Person Move (GLOSSARY: Person Move; spec 0111 ticket 9): a person exports THEIR OWN settings as a small file and reads
// it back into their own account on another Installation. It carries, Workspace by Workspace: the person's Delivery
// Preferences, Alerts, the names of their Personal Webhooks and Starter Kit Drafts, and the Role they hold. The format and
// its checks live in @ziffr/pack (person-move.ts); this module decides who may and what is made.
// Security: only the person themselves (`Myself`, never a key, an Access Key's creator, an assistant or another person:
// there is no person to pass besides the one signed in), after a sign-in from the last 10 minutes. No sign-in method,
// secret, token, Webhook address, email address or phone number is read into the file, and no value, Metric or
// Workspace content travels (that is the Workspace Export): only the names of Workspaces and of Metrics the person may
// see today. The import is a dry run first (it writes nothing); making anything needs the digest of the file (the one in
// its header, which the report carries), so only an unchanged file is read. That proves the file is the one checked, not
// that a check happened, and it is not tied to a person or a time: the sign-in of the last 10 minutes does that. Nothing sends: Alerts arrive paused, Webhooks are only listed to be
// made again, chat channels are not connected and a Delivery Preference for one is not set.
import type { PersonMoveAlert, PersonMoveBody, PersonMoveWorkspace } from "@ziffr/pack/person-move";
import { checkPersonMove, writePersonMove } from "@ziffr/pack/person-move";
import { Forbidden, type Actor } from "./actor";
import { visibleMetricIdsStrict } from "./access";
import { AlertRefused, createAlert, listMyAlerts, updateAlert } from "./alerts";
import { AlertNotPausedError } from "./workspace-import-after";
import type { AlertCondition } from "./alert-rules";
import { DataDownloadLimit, DataSignInTooOld, assertOwnAccount, type Myself } from "./personal-data";
import { db } from "./db";
import { ownWays } from "./own-ways";
import { recordInstallationEventStrict } from "./installation-admins";
import { listPackDrafts } from "./pack-drafts";
import { setPreference } from "./questions";
import { MAX_KIT_FAVOURITES, storedKitFavourites, storeKitFavourite } from "./kit-favourites";
import { DEMO_WORKSPACE_ID } from "./team";
import { trialStatus } from "./trial-end";
import { getMetrics } from "./workspace-data";
import type { ConnectorId } from "./connectors/index";

/** The most Person Moves one person starts in an hour: a stolen session cannot pull the file again and again. */
export const PERSON_MOVES_PER_HOUR = 3;
const EXPORT_AUDIT = "person.move_exported";
const IMPORT_AUDIT = "person.move_imported";
const FAILED = "Ziffr could not do that. Try again.";
/** The Ziffr release written into a file; only a label for the person. */
const ZIFFR_VERSION = process.env.npm_package_version && /^[0-9]+\.[0-9]+\.[0-9]+/.test(process.env.npm_package_version) ? process.env.npm_package_version.split(/[^0-9.]/)[0]! : "0.0.0";

/** The person has not signed in within the last 10 minutes: they sign in again, then do it. */
export class PersonMoveSignInTooOld extends DataSignInTooOld {
  constructor() {
    super();
    this.message = "Sign in again to use your Person Move: it holds your own settings, so it asks for a sign-in from the last 10 minutes.";
    this.name = "PersonMoveSignInTooOld";
  }
}
/** The file was refused, or the confirmation does not belong to it. Nothing was made. */
export class PersonMoveRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PersonMoveRefused";
  }
}

type Row = Record<string, unknown>;

/** The Workspaces the person is in today and may use: not the demo, not importing, closed, being deleted or with an ended trial. */
async function placesOf(personId: string): Promise<{ id: string; name: string; role: Actor["role"] }[]> {
  const { data, error } = await db().rpc("person_workspaces", { p_person: personId });
  if (error) throw new Error(FAILED);
  const out: { id: string; name: string; role: Actor["role"] }[] = [];
  for (const ws of (data ?? []) as string[]) {
    if (ws === DEMO_WORKSPACE_ID) continue;
    const [{ data: member, error: e1 }, { data: space, error: e2 }] = await Promise.all([
      db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", personId).maybeSingle(),
      db().from("workspaces").select("name, importing_at, closed_by_admin_at, deleting_at").eq("id", ws).maybeSingle(),
    ]);
    if (e1 || e2) throw new Error(FAILED);
    if (!member || !space || space.importing_at || space.closed_by_admin_at || space.deleting_at) continue;
    if ((await trialStatus(ws))?.ended) continue;
    out.push({ id: ws, name: String(space.name), role: member.role as Actor["role"] });
  }
  return out;
}

const toAlert = (a: { metric: { name: string }; condition: AlertCondition; delivery: PersonMoveAlert["delivery"]; includeUnapproved: boolean }): PersonMoveAlert => ({
  metric: a.metric.name, kind: a.condition.kind, ...("share" in a.condition ? { level: a.condition.share } : "value" in a.condition ? { level: a.condition.value } : {}), delivery: a.delivery, includeUnapproved: a.includeUnapproved,
});
const toCondition = (a: PersonMoveAlert): AlertCondition | null => {
  if (a.kind === "missing_after_due") return a.level === undefined ? { kind: "missing_after_due" } : null;
  if (a.level === undefined) return null;
  return a.kind === "share_of_target" || a.kind === "changed_more" ? { kind: a.kind, share: a.level } : { kind: a.kind, value: a.level };
};

/**
 * Builds the person's own Person Move file: checks who asks and when they signed in, counts it against the hourly limit
 * and records in the Installation's audit that it happened (never what was in it), then reads only the person's own
 * rows. Built in memory and never stored. `sessionStartedAt` is the start of the very session asking.
 */
export async function exportPersonMove(me: Myself, options: { sessionStartedAt: Date | null; now?: Date }): Promise<{ filename: string; text: string }> {
  const { personId, now } = await assertOwnAccount(me, options, () => new PersonMoveSignInTooOld());
  // Recorded before it is counted, so requests that arrive together count each other.
  await recordInstallationEventStrict(personId, EXPORT_AUDIT, personId);
  const { count, error: uncounted } = await db().from("installation_audit_events").select("id", { count: "exact", head: true })
    .eq("actor_id", personId).eq("kind", EXPORT_AUDIT).gte("at", new Date(now.getTime() - 3_600_000).toISOString());
  if (uncounted || count === null) throw new Error(FAILED);
  if (count > PERSON_MOVES_PER_HOUR) throw new DataDownloadLimit();
  const workspaces: PersonMoveWorkspace[] = [];
  let offered = 0;
  // Two Workspaces of one name cannot be told apart when the file is read back, so neither is written: one wrong guess
  // would put settings into the wrong Workspace.
  const all = await placesOf(personId);
  const nameCount = new Map<string, number>();
  for (const p of all) nameCount.set(p.name.toLowerCase(), (nameCount.get(p.name.toLowerCase()) ?? 0) + 1);
  const ambiguous = all.filter((p) => nameCount.get(p.name.toLowerCase())! > 1).length;
  for (const place of all.filter((p) => nameCount.get(p.name.toLowerCase()) === 1)) {
    const actor: Actor = { personId, workspaceId: place.id, role: place.role };
    // What they hear by there: their override, else their account-wide choice (own-ways.ts).
    const prefs = await ownWays(place.id, personId);
    const { data: hooks, error: e2 } = await db().from("webhooks").select("name").eq("workspace_id", place.id).eq("owner_id", personId).order("created_at");
    if (e2) throw new Error(FAILED);
    const byKind = new Map<string, string[]>();
    for (const r of prefs as Row[]) byKind.set(r.kind as string, [...(byKind.get(r.kind as string) ?? []), r.connector as string]);
    const mine = await listMyAlerts(actor, undefined, { offered: true });
    offered += mine.filter((a) => a.offered).length;
    const drafts = await listPackDrafts(actor).catch((e) => { if (e instanceof Forbidden) return []; throw e; });
    workspaces.push({
      name: place.name, role: place.role,
      deliveryPreferences: [...byKind].filter(([k]) => ["question", "task", "reminder", "update"].includes(k)).map(([kind, ways]) => ({ kind: kind as "question", ways })),
      alerts: mine.filter((a) => !a.offered).map(toAlert),
      personalWebhooks: ((hooks ?? []) as Row[]).map((h) => String(h.name)),
      starterKitDrafts: drafts.filter((d) => d.name).map((d) => ({ name: d.name!, ...(d.version ? { version: d.version } : {}) })),
    });
  }
  const favouriteStarterKits = await storedKitFavourites(personId);
  const body: PersonMoveBody = {
    kind: "person", workspaces, ...(favouriteStarterKits.length ? { favouriteStarterKits } : {}),
    leftOut: [
      { what: "Sign-in methods, passwords, passkeys and second factors", count: 0 },
      { what: "Addresses and secrets of Personal Webhooks, Access Keys, calendar and spreadsheet links", count: 0 },
      { what: "Connections to Slack, Telegram, Teams and WhatsApp", count: 0 },
      { what: "Alerts on Offered Metrics of other Workspaces", count: offered },
      { what: "Workspaces whose name another Workspace of yours shares (the file could not tell them apart)", count: ambiguous },
      { what: "Values, Metrics and every other content of a Workspace (that is the Workspace Export)", count: 0 },
    ],
  };
  const text = writePersonMove(body, { ziffr: ZIFFR_VERSION, exportedAt: now.toISOString() });
  return { filename: `ziffr-person-move-${now.toISOString().replace(/T.*$/, "")}.json`, text };
}

// -----------------------------------------------------------------------------------------------------------------------
// The import.

/** What the dry run says about one Workspace of the file, and what the import will do there. */
export type PersonMoveWorkspaceReport = {
  name: string;
  /** Whether the person is in a Workspace of this name here; when not, nothing of it is made. */
  here: boolean;
  /** The Role the person had there and the Role they have here: shown, never changed (an Owner invites; the file grants nothing). */
  roleThere: PersonMoveWorkspace["role"];
  roleHere: Actor["role"] | null;
  deliveryPreferencesToSet: number;
  /** Delivery Preferences left for the person to choose again: a chat channel is connected here first, or they already chose here. */
  deliveryPreferencesToChoose: number;
  alertsToMake: number;
  alertsAlreadyThere: number;
  /** Alerts on a Metric of that name this person does not see here, or that this Workspace refuses. */
  alertsLeftOut: number;
  /** Names only, to be made again by hand: a Personal Webhook needs its address and secret, a Starter Kit Draft its document. */
  personalWebhooksToMakeAgain: string[];
  starterKitDraftsToMakeAgain: string[];
};
/** The dry run's answer: one entry per Workspace of the file, and the digest the confirm must send back. */
export type PersonMoveReport = { digest: string; workspaces: PersonMoveWorkspaceReport[]; /** How many Favourite Starter Kits the import marks. */ favouritesToMark: number; leftOut: PersonMoveBody["leftOut"] };

type Step = { actor: Actor; prefs: { kind: "question" | "task" | "reminder" | "update"; ways: ConnectorId[] }[]; alerts: { metricId: number; condition: AlertCondition; delivery: "usual" | "email"; includeUnapproved: boolean }[] };

/** The one reading of the file against this Installation, shared by the dry run and the import so they cannot disagree. */
async function plan(personId: string, file: Uint8Array | string): Promise<{ report: PersonMoveReport; steps: Step[]; favourites: string[] }> {
  const checked = checkPersonMove(file);
  if (!checked.ok) throw new PersonMoveRefused(checked.problems.slice(0, 5).map((p) => `${p.line ? `line ${p.line}: ` : ""}${p.path ? `${p.path} ` : ""}${p.message}`).join("\n"));
  // A name that two of the person's Workspaces share is never applied to either.
  const places = new Map<string, Awaited<ReturnType<typeof placesOf>>[number] | null>();
  for (const p of await placesOf(personId)) places.set(p.name.toLowerCase(), places.has(p.name.toLowerCase()) ? null : p);
  const reports: PersonMoveWorkspaceReport[] = [];
  const steps: Step[] = [];
  for (const w of checked.body.workspaces) {
    const place = places.get(w.name.toLowerCase()) ?? undefined;
    const report: PersonMoveWorkspaceReport = { name: w.name, here: !!place, roleThere: w.role, roleHere: place?.role ?? null, deliveryPreferencesToSet: 0, deliveryPreferencesToChoose: 0, alertsToMake: 0, alertsAlreadyThere: 0, alertsLeftOut: 0, personalWebhooksToMakeAgain: w.personalWebhooks, starterKitDraftsToMakeAgain: w.starterKitDrafts.map((d) => d.name) };
    reports.push(report);
    if (!place) { report.deliveryPreferencesToChoose = w.deliveryPreferences.length; report.alertsLeftOut = w.alerts.length; continue; }
    const actor: Actor = { personId, workspaceId: place.id, role: place.role };
    const step: Step = { actor, prefs: [], alerts: [] };
    // Delivery: only email is set (no connection is needed); a way that needs a chat channel waits until the person connects it here; never over a choice made here.
    const chosen = new Set((await ownWays(place.id, personId)).map((r) => r.kind));
    for (const d of w.deliveryPreferences) {
      if (chosen.has(d.kind) || !d.ways.length || d.ways.some((x) => x !== "email")) report.deliveryPreferencesToChoose++;
      else { step.prefs.push({ kind: d.kind, ways: ["email" as ConnectorId] }); report.deliveryPreferencesToSet++; }
    }
    const metrics = await getMetrics(place.id);
    const seen = await visibleMetricIdsStrict(place.id, personId, metrics);
    const byName = new Map<string, number[]>();
    for (const m of metrics) if (seen.has(m.id) && !m.archived_at) byName.set(m.name.toLowerCase(), [...(byName.get(m.name.toLowerCase()) ?? []), m.id]);
    const there = await listMyAlerts(actor);
    for (const a of w.alerts) {
      const ids = byName.get(a.metric.toLowerCase());
      const condition = toCondition(a);
      // A name that is not one Metric here is left out: never a guess.
      if (!condition || ids?.length !== 1) { report.alertsLeftOut++; continue; }
      const same = there.some((t) => t.metric.id === ids[0] && JSON.stringify(t.condition) === JSON.stringify(condition));
      if (same) { report.alertsAlreadyThere++; continue; }
      step.alerts.push({ metricId: ids[0]!, condition, delivery: a.delivery === "email" ? "email" : "usual", includeUnapproved: a.includeUnapproved });
      report.alertsToMake++;
    }
    steps.push(step);
  }
  const mine = new Set(await storedKitFavourites(personId));
  const favourites = [...new Set(checked.body.favouriteStarterKits ?? [])].filter((id) => !mine.has(id)).slice(0, Math.max(0, MAX_KIT_FAVOURITES - mine.size));
  return { report: { digest: checked.digest, workspaces: reports, favouritesToMark: favourites.length, leftOut: checked.body.leftOut }, steps, favourites };
}

/** Who may read a file back: the same person after a recent sign-in, never a key. */
async function ownImporter(me: Myself, options: { sessionStartedAt: Date | null; now?: Date }): Promise<string> {
  return (await assertOwnAccount(me, options, () => new PersonMoveSignInTooOld())).personId;
}

/** The dry run: checks the file and says what the import would do here. Writes nothing. */
export async function previewPersonMove(me: Myself, file: Uint8Array | string, options: { sessionStartedAt: Date | null; now?: Date }): Promise<PersonMoveReport> {
  const personId = await ownImporter(me, options);
  return (await plan(personId, file)).report;
}

/**
 * Reads the file back into the person's own account. `confirm` must be the digest of this file (as the dry run reports it),
 * so only the unchanged file is read; it does not prove that the person looked at the report. Alerts are made and paused at once (one that cannot be paused is
 * taken back); nothing is sent. Answers what was made.
 */
export async function importPersonMove(me: Myself, file: Uint8Array | string, options: { confirm: string; sessionStartedAt: Date | null; now?: Date }): Promise<{ report: PersonMoveReport; made: { deliveryPreferences: number; alerts: number; refused: number } }> {
  const personId = await ownImporter(me, options);
  const { report, steps, favourites } = await plan(personId, file);
  if (typeof options.confirm !== "string" || options.confirm !== report.digest) throw new PersonMoveRefused("Check the report first and confirm it: the file changed since.");
  const made = { deliveryPreferences: 0, alerts: 0, refused: 0 };
  for (const s of steps) {
    for (const p of s.prefs) { await setPreference(s.actor, personId, p.kind, p.ways[0]!); made.deliveryPreferences++; }
    for (const a of s.alerts) {
      let id: number;
      try {
        id = await createAlert(s.actor, { metricId: a.metricId, condition: a.condition, delivery: a.delivery, includeUnapproved: a.includeUnapproved });
      } catch (e) {
        if (e instanceof AlertRefused || e instanceof Forbidden) { made.refused++; continue; }
        throw e;
      }
      try {
        await updateAlert(s.actor, id, { paused: true });
      } catch (e) {
        const { error } = await db().from("alerts").delete().eq("id", id).eq("workspace_id", s.actor.workspaceId).eq("person_id", personId);
        // Neither paused nor taken back: a fault that stops the import, never a refusal that leaves one Alert out.
        if (error) throw new AlertNotPausedError();
        throw e;
      }
      made.alerts++;
    }
  }
  for (const id of favourites) await storeKitFavourite(personId, id);
  await recordInstallationEventStrict(personId, IMPORT_AUDIT, personId);
  return { report, made };
}
