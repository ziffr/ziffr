// The check behind every act a connected assistant does after its person's yes (GLOSSARY: Assistants act after a yes,
// Access Key; spec 0134, ticket #3598). The later tools call it when proposing, when confirming and again before anything
// held leaves. Read straight from the database each time, so a change takes effect at once.
import { AFTER_A_YES_OFFERED } from "./after-a-yes-switch";
import { AFTER_YES_SCOPES, assertScope, can, creatorOf, Forbidden, Refused, type KeyActor, type Scope } from "./actor";
import { db } from "./db";

/** Whether this Workspace lets assistants act after a yes. A read that fails is an error, never "on". */
export async function assistantsActAfterYes(workspaceId: string): Promise<boolean> {
  const { data, error } = await db().from("workspaces").select("assistants_act_after_yes").eq("id", workspaceId).maybeSingle();
  if (error) throw new Error("The Workspace's settings could not be read.");
  return data?.assistants_act_after_yes === true;
}

/** Refuses unless the connection holds this permission, its person's Workspace Role still allows the act and the
 * Workspace lets assistants act, and always while the switch is off. The role is the one the actor was just made with (actorOfKey reads it on every call). */
export async function assertMayActAfterYes(actor: KeyActor, scope: Scope): Promise<void> {
  if (!AFTER_A_YES_OFFERED || !actor.key || !AFTER_YES_SCOPES.includes(scope)) throw new Forbidden();
  assertScope(actor, scope);
  const person = creatorOf(actor);
  const roleAllows = person.role !== "guest"
    && (scope !== "people:invite" || can(person, "manage-members"))
    && ((scope !== "shares:confirm" && scope !== "addresses:new") || can(person, "share"));
  if (!roleAllows) throw new Forbidden("Your role no longer allows this, so neither does your assistant's permission.");
  if (!(await assistantsActAfterYes(actor.workspaceId))) throw new Refused("In this Workspace assistants do not act after a yes. An Owner or Admin can switch that on in the Workspace settings.");
}
