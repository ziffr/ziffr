// The allowance on Raw Records (GLOSSARY: Raw Record allowance, Raw Record; spec 0110, ticket 11): a safeguard against a runaway Feed that writes
// across many periods and Metrics, never a product limit (price stays per Metric). The count and the refusal are made by the database inside the
// write itself (record_value_checked, error ZF456), so they are atomic with the insert; this file holds the words, the number in effect, how an
// Installation Admin adjusts it, and the one notice to the Workspace's Owners. A refusal deletes nothing and changes no figure.
// Security: the words hold no count and no name, so a Feed or key that may not read values learns only that the Workspace's allowance is reached.
import { Forbidden } from "./actor";
import { recordAudit } from "./audit-log";
import { db } from "./db";
import { deliverNotice } from "./deliveries";
import { assertFreshInstallationAdmin, recordInstallationEvent, type InstallationActor } from "./installation-admins";
import { DEMO_WORKSPACE_ID } from "./team";

/** The database's code for a write refused by the allowance (record_value_checked). */
export const RAW_ALLOWANCE_CODE = "ZF456";

/** What a sender is told: nothing was recorded, nothing was deleted, and what lifts it. Holds no count. */
export const RAW_ALLOWANCE_WORDS = "Nothing was recorded. This Workspace has reached its allowance of Raw Records, so no new values are taken for now and nothing was deleted. Its Owner has been told; send the value again after the allowance is raised.";

/** The range an adjusted allowance may take (the database holds the same). */
export const RAW_ALLOWANCE_RANGE = { min: 10, max: 100_000_000 } as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The allowance in effect for a Workspace: its own, else 100,000, or 2,000 for each Metric its plan allows when that is more. */
export async function rawAllowanceOf(workspaceId: string): Promise<number> {
  const { data, error } = await db().rpc("raw_allowance_of", { p_ws: workspaceId });
  if (error || typeof data !== "number") throw new Error("The Workspace's allowance could not be read.");
  return data;
}

/** The mail and in-app notice to each Owner when the allowance is reached: once for each allowance number (claimed in the database, so
 * two refusals at once send one), never a second for the same number, and never a failure for the write that caused it. */
export async function tellOwnersAllowanceReached(workspaceId: string): Promise<void> {
  try {
    const allowance = await rawAllowanceOf(workspaceId);
    const { data: claimed } = await db().rpc("claim_raw_allowance_notice", { p_ws: workspaceId, p_allowance: allowance });
    if (claimed !== true) return;
    const { data: owners } = await db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("role", "owner");
    const subject = "New values are waiting: your Workspace reached its allowance of Raw Records";
    const text = `Your Workspace holds ${allowance.toLocaleString("en-US")} Raw Records, the most its allowance takes. This is a safeguard against a Feed that sends far more than it should, not a plan limit. New values are refused until it is raised, and every Feed and program that sends one is told so. Nothing was deleted and no number changed. Check which Feed sends so many values, or ask your Installation Admin to raise the allowance.`;
    for (const o of owners ?? []) await deliverNotice(workspaceId, { recipientId: o.user_id as string, senderId: null, subject, text, link: "/settings/plan" });
  } catch (e) {
    console.error("The allowance notice could not be sent:", e instanceof Error ? e.message : e);
  }
}

/** Sets one Workspace's allowance, or gives it back to the default (null). Installation Admins only; it shows no Workspace's data. */
export async function setRawAllowance(actor: InstallationActor, workspaceId: string, allowance: unknown): Promise<void> {
  await assertFreshInstallationAdmin(actor);
  if (typeof workspaceId !== "string" || !UUID.test(workspaceId) || workspaceId === DEMO_WORKSPACE_ID) throw new Forbidden();
  if (allowance !== null && !(typeof allowance === "number" && Number.isInteger(allowance) && allowance >= RAW_ALLOWANCE_RANGE.min && allowance <= RAW_ALLOWANCE_RANGE.max)) {
    throw new Error(`The allowance is a whole number from ${RAW_ALLOWANCE_RANGE.min} to ${RAW_ALLOWANCE_RANGE.max.toLocaleString("en-US")}.`);
  }
  const { data: before } = await db().from("workspaces").select("raw_allowance").eq("id", workspaceId).maybeSingle();
  if (!before) throw new Forbidden();
  const { error } = await db().from("workspaces").update({ raw_allowance: allowance }).eq("id", workspaceId);
  if (error) throw new Error("The allowance could not be saved. Try again.");
  await recordAudit(workspaceId, actor.personId, { kind: "workspace.raw_allowance_changed", object: { type: "workspace", id: workspaceId }, details: { from: before.raw_allowance ?? null, to: allowance, by: "installation_admin" } });
  await recordInstallationEvent(actor.personId, allowance === null ? "raw_allowance.removed" : "raw_allowance.set", workspaceId);
}
