// Importing a Workspace Export into a new Workspace (spec 0040, ticket 9; GLOSSARY: Workspace Export, Workspace Key,
// Import, Invitation): a job that reads the file twice. The first pass checks all of it, writing nothing: every line
// against the format, the sizes and counts against what this Installation allows. The second creates the Workspace,
// marked as importing, and writes into it through the core's ordinary operations, so every rule of the app applies and
// everything sensitive is sealed again under the new Workspace's own key; no ciphertext, wrapped key or key id is in
// the file or reaches it. A failure at any point deletes the Workspace with its key, so nothing half-made is left.
// Security: the file is untrusted whoever made it (AGENTS rule 4). The reader stops at the first problem and lets go
// of the input however reading ends. A label of the file is never a database id: it is replaced through a map that
// throws on a label it does not hold and never falls back to the label itself. Nothing from the file reaches a query
// as anything but a bound value; its names and titles are kept as data (the pages escape them, the emails quote them
// after fixed text). The job runs only on an Installation that is not hosted Ziffr, for a person who may make a
// Workspace and has room for one where they are not paying, one at a time per person and two at a time on an Installation; the file is read from a temporary file the
// upload route wrote within the size limit, which is deleted however the job ends.
import { Held, writeDecision } from "./workspace-import-held";
import { settingsChanged } from "./workspace-row";
import { keepLineage } from "./lineage";
import { latestPeriodTaken } from "./forecasts";
import { periodStart, toYearStart, type Span } from "./periods";
import { importForecast } from "./forecast-values";
import { importProvisional } from "./provisional";
import { assertNoRatingOnWidget } from "./rating-widget-guard";
import { assertInstallationAdmin, type InstallationActor } from "./installation-admins";
import { assertNotMadeUp } from "./made-up-person";
import { refuseNewWorkspaceInDemoOnly } from "./demo-only";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { db } from "./db";
import { Refused, type Actor } from "./actor";
import { audit } from "./audit-log";
import { hostedByCloud } from "./installation-days";
import { settingsInEffect } from "./settings-in-effect";
import { sendingLimit } from "./sending-limit";
import { assertMayOwnDefault, defaultLimitFrom } from "./workspace-limits";
import { ensureWorkspaceKey, undoImportingWorkspace, workspaceCipher } from "./workspace-keys";
import { readVerifiedWorkspaceExport, WorkspaceExportProblem, DEFAULT_READER_LIMITS } from "./workspace-export-file";
import { knownTimeZone, setWorkspaceClock, workspaceClock, workspaceToday } from "./workspace-clock";
import { setYearStart } from "./fiscal-year";
import { featureAccess } from "./feature-access";
import { setAttainmentMethod, setWorkspaceStage } from "./workspace-settings";
import { STARTER_THEME } from "./standard-themes";
import { addAppLook, applyAppLook } from "./app-look-choice";
import { validateAppLook } from "./app-look";
import { addThemeFromFile, MAX_WORKSPACE_THEMES, setDefaultFontSet } from "./workspace-themes";
import { createGroup, setGroupMember } from "./team";
import { cleanAllowedRange, hasRange, judgeAgainstRange, type AllowedRange } from "./allowed-range";
import { readScale, takesValue, type Scale } from "./rating-scale";
import { addSubmitters, createMetric, saveSeriesRows, updateMetricDetails, type MetricEffects } from "./metrics";
import { setMetricTags } from "./tags";
import { setExpectedDays } from "./expected-feeds";
import { shareWithGroup } from "./sharing";
import { saveMetricSet } from "./dashboard-metric-set";
import { createDashboardFromBody } from "./dashboard-templates";
import { dashboardTemplateFromFile, templateSlots } from "./dashboard-template-file";
import { deckTemplateFromFile } from "./deck-template-file";
import { workflowTemplateFromFile } from "./workflow-template-file";
import { fromWorkflowTemplate } from "./team-templates";
import { makeDeckFromTemplate } from "./deck-write";
import { deckMetricIds } from "./visibility";
import { createDeck, setDeckFontSet, setDeckTheme } from "./decks";
import { saveWorkflow, setMetricWorkflow } from "./workflows";
import { restoreKits } from "./workspace-export-kits";
import { writeFormula } from "./pack-setup";
import { withSlugs } from "./pack-setup-build";
import { emptyPlan, holdInvitation, type ImportPlan } from "./workspace-import-people";
import { reserveIds } from "./sealed-columns";
import { planRows, written } from "./record-value";
import { restoreTotal } from "./total-changes";
import type { WorkspaceExportReaderLimits, WorkspaceExportRecord, HeaderRecord, KitRecord, MetricRecord, ValueRecord } from "@ziffr/pack/workspace-export";
import type { WorkflowConfig } from "./types";
import { cleanOtherNames } from "./other-names";
import { fontSet } from "./font-sets";
import { assertWorkspaceRoom, organisationOfNewWorkspace, withWorkspaceRoom } from "./workspace-allowance";
import { deleteOrganisationIfEmpty, installationIsHosted, organisationActor } from "./organisations";
import { assertMayStart } from "./trials";
import { assertPeopleRoom, PEOPLE_ALLOWANCE_CODE } from "./people-allowance";
import { refuseNewWorkspaceInShowcaseOnly } from "./showcase-switch";
import { openRows } from "./sealed-columns";
import { ReportBuilder, sumsAgree, type ImportReport } from "./workspace-import-report";
import { narrowRecords, planImport, type ImportNarrowing, type ImportSelection } from "./workspace-import-selection";
import { emptyTally, writeAlert, writeContact, writeLock, writeNote } from "./workspace-import-after";

/** The most imports running on one Installation at once: each holds a file open and writes for minutes. */
export const MAX_RUNNING_IMPORTS = 2;
/** The states of a job that is not over: the upload is coming in, the file is being checked, the Workspace is being written. */
const ACTIVE = ["uploading", "checking", "importing"];
/** Seconds without a sign of life after which a running import is taken for dead (its process stopped) and undone. */
export const STALE_SECONDS = 120;
/** Seconds a stopped import that has a checkpoint waits for its person to give the same file again, before it is undone (spec 0111 ticket 7). */
export const RESUME_WINDOW_SECONDS = 6 * 3600;
/** The checkpoint is saved at most this often, in milliseconds (a row of its own size each time). */
const CHECKPOINT_EVERY_MS = 5000;
/** Values written in one batch. */
const VALUE_BATCH = 500;
/** Target and Projection rows saved in one call (the operation takes at most 2,000). */
const SERIES_BATCH = 2000;

/** A problem with the file or with what this Installation allows, in words for the person, with its line when it has one. */
export class ImportProblem extends Error {
  constructor(message: string, readonly line: number | null = null) {
    super(message);
    this.name = "ImportProblem";
  }
}

/** Labels of one kind of record and what each became. `need` throws on a label that was never set: a label is never
 * used as an id, and a missing one is a problem of the file, never a value to fall back to. */
export class Labels<T> {
  private readonly rows = new Map<string, T>();
  constructor(private readonly what: string) {}
  /** Remembers what a label became; a label is listed once. */
  set(label: string, value: T): void {
    if (this.rows.has(label)) throw new ImportProblem(`The ${this.what} “${label}” is listed twice.`);
    this.rows.set(label, value);
  }
  /** What a label became, or a problem: the file names something it never listed. */
  need(label: string): T {
    if (!this.rows.has(label)) throw new ImportProblem(`The file names the ${this.what} “${label}”, which it never lists.`);
    return this.rows.get(label)!;
  }
  /** What a label became, or undefined: for a reference that is dropped and counted, never guessed. */
  find(label: string): T | undefined {
    return this.rows.get(label);
  }
  /** Everything remembered, in the order it was set. */
  all(): IterableIterator<T> {
    return this.rows.values();
  }
  /** Every label and what it became. */
  map(): Map<string, T> {
    return new Map(this.rows);
  }
}

/** The reader's sizes: the defaults, lowered or raised by ZIFFR_IMPORT_MAX_FILE_MB and ZIFFR_IMPORT_MAX_TEXT_MB. */
export function importLimits(env: Record<string, string | undefined> = process.env): WorkspaceExportReaderLimits {
  const mb = (name: string, fallback: number) => {
    const n = Number(env[name]);
    return Number.isInteger(n) && n >= 1 && n <= 100_000 ? n * 1024 * 1024 : fallback;
  };
  return { fileBytes: mb("ZIFFR_IMPORT_MAX_FILE_MB", DEFAULT_READER_LIMITS.fileBytes), textBytes: mb("ZIFFR_IMPORT_MAX_TEXT_MB", DEFAULT_READER_LIMITS.textBytes) };
}

/** Whether this Installation takes imports: any that is not hosted Ziffr (a new Workspace there is a trial). */
export const importOffered = (env: Record<string, string | undefined> = process.env): boolean => !hostedByCloud(env);

/** What an import did, as counts the progress page shows. Never a name or a number from the file. */
export type ImportCounts = Partial<Record<"groups" | "themes" | "looks" | "people" | "metrics" | "totals" | "dashboards" | "decks" | "workflows" | "shares" | "targets" | "projections" | "values", number>> & {
  /** Values of a period that has not begun that are no forecast, or further ahead than a forecast is taken (spec 0131). */
  futureValuesSkipped?: number;
  /** Values of Derived Metrics, which are computed and take none. */
  derivedValuesSkipped?: number;
  /** Values of Ratings that are no Step of the Scale or carry a breakdown: a Rating holds Steps only, so they are left out (spec 0122). */
  ratingValuesSkipped?: number;
  /** Targets of Ratings a file carried that a Rating cannot hold: one for a single period, or the end the Polarity does not use (a Rating has one Step to reach, spec 0122). */
  ratingTargetsLeftOut?: number;
  /** Tags a limit kept off their Metric. */
  tagsLeftOut?: number;
  /** Allowed ranges a file carried that were not kept (a range its own targets lie outside of). */
  rangesLeftOut?: number;
  /** Metrics of a deck that the slides Ziffr made do not show, because a deck has a largest size. */
  deckMetricsLeftOut?: number;
  /** Restored values that lie outside their Metric's Allowed range: reported, never held or changed (a restore puts back what was exported; spec 0107). */
  valuesOutsideRange?: number;
  /** Version 4 (spec 0111): what was brought in, and what a rule left out. Notes, Locks, Alerts (always paused) and Contacts (a name and an address). */
  notes?: number; locks?: number; alerts?: number; contacts?: number;
  notesLeftOut?: number; locksLeftOut?: number; alertsLeftOut?: number; contactsLeftOut?: number;
  /** Open Approvals (their value waits again), decided Approvals and Snapshots brought in, and those a rule left out. */
  approvals?: number; decisions?: number; snapshots?: number;
  approvalsLeftOut?: number; decisionsLeftOut?: number; snapshotsLeftOut?: number; valuesKeptOut?: number; figuresLeftOut?: number;
  /** Records that named something the file never lists: dropped, never guessed. */
  unknownReferences?: number;
};

/** An import as the progress page reads it. */
export type ImportStatus = {
  id: string;
  status: "uploading" | "checking" | "importing" | "done" | "failed" | "stopped";
  step: string;
  workspaceName: string | null;
  recordsDone: number;
  recordsTotal: number | null;
  counts: ImportCounts;
  problem: string | null;
  workspaceId: string | null;
  startedAt: string;
  finishedAt: string | null;
};

type JobRow = { id: string; workspace_id: string | null; created_by: string; status: ImportStatus["status"]; file_digest: string | null; checkpoint: SavedCheckpoint | null; import_group: string | null; temp_path: string | null; step: string; workspace_name: string | null; records_done: number; records_total: number | null; counts: ImportCounts; problem: string | null; started_at: string; updated_at: string; finished_at: string | null };

const statusOf = (r: JobRow): ImportStatus => ({
  id: r.id, status: r.status, step: r.step, workspaceName: r.workspace_name, recordsDone: Number(r.records_done), recordsTotal: r.records_total === null ? null : Number(r.records_total),
  counts: r.counts ?? {}, problem: r.problem, workspaceId: r.status === "done" ? r.workspace_id : null, startedAt: r.started_at, finishedAt: r.finished_at,
});

/** The words of a failure that are Ziffr's own, or null: a file's problem, a limit or a refusal. Anything else (a
 * database's text) goes to the log and never to the page. */
function wordsOf(e: unknown): string | null {
  if (e instanceof ImportProblem) return `${e.line ? `Line ${e.line}: ` : ""}${e.message}`;
  if (e instanceof WorkspaceExportProblem) return e.message;
  // The Workspace and People Allowances refuse in the words a person gets when starting a Workspace.
  if (e instanceof Refused) return e.message;
  if (e instanceof Error && e.message && (Object.getPrototypeOf(e) === Error.prototype || ["Forbidden", "LimitReached", "MetricKept", "DefaultWorkspaceTaken", "WorkflowRefused", "AlertNotPausedError"].includes(e.name))) return e.message;
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Starting a job and reading its state.

/** Claims the person's place for an import before a byte of the file is written: refused where hosted, for a person who
 * may not make a Workspace, or with an import under way already, and otherwise a job row in the state "uploading". It
 * counts against the person only, so a slow upload blocks nobody else; the Installation's limit is held when the
 * import begins. Words for the person. The upload route calls this first, then `beginImport` or `dropUpload`. */
export async function claimUpload(personId: string, operator?: InstallationActor): Promise<string> {
  // The operator branch checks the fresh Installation Admin itself, so no caller can reach it without that check.
  if (operator) await assertInstallationAdmin(operator);
  const forOperator = !!operator;
  refuseNewWorkspaceInDemoOnly();
  refuseNewWorkspaceInShowcaseOnly();
  // Only operator-import.ts passes `forOperator`, after it has checked who asks and that the person's Organisation has a paid Plan (spec 0111 ticket 8).
  if (!forOperator && !importOffered()) throw new Error("A new Workspace on hosted Ziffr is a trial: import a Workspace Export on an Installation of your own.");
  // The operator import counts the Plan itself (operator-plan.ts), on the customer's paid Organisation.
  if (!forOperator) await assertMayOwnDefault(personId);
  await endStaleImports();
  // On a hosted Installation a person at their allowance is refused before the file is sent; createPlace checks again.
  if (await installationIsHosted()) {
    const org = await organisationOfNewWorkspace(personId);
    if (org) {
      await assertMayStart(org);
      await assertWorkspaceRoom(org);
    }
  }
  // Claimed in one locked database step with the limits, so people starting at once cannot all pass them.
  const { data, error } = await db().rpc("start_workspace_import", { p_person: personId }).single<{ job: string | null; refused: string | null }>();
  if (error) throw new Error("The import could not be started.");
  if (data.refused === "mine") throw new Error("You are importing a Workspace already. Wait for it to finish.");
  if (data.refused === "busy") throw new Error("This Ziffr is receiving as many Workspace Exports as it does at once. Try again in a minute.");
  if (!data.job) throw new Error("The import could not be started.");
  return data.job;
}

/** A sign of life from an upload that is still coming in, so a stalled one goes stale quickly and an active one never does. */
export async function touchUpload(personId: string, job: string): Promise<void> {
  await db().from("workspace_imports").update({ updated_at: new Date().toISOString() }).eq("id", job).eq("created_by", personId).eq("status", "uploading");
}

/** Gives up a claimed place when the upload failed: the job ends as failed and the file, if any, is deleted. */
export async function dropUpload(personId: string, job: string, path?: string): Promise<void> {
  if (path) await removeUpload(path);
  await db().from("workspace_imports").update({ status: "failed", problem: "The upload did not arrive. Nothing was kept.", finished_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", job).eq("created_by", personId).eq("status", "uploading");
}

/** What starts an import besides the file: the reader's sizes, and the confirmation of the dry-run report the person saw (a file of version 4 starts nothing without it). */
export type ImportOptions = {
  /** One salt for all the files of one Organisation import, so their lineage labels become the same new ids (spec 0136). Made by the server, never from a browser. */
  lineageSalt?: string;
  limits?: WorkspaceExportReaderLimits;
  confirmation?: string;
  /** For the Organisation import only (never from a browser): the Organisation, made by the caller with the person as its Admin, the Workspace is made in. */
  organisationId?: string;
  /** For the Organisation import only: leave the Workspace hidden (marked importing) when it is written, so the caller can undo it with its siblings. */
  hold?: boolean;
  /** What the person ticked (spec: import by name): only these records of the file go in, the rest of the file is read and left out. Checked by the caller (parseImportSelectionHeader); absent means all of it. */
  selection?: ImportSelection;
  /** Tests only (never from a browser): how often the checkpoint is saved, in milliseconds. */
  checkpointEveryMs?: number;
  /** For the operator import only (never from a browser): the Metrics one Workspace may hold on the customer's paid Plan (null: no limit), in place of the Installation's default Workspace Limit. */
  metricLimit?: number | null;
};

/** The dry run (spec 0111 ticket 4): reads the file at `path` for a claimed place, checks everything the import checks
 * and writes nothing, then answers with the report to show. The job row is removed and the file deleted however it ends. */
export async function previewWorkspaceImport(personId: string, job: string, path: string, options: { limits?: WorkspaceExportReaderLimits; metricLimit?: number | null; selection?: ImportSelection } = {}): Promise<ImportReport> {
  await assertNotMadeUp({ personId }, "do that in a Showcase");
  const { data: began } = await db().rpc("begin_workspace_import", { p_job: job, p_person: personId, p_max: MAX_RUNNING_IMPORTS, p_temp: path.slice(0, 300) });
  try {
    if (began !== "ok") throw new Error(began === "busy" ? "This Ziffr is importing as many Workspaces as it does at once. Try again in a few minutes." : "The import could not be started.");
    return (await checkPass(path, options.limits ?? importLimits(), progressWriter(job), options.metricLimit, options.selection)).report;
  } catch (e) {
    const words = wordsOf(e);
    if (!words && !(e instanceof Error && e.message)) console.error("A dry run stopped on something unexpected:", (e as Error)?.name);
    throw words ? new Error(words) : e;
  } finally {
    await removeUpload(path);
    await db().from("workspace_imports").delete().eq("id", job).eq("created_by", personId);
  }
}

/** Starts the import of the file at `path` for a claimed place and answers at once with the job's id and a promise that
 * settles when the job ends (the upload route ignores it; tests wait for it). The file is deleted when the job ends,
 * whatever the outcome. */
export async function beginImport(personId: string, job: string, path: string, options: ImportOptions = {}): Promise<{ id: string; done: Promise<void> }> {
  await assertNotMadeUp({ personId }, "do that in a Showcase");
  // Under the lock that counts the imports that run: the Installation's limit is held now, after the file has arrived.
  const { data: began } = await db().rpc("begin_workspace_import", { p_job: job, p_person: personId, p_max: MAX_RUNNING_IMPORTS, p_temp: path.slice(0, 300) });
  if (began !== "ok") {
    await dropUpload(personId, job, path);
    throw new Error(began === "busy" ? "This Ziffr is importing as many Workspaces as it does at once. Try again in a few minutes." : "The import could not be started.");
  }
  return { id: job, done: runImport(job, personId, path, options.limits ?? importLimits(), options.confirmation, { organisationId: options.organisationId, lineageSalt: options.lineageSalt, hold: options.hold, checkpointEveryMs: options.checkpointEveryMs, metricLimit: options.metricLimit, selection: options.selection }) };
}

/** The Workspace a finished import made, or null. */
export async function importedWorkspaceId(job: string): Promise<string | null> {
  const { data } = await db().from("workspace_imports").select("workspace_id").eq("id", job).eq("status", "done").maybeSingle().throwOnError();
  return (data?.workspace_id as string | undefined) ?? null;
}

/** Claims a place and starts the import of the file at `path` in one go (for a file that is already on disk). */
export async function startWorkspaceImport(personId: string, path: string, options: ImportOptions = {}): Promise<{ id: string; done: Promise<void> }> {
  await assertNotMadeUp({ personId }, "do that in a Showcase");
  let job: string;
  try {
    job = await claimUpload(personId);
  } catch (e) {
    await removeUpload(path);
    throw e;
  }
  return beginImport(personId, job, path, options);
}

/** The reasons a resume is refused, in plain words. */
const NOT_RESUMABLE = "There is no stopped import of yours that can be continued.";

/**
 * Continues a stopped import from its checkpoint with the same file (spec 0111 ticket 7, #2772). Only the person who started the
 * import may, as a person (never an Access Key or an assistant acting through one), as the Owner of the Workspace, and only
 * while that Workspace is still marked importing: an import the sweep undid, finished or that never wrote a checkpoint (or one
 * made by an Organisation import, which is all or none) is refused. The file is given again at `path` (a place this module
 * made for an upload) and must have the very digest of the file the import started with; it is then checked from its first
 * line as on the first run (all of it is untrusted again). Values written after the last checkpoint are taken back, the rest is
 * counted against the checkpoint, and the writing goes on after it. Nothing is sent and Alerts stay paused, as on the first run.
 * The file is deleted when the job ends, whatever the outcome, and when the resume is refused (unless another person's job names that path).
 * The caller must pass only a path the server made for this person's upload, never one a browser gave: the path itself carries no person.
 */
export async function resumeWorkspaceImport(actor: Actor, job: string, path: string, options: ImportOptions = {}): Promise<{ id: string; done: Promise<void> }> {
  const refuse = async (words: string): Promise<never> => {
    // Never delete a file another person's job names (a path is not ours to remove when it is theirs): only a path no one else's job uses.
    const { data: theirs } = await db().from("workspace_imports").select("id").eq("temp_path", String(path).slice(0, 300)).neq("created_by", actor.personId).limit(1);
    // And only a file made for this person (their id is in the name): a path that names no one, or someone else, is left where it is.
    if (!theirs?.length && basename(path).startsWith(`ziffr-import-${actor.personId}.`)) await removeUpload(path);
    throw new Error(words);
  };
  if (typeof path !== "string" || dirname(path) !== tmpdir() || !UPLOAD_NAME.test(basename(path))) throw new Error("The file is not in the place an upload is kept.");
  if (actor.key !== undefined || actor.viaKey) return refuse("Only a person can continue an import, not an Access Key.");
  await assertNotMadeUp({ personId: actor.personId }, "do that in a Showcase");
  if (!/^[0-9a-f-]{36}$/i.test(String(job))) return refuse(NOT_RESUMABLE);
  // A running job whose process died is stopped by this sweep (when it kept a checkpoint) before it is read.
  await endStaleImports();
  const { data: row } = await db().from("workspace_imports").select("*").eq("id", job).eq("created_by", actor.personId).eq("held_group", false).maybeSingle();
  const j = row as JobRow | null;
  if (!j) return refuse(NOT_RESUMABLE);
  if (j.status === "failed") return refuse("That import was ended and undone, so there is nothing to continue. Start it again with the file.");
  if (j.status !== "stopped" || !j.checkpoint || !j.file_digest || !j.workspace_id || j.import_group) return refuse(NOT_RESUMABLE);
  if (actor.role !== "owner" || actor.workspaceId !== j.workspace_id) return refuse(NOT_RESUMABLE);
  const { data: member } = await db().from("memberships").select("role").eq("workspace_id", j.workspace_id).eq("user_id", actor.personId).maybeSingle();
  const { data: place } = await db().from("workspaces").select("importing_at").eq("id", j.workspace_id).maybeSingle();
  if (member?.role !== "owner" || !place?.importing_at) return refuse("That Workspace is no longer being imported, so the import cannot be continued.");
  if ((await fileDigest(path)) !== j.file_digest) return refuse("This is not the file the import started with, so it cannot be continued. Give the same file again.");
  const sealed = (j.checkpoint as unknown as { sealed?: string }).sealed;
  const text = typeof sealed === "string" ? (await workspaceCipher(j.workspace_id)).open({ table: "workspace_imports", column: "checkpoint", row: job }, sealed) : null;
  if (!text) return refuse(NOT_RESUMABLE);
  const opened = JSON.parse(text) as SavedCheckpoint;
  // Claimed under the lock that counts the imports that run, so resumes and first starts together cannot pass the Installation's limit. It
  // takes only a stopped job, so two resumes do not both run, and sets the new run token, so a stalled older process stops.
  const run = randomUUID();
  const { data: claimed, error } = await db().rpc("resume_workspace_import", { p_job: job, p_person: actor.personId, p_run: run, p_max: MAX_RUNNING_IMPORTS, p_temp: path.slice(0, 300) });
  if (claimed === "busy") return refuse("This Ziffr is importing as many Workspaces as it does at once. Try again in a few minutes.");
  if (error || claimed !== "ok") return refuse(error?.code === "23505" ? "You already have an import running. Wait until it ends." : NOT_RESUMABLE);
  return { id: job, done: runImport(job, actor.personId, path, options.limits ?? importLimits(), options.confirmation, { checkpointEveryMs: options.checkpointEveryMs }, { workspaceId: j.workspace_id, checkpoint: opened, digest: j.file_digest, run }) };
}

/** Takes back the values written after the checkpoint and counts the rest against it: what the stopped run left must be what it said. */
async function rollBackToCheckpoint(workspaceId: string, cp: SavedCheckpoint): Promise<void> {
  const { error } = await db().from("observations").delete().eq("workspace_id", workspaceId).gt("id", cp.mark);
  if (error) throw new Error("The values written after the last checkpoint could not be taken back.");
  const expected = cp.state.figures.reduce((n, [, f]) => n + (f.derived ? 0 : f.count), 0);
  const { count, error: countError } = await db().from("observations").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId);
  if (countError) throw new Error("The values already written could not be counted.");
  if (count !== expected) throw new ImportProblem(`The Workspace holds ${count} values and the checkpoint says ${expected}, so the import cannot be continued. Nothing was kept.`);
}

/** The state of an import of this person, for the progress page, or null when it is not theirs. A running import that
 * has shown no sign of life for a while is ended and undone first: its process stopped. */
export async function importStatus(personId: string, id: string): Promise<ImportStatus | null> {
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null;
  await endStaleImports();
  const { data } = await db().from("workspace_imports").select("*").eq("id", id).eq("created_by", personId).maybeSingle();
  return data ? statusOf(data as JobRow) : null;
}

/** The person's latest import, for the New Workspace page to point to one that runs. */
export async function latestImport(personId: string): Promise<ImportStatus | null> {
  await endStaleImports();
  const { data } = await db().from("workspace_imports").select("*").eq("created_by", personId).eq("held_group", false).order("started_at", { ascending: false }).limit(1).maybeSingle();
  return data ? statusOf(data as JobRow) : null;
}

/** The name of an upload this module deletes: the person's id and a random id (new uploads), or a random id alone (older ones, which only the job's end or the sweep deletes). */
const UPLOAD_NAME = /^ziffr-import-(?:[0-9A-Za-z_-]{1,80}\.)?[0-9a-f-]{36}$/;

/** A new place for one person's upload, under the temporary folder: it carries the person's id, so a refused resume deletes only a file made for that person. */
export function uploadPathFor(personId: string): string {
  if (!/^[0-9A-Za-z_-]{1,80}$/.test(personId)) throw new Error("The import could not be started.");
  return join(tmpdir(), `ziffr-import-${personId}.${randomUUID()}`);
}

/** Removes the upload of a job, only when its path has the form this module gives them, under the temporary folder. */
async function removeUpload(path: unknown): Promise<void> {
  if (typeof path !== "string" || dirname(path) !== tmpdir() || !UPLOAD_NAME.test(basename(path))) return;
  await rm(path, { force: true });
}

/** Removes uploads an earlier process left behind (it stopped before its job ended): files of the form this module gives
 * them that are over an hour old and are no running job's file, however long that job has run. */
export async function sweepUploads(): Promise<void> {
  const { data: live } = await db().from("workspace_imports").select("temp_path").in("status", ["checking", "importing"]);
  const keep = new Set((live ?? []).map((j) => String(j.temp_path)));
  for (const name of await readdir(tmpdir()).catch(() => [] as string[])) {
    const path = join(tmpdir(), name);
    if (!UPLOAD_NAME.test(name) || keep.has(path)) continue;
    if (await stat(path).then((f) => Date.now() - f.mtimeMs > 3_600_000, () => false)) await rm(path, { force: true });
  }
}

/** Ends imports of any person whose process stopped (no sign of life for STALE_SECONDS), undoes what they made and
 * removes their upload; and tries again to undo a failed import whose half-made Workspace is still there (its key could
 * not be destroyed then). */
export async function endStaleImports(): Promise<void> {
  const stale = async (states: string[], seconds: number) => {
    const before = new Date(Date.now() - seconds * 1000).toISOString();
    const { data } = await db().from("workspace_imports").select("id, workspace_id, temp_path, checkpoint, import_group").in("status", states).lt("updated_at", before);
    for (const j of data ?? []) {
      // A running import that wrote a checkpoint is kept, stopped, for its person to resume with the same file; never one of an Organisation import (all or none).
      if (states === ACTIVE && j.checkpoint && j.workspace_id && !j.import_group) {
        const { data: kept } = await db().from("workspace_imports").update({ status: "stopped", temp_path: null, problem: "The import stopped before it finished (the server was restarted). Give the same file again to continue where it stopped.", updated_at: new Date().toISOString() }).eq("id", j.id).in("status", states).lt("updated_at", before).select("id");
        if (kept?.length) await removeUpload(j.temp_path);
        continue;
      }
      // Claimed by the update, so two readers do not both undo it.
      const { data: claimed } = await db().from("workspace_imports").update({ status: "failed", checkpoint: null, file_digest: null, problem: "The import stopped before it finished (the server was restarted). Nothing was kept.", finished_at: new Date().toISOString() }).eq("id", j.id).in("status", states).lt("updated_at", before).select("id");
      if (!claimed?.length) continue;
      await removeUpload(j.temp_path);
      if (j.workspace_id) await undoWorkspace(j.workspace_id as string).catch((e) => console.error("A stopped import could not be undone:", (e as Error)?.name));
    }
  };
  await stale(ACTIVE, STALE_SECONDS);
  // Nobody gave the file again in time: now it is undone, as any stopped import was before resuming existed.
  await stale(["stopped"], RESUME_WINDOW_SECONDS);
  await endStaleOrganisationImports();
  // Only those whose Workspace is still marked importing (inner join), oldest first, so finished ones never crowd them out.
  const { data: left } = await db().from("workspace_imports").select("workspace_id, workspaces!inner(importing_at)").eq("status", "failed").not("workspaces.importing_at", "is", null).order("started_at").limit(20);
  for (const j of left ?? []) await undoWorkspace(j.workspace_id as string).catch((e) => console.error("A failed import could not be undone:", (e as Error)?.name));
}

/**
 * Undoes an Organisation import whose process died (#2879). Such an import writes ONE group row (`held_group`, status `done`) and
 * keeps its `updated_at` fresh while it works; its Workspace jobs end `done` with the Workspace still hidden, which no other
 * sweep sees. A group whose heartbeat is older than STALE_SECONDS is dead: every Workspace of its jobs still marked importing is
 * undone (an opened Workspace is never touched: `undoWorkspace` refuses it), then the Organisation if this import made it and it
 * holds no Workspace, then the row goes. The row is "claimed" by moving its heartbeat, not by clearing it, so a failure here is
 * tried again by the next sweep and two sweeps do not both work on it. A live import (fresh heartbeat) and a finished one (row
 * deleted at the end) are never matched.
 */
async function endStaleOrganisationImports(): Promise<void> {
  const before = new Date(Date.now() - STALE_SECONDS * 1000).toISOString();
  const { data } = await db().from("workspace_imports").select("id, organisation_id, made_organisation").eq("held_group", true).lt("updated_at", before).order("updated_at").limit(20);
  for (const g of data ?? []) {
    try {
      // Locks the group row and marks it claimed in one step, before any key is destroyed: the live import's final open then refuses, so a stalled import and this sweep exclude each other.
      const { data: claimed } = await db().rpc("claim_import_group", { p_group: g.id, p_before: before });
      if (claimed !== true) continue;
      const { data: jobs, error } = await db().from("workspace_imports").select("id, workspace_id, temp_path").eq("import_group", g.id);
      if (error) throw new Error("The jobs could not be read.");
      for (const j of jobs ?? []) {
        await removeUpload(j.temp_path);
        if (j.workspace_id) await undoWorkspace(j.workspace_id as string);
      }
      if (g.made_organisation && g.organisation_id) await deleteOrganisationIfEmpty(g.organisation_id as string);
      await db().from("workspace_imports").delete().eq("id", g.id).eq("held_group", true);
    } catch (e) {
      console.error("A stopped Organisation import could not be undone:", (e as Error)?.name);
    }
  }
}

/** Deletes a Workspace that is being imported, with its key and the person rows made for it. Only one marked importing. */
export async function undoWorkspace(workspaceId: string): Promise<void> {
  // One locked database step: only while the Workspace is still marked importing are its keys destroyed and its row deleted, so a
  // Workspace opened meanwhile keeps its keys. False when it is gone or live: its Contacts are not ours to take.
  // Nothing derived from the Workspace's values stays in its import job (a checkpoint holds sums and ranges): first, while the job still names the Workspace.
  await db().from("workspace_imports").update({ checkpoint: null, file_digest: null }).eq("workspace_id", workspaceId);
  if (!(await undoImportingWorkspace(workspaceId))) return;
  // The Contacts' person rows belong to no one else: take them once the Workspace is gone, except a person who is also
  // a Contact of another Workspace (the guard the sealed-scope queries use). Done in two steps in TS, not a migration.
  const { data: rows, error: readError } = await db().from("profiles").select("id").eq("role", "Contact").eq("contact_workspace", workspaceId);
  if (readError) throw new Error("The half-made Workspace's Contacts could not be read.");
  const ids = (rows ?? []).map((r) => String(r.id));
  if (!ids.length) return;
  const { data: shared, error: sharedError } = await db().from("contacts").select("person_id").in("person_id", ids).neq("workspace_id", workspaceId);
  if (sharedError) throw new Error("The half-made Workspace's Contacts could not be checked.");
  const keep = new Set((shared ?? []).map((c) => String(c.person_id)));
  const take = ids.filter((id) => !keep.has(id));
  if (!take.length) return;
  const { error: contactError } = await db().from("profiles").delete().eq("role", "Contact").in("id", take);
  if (contactError) throw new Error("The half-made Workspace's Contacts could not be deleted.");
}

// ---------------------------------------------------------------------------------------------------------------------
// The job.

/** Keeps the job row current, at most every second or so, and as a sign of life. */
function progressWriter(id: string, run?: string) {
  let last = 0;
  let lastCheckpoint = 0;
  let pending: Promise<unknown> = Promise.resolve();
  return {
    /** Writes `patch` now (a step changed) or, when `soft`, only if a second has passed. */
    async write(patch: Record<string, unknown>, soft = false): Promise<void> {
      if (soft && Date.now() - last < 1000) return;
      last = Date.now();
      pending = pending.then(() => { const q = db().from("workspace_imports").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).in("status", ACTIVE); return run ? q.eq("run_id", run) : q; });
      await pending;
    },
    /** Saves the checkpoint when `everyMs` have passed since the last one. Throws when the job is no longer running (it was stopped and may be resumed by another process), so this one stops writing. */
    async checkpoint(workspaceId: string, make: () => SavedCheckpoint, everyMs: number): Promise<void> {
      if (Date.now() - lastCheckpoint < everyMs) return;
      lastCheckpoint = Date.now();
      // Sealed under the Workspace's key (it holds sums and ranges of the values): when the Workspace is undone and its key destroyed, nothing derived from its values stays readable here.
      const cipher = await workspaceCipher(workspaceId);
      const patch = { checkpoint: { sealed: cipher.seal({ table: "workspace_imports", column: "checkpoint", row: id }, JSON.stringify(make())) }, updated_at: new Date().toISOString() };
      pending = pending.then(() => { const q = db().from("workspace_imports").update(patch).eq("id", id).in("status", ACTIVE); return (run ? q.eq("run_id", run) : q).select("id"); });
      const { data } = (await pending) as { data: unknown[] | null };
      if (!data?.length) throw new Error("The import was ended before it finished.");
    },
    /** Removes the checkpoint: from here on the import writes what cannot be written twice, so a stop undoes it. */
    async dropCheckpoint(): Promise<void> {
      // Only this run's own row (a resume that took over carries another token): a stalled older process must not take the resumed run's checkpoint.
      pending = pending.then(() => { const q = db().from("workspace_imports").update({ checkpoint: null, file_digest: null, updated_at: new Date().toISOString() }).eq("id", id).in("status", ACTIVE); return (run ? q.eq("run_id", run) : q).select("id"); });
      const { data, error } = (await pending) as { data: unknown[] | null; error: unknown };
      if (error) throw new Error("The import could not go on.");
      if (!data?.length) throw new TakenOver();
    },
    /** Whether this process still owns the job: it is running and carries this run's token. A stopped job that was resumed carries another. */
    async mine(): Promise<boolean> {
      if (!run) return false;
      const { data } = await db().from("workspace_imports").select("id").eq("id", id).eq("run_id", run).in("status", ACTIVE).maybeSingle();
      return !!data;
    },
  };
}

/** The whole job: check, create, write, finish, or undo and say why. Never throws: the job row says how it ended. */
async function runImport(id: string, personId: string, path: string, limits: WorkspaceExportReaderLimits, confirmation?: string, into: { organisationId?: string; lineageSalt?: string; hold?: boolean; checkpointEveryMs?: number; metricLimit?: number | null; selection?: ImportSelection } = {}, resume?: { workspaceId: string; checkpoint: SavedCheckpoint; digest: string; run: string }): Promise<void> {
  const run = resume?.run ?? randomUUID();
  const job = progressWriter(id, run);
  // A heartbeat, so a long step that writes no record is not taken for a dead job.
  const beat = setInterval(() => void job.write({}).catch(() => undefined), 20_000);
  let workspaceId: string | null = null;
  try {
    // The run token of a first start (a resume's was set by its claim): from here only this process may write for the job.
    if (!resume) {
      const { data: set, error: setError } = await db().from("workspace_imports").update({ run_id: run }).eq("id", id).in("status", ACTIVE).select("id");
      // Without the token every later write is refused: say so plainly now rather than end as "taken over".
      if (setError || !set?.length) {
        // No token yet, so the normal ending (which needs one) would leave the job as it is: end it here, only while it carries no token.
        await db().from("workspace_imports").update({ status: "failed", problem: "The import could not be started. Nothing was kept. Try again.", finished_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", id).in("status", ACTIVE).is("run_id", null);
        throw new TakenOver();
      }
    }
    // The whole file's digest, kept so the same file can be recognised when a stopped import is resumed (spec 0111 ticket 7).
    const digest = resume?.digest ?? (await fileDigest(path));
    const checked = await checkPass(path, limits, job, into.metricLimit, into.selection);
    // A file of version 4 brings in more than numbers: the person has seen this very report and said yes before anything is written.
    if (checked.report.mustConfirm && confirmation !== checked.report.confirmation) throw new ImportProblem("Check the report of this file and confirm it before it is imported. Nothing was imported.");
    await job.write({ status: "importing", step: resume ? "Continuing where it stopped" : "Creating the Workspace", records_done: 0, records_total: checked.records, workspace_name: checked.header.workspace.name, file_digest: digest });
    if (resume) {
      workspaceId = resume.workspaceId;
      // What the stopped run wrote after its last checkpoint is taken back, and what is left is counted against the checkpoint.
      await rollBackToCheckpoint(workspaceId, resume.checkpoint);
    } else {
      workspaceId = await createPlace(personId, checked.header, undefined, undefined, into.organisationId);
      await job.write({ workspace_id: workspaceId });
    }
    // An Organisation import's Workspaces are all or none: no checkpoint, so a stop undoes them with their siblings.
    // A narrowed import keeps no checkpoint: a resume would have to be given the very same selection.
    const keep = into.hold || into.organisationId || into.selection ? undefined : { everyMs: into.checkpointEveryMs ?? CHECKPOINT_EVERY_MS, job: id, run, resume: resume?.checkpoint };
    const { counts, expected } = await writeImport(path, limits, personId, workspaceId, checked, job, keep, into.lineageSalt ?? id);
    // Done: the Workspace stops being marked and appears in the Owner's list, only while the job is still running (a job
    // that was ended as stopped has its Workspace undone, never opened).
    if (!(await job.mine())) throw new TakenOver();
    // Every value of the Workspace is one this run counted: a stalled older process that wrote after a resume would leave more.
    const { count: held, error: heldError } = await db().from("observations").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId);
    if (heldError) throw new Error("The values written could not be counted.");
    if (held !== expected) throw new ImportProblem(`The Workspace holds ${held} values and the import wrote ${expected}. Nothing was kept.`);
    // Held (by the Organisation import): the caller opens it with its siblings or undoes them all.
    if (!into.hold) {
      const { error } = await db().from("workspaces").update({ importing_at: null }).eq("id", workspaceId);
      if (error) throw new Error("The Workspace could not be opened for use.");
      // A stale claim may have ended the job in the moment between: then the Workspace is marked again and undone.
      const { data: after } = await db().from("workspace_imports").select("id").eq("id", id).eq("run_id", run).in("status", ACTIVE).maybeSingle();
      if (!after) {
        await db().from("workspaces").update({ importing_at: new Date().toISOString() }).eq("id", workspaceId);
        throw new Error("The import was ended before it finished.");
      }
    }
    await audit({ personId, workspaceId, role: "owner" }, { kind: "workspace.imported", object: { type: "workspace", id: workspaceId }, details: { ...counts } });
    await db().from("workspace_imports").update({ status: "done", checkpoint: null, file_digest: null, step: "Done", counts, records_done: checked.records, finished_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", id).eq("run_id", run).in("status", ACTIVE);
  } catch (e) {
    // Another process resumed this job with another file: it owns the Workspace now, and this one must neither undo nor end it.
    if (e instanceof TakenOver) return;
    // Any other error of a process that no longer carries the job's token (a resume took over) must not touch what the resumed run is making.
    if (!(await job.mine().catch(() => false))) return;
    const words = wordsOf(e);
    if (!words) console.error("A Workspace import stopped on something unexpected:", (e as Error)?.name, (e as { code?: string })?.code);
    if (workspaceId) await undoWorkspace(workspaceId).catch((u) => console.error("A failed import could not be undone:", (u as Error)?.name));
    await db().from("workspace_imports").update({ status: "failed", checkpoint: null, file_digest: null, problem: (words ?? "The import stopped on something unexpected. Nothing was kept.").slice(0, 600), finished_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", id).eq("run_id", run).in("status", ACTIVE);
  } finally {
    clearInterval(beat);
    await rm(path, { force: true });
  }
}

/** Thrown inside a job whose row was stopped and taken over by a resume with another file: the old process just stops. */
class TakenOver extends Error {}

/** SHA-256 of the whole file's bytes, as the header's digest is written. */
async function fileDigest(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return `sha256:${hash.digest("hex")}`;
}

/** Reads a file from its path as records, within the sizes. The reader lets go of the file however reading ends. */
const records = (path: string, limits: WorkspaceExportReaderLimits) => readVerifiedWorkspaceExport(() => createReadStream(path), limits);

// ---------------------------------------------------------------------------------------------------------------------
// Pass one: check everything, write nothing.

/** The first pass: every line is checked by the reader (stopping at the first problem), then what only this
 * Installation knows: the time zone by its database too, and the counts against its limits. Returns the header, the
 * number of lines and the labels of the Metrics the file makes Totals: their `total` records come after them. */
async function checkPass(path: string, limits: WorkspaceExportReaderLimits, job: ReturnType<typeof progressWriter>, metricLimit?: number | null, selection?: ImportSelection): Promise<{ header: HeaderRecord; records: number; totals: Set<string>; report: ImportReport; plan?: ImportNarrowing }> {
  let header: HeaderRecord | null = null;
  let lines = 0;
  const counts = { persons: 0, metrics: 0, themes: 0 };
  const totals = new Set<string>();
  const report = new ReportBuilder();
  for await (const { record, line } of records(path, limits)) {
    lines = line;
    report.add(record);
    if (record.kind === "header") header = record;
    else if (record.kind === "person") counts.persons++;
    else if (record.kind === "metric") counts.metrics++;
    else if (record.kind === "theme") counts.themes++;
    else if (record.kind === "app_look" && !validateAppLook(record.look).ok) throw new ImportProblem("The file holds an App Look this Ziffr does not accept.", line);
    else if (record.kind === "total") totals.add(record.metric);
    await job.write({ records_done: line }, true);
  }
  if (!header) throw new ImportProblem("The file has no header.", 1);
  const zone = header.workspace.timeZone;
  if (zone !== undefined) {
    // Node's list and Postgres's differ for a few names; the Workspace's time is kept by the database.
    const { data } = await db().rpc("timezone_known", { p_name: zone });
    if (!knownTimeZone(zone) || data !== true) throw new ImportProblem(`The time zone “${zone}” is not one this Installation knows.`, 1);
  }
  // What is chosen is what the limits count; a file larger than a limit can still be imported in part.
  const plan = selection ? planImport(report.index, selection) : undefined;
  if (plan) {
    counts.metrics = plan.chosen.metrics;
    counts.themes = plan.chosen.themes;
    counts.persons = plan.chosen.people;
    for (const l of [...totals]) if (plan.dropped.metric.has(l)) totals.delete(l);
  }
  const limit = metricLimit !== undefined ? metricLimit : defaultLimitFrom(await settingsInEffect()).metrics;
  if (limit !== null && counts.metrics > limit) throw new ImportProblem(`The file holds ${counts.metrics.toLocaleString("en")} Metrics, and this Installation's Workspace Limit is ${limit.toLocaleString("en")}. Raise the limit or ${plan ? "choose fewer Metrics" : "export fewer Metrics"}.`);
  if (counts.themes > MAX_WORKSPACE_THEMES - 1) throw new ImportProblem(`The file holds ${counts.themes} Themes; a Workspace keeps at most ${MAX_WORKSPACE_THEMES - 1} besides its starting Theme.`);
  const most = await sendingLimit("contactsPerWorkspace");
  if (counts.persons > most) throw new ImportProblem(`The file lists ${counts.persons.toLocaleString("en")} people; this Installation holds at most ${most.toLocaleString("en")} for a Workspace.`);
  return { header, records: lines, totals, report: report.build(plan), ...(plan ? { plan } : {}) };
}

// ---------------------------------------------------------------------------------------------------------------------
// Pass two: the Workspace and what goes into it.

/** What marks a Workspace as one a Showcase File made: the Showcase's id, its slug in the file and the Showcase's Organisation. */
export type ShowcaseMark = { id: string; slug: string; organisationId: string };

/** Makes the Workspace, marked importing, with its Owner, its key and the starting Theme: what createWorkspace makes,
 * and not shown to anyone until what fills it ends. The key is made before anything is written to it. `practiceFor`
 * marks it as that person's Practice Workspace, which only the insert can (spec 0063). "Assistants act after a yes" (spec 0134)
 * is off: a file never switches it on. */
export async function createPlace(personId: string, header: HeaderRecord, practiceFor?: string, showcase?: ShowcaseMark, intoOrganisation?: string): Promise<string> {
  // Where only Showcases live, the Runner's Workspaces (marked) are the only ones that may be made, whoever asks.
  refuseNewWorkspaceInShowcaseOnly(showcase !== undefined);
  await assertNotMadeUp({ personId }, "do that in a Showcase");
  // A Practice Workspace is never counted; any other imported Workspace is, so the Workspace Allowance is checked (spec 0087 D9).
  // It lands where a Workspace the person starts would, so an import never goes round an allowance with a new Organisation.
  // A Showcase's Workspace is not counted either: it lands in the Showcase's own Organisation, marked at the insert (spec 0098).
  // `intoOrganisation` is for the Organisation import, which made the Organisation for this person a moment ago: checked again here.
  if (intoOrganisation) await organisationActor({ personId }, intoOrganisation);
  const org = practiceFor || showcase ? null : intoOrganisation ?? (await organisationOfNewWorkspace(personId));
  const insert = () => db().from("workspaces").insert({ name: header.workspace.name, importing_at: new Date().toISOString(), assistants_act_after_yes: false, ...(org ? { organisation_id: org } : {}), ...(practiceFor ? { practice_for: practiceFor } : {}), ...(showcase ? { organisation_id: showcase.organisationId, showcase_id: showcase.id, showcase_slug: showcase.slug } : {}) }).select("id").single();
  // As when starting one: a running trial's place counts where trials are kept (nothing on a self-hosted Installation).
  if (org) await assertMayStart(org);
  // The People Allowance (spec 0087 D9): the importing Owner is counted only if new to the Organisation.
  if (org) await assertPeopleRoom(org, { personId });
  const { data: ws, error } = org ? await withWorkspaceRoom(org, insert) : await insert();
  if (error || !ws) throw new Error("The Workspace could not be created.");
  const id = ws.id as string;
  try {
    const { error: e1 } = await db().from("memberships").insert({ workspace_id: id, user_id: personId, role: "owner" });
    // Refused by the database at the last moment: the catch below removes the empty Workspace, then the plain words.
    if (e1?.code === PEOPLE_ALLOWANCE_CODE && org) await assertPeopleRoom(org, { personId });
    if (e1) throw new Error("The Workspace could not be created.");
    // Its own key, never one carried by the file: everything written from here on is sealed under it.
    await ensureWorkspaceKey(id);
    await db().from("themes").insert({ ...STARTER_THEME, owner_id: personId, is_default: true, workspace_id: id });
  } catch (e) {
    await undoWorkspace(id).catch(() => undefined);
    throw e;
  }
  return id;
}

/** What the import knows of a Metric it made. */
export type MadeMetric = { id: number; slug: string; derived: boolean; polarity: string; rule: string; period: Span; /** The Scale of a Rating (spec 0122), whose values must be Steps; absent for a Number Metric. */ scale?: Scale };
/** A row id that follows from the import job and the file's line, so a record written twice is one row. */
function lineRowId(job: string, line: number): string {
  const h = createHash("sha256").update(`${job}:${line}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** What the writer knows of what it made, as saved in a checkpoint: every label and the row it became, the figures so far. */
export type SavedState = {
  groups: [string, number][]; themes: [string, number][]; metrics: [string, MadeMetric][]; dashboards: [string, number][]; decks: [string, number][]; workflows: [string, number][];
  keys: [string, string][]; figures: [string, { id: number; derived: boolean; count: number; sum: number; sumAbs: number; /** Values of a Rating left out (no Step, or a breakdown): the file still holds them, so the check adds them back. */ left?: { count: number; sum: number; sumAbs: number } }][]; ranges: [number, { range: AllowedRange; outside: number }][];
  counts: ImportCounts; tally: ReturnType<typeof emptyTally>;
};
/** A checkpoint (spec 0111 ticket 7): the file's line the writer got to, the highest value row it had written then, and what it knew. */
export type SavedCheckpoint = { line: number; mark: number; state: SavedState };

/** A person of the records being written: the one writing (`self`), or somebody else, with what is theirs. */
export type WrittenPerson = { label: string; self: boolean; role: "admin" | "member" | "guest"; email: string; plan: ImportPlan; groups: string[] };

/** What is written into a new Workspace, and what becomes of its people. */
export type WriteSource = {
  /** The records after the header, in the format's order, each with its line. */
  records: AsyncIterable<{ record: WorkspaceExportRecord; line: number }>;
  /** The labels of the Metrics that are Totals, whose records come after them. */
  totals: ReadonlySet<string>;
  /** Only a Showcase build sets this: a value then keeps the channel its record names (slack, mail and so on) instead of every value being an Import. An ordinary import never does (spec 0098, widening A). */
  keepSource?: boolean;
  /** Whether a person of the records is the one writing, who owns the Workspace already. */
  isSelf: (person: { id: string; email: string }) => boolean;
  /** Keeps everyone, once everything else is written and their plans are complete. */
  keepPeople: (actor: Actor, people: WrittenPerson[], groupOf: (label: string) => number) => Promise<void>;
  /** What fresh lineage ids are made with (spec 0136): the same for every file of one import and for its resume. */
  lineageSalt?: string;
  /** The id of the row a record on this line becomes, the same when a resume writes it again. Set where a checkpoint is kept. */
  lineId?: (line: number) => string;
  /** A resume: records up to `line` are not written again, the writer's knowledge comes from the checkpoint. */
  resume?: SavedCheckpoint;
  /** Called after a batch of values is written, with what to save; the caller decides how often to really save it. */
  checkpoint?: (make: () => SavedCheckpoint) => Promise<void>;
  /** Called once, before the first write that cannot be written twice (notes, locks, Alerts, Contacts, the people): there is no checkpoint from then on. */
  dropCheckpoint?: () => Promise<void>;
  /** Called after each batch of values: throws when this process no longer owns the job. */
  stillMine?: () => Promise<void>;
  /** The job and run token every batch of values is written under: the write is refused (TakenOver) once the job carries another token. */
  guard?: { job: string; run: string };
  /** Told now and then what is being written, and at the last step. */
  progress?: (step: string, line: number | null, counts?: ImportCounts) => Promise<void>;
};

/** What was written: the counts, and the row each label of the records became. */
export type Written = { figures: Map<string, { id: number; derived: boolean; count: number; sum: number; sumAbs: number; /** Values of a Rating left out (no Step, or a breakdown): the file still holds them, so the check adds them back. */ left?: { count: number; sum: number; sumAbs: number } }>; counts: ImportCounts; groups: Map<string, number>; metrics: Map<string, number>; dashboards: Map<string, number>; decks: Map<string, number>; workflows: Map<string, number> };

/** An imported file's second pass: the Owner themself is who their address says; everyone else is a held invitation. */
async function writeImport(path: string, limits: WorkspaceExportReaderLimits, personId: string, workspaceId: string, checked: { header: HeaderRecord; totals: ReadonlySet<string>; report: ImportReport; plan?: ImportNarrowing }, job: ReturnType<typeof progressWriter>, keep?: { everyMs: number; job: string; run: string; resume?: SavedCheckpoint }, lineageSalt?: string): Promise<{ counts: ImportCounts; expected: number }> {
  const { data: me } = await db().from("profiles").select("email").eq("id", personId).maybeSingle();
  const myEmail = typeof me?.email === "string" ? me.email.trim().toLowerCase() : "";
  const written = await writeInto(personId, workspaceId, checked.header, {
    lineageSalt,
    records: checked.plan ? narrowRecords(records(path, limits), checked.plan) : records(path, limits),
    totals: checked.totals,
    isSelf: (p) => p.email.trim().toLowerCase() === myEmail && myEmail !== "",
    progress: (step, line, counts) => job.write(line === null ? { step, counts } : { step, records_done: line }, line !== null),
    ...(keep ? {
      resume: keep.resume,
      lineId: (line: number) => lineRowId(keep.job, line),
      checkpoint: (make: () => SavedCheckpoint) => job.checkpoint(workspaceId, make, keep.everyMs),
      dropCheckpoint: () => job.dropCheckpoint(),
      // A job stopped and resumed by another process has another file: this one must stop writing at once.
      stillMine: async () => { if (!(await job.mine())) throw new TakenOver(); },
      guard: { job: keep.job, run: keep.run },
    } : {}),
    // The Owner themself joins their Groups now; everyone else is a held invitation.
    keepPeople: async (actor, people, groupOf) => {
      for (const p of people) {
        for (const g of p.groups) {
          if (p.self) await setGroupMember(actor, groupOf(g), personId, true);
          else p.plan.groups.push(groupOf(g));
        }
        if (!p.self) await holdInvitation(workspaceId, personId, p, p.plan);
      }
    },
  });
  await verifyImport(workspaceId, written, checked.report);
  // The values this run counted (a derived Metric's are computed, not stored): what the Workspace must hold when it opens.
  return { counts: written.counts, expected: [...written.figures.values()].reduce((n, f) => n + (f.derived ? 0 : f.count), 0) };
}

/** The checks after the writing (spec 0111, stage 4): for every Metric the values written are as many, and add up to as much,
 * as the file said, and reading them back from the database finds the same. A difference fails the import, which deletes what it made. */
async function verifyImport(workspaceId: string, written: Written, report: ImportReport): Promise<void> {
  // No imported Alert may be live: an Alert is an outside effect, so any not paused fails the import.
  const { count: live, error: aliveError } = await db().from("alerts").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).neq("paused_by_person", true);
  if (aliveError) throw new Error("The imported Alerts could not be checked.");
  if (live) throw new ImportProblem("An imported Alert is not paused. Nothing was kept.");
  const said = new Map(report.metrics.map((m) => [m.label, m]));
  for (const [label, f] of written.figures) {
    const m = said.get(label);
    // A file larger than the report lists is checked by the writer's own figures only.
    if (m && !f.derived && (m.values !== f.count + (f.left?.count ?? 0) || !sumsAgree(m.sum, f.sum + (f.left?.sum ?? 0), m.sumAbs))) throw new ImportProblem(`The Metric “${m.name}” does not add up after the import: the file holds ${m.values} values, ${f.count} were written. Nothing was kept.`);
    if (f.derived) continue;
    let count = 0;
    let sum = 0;
    for (let after = 0; ; ) {
      const { data } = await db().from("observations").select("id, value, value_sealed").eq("workspace_id", workspaceId).eq("metric_id", f.id).gt("id", after).order("id").limit(1000);
      if (!data?.length) break;
      for (const o of await openRows("observations", workspaceId, data as Record<string, unknown>[], "complete")) sum += Number(o.value);
      count += data.length;
      after = Number(data[data.length - 1]!.id);
    }
    if (count !== f.count || !sumsAgree(sum, f.sum, f.sumAbs)) throw new ImportProblem(`The Metric “${m?.name ?? label}” does not read back as it was written (${count} values found, ${f.count} written). Nothing was kept.`);
  }
}

/** Sets the Allowed ranges once targets and values are in. The importer owns every Metric here (ownership moves afterwards),
 * so the Owner-only rule holds; a range the Metric's own targets lie outside of is left out and counted: the import never fails on it. */
async function setRanges(actor: Actor, ranges: Map<number, { range: AllowedRange; outside: number }>, bump: (k: keyof ImportCounts, n?: number) => void): Promise<void> {
  for (const [id, held] of ranges) {
    try {
      await updateMetricDetails(actor, id, { allowedMin: held.range.min, allowedMax: held.range.max });
      bump("valuesOutsideRange", held.outside);
    } catch {
      bump("rangesLeftOut");
    }
  }
}

/** Writes records of a Workspace Export into a new Workspace through the core's ordinary operations, as its Owner, in
 * the order they come. Returns what was made. */
export async function writeInto(personId: string, workspaceId: string, header: HeaderRecord, source: WriteSource): Promise<Written> {
  const { totals } = source;
  const actor: Actor = { personId, workspaceId, role: "owner" };
  const counts: ImportCounts = {};
  const bump = (k: keyof ImportCounts, n = 1) => void (counts[k] = (counts[k] ?? 0) + n);

  const groups = new Labels<number>("Group");
  const themes = new Labels<number>("Theme");
  const people = new Labels<WrittenPerson>("person");
  const metrics = new Labels<MadeMetric>("Metric");
  const dashboards = new Labels<number>("dashboard");
  const decks = new Labels<number>("deck");
  const workflows = new Labels<number>("Workflow");
  const keys = new Map<string, string>();
  const tally = emptyTally();
  const figures: Written["figures"] = new Map();
  // Allowed ranges of the file, by Metric id, set once the Metric's targets are in (a target outside would be refused), with how many of its values lie outside.
  const ranges = new Map<number, { range: AllowedRange; outside: number }>();
  const formulas: { id: number; name: string; formula: string }[] = [];
  const held = new Held();
  const noEffects: MetricEffects = { recordCreated: async () => undefined, promptSubmitter: async () => undefined };
  const objectOf = (kind: "dashboard" | "deck" | "metric", label: string): number => (kind === "dashboard" ? dashboards.need(label) : kind === "deck" ? decks.need(label) : metrics.need(label).id);

  // The Workspace's settings first: the year start decides where periods begin, and cannot change once Metrics exist.
  const w = header.workspace;
  if (w.yearStart !== undefined && w.yearStart !== 1) await setYearStart(actor, w.yearStart);
  if (w.timeZone !== undefined) await setWorkspaceClock(actor, { timeZone: w.timeZone, runHour: (await workspaceClock(actor)).runHour });
  if (w.attainmentMethod !== undefined) await setAttainmentMethod(actor, w.attainmentMethod);
  // A Font Set's key comes from the file: only one this Ziffr lists is kept, any other is left out.
  const teamFonts = fontSet(w.fontSet)?.key;
  if (teamFonts) await setDefaultFontSet(actor, teamFonts);
  // A label only: left out where the Workspace's plan has no Promotion, rather than refusing the whole import.
  if (w.stage !== undefined && (await featureAccess(actor, "promotion")).value === true) await setWorkspaceStage(actor, w.stage);
  // Holding is the safe direction, so it needs no plan; testers are chosen again in the new Workspace.
  if (w.holdSending === true) {
    const held = await db().from("workspaces").update({ hold_sending: true }).eq("id", actor.workspaceId);
    if (held.error) throw new Error("Hold what goes out could not be turned on.");
    settingsChanged();
  }

  const writeFormulas = async () => {
    for (const f of formulas.splice(0)) await writeFormula(actor, { id: f.id, name: f.name }, withSlugs(f.formula, (k) => keys.get(k) ?? "-"));
  };
  const salt = source.lineageSalt ?? randomUUID();
  const series = new SeriesBuffer(actor);
  const values = new ValueWriter(workspaceId, source.keepSource === true, source.guard);
  const snapshot = (): SavedState => ({
    groups: [...groups.map()], themes: [...themes.map()], metrics: [...metrics.map()], dashboards: [...dashboards.map()], decks: [...decks.map()], workflows: [...workflows.map()],
    keys: [...keys], figures: [...figures], ranges: [...ranges], counts: { ...counts }, tally: { ...tally },
  });
  const resumeLine = source.resume?.line ?? 0;
  if (source.resume) {
    // The writer's knowledge as it was at the checkpoint; the people's plans are built again from the records before it (no writes).
    const st = source.resume.state;
    for (const [l, v] of st.groups) groups.set(l, v);
    for (const [l, v] of st.themes) themes.set(l, v);
    for (const [l, v] of st.metrics) metrics.set(l, v);
    for (const [l, v] of st.dashboards) dashboards.set(l, v);
    for (const [l, v] of st.decks) decks.set(l, v);
    for (const [l, v] of st.workflows) workflows.set(l, v);
    for (const [k, v] of st.keys) keys.set(k, v);
    for (const [l, v] of st.figures) figures.set(l, v);
    for (const [k, v] of st.ranges) ranges.set(k, v);
    Object.assign(counts, st.counts);
    Object.assign(tally, st.tally);
    values.lastId = source.resume.mark;
  }
  // Before the checkpoint nothing is written again: only what lives in memory is built again (who the people are, what their plans hold).
  const replay = (r: WorkspaceExportRecord): void => {
    if (r.kind === "person") people.set(r.id, { label: r.id, self: source.isSelf(r), role: r.role, email: r.email, plan: emptyPlan(r.name), groups: r.groups ?? [] });
    else if (r.kind === "metric") {
      const made = metrics.need(r.id);
      for (const label of made.derived ? [] : r.submitters ?? []) {
        const p = people.need(label);
        if (!p.self) p.plan.submits.push(made.id);
      }
      if (r.owner !== undefined) {
        const o = people.need(r.owner);
        if (!o.self && o.role !== "guest") o.plan.owns.push(made.id);
      }
    } else if (r.kind === "share" && r.with.kind !== "group") {
      const p = people.need(r.with.id);
      if (!p.self) p.plan.shares.push({ type: r.of.kind, id: objectOf(r.of.kind, r.of.id) });
    }
  };
  // Kinds that write nothing, or only what is written again without harm (a Target or Projection is saved by period): a checkpoint outlives them.
  const REPEATABLE = new Set(["value", "target", "projection", "header", "end", "offer", "thread", "retention", "standin"]);
  let checkpointKept = source.checkpoint !== undefined;
  // Whether a checkpoint is saved (a resume starts with one): only then does a write that cannot be repeated have to remove it.
  let checkpointSaved = source.resume !== undefined;

  const apply = async (r: WorkspaceExportRecord, line: number): Promise<void> => {
    switch (r.kind) {
      case "header":
      case "end":
        return;
      // Offers are made again by the people who may make them: a file never makes one (spec 0088).
      case "kit": // Kept aside above, written at the end.
      case "offer":
        return;
      // Version 4 (spec 0111 ticket 4): notes, locks, the Owner's own Alerts (paused) and Contacts are written, after the values they belong to.
      case "note":
        await values.flush();
        return writeNote(actor, r, metrics.find(r.metric)?.id, tally);
      case "lock":
        await values.flush();
        return writeLock(actor, r, metrics.find(r.metric)?.id, tally);
      case "alert":
        await values.flush();
        return writeAlert(actor, r, metrics.find(r.metric)?.id, people.find(r.person)?.self === true, tally);
      case "contact":
        return writeContact(actor, r, tally);
      // Approvals and Snapshots are written at the end, once everything they rest on is in.
      case "approval":
        return held.approval(r);
      case "decision":
        return writeDecision(actor, r, metrics.find(r.metric), tally);
      case "snapshot":
        return held.snapshot(r, tally);
      // Left out, and said so in the report the person confirmed (LEFT_OUT): a Retention can delete numbers, the rest wait for later tickets.
      case "thread":
      case "retention":
      case "standin":
        return;
      case "group":
        groups.set(r.id, await createGroup(actor, r.name));
        return bump("groups");
      case "theme":
        themes.set(r.id, (await addThemeFromFile(actor, r.theme, "Imported from a Workspace Export")).id);
        await keepLineage("themes", workspaceId, themes.need(r.id), salt, r.lineage);
        return bump("themes");
      case "app_look": {
        const look = await addAppLook(actor, r.name, r.look);
        if (r.applied) await applyAppLook(actor, look.id);
        return bump("looks");
      }
      case "person": {
        // The person who writes is the Owner already: never invited, they own what the records say they owned.
        people.set(r.id, { label: r.id, self: source.isSelf(r), role: r.role, email: r.email, plan: emptyPlan(r.name), groups: r.groups ?? [] });
        return bump("people");
      }
      case "metric":
        return metric(r);
      case "total": {
        const total = metrics.need(r.metric);
        await restoreTotal(actor, total.id, r.targets, r.parts.map((p) => ({ id: metrics.need(p.metric).id, first: p.first, last: p.last ?? null })));
        return bump("totals");
      }
      case "dashboard": {
        await writeFormulas();
        const t = dashboardTemplateFromFile(r.dashboard);
        const fills = r.slots.map((list) => list.map((l) => metrics.need(l).id));
        const made = await createDashboardFromBody(actor, { name: r.dashboard.name, slots: t.slots, body: { ...t.body, fontSet: r.fontSet } }, r.dashboard.name, fills, "Imported from a Workspace Export");
        dashboards.set(r.id, made);
        await keepLineage("dashboards", workspaceId, made, salt, r.lineage);
        if (r.archived) await db().from("dashboards").update({ archived_at: new Date().toISOString() }).eq("id", made).eq("workspace_id", workspaceId).throwOnError();
        // The importer owns every Metric of the file here, so the same checks as a set chosen by hand pass.
        if (r.metricSet) await saveMetricSet(actor, made, r.metricSet.map((l) => metrics.need(l).id));
        return bump("dashboards");
      }
      case "deck": {
        // A deck that shows Metrics arrives as a deck Ziffr makes, about those Metrics, as "Make the slides again" would:
        // the file's typed words and layout are not carried over. One with no Slot filled has nothing to make slides of,
        // so it keeps the old form: empty, with the template beside it, laid out on its first opening.
        const themeId = r.theme === undefined ? null : themes.need(r.theme);
        const fills = r.slots.map((list) => list.map((l) => metrics.need(l).id));
        // As a dashboard's Slots, a deck's take no Rating until the Goal tile exists (rating-widget-guard.ts).
        await assertNoRatingOnWidget(workspaceId, fills.flat());
        const fonts = fontSet(r.fontSet)?.key;
        const body = { ...deckTemplateFromFile(r.deck, new Map(), themeId), ...(fonts ? { fontSet: fonts } : {}) };
        const { data: tpl, error } = await db().from("team_templates").insert({ name: r.deck.name.slice(0, 80), description: "", kind: "deck", view: "deck", slots: templateSlots(r.deck.slots), body, w: 0, h: 0, owner_id: personId, workspace_id: workspaceId }).select("id").single();
        if (error || !tpl) throw new Error("A deck could not be kept.");
        let deckId: number;
        if (fills.some((list) => list.length)) {
          // Theme and fonts come from the template's body; the template itself was only the way in.
          deckId = (await makeDeckFromTemplate(actor, { template: tpl.id, name: r.deck.name, fills })).id;
          const { error: leftOver } = await db().from("team_templates").delete().eq("id", tpl.id).eq("workspace_id", workspaceId);
          if (leftOver) throw new Error("A deck's template could not be removed.");
          // A made deck has a largest size: the Metrics that did not fit are counted, never dropped silently.
          const { data: made, error: unread } = await db().from("decks").select("document, made").eq("id", deckId).eq("workspace_id", workspaceId).single();
          if (unread || !made) throw new Error("A deck could not be kept.");
          const shown = new Set(deckMetricIds(made.document, made.made));
          const missing = new Set(fills.flat().filter((m) => !shown.has(m))).size;
          if (missing) bump("deckMetricsLeftOut", missing);
        } else {
          deckId = await createDeck(actor, r.deck.name);
          if (themeId !== null) await setDeckTheme(actor, deckId, themeId);
          if (fonts) await setDeckFontSet(actor, deckId, fonts);
          await db().from("decks").update({ document: { importSeed: { template: tpl.id, fills } } }).eq("id", deckId).eq("workspace_id", workspaceId);
        }
        decks.set(r.id, deckId);
        await keepLineage("decks", workspaceId, deckId, salt, r.lineage);
        if (r.archived) await db().from("decks").update({ archived_at: new Date().toISOString() }).eq("id", deckId).eq("workspace_id", workspaceId).throwOnError();
        return bump("decks");
      }
      case "workflow": {
        const body = workflowTemplateFromFile(r.workflow);
        // The file holds how many Approvers there are, never who: until people join, the Owner approves.
        // Its Checklist Items come with nobody to tell or to tick them off, as when a Workflow is made from a template.
        const open = fromWorkflowTemplate({ ...body, steps: body.steps.map((s) => (s.type === "approve" ? { ...s, approvers: 0 } : s)) }, []) as WorkflowConfig;
        const config: WorkflowConfig = { ...open, steps: open.steps.map((s) => (s.type === "approve" ? { ...s, approvers: [personId] } : s)) };
        const id = await saveWorkflow(actor, null, r.workflow.name, config, { message: "Imported from a Workspace Export" });
        workflows.set(r.id, id);
        await keepLineage("workflows", workspaceId, id, salt, r.lineage);
        for (const l of r.metrics) {
          const m = metrics.need(l);
          if (!m.derived) await setMetricWorkflow(actor, m.id, id);
        }
        return bump("workflows");
      }
      case "share": {
        const id = objectOf(r.of.kind, r.of.id);
        if (r.with.kind === "group") await shareWithGroup(actor, r.of.kind, id, groups.need(r.with.id), "viewer");
        else {
          const p = people.need(r.with.id);
          // Nothing is shared with the Owner: they own it. Everyone else gets it when they join.
          if (!p.self) p.plan.shares.push({ type: r.of.kind, id });
        }
        return bump("shares");
      }
      case "target":
      case "projection": {
        await values.flush();
        const m = metrics.need(r.metric);
        // A Rating has one Target, a Step to reach, and none for single periods: a file made before that rule may carry some, left out and counted rather than aborting the import.
        if (r.kind === "target" && m.scale) return bump("ratingTargetsLeftOut");
        // A Target Series point is one number: the upper end for a Metric where lower is better, the lower end otherwise.
        const v = r.kind === "projection" ? r.value : m.polarity === "lower" ? (r.max ?? r.min) : (r.min ?? r.max);
        await series.add(r.kind, r.metric, m.id, r.period, v as number);
        return bump(r.kind === "target" ? "targets" : "projections");
      }
      case "value": {
        await series.flush();
        const m = metrics.need(r.metric);
        // A Derived Metric is computed: a file that carries values for one has them left out, and says so.
        if (m.derived) return bump("derivedValuesSkipped");
        // What the file holds of a Metric and is not written as a value: still counted when the Metric is added up.
        const aside = () => {
          const f = figures.get(r.metric) ?? { id: m.id, derived: false, count: 0, sum: 0, sumAbs: 0 };
          const left = f.left ?? { count: 0, sum: 0, sumAbs: 0 };
          f.left = { count: left.count + 1, sum: left.sum + r.value, sumAbs: left.sumAbs + Math.abs(r.value) };
          figures.set(r.metric, f);
        };
        // A Rating holds only a Step of its Scale and no breakdown (spec 0122): the file is untrusted, so anything else is left out and counted.
        if (m.scale && (r.breakdown?.length || !takesValue(m.scale, r.value))) {
          aside();
          return bump("ratingValuesSkipped");
        }
        // A forecast goes into its own place, and a period that has not begun takes nothing else (spec 0131); the file is untrusted.
        today ??= await workspaceToday(workspaceId);
        if (r.forecast === true) {
          // Kept apart from values (spec 0131), so none of it is among the values written.
          aside();
          const far = latestPeriodTaken({ period: m.period, accepts_future: true }, periodStart(today, m.period, toYearStart(w.yearStart)));
          if (r.period > far) return bump("futureValuesSkipped");
          await importForecast(workspaceId, m.id, r.period, r.value, { submittedByName: r.submittedBy, createdAt: r.recordedAt, breakdown: r.breakdown, note: r.note, held: r.waitsForApproval, approved: r.approvedBy !== undefined, id: source.lineId?.(line) });
          return bump("values");
        }
        if (r.period > today) {
          aside();
          return bump("futureValuesSkipped");
        }
        // A Provisional value goes beside the values, never among them (spec 0149).
        if (r.provisional === true) return importProvisional(workspaceId, m.id, r.period, r.value, { asOf: r.asOf!, createdAt: r.recordedAt, id: source.lineId?.(line) }).then(() => (aside(), bump("values")));
        // Counted, not checked: a restore holds nothing (spec 0107, decision on a Workspace restore).
        const held = ranges.get(m.id);
        if (held && judgeAgainstRange(held.range, r.value).verdict !== "inside") held.outside += 1;
        await values.add(m.id, r);
        const f = figures.get(r.metric) ?? { id: m.id, derived: false, count: 0, sum: 0, sumAbs: 0 };
        f.count += 1; f.sum += r.value; f.sumAbs += Math.abs(r.value);
        figures.set(r.metric, f);
        return bump("values");
      }
    }
  };

  // The Workspace's day, read once its time zone is set.
  let today: string | undefined;

  const metric = async (r: MetricRecord) => {
    const f = r.metric;
    const derived = f.formula !== undefined;
    // A Total's record may come later, but from the start it takes no values, so no Source, Submitter or Workflow.
    const computed = derived || totals.has(r.id);
    if (keys.has(r.key)) throw new ImportProblem(`The Metric key “${r.key}” is listed twice.`);
    // A Rating's Target is one end, the one its Polarity fits (spec 0122): an older file may carry both, so the other end is left out and counted.
    const rated = f.kind === "rating" && (f.polarity === "higher" || f.polarity === "lower");
    const dropMin = rated && f.polarity === "lower" && f.targetMin != null;
    const dropMax = rated && f.polarity === "higher" && f.targetMax != null;
    if (dropMin || dropMax) bump("ratingTargetsLeftOut");
    const made = await createMetric(actor, {
      name: f.name, description: f.description ?? "", calculationNote: f.calculationNote,
      // A name the app would refuse is left out, so an import never fails on one.
      otherNames: (r.otherNames ?? []).filter((n) => "names" in cleanOtherNames([n])), unit: f.unit ?? "", unitPosition: f.unitPosition, format: f.valueFormat, decimals: f.decimals, askNote: f.askForNote, period: f.period,
      submissionRule: f.submissionRule, polarity: f.polarity, aggregation: f.aggregation, targetMin: dropMin ? null : f.targetMin ?? null, targetMax: dropMax ? null : f.targetMax ?? null,
      attainmentMethod: f.attainmentMethod ?? null,
      // A Rating (spec 0122) goes through createMetric, which holds the plan's gate and reads the Scale in full.
      ...(f.kind === "rating" ? { kind: "rating" as const, scale: f.scale } : {}),
      // The file is untrusted: only a real `true` hides (the check holds it to a boolean); an older file has none.
      hidden: r.hidden === true, acceptsFuture: !computed && r.acceptsFuture === true,
      hierarchyCell: r.hierarchyCell === true,
      // A Derived Metric takes no values, so no Source.
      sources: computed ? [] : f.sources,
    }, noEffects);
    keys.set(r.key, made.slug);
    // A Derived Metric or Total carries none. The ends of a file are checked once more here (finite, in order), as the file check does.
    // A range the file puts on a Total (or a Derived Metric) is not kept either, and is counted so the Owner is told.
    if (computed && (r.allowedMin !== undefined || r.allowedMax !== undefined)) bump("rangesLeftOut");
    else if (!computed && (r.allowedMin !== undefined || r.allowedMax !== undefined)) {
      const clean = cleanAllowedRange(r.allowedMin ?? null, r.allowedMax ?? null);
      if (clean.range && hasRange(clean.range)) ranges.set(made.id, { range: clean.range, outside: 0 });
      else bump("rangesLeftOut");
    }
    // The days a Feed has (Expected By); the core checks the number itself.
    if (!computed && r.expectedDays !== undefined) await setExpectedDays(actor, made.id, r.expectedDays);
    // The Owner owns every Metric: the file's owner is applied when that person joins (never a Guest).
    figures.set(r.id, { id: made.id, derived: computed, count: 0, sum: 0, sumAbs: 0 });
    metrics.set(r.id, { id: made.id, slug: made.slug, derived: computed, polarity: f.polarity, rule: f.submissionRule ?? "overwrite", period: f.period, ...(f.kind === "rating" ? { scale: readScale(f.scale) } : {}) });
    await keepLineage("metrics", workspaceId, made.id, salt, r.lineage);
    if (derived) formulas.push({ id: made.id, name: f.name, formula: f.formula! });
    if (r.tags?.length) {
      try {
        await setMetricTags(actor, made.id, r.tags);
      } catch {
        bump("tagsLeftOut", r.tags.length);
      }
    }
    // Nobody sends values for a computed Metric: no Token now and none in an invitation's plan.
    const submitters: string[] = [];
    for (const label of computed ? [] : r.submitters ?? []) {
      const p = people.need(label);
      if (p.self) submitters.push(personId);
      else p.plan.submits.push(made.id);
    }
    if (submitters.length) await addSubmitters(actor, made.id, submitters, noEffects);
    if (r.owner !== undefined) {
      const o = people.need(r.owner);
      if (!o.self && o.role !== "guest") o.plan.owns.push(made.id);
    }
    bump("metrics");
  };

  let done = 0;
  let savedMark = source.resume?.mark ?? 0;
  // Priced kits take effect at the end, so that their lock cannot refuse what the import itself writes.
  const kits: KitRecord[] = [];
  for await (const { record, line } of source.records) {
    if (record.kind === "kit") {
      kits.push(record);
      continue;
    }
    if (line <= resumeLine) {
      replay(record);
      continue;
    }
    // From the first write that cannot be written twice, a stop is no longer resumable: the checkpoint goes first, so a stop in between undoes.
    if (checkpointKept && !REPEATABLE.has(record.kind) && checkpointSaved) {
      checkpointKept = false;
      await source.dropCheckpoint?.();
    }
    // The job must still carry this run's token. Not fenced in the database: a process stalled right after the check can write once (see the threat model).
    if (!REPEATABLE.has(record.kind)) await source.stillMine?.();
    // Formulas once every Metric and Total is made: one may name a Metric listed after it.
    if (record.kind !== "metric" && record.kind !== "total") await writeFormulas();
    await apply(record, line);
    if (++done % 50 === 0) await source.progress?.(stepOf(record.kind), line);
    // Just after a batch of values was written (none waiting, a new highest row): a place to continue from.
    if (record.kind === "value" && values.waiting === 0 && values.lastId > savedMark) {
      savedMark = values.lastId;
      await source.stillMine?.();
      if (checkpointKept) {
        await source.checkpoint?.(() => ({ line, mark: values.lastId, state: snapshot() }));
        checkpointSaved = true;
      }
    }
  }
  if (checkpointKept) {
    checkpointKept = false;
    await source.dropCheckpoint?.();
  }
  await writeFormulas();
  await series.flush();
  await values.flush();
  await source.stillMine?.(); // The loop's check ends with the last record: a job ended meanwhile gets none of what follows.
  await setRanges(actor, ranges, bump);

  await held.write(actor, (l) => metrics.find(l), (l) => dashboards.find(l), tally, async () => source.stillMine?.());

  await source.progress?.("Keeping the people as invitations", null, counts);
  await source.stillMine?.();
  // The people last: their plans are complete. Approvals and Snapshots (above) send nothing.
  await source.keepPeople(actor, [...people.all()], (label) => groups.need(label));
  await source.stillMine?.();
  await restoreKits(workspaceId, kits, { metrics: new Map([...metrics.map()].map(([label, m]) => [label, m.id])), dashboards: dashboards.map(), decks: decks.map(), workflows: workflows.map() }, actor.personId);
  for (const [k, n] of Object.entries(tally)) if (n) counts[k as keyof ImportCounts] = n;
  return { figures, counts, groups: groups.map(), metrics: new Map([...metrics.map()].map(([label, m]) => [label, m.id])), dashboards: dashboards.map(), decks: decks.map(), workflows: workflows.map() };
}

/** The words of the step a kind of record belongs to, for the progress page. */
const stepOf = (kind: WorkspaceExportRecord["kind"]): string =>
  ({ header: "Reading the file", group: "Groups", theme: "Themes", app_look: "App Looks", person: "People", metric: "Metrics", total: "Totals", dashboard: "Dashboards", deck: "Decks", workflow: "Workflows", share: "Shares", kit: "Starter Kits", offer: "Offers", note: "Notes", lock: "Locks", approval: "Approvals", decision: "Decisions", thread: "Threads", snapshot: "Snapshots", alert: "Alerts", retention: "Retentions", contact: "Contacts", standin: "Stand-ins", target: "Targets", projection: "Projections", value: "Values", end: "Finishing" })[kind];

/** Target Series or Projection points of one Metric, held until a call can take them, in rising order as the file lists them. */
class SeriesBuffer {
  private held: { kind: "target" | "projection"; label: string; id: number; rows: { period: string; value: number }[] } | null = null;
  constructor(private readonly actor: Actor) {}
  async add(kind: "target" | "projection", label: string, id: number, period: string, value: number): Promise<void> {
    if (this.held && (this.held.kind !== kind || this.held.label !== label || this.held.rows.length >= SERIES_BATCH)) await this.flush();
    this.held ??= { kind, label, id, rows: [] };
    this.held.rows.push({ period, value });
  }
  async flush(): Promise<void> {
    const h = this.held;
    this.held = null;
    if (h?.rows.length) await saveSeriesRows(this.actor, h.id, h.kind, h.rows, "Imported from a Workspace Export");
  }
}

/** Values written in batches, each sealed for its row under the Workspace's key as every value is, as Imports. */
export class ValueWriter {
  private rows: { metric: number; r: ValueRecord }[] = [];
  /** The highest observation id this writer has written (the checkpoint's mark). */
  lastId = 0;
  /** Values waiting for the next batch. */
  get waiting(): number { return this.rows.length; }
  constructor(private readonly workspaceId: string, private readonly keepSource = false, private readonly guard?: { job: string; run: string }) {}
  private channel(sourceId: ValueRecord["source"]): { source: string; imported: boolean } {
    return this.keepSource && sourceId && sourceId !== "import" ? { source: sourceId, imported: false } : { source: "web_form", imported: true };
  }
  async add(metric: number, r: ValueRecord): Promise<void> {
    this.rows.push({ metric, r });
    if (this.rows.length >= VALUE_BATCH) await this.flush();
  }
  async flush(): Promise<void> {
    const batch = this.rows.splice(0);
    if (!batch.length) return;
    const cipher = await workspaceCipher(this.workspaceId);
    const ids = await reserveIds("observations", batch.length);
    const parts = batch.reduce((n, b) => n + (b.r.breakdown?.length ?? 0), 0);
    const partIds = parts ? await reserveIds("breakdown_rows", parts) : [];
    let next = 0;
    const observations = batch.map((b, i) => ({
      id: ids[i], metric_id: b.metric, period_start: b.r.period, ...written(cipher, "observations", ids[i], b.r.value),
      // Every value is an Import (history), whatever Source the file says; only a Showcase build keeps the channel.
      submitter_id: null, ...this.channel(b.r.source), created_at: b.r.recordedAt ?? new Date().toISOString(),
      // Who sent it stays as a name, sealed for the value's row (an id of the old Workspace would mean nothing here).
      submitted_by_name: b.r.submittedBy === undefined ? null : cipher.seal({ table: "observations", column: "submitted_by_name", row: ids[i] }, b.r.submittedBy),
      // And who entered it for them, the same way (spec 0046): shown on the Metric page only, never to Guests.
      entered_by_name: b.r.enteredBy === undefined ? null : cipher.seal({ table: "observations", column: "entered_by_name", row: ids[i] }, b.r.enteredBy),
    }));
    const breakdown = batch.flatMap((b, i) => {
      if (!b.r.breakdown?.length) return [];
      const planned = planRows(cipher, false, [], b.r.breakdown, partIds.slice(next, (next += b.r.breakdown.length)));
      return planned.map((p, position) => ({ id: p.id, observation_id: ids[i], label: p.label, label_index: p.index, value: p.value, value_sealed: p.value_sealed, position, parent_id: p.parent ?? null }));
    });
    if (this.guard) {
      // One database step: the job is checked (locked `for share`) and the values inserted in the same transaction, so a resume that took over cannot be written under.
      const { data: ok, error } = await db().rpc("import_write_values", { p_job: this.guard.job, p_run: this.guard.run, p_observations: observations, p_breakdown: breakdown });
      if (error) throw new Error("Values could not be written.");
      if (ok !== true) throw new TakenOver();
    } else {
      const { error } = await db().from("observations").insert(observations);
      if (error) throw new Error("Values could not be written.");
      for (let i = 0; i < breakdown.length; i += 1000) {
        const { error: e2 } = await db().from("breakdown_rows").insert(breakdown.slice(i, i + 1000));
        if (e2) throw new Error("Values could not be written.");
      }
    }
    this.lastId = Math.max(this.lastId, ...ids);
  }
}

