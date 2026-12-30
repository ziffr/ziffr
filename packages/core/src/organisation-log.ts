// The Organisation Log (GLOSSARY: Organisation Log; spec 0114): what Organisation Admins did and what was done to the Organisation's
// people. Small facts only, never content. `writeOrganisationLog` is its single writer; later steps (Block, Requests) call it too.
import { db } from "./db";

/** The kinds the log knows; a new kind is added here, so a typo never writes a line nobody can read. */
export const ORGANISATION_LOG_KINDS = ["Admin added", "Admin left", "Person blocked", "Person unblocked", "Add request filed", "Add request approved", "Add request declined", "Add request withdrawn", "Adding without asking on", "Adding without asking off", "Removal request filed", "Removal request withdrawn", "Removal request answered", "Removed now", "Billing offered", "Billing accepted", "Billing declined", "Billing offer withdrawn", "Billing default changed", "Billing taken by first buyer", "Where used structure viewed", "Plan changed", "Workspace move offered", "Workspace move withdrawn", "Workspace move declined", "Workspace moved out", "Workspace moved in"] as const;
/** One kind of line in the Organisation Log. */
export type OrganisationLogKind = (typeof ORGANISATION_LOG_KINDS)[number];

/** What a log line may hold besides its kind: counts, short names and ids, never a Metric or a value. */
export type OrganisationLogLine = {
  organisationId: string;
  kind: OrganisationLogKind;
  actorId: string | null;
  subjectPersonId?: string | null;
  workspaceId?: string | null;
  details?: Record<string, string | number | boolean | null>;
};

/** Writes one line of the Organisation Log: the only writer of the table. Throws when it cannot, so a change is not left unrecorded. */
export async function writeOrganisationLog(line: OrganisationLogLine): Promise<void> {
  if (!ORGANISATION_LOG_KINDS.includes(line.kind)) throw new Error("That kind of line is not in the Organisation Log.");
  // Details are small by rule (the table refuses over 2000 bytes); a long text is cut here rather than refused there.
  const details: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(line.details ?? {}).slice(0, 10)) details[k.slice(0, 40)] = typeof v === "string" ? v.slice(0, 120) : v;
  const { error } = await db().from("organisation_log").insert({
    organisation_id: line.organisationId,
    kind: line.kind,
    actor_id: line.actorId,
    subject_person_id: line.subjectPersonId ?? null,
    workspace_id: line.workspaceId ?? null,
    details,
  });
  if (error) throw new Error("The Organisation Log could not be written.");
}
