// Organisation import (GLOSSARY: Organisation Export, Organisation, Offer, Workspace Import; spec 0111, ticket 6): an archive made by
// the Organisation Export (a manifest and one Workspace file each) is imported by a signed-in person in two steps. The DRY RUN reads
// the archive strictly (organisation-archive.ts), runs the Workspace import's own dry run on every file, works out which Offers
// can be made again, checks the Workspace Allowance, and WRITES NOTHING; it answers with one report and its digest. The CONFIRM
// step takes that digest back (the same mechanism as the Workspace import: the digest of the report the person saw), makes the
// Organisation where the Installation has more than one (the importer is its Admin and the Owner of every Workspace they
// import), imports each file through the EXISTING Workspace import as that person (held hidden), makes the Offers again, and only then
// opens every Workspace. ALL OR NONE: if any step fails, every Workspace made is undone and the Organisation made by this import is
// deleted. Nothing is sent: the Workspace import pauses Alerts and switches effects off, and no Offer sends anything.
// Security: only a signed-in person (never a key, Token, View Link or assistant); every id in a file is a label; the archive is
// untrusted (strict names, sizes and digests) and lives in a private folder deleted in `finally`. The manifest carries no Offer and
// no roster of Admins, so the Offers come from the `offer` records of the Workspace files (made, live, by Metric name and the target
// Workspace's name, both ends in the archive) and the importer is the one Organisation Admin: nobody else is made an Admin.
import { randomUUID } from "node:crypto";
import { copyFile, chmod, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createReadStream } from "node:fs";
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { assertNotMadeUp } from "./made-up-person";
import { refuseNewWorkspaceInDemoOnly } from "./demo-only";
import { refuseNewWorkspaceInShowcaseOnly } from "./showcase-switch";
import { assertMayOwnDefault } from "./workspace-limits";
import { createFirstOrganisation, deleteOrganisationIfEmpty, installationIsHosted } from "./organisations";
import { offersAreOn, setAcceptsOffers } from "./accepts-offers";
import { makeOffer } from "./offers";
import { getMetrics } from "./workspace-data";
import { cloudEnabled } from "./cloud-api";
import { resolveFeature, withoutCloud } from "./feature-access";
import { organisationOfNewWorkspace, resolveWorkspaceAllowance } from "./workspace-allowance";
import { readVerifiedWorkspaceExport } from "./workspace-export-file";
import { readFileCounts, type FileCounts } from "./operator-plan";
import { beginImport, claimUpload, endStaleImports, importLimits, importOffered, importStatus, ImportProblem, previewWorkspaceImport, STALE_SECONDS, undoWorkspace } from "./workspace-import";
import { confirmationOf, type ImportReport } from "./workspace-import-report";
import { assertFreshInstallationAdmin, type InstallationActor } from "./installation-admins";
import { ArchiveProblem, readOrganisationArchive, type ReadArchive } from "./organisation-archive";

/** One Offer to make again: by the labels of its two Workspaces and the name of the Metric. */
export type PlannedOffer = { from: string; to: string; metric: string };
/** An Offer of the file that cannot be made again, and why in words. */
export type UnmadeOffer = { from: string; to: string | null; metric: string; why: string };

/** The combined dry-run report of an Organisation import. */
export type OrganisationImportReport = {
  organisationName: string;
  /** `new`: an Organisation is made with the importer as its Admin; `installation`: this Installation has one Organisation, so the Workspaces join it. */
  organisation: "new" | "installation";
  exportedAt: string;
  partial: boolean;
  workspaces: { label: string; name: string; report: ImportReport }[];
  offers: { toMake: PlannedOffer[]; cannot: UnmadeOffer[]; acceptingFrom: string[] };
  /** The Workspace Allowance against the Workspaces the file adds; null while there is no limit. */
  allowance: { needed: number; allowance: number } | null;
  /** The digest to hand back to confirm this report. */
  confirmation: string;
};

/** The words for a person who may not import. */
const NOT_FOR_KEYS = "An Organisation import is for a signed-in person, not for a key.";
/** The most Offers one import reads from its files (20,000 for each file are allowed; an Organisation has far fewer). */
const MAX_OFFERS = 20_000;

/** For the operator import only (never from a browser; operator-import.ts makes it after the operator and the customer's paid Plan are checked): the Workspaces join the customer's existing Organisation, and `check` refuses what its Plan cannot hold before anything is made. */
export type OperatorTarget = { operator: InstallationActor; metricLimit: number | null; importerAddress: string | null; check: (files: FileCounts[]) => Promise<void> };

/** Who may import: a signed-in person who may make a Workspace here, on an Installation that takes imports. Throws in plain words. */
async function assertMayImport(person: { personId: string; viaKey?: true; key?: unknown }): Promise<void> {
  if (person.viaKey || person.key) throw new Forbidden(NOT_FOR_KEYS);
  refuseNewWorkspaceInDemoOnly();
  refuseNewWorkspaceInShowcaseOnly();
  await assertNotMadeUp({ personId: person.personId }, "do that in a Showcase");
  if (!importOffered()) throw new Error("A new Workspace on hosted Ziffr is a trial: import an Organisation Export on an Installation of your own.");
  await assertMayOwnDefault(person.personId);
}

/** A private copy of a Workspace file under the name the Workspace import takes and deletes (it is given a path, never a name from the archive). */
async function copyForImport(from: string): Promise<string> {
  const to = join(tmpdir(), `ziffr-import-${randomUUID()}`);
  await copyFile(from, to);
  await chmod(to, 0o600);
  return to;
}

/** What the dry run reads of one file besides the Workspace import's own report: its Workspace's name and the live Offers it made, by Metric name. */
async function offersOfFile(path: string): Promise<{ name: string; made: { metric: string; to: string; live: boolean; found: number }[] }> {
  let name = "";
  const metrics = new Map<string, number>();
  const made: { metric: string; to: string; live: boolean; found: number }[] = [];
  for await (const { record } of readVerifiedWorkspaceExport(() => createReadStream(path), importLimits())) {
    if (record.kind === "header") name = record.workspace.name;
    else if (record.kind === "metric") metrics.set(record.metric.name, (metrics.get(record.metric.name) ?? 0) + 1);
    else if (record.kind === "offer" && record.direction === "made") {
      if (made.length >= MAX_OFFERS) throw new ImportProblem("The file holds more Offers than an Installation reads.");
      made.push({ metric: record.name, to: record.workspace, live: record.state === "live", found: metrics.get(record.name) ?? 0 });
    }
  }
  return { name, made };
}

/** The Workspace Allowance for the Workspaces the file adds, checked before anything is made: refused up front, never over by grace. */
async function allowanceFor(personId: string, adding: number, organisation: "new" | "installation"): Promise<{ needed: number; allowance: number } | null> {
  let allowance: number | null;
  let have = 0;
  if (organisation === "new") {
    // The Organisation does not exist yet: what a new one gets.
    const a = cloudEnabled() ? resolveFeature("workspaces", { size: null, override: null }) : withoutCloud("workspaces", new Date());
    allowance = typeof a.value === "number" ? a.value : null;
  } else {
    const org = await organisationOfNewWorkspace(personId);
    allowance = org ? await resolveWorkspaceAllowance(org) : null;
    if (org && allowance !== null) {
      const { data, error } = await db().rpc("organisation_workspace_count", { p_org: org });
      if (error || typeof data !== "number") throw new Error("The Workspaces could not be counted.");
      have = data;
    }
  }
  if (allowance === null) return null;
  if (have + adding > allowance) throw new ImportProblem(`This Ziffr may hold ${allowance.toLocaleString("en")} Workspace${allowance === 1 ? "" : "s"}; the file adds ${adding.toLocaleString("en")} to ${have.toLocaleString("en")}. Nothing was imported.`);
  return { needed: adding, allowance };
}

/** Everything both steps share: the archive read, each file dry-run, the Offers worked out. Writes nothing. */
async function checkArchive(personId: string, read: ReadArchive, op?: OperatorTarget): Promise<{ report: OrganisationImportReport; reports: ImportReport[] }> {
  const { manifest, files } = read;
  const hosted = await installationIsHosted();
  const organisation = hosted && !op ? "new" : "installation";
  // First of all, so a retry after a crash finds the Organisation and hidden Workspaces the dead import left already gone.
  await endStaleImports();
  // A new Organisation is only for a person who has none to join: one who administers an Organisation here keeps new Workspaces in it,
  // as when they start one themselves, so an import never goes round the Workspace and trial allowances with a second Organisation.
  // The operator import joins the customer's Organisation on purpose, and counts the Plan itself.
  if (op) await op.check(await Promise.all(read.files.map((f) => readFileCounts(f.path, op.importerAddress))));
  if (hosted && !op && (await organisationOfNewWorkspace(personId))) throw new ImportProblem("You already administer an Organisation on this Ziffr, and its Workspaces stay in it: an Organisation import would make a second one. Nothing was imported.");
  const reports: ImportReport[] = [];
  const named: { label: string; name: string; offers: Awaited<ReturnType<typeof offersOfFile>>["made"] }[] = [];
  for (const [i, f] of files.entries()) {
    // The Workspace import's own dry run, exactly as for one file: it claims a place, reads, deletes its copy and its job.
    const job = await claimUpload(personId, op?.operator);
    const copy = await copyForImport(f.path);
    let report: ImportReport;
    try {
      report = await previewWorkspaceImport(personId, job, copy, op ? { metricLimit: op.metricLimit } : {});
    } catch (e) {
      await rm(copy, { force: true });
      await db().from("workspace_imports").delete().eq("id", job).eq("created_by", personId);
      throw e instanceof Error ? new ImportProblem(`${manifest.workspaces[i].name}: ${e.message}`) : e;
    }
    reports.push(report);
    named.push({ label: f.label, name: report.workspaceName, offers: (await offersOfFile(f.path)).made });
  }
  const allowance = op ? null : await allowanceFor(personId, files.length, organisation);
  const byName = new Map<string, string[]>();
  for (const n of named) byName.set(n.name, [...(byName.get(n.name) ?? []), n.label]);
  const on = await offersAreOn();
  const toMake: PlannedOffer[] = [];
  const cannot: UnmadeOffer[] = [];
  const seen = new Set<string>();
  for (const n of named) {
    for (const o of n.offers) {
      const targets = byName.get(o.to) ?? [];
      const why = !on ? "Offers are switched off on this Installation."
        : !o.live ? "It was not live when the file was made."
        : targets.length === 0 ? "Its other Workspace is not in the file."
        : targets.length > 1 ? "Two Workspaces of the file have the name of its other Workspace."
        : o.found !== 1 ? "Its Metric is not in the file once, by name."
        : null;
      if (why) { cannot.push({ from: n.label, to: targets.length === 1 ? targets[0] : null, metric: o.metric, why }); continue; }
      const key = `${n.label}\u0000${targets[0]}\u0000${o.metric}`;
      if (seen.has(key)) continue;
      seen.add(key);
      toMake.push({ from: n.label, to: targets[0], metric: o.metric });
    }
  }
  const acceptingFrom = [...new Set(toMake.map((o) => o.to))];
  const body = {
    organisationName: manifest.organisation.name, organisation, exportedAt: manifest.exportedAt, partial: manifest.partial,
    workspaces: manifest.workspaces.map((w, i) => ({ label: w.label, name: reports[i].workspaceName, digest: w.digest, report: reports[i] })),
    offers: { toMake, cannot, acceptingFrom }, allowance,
  };
  return {
    reports,
    report: { organisationName: body.organisationName, organisation, exportedAt: body.exportedAt, partial: body.partial, workspaces: body.workspaces.map(({ label, name, report }) => ({ label, name, report })), offers: body.offers, allowance, confirmation: confirmationOf(body) },
  };
}

/** Reads the archive into a private folder, runs `use`, and deletes the folder and the archive however it ends. */
async function withArchive<T>(archivePath: string, use: (read: ReadArchive) => Promise<T>): Promise<T> {
  let dir: string | null = null;
  try {
    return await use(await readOrganisationArchive(archivePath, tmpdir(), (d) => { dir = d; }));
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true });
    await rm(archivePath, { force: true });
  }
}

/**
 * The dry run: what importing the archive at `archivePath` would make, for a signed-in person. Writes nothing, deletes the archive
 * however it ends. Refuses a key, a made-up person and an Installation that does not take imports. Throws `ArchiveProblem` or
 * `ImportProblem` in words for the person.
 */
export async function previewOrganisationImport(person: { personId: string; viaKey?: true; key?: unknown }, archivePath: string): Promise<OrganisationImportReport> {
  try {
    await assertMayImport(person);
    return await withArchive(archivePath, async (read) => (await checkArchive(person.personId, read)).report);
  } finally {
    await rm(archivePath, { force: true });
  }
}

/** What an Organisation import made: the Organisation (null where the Installation has one), the Workspaces by label, and the Offers made and not made. */
export type OrganisationImportResult = { organisationId: string | null; workspaces: { label: string; workspaceId: string }[]; offersMade: number; offersNotMade: UnmadeOffer[] };

/**
 * The confirm step: imports the archive at `archivePath` as the person, if `confirmation` is the digest of the report the dry run gives
 * for this very archive now. Makes the Organisation (where the Installation has more than one; the person is its Admin), each
 * Workspace through the Workspace import in the manifest's order (the person is its Owner), then the Offers, then opens all. ALL OR NONE.
 * Offers that cannot be made are reported, never a reason to undo. Deletes the archive however it ends.
 */
export async function importOrganisation(person: { personId: string; viaKey?: true; key?: unknown }, archivePath: string, confirmation: unknown): Promise<OrganisationImportResult> {
  try {
    await assertMayImport(person);
    return await withArchive(archivePath, async (read) => {
      const { report, reports } = await checkArchive(person.personId, read);
      if (typeof confirmation !== "string" || confirmation !== report.confirmation) throw new ImportProblem("Check the report of this file and confirm it before it is imported. Nothing was imported.");
      return await makeAll(person.personId, read, report, reports);
    });
  } finally {
    await rm(archivePath, { force: true });
  }
}

/** Makes everything of a confirmed report, or undoes it all and says why. */
async function makeAll(personId: string, read: ReadArchive, report: OrganisationImportReport, reports: ImportReport[], op?: OperatorTarget): Promise<OrganisationImportResult> {
  const made: { label: string; workspaceId: string }[] = [];
  let organisationId: string | null = null;
  // ONE row for the whole import with a heartbeat (see `endStaleOrganisationImports`): written before anything is made, so a process
  // that dies at any point leaves a row the stale sweep undoes. The Organisation's id is chosen here and noted first.
  const group = randomUUID();
  const madeOrganisation = report.organisation === "new" ? randomUUID() : null;
  // The heartbeat is refreshed before and after every step and by a timer; a refresh that fails, or finds the row claimed by the
  // sweep (or gone), stops the import (a blocked event loop can stall the timer, so the steps cannot rely on it).
  let beatFailed = false;
  const beat = async () => {
    const { data, error } = await db().from("workspace_imports").update({ updated_at: new Date().toISOString() }).eq("id", group).eq("held_group", true).is("claimed_at", null).select("id");
    if (error || data?.length !== 1) throw new ImportProblem("The import lost its place (it stood still too long) and was ended.");
  };
  const alive = async () => {
    if (beatFailed) throw new ImportProblem("The import lost its place (it stood still too long) and was ended.");
    await beat();
  };
  let heart: ReturnType<typeof setInterval> | null = null;
  let undone = true;
  try {
    await db().from("workspace_imports").insert({ id: group, created_by: personId, status: "done", step: "Organisation import", held_group: true, organisation_id: madeOrganisation, made_organisation: madeOrganisation !== null }).throwOnError();
    heart = setInterval(() => { void beat().catch(() => { beatFailed = true; }); }, Math.max(1000, (STALE_SECONDS * 1000) / 4));
    if (madeOrganisation) {
      // Re-checked in the statement that creates it, under a per-person lock: two confirms at once make one Organisation.
      const org = await createFirstOrganisation({ personId }, report.organisationName, madeOrganisation);
      if (!org) throw new ImportProblem("You already administer an Organisation on this Ziffr, and its Workspaces stay in it: an Organisation import would make a second one.");
      organisationId = org.id;
    }
    for (const [i, f] of read.files.entries()) {
      await alive();
      const job = await claimUpload(personId, op?.operator);
      await db().from("workspace_imports").update({ import_group: group }).eq("id", job).eq("created_by", personId).throwOnError();
      const copy = await copyForImport(f.path);
      let begun: Awaited<ReturnType<typeof beginImport>>;
      try {
        begun = await beginImport(personId, job, copy, { confirmation: reports[i].confirmation, ...(organisationId ? { organisationId } : {}), hold: true, lineageSalt: group, ...(op ? { metricLimit: op.metricLimit } : {}) });
      } catch (e) {
        await rm(copy, { force: true });
        throw e;
      }
      await begun.done;
      const status = await importStatus(personId, begun.id);
      if (status?.status !== "done" || !status.workspaceId) throw new ImportProblem(`${report.workspaces[i].name}: ${status?.problem ?? "the import did not finish."}`);
      made.push({ label: f.label, workspaceId: status.workspaceId });
      await alive();
    }
    const { made: offersMade, notMade } = await makeOffers(personId, report, made);
    await alive();
    // Opened together, last, in ONE database step that locks the group, refuses when the sweep claimed it, and opens all or none.
    const { data: opened, error } = await db().rpc("open_import_group", { p_group: group, p_workspaces: made.map((m) => m.workspaceId) });
    if (error || opened !== made.length) throw new ImportProblem("The import was ended before it could finish.");
    return { organisationId, workspaces: made, offersMade, offersNotMade: [...report.offers.cannot, ...notMade] };
  } catch (e) {
    if (heart) clearInterval(heart);
    heart = null;
    for (const m of made.reverse()) await undoWorkspace(m.workspaceId).catch((u) => { undone = false; console.error("An Organisation import could not undo a Workspace:", (u as Error)?.name); });
    // Only the Organisation this import made (the id it noted), and only while it holds no Workspace.
    if (madeOrganisation) await deleteOrganisationIfEmpty(madeOrganisation).catch((u) => { undone = false; console.error("An Organisation import could not undo its Organisation:", (u as Error)?.name); });
    const words = e instanceof ImportProblem || e instanceof ArchiveProblem || e instanceof Forbidden ? e.message : null;
    if (!words) console.error("An Organisation import stopped on something unexpected:", (e as Error)?.name);
    throw new Error(`${words ?? "The import stopped on something unexpected."} Nothing was kept: every Workspace and Organisation this import made was removed.`);
  } finally {
    if (heart) clearInterval(heart);
    // Done or undone: the group row's work is over. When an undo failed it stays, so the stale sweep finds it and tries again.
    if (undone) await db().from("workspace_imports").delete().eq("id", group).eq("held_group", true);
  }
}

/** Makes the planned Offers as the importer, who owns both ends. The target Workspaces start to accept Offers (the file carries the fact that they did). An Offer that is refused is listed, never fatal. */
async function makeOffers(personId: string, report: OrganisationImportReport, made: { label: string; workspaceId: string }[]): Promise<{ made: number; notMade: UnmadeOffer[] }> {
  const id = new Map(made.map((m) => [m.label, m.workspaceId]));
  const owner = (workspaceId: string): Actor => ({ personId, workspaceId, role: "owner" });
  const notMade: UnmadeOffer[] = [];
  let count = 0;
  for (const label of report.offers.acceptingFrom) await setAcceptsOffers(owner(id.get(label)!), true);
  const metrics = new Map<string, Awaited<ReturnType<typeof getMetrics>>>();
  for (const o of report.offers.toMake) {
    const from = id.get(o.from)!;
    if (!metrics.has(from)) metrics.set(from, await getMetrics(from));
    const m = (metrics.get(from) ?? []).filter((x) => x.name === o.metric && !x.archived_at);
    if (m.length !== 1) { notMade.push({ ...o, why: "Its Metric was not found once, by name." }); continue; }
    try {
      await makeOffer(owner(from), { metricId: m[0].id, targetWorkspaceId: id.get(o.to) });
      count += 1;
    } catch (e) {
      notMade.push({ ...o, why: e instanceof Error && e.message ? e.message.slice(0, 200) : "It could not be made." });
    }
  }
  return { made: count, notMade };
}

/** The operator's dry run of an Organisation file for a customer (spec 0111 ticket 8): the Plan check first, then the report. Writes nothing; deletes the archive. Only operator-import.ts calls it. */
export async function previewArchiveForOperator(operator: InstallationActor, customerId: string, archivePath: string, op: OperatorTarget): Promise<OrganisationImportReport> {
  try {
    // First of all and by itself, so no future route reaches the import without the fresh Installation Admin check.
    await assertFreshInstallationAdmin(operator);
    return await withArchive(archivePath, async (read) => (await checkArchive(customerId, read, op)).report);
  } finally {
    await rm(archivePath, { force: true });
  }
}

/** The operator's confirm step: as `importOrganisation`, with the customer as the importing Owner and the Workspaces in the customer's Organisation. All or none. Only operator-import.ts calls it. */
export async function importArchiveForOperator(operator: InstallationActor, customerId: string, archivePath: string, confirmation: unknown, op: OperatorTarget): Promise<OrganisationImportResult> {
  try {
    await assertFreshInstallationAdmin(operator);
    return await withArchive(archivePath, async (read) => {
      const { report, reports } = await checkArchive(customerId, read, op);
      if (typeof confirmation !== "string" || confirmation !== report.confirmation) throw new ImportProblem("Check the report of this file and confirm it before it is imported. Nothing was imported.");
      return await makeAll(customerId, read, report, reports, op);
    });
  } finally {
    await rm(archivePath, { force: true });
  }
}
