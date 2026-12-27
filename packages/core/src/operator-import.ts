// Operator import (GLOSSARY: Installation Admin, Workspace Export, Organisation Export, Plan, Audit Log; spec 0111, ticket 8): the operator of
// Ziffr Cloud imports a Workspace or Organisation file into hosted Ziffr for a customer who has a paid Plan, and never as a button the
// customer presses. Who may: a FRESH Installation Admin on an Installation Ziffr Cloud hosts; nobody else (not an Owner, key, token,
// assistant or Guest). What it does: the Plan check first (operator-plan.ts), then the ordinary import with the CUSTOMER as the importing
// Owner, so the operator gets no membership and no key and sees counts only. Both sides get an Audit Log entry without content and both
// are written to by mail. There is no operator export: nothing here reads a customer's content back out.
import { mailName } from "./mail-links";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, chmod, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { Forbidden, Refused } from "./actor";
import { db } from "./db";
import { recordAudit } from "./audit-log";
import { deliverEmailNotice } from "./deliveries";
import { hostedByCloud } from "./installation-days";
import { assertFreshInstallationAdmin, recordInstallationEvent, type InstallationActor } from "./installation-admins";
import { sendMail } from "./mail";
import { assertNotMadeUp } from "./made-up-person";
import { importArchiveForOperator, previewArchiveForOperator, type OperatorTarget, type OrganisationImportReport, type OrganisationImportResult } from "./organisation-import";
import { assertPlanHolds, planOf, readFileCounts } from "./operator-plan";
import { organisationHasPaidPlan } from "./paid-plan";
import { organisationOfNewWorkspace } from "./workspace-allowance";
import { beginImport, claimUpload, ImportProblem, importStatus, previewWorkspaceImport } from "./workspace-import";
import type { ImportReport } from "./workspace-import-report";

/** The customer an operator imports for, and the Plan their Organisation holds. */
type Target = { customerId: string; customerName: string; address: string | null; organisationId: string; metricLimit: number | null };

const NOT_HOSTED = "Operator import is for the Installation Ziffr Cloud hosts.";
const PLAN_FIRST = "This customer has no paid Plan on hosted Ziffr yet, so nothing was imported. Set the customer's Plan first (Ziffr Cloud does that), then import again.";

/** Who asks and for whom, checked before the file is looked at: a fresh Installation Admin on hosted Ziffr, an existing customer with a paid Plan. */
async function targetOf(operator: InstallationActor, customerId: string): Promise<Target> {
  await assertFreshInstallationAdmin(operator);
  if (!hostedByCloud(process.env)) throw new Forbidden(NOT_HOSTED);
  if (typeof customerId !== "string" || !/^[0-9A-Za-z_-]{1,80}$/.test(customerId)) throw new Refused("Name the customer's account.");
  if (customerId === operator.personId) throw new Refused("An operator cannot import into their own account: the Workspace must belong to the customer.");
  await assertNotMadeUp({ personId: customerId }, "be the Owner of an imported Workspace");
  const { data } = await db().from("profiles").select("id, name, email, auth_user_id").eq("id", customerId).maybeSingle();
  if (!data || typeof data.email !== "string" || !data.email.trim()) throw new Refused("No customer account with an address has that id, so nothing was imported.");
  const organisationId = await organisationOfNewWorkspace(customerId);
  if (!organisationId || !(await organisationHasPaidPlan(organisationId))) throw new Refused(PLAN_FIRST);
  const plan = await planOf(organisationId);
  return { customerId, customerName: String(data.name ?? ""), address: typeof data.email === "string" ? data.email.trim().toLowerCase() : null, organisationId, metricLimit: plan.metricsPerWorkspace };
}

/** The digest of a file as the audit keeps it: nothing of its content. */
async function digestOf(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return `sha256:${hash.digest("hex")}`;
}

/** A private copy of a file under the name the Workspace import takes and deletes. */
async function copyOf(from: string): Promise<string> {
  const to = join(tmpdir(), `ziffr-import-${randomUUID()}`);
  await copyFile(from, to);
  await chmod(to, 0o600);
  return to;
}

/** The dry run an operator reads before importing: the Plan check first, then the report of what the file holds (counts only). Deletes the file. */
export async function previewOperatorImport(operator: InstallationActor, customerId: string, path: string): Promise<ImportReport> {
  try {
    const t = await targetOf(operator, customerId);
    await assertPlanHolds(t.organisationId, [await readFileCounts(path, t.address)]);
    const job = await claimUpload(t.customerId, operator);
    return await previewWorkspaceImport(t.customerId, job, await copyOf(path), { metricLimit: t.metricLimit });
  } finally {
    await rm(path, { force: true });
  }
}

/** What an operator import made, in counts and ids only. */
export type OperatorImportResult = { workspaceId: string; counts: Record<string, number> };

/**
 * Imports the Workspace file at `path` for the customer: the customer becomes its Owner, the operator is nothing in it. Refuses before
 * anything is written unless the operator is fresh and the customer's Plan holds the file; `confirmation` is the digest of the dry run's report.
 * Writes the Audit Log entry on both sides and mails the customer and the operator. Deletes the file however it ends.
 */
export async function operatorImportWorkspace(operator: InstallationActor, customerId: string, path: string, confirmation: unknown): Promise<OperatorImportResult> {
  try {
    const t = await targetOf(operator, customerId);
    await assertPlanHolds(t.organisationId, [await readFileCounts(path, t.address)]);
    const digest = await digestOf(path);
    const report = await previewWorkspaceImport(t.customerId, await claimUpload(t.customerId, operator), await copyOf(path), { metricLimit: t.metricLimit });
    if (typeof confirmation !== "string" || confirmation !== report.confirmation) throw new ImportProblem("Check the report of this file and confirm it before it is imported. Nothing was imported.");
    const begun = await beginImport(t.customerId, await claimUpload(t.customerId, operator), await copyOf(path), { confirmation: report.confirmation, metricLimit: t.metricLimit });
    await begun.done;
    const status = await importStatus(t.customerId, begun.id);
    if (status?.status !== "done" || !status.workspaceId) throw new ImportProblem(status?.problem ?? "The import did not finish. Nothing was kept.");
    const counts = Object.fromEntries(Object.entries(status.counts as unknown as Record<string, unknown>).filter(([, v]) => typeof v === "number")) as Record<string, number>;
    await announce(operator, t, "workspace", [status.workspaceId], digest, counts);
    return { workspaceId: status.workspaceId, counts };
  } finally {
    await rm(path, { force: true });
  }
}

/** The operator target for an Organisation file: the customer's Organisation, and the Plan check over every Workspace of the archive. */
function operatorTarget(operator: InstallationActor, t: Target): OperatorTarget {
  return { operator, metricLimit: t.metricLimit, importerAddress: t.address, check: async (files) => { await assertPlanHolds(t.organisationId, files); } };
}

/** The dry run of an Organisation archive for a customer: the Plan check across all its Workspaces first, then the combined report (counts only). Deletes the archive. */
export async function previewOperatorOrganisationImport(operator: InstallationActor, customerId: string, archivePath: string): Promise<OrganisationImportReport> {
  try {
    const t = await targetOf(operator, customerId);
    return await previewArchiveForOperator(operator, t.customerId, await copyOf(archivePath), operatorTarget(operator, t));
  } finally {
    await rm(archivePath, { force: true });
  }
}

/** Imports an Organisation archive for the customer, all or none: its Workspaces join the customer's Organisation, with the customer as Owner of each. */
export async function operatorImportOrganisation(operator: InstallationActor, customerId: string, archivePath: string, confirmation: unknown): Promise<OrganisationImportResult> {
  try {
    const t = await targetOf(operator, customerId);
    const digest = await digestOf(archivePath);
    const result = await importArchiveForOperator(operator, t.customerId, await copyOf(archivePath), confirmation, operatorTarget(operator, t));
    await announce(operator, t, "organisation", result.workspaces.map((w) => w.workspaceId), digest, { workspaces: result.workspaces.length, offers: result.offersMade });
    return result;
  } finally {
    await rm(archivePath, { force: true });
  }
}

/** After a successful import: the entry the customer sees, the operator's own entry (who, which customer, digest, counts of kinds), and the two mails. A failed note never undoes the import. */
async function announce(operator: InstallationActor, t: Target, kind: "workspace" | "organisation", workspaceIds: string[], digest: string, counts: Record<string, number>): Promise<void> {
  const summary = Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(", ").slice(0, 100);
  // The audit subject holds about 120 characters: the customer, the first 32 hex digits of the digest, and what fits of the counts.
  const short = digest.slice(0, "sha256:".length + 32);
  for (const id of workspaceIds) await recordAudit(id, null, { kind: "workspace.moved_in_by_ziffr", object: { type: "workspace", id } }).catch(() => false);
  await recordInstallationEvent(operator.personId, `operator_import.${kind}`, `${t.customerId} ${short} ${summary}`.slice(0, 120));
  const many = workspaceIds.length > 1;
  const subject = many ? "Ziffr moved your Workspaces in" : "Ziffr moved your Workspace in";
  const date = new Date().toISOString().slice(0, 10);
  const customer = mailName(t.customerName);
  const text = `Hello ${customer || "there"},\n\nGood news: on ${date} we moved ${many ? `your ${workspaceIds.length} Workspaces` : "your Workspace"} into Ziffr from the file you gave us.\n\nYou are the Owner ${many ? "of each" : "of it"}. Nobody at Ziffr is a member of ${many ? "them" : "it"} or can see ${many ? "them" : "it"} in Ziffr. You can see this in the Audit Log of ${many ? "each Workspace" : "the Workspace"}. Alerts that came with the file are paused, so nothing sends a message until you switch it on.\n\nIf this was not what you expected, just reply and tell us.`;
  try {
    await deliverEmailNotice(workspaceIds[0], { recipientId: t.customerId, subject, text, link: null, ref: "operator_import", queue: true });
  } catch (e) {
    console.error("Operator import: the customer's mail could not be queued:", (e as Error)?.name);
  }
  try {
    const { data } = await db().from("profiles").select("email").eq("id", operator.personId).maybeSingle();
    if (typeof data?.email === "string" && data.email) {
      await sendMail({ to: data.email, subject: `Copy: ${subject.toLowerCase()} (${customer || "a customer"})`, text: `Done. The file was imported for ${customer || "the customer"} (customer id ${t.customerId}): ${summary.replace(/_/g, " ") || "nothing counted"}.\n\nThey are the Owner and have been told by mail. You are not a member and see nothing of the content. The Installation log keeps which file it was.` }, null);
    }
  } catch (e) {
    console.error("Operator import: the operator's copy could not be sent:", (e as Error)?.name);
  }
}
