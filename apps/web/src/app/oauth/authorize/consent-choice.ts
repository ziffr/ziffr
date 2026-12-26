// What the consent screen's two questions add up to (GLOSSARY: Access Key): the ticked Workspaces and the ticked
// permissions, each permission either for all ticked Workspaces or narrowed to some, turned into the permissions per
// Workspace that are sent. Pure, so the mapping is tested; the server checks every row again.
import type { Scope } from "@ziffr/core/actor";
import { AFTER_YES_SCOPES, ASSISTANT_SCOPES, CREATING_SCOPES, OUTWARD_SCOPES, OWN_TICK_SCOPES } from "@ziffr/core/actor";

/** A Workspace the person may connect the assistant to. */
export type ConsentWorkspace = { id: string; name: string; canCreate: boolean; canInvite?: boolean };

/** The person's answers. `only` holds the narrowed permissions: the Workspaces each is limited to. A permission not in
 * it applies to all ticked Workspaces. A Workspace ticked later never joins a narrowed permission. */
export type Choice = { workspaces: string[]; scopes: Scope[]; only: Partial<Record<Scope, string[]>> };

/** Whether this Workspace offers this permission to the person. */
export const offers = (w: ConsentWorkspace, s: Scope) => ASSISTANT_SCOPES.includes(s) && (w.canCreate || !CREATING_SCOPES.includes(s)) && ((s !== "people:invite" && s !== "workspace:write" && s !== "partner-kits:read") || w.canInvite === true);

/** The held permissions that are still offered here. A box that is not shown cannot be unticked, so saving drops it. */
export const stillOffered = (w: ConsentWorkspace, held: Scope[]) => held.filter((s) => offers(w, s));

/** The permissions at least one of the listed Workspaces offers, in their usual order. */
export const offeredScopes = (all: ConsentWorkspace[]) => ASSISTANT_SCOPES.filter((s) => all.some((w) => offers(w, s)));

/** The ticked Workspaces, in the order listed. */
export const chosenWorkspaces = (all: ConsentWorkspace[], c: Choice) => all.filter((w) => c.workspaces.includes(w.id));

/** The ticked Workspaces a ticked permission applies to. */
export function appliesTo(all: ConsentWorkspace[], c: Choice, s: Scope): ConsentWorkspace[] {
  if (!c.scopes.includes(s)) return [];
  const only = c.only[s];
  return chosenWorkspaces(all, c).filter((w) => offers(w, s) && (!only || only.includes(w.id)));
}

/** What is sent: one row per ticked Workspace with its permissions. */
export const rows = (all: ConsentWorkspace[], c: Choice) =>
  chosenWorkspaces(all, c).map((w) => ({ id: w.id, scopes: ASSISTANT_SCOPES.filter((s) => appliesTo(all, c, s).includes(w)) }));

/** Whether a permission is held back from a ticked Workspace that offers it. */
export const isNarrowed = (all: ConsentWorkspace[], c: Choice, s: Scope) =>
  c.scopes.includes(s) && appliesTo(all, c, s).length < chosenWorkspaces(all, c).filter((w) => offers(w, s)).length;

/** Ticks or unticks one Workspace for one permission. It stops being narrowed only when every Workspace that offers it is
 * in again, ticked or not: one left out stays out, also after it was unticked for a while. */
export function narrow(all: ConsentWorkspace[], c: Choice, s: Scope, id: string, on: boolean): Choice {
  const open = chosenWorkspaces(all, c).filter((w) => offers(w, s)).map((w) => w.id);
  const before = c.only[s] ?? open;
  const next = on ? [...new Set([...before, id])] : before.filter((x) => x !== id);
  const only = { ...c.only, [s]: next };
  if (all.filter((w) => offers(w, s)).every((w) => next.includes(w.id))) delete only[s];
  return { ...c, only };
}

/** Lets a permission apply to all ticked Workspaces again. */
export function widen(c: Choice, s: Scope): Choice {
  const only = { ...c.only };
  delete only[s];
  return { ...c, only };
}

/** "Select all" for Workspaces: the ticked ones stay, the others follow as far as one connection holds. */
export const selectAllWorkspaces = (all: ConsentWorkspace[], c: Choice, max: number): Choice =>
  ({ ...c, workspaces: [...c.workspaces, ...all.map((w) => w.id).filter((id) => !c.workspaces.includes(id))].slice(0, max) });

/** Permissions that can message other people (the list is core's OUTWARD_SCOPES): never ticked by "Select all", each only on its own click. */
export { AFTER_YES_SCOPES, OUTWARD_SCOPES, OWN_TICK_SCOPES };

/** "Select all" for permissions: every one that stays inside Ziffr; the outward-facing ones and those for acting after a yes (spec 0134) stay
 * as the person had them. */
export const selectAllScopes = (listed: Scope[], current: Scope[]): Scope[] =>
  listed.filter((s) => !(OUTWARD_SCOPES.includes(s) || AFTER_YES_SCOPES.includes(s) || OWN_TICK_SCOPES.includes(s)) || current.includes(s));

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** The one line before Connect. */
export function allowedLine(all: ConsentWorkspace[], c: Choice): string {
  const granted = offeredScopes(all).filter((s) => appliesTo(all, c, s).length);
  const narrowed = granted.some((s) => isNarrowed(all, c, s));
  return `Allows ${count(granted.length, "permission")} in ${count(chosenWorkspaces(all, c).length, "Workspace")}${narrowed ? ", some of them narrowed" : ""}.`;
}

/** Why Connect cannot be pressed, or null. */
export function blocker(all: ConsentWorkspace[], c: Choice, max: number): string | null {
  const sent = rows(all, c);
  if (!sent.length) return "Tick at least one Workspace.";
  if (sent.length > max) return `Tick at most ${max} Workspaces.`;
  const empty = sent.filter((r) => !r.scopes.length).map((r) => all.find((w) => w.id === r.id)!.name);
  if (!empty.length) return null;
  return all.length === 1 ? "Tick at least one permission." : `Nothing is allowed in ${empty.join(", ")}. Tick a permission for it, or untick the Workspace.`;
}
