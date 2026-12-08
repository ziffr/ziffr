// Hand over approval (spec 0094; GLOSSARY: Approval): a person moves a waiting Approval to someone else. The Workflow's
// owner, the Workspace's Owners and Admins and the step's own Approver may, never to themselves: an Admin who could
// would be able to approve anything. Someone it was moved to cannot hand it on, unless their role lets them anyway.
// The move itself, its rules, record and notice are the engine's (moveApproval), shared with the move for an Approver
// who is Away.
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { Forbidden, Refused, type Actor } from "./actor";
import { openNames } from "./sealed-columns";
import { approvalHolder, approvalTakersAmong, getState, moveApproval } from "./workflow-engine";

/** The Approver of a waiting Approval, for a person who may move it; anyone else is refused without learning why. */
async function holderFor(actor: Actor, actionId: number): Promise<string> {
  // A Guest sees nobody else of the Workspace (GLOSSARY: Guest), so cannot choose among them.
  if (actor.role === "guest") throw new Forbidden();
  const held = await approvalHolder(actor.workspaceId, actionId);
  const may = held && ((held.approverId === actor.personId && held.holdersOwn) || held.workflowOwnerId === actor.personId || actor.role === "owner" || actor.role === "admin");
  if (!may) throw new Forbidden();
  return held.approverId;
}

/** The one refusal of a hand-over, whatever stood against it: the engine's own reason would tell a Member whether a
 * colleague is a Feed, is blocked or sees the Metric. */
const NOT_HANDED_OVER = "The approval was not handed over. Reload the page and choose someone from the list.";

/** The waiting Approval of a Metric's period that this person may hand over, or null. Says nothing else of it, so a
 * page can ask for anyone and show the button only on an id. */
export async function handOverOffer(actor: Actor, metricId: number, period: string): Promise<number | null> {
  const state = await getState(metricId, period);
  const id = state?.state === "approval" ? state.approval_action_id : null;
  if (!id) return null;
  try {
    await holderFor(actor, id);
    return id;
  } catch (e) {
    if (e instanceof Forbidden) return null;
    throw e;
  }
}

/** Moves a waiting Approval to another person, who gets an Approval task of their own; the old one decides nothing from
 * then on. Returns the new task's id. */
export async function handOverApproval(actor: Actor, actionId: number, toId: string): Promise<number> {
  // The demo moves nothing; said before the general refusal below could hide its sentence.
  refuseInDemo(actor, "approval-hand-over-actions:handOverApproval");
  const id = Number(actionId);
  const holder = await holderFor(actor, id);
  try {
    return await moveApproval(actor.workspaceId, id, String(toId).slice(0, 64), { kind: "handed_over", by: actor.personId, holder });
  } catch (e) {
    // For the Installation's log only; the engine's words name no person and no value.
    console.warn("An Approval was not handed over:", e instanceof Error ? e.message : e);
    throw new Refused(NOT_HANDED_OVER);
  }
}

/** Who a person may hand this waiting Approval to: ids and names of members, never anything about the value. */
export async function approvalTakers(actor: Actor, actionId: number): Promise<{ id: string; name: string }[]> {
  const id = Number(actionId);
  const holder = await holderFor(actor, id);
  const { data: members } = await db().from("memberships").select("user_id").eq("workspace_id", actor.workspaceId);
  const others = (members ?? []).map((m) => String(m.user_id)).filter((p) => p !== actor.personId && p !== holder);
  const ids = await approvalTakersAmong(actor.workspaceId, id, others);
  if (!ids.length) return [];
  const { data } = await db().from("profiles").select("id, name").in("id", ids);
  return (await openNames(actor.workspaceId, data)).map((p) => ({ id: String(p.id), name: String(p.name) })).sort((a, b) => a.name.localeCompare(b.name));
}
