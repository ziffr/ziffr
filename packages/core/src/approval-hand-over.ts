// Hand over approval (spec 0094; GLOSSARY: Approval): a person moves a waiting Approval to someone else. The Workflow's
// owner, the Workspace's Owners and Admins and the Approver themselves may, never to themselves: an Admin who could
// would be able to approve anything. The move itself, its rules, record and notice are the engine's (moveApproval),
// shared with the move for an Approver who is Away.
import { db } from "./db";
import { Forbidden, type Actor } from "./actor";
import { openNames } from "./sealed-columns";
import { approvalHolder, approvalTakersAmong, moveApproval } from "./workflow-engine";

/** The Approver of a waiting Approval, for a person who may move it; anyone else is refused without learning why. */
async function holderFor(actor: Actor, actionId: number): Promise<string> {
  // A Guest sees nobody else of the Workspace (GLOSSARY: Guest), so cannot choose among them.
  if (actor.role === "guest") throw new Forbidden();
  const held = await approvalHolder(actor.workspaceId, actionId);
  const may = held && (held.approverId === actor.personId || held.workflowOwnerId === actor.personId || actor.role === "owner" || actor.role === "admin");
  if (!may) throw new Forbidden();
  return held.approverId;
}

/** Moves a waiting Approval to another person, who gets an Approval task of their own; the old one decides nothing from
 * then on. Returns the new task's id. */
export async function handOverApproval(actor: Actor, actionId: number, toId: string): Promise<number> {
  const id = Number(actionId);
  const holder = await holderFor(actor, id);
  return moveApproval(actor.workspaceId, id, String(toId).slice(0, 64), { kind: "handed_over", by: actor.personId, holder });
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
