// Promotion (GLOSSARY: Promotion, Stage; spec 0136): what the screens offer before a preview: the Workspaces the person
// may promote into, and who may own a new part there. Only Workspaces the person is an Owner of are named, and only
// their names and Stages, plus the names of the target's Members, which its Owner already sees on its Members page.
import { db } from "@ziffr/core/db";
import type { Actor } from "@ziffr/core/actor";
import { isStage, STAGES, type Stage } from "@ziffr/core/stage";
import { personBlockedIn } from "@ziffr/core/user-block";
import { promotionEnds } from "./access";

/** A Workspace the person may promote into. */
export type PromotionTarget = { id: string; name: string; stage: Stage | null };

const order = (stage: Stage | null) => (stage ? STAGES.indexOf(stage) : STAGES.length);

/** The other Workspaces of the Organisation that the person is an Owner of, when they own this one too: Build, Test,
 * Live, then by name. Empty for anyone who cannot promote. It does not read the plan: applying and previewing do. */
export async function promotionTargets(actor: Actor): Promise<PromotionTarget[]> {
  if (actor.key || actor.viaKey || !actor.personId || actor.role !== "owner") return [];
  const mine = (await db().from("memberships").select("workspace_id").eq("user_id", actor.personId).eq("role", "owner").throwOnError()).data ?? [];
  const ids = mine.map((m) => m.workspace_id as string);
  if (!ids.includes(actor.workspaceId) || ids.length < 2) return [];
  const { data } = await db().from("workspaces").select("id, name, stage, organisation_id, practice_for, closed_by_admin_at, importing_at, deleting_at").in("id", ids).throwOnError();
  const usable = (data ?? []).filter((w) => !w.practice_for && !w.closed_by_admin_at && !w.importing_at && !w.deleting_at);
  const here = usable.find((w) => w.id === actor.workspaceId);
  if (!here?.organisation_id) return [];
  return usable
    .filter((w) => w.id !== actor.workspaceId && w.organisation_id === here.organisation_id)
    .map((w) => ({ id: w.id as string, name: w.name as string, stage: isStage(w.stage) ? w.stage : null }))
    .sort((a, b) => order(a.stage) - order(b.stage) || a.name.localeCompare(b.name));
}

/** The target's Members who may own a new part (no Guests, nobody paused), the person first. */
export async function promotionOwners(actor: Actor, targetWorkspaceId: string): Promise<{ id: string; name: string }[]> {
  const { target } = await promotionEnds(actor, targetWorkspaceId);
  const members = (await db().from("memberships").select("user_id, role").eq("workspace_id", target.workspaceId).throwOnError()).data ?? [];
  const ids = members.filter((m) => m.role !== "guest").map((m) => m.user_id as string);
  const blocked = await Promise.all(ids.map((id) => personBlockedIn(id, target.workspaceId)));
  const may = ids.filter((_, i) => !blocked[i]);
  const profiles = (await db().from("profiles").select("id, name").in("id", may).throwOnError()).data ?? [];
  return profiles
    .map((p) => ({ id: p.id as string, name: p.name as string }))
    .sort((a, b) => Number(b.id === actor.personId) - Number(a.id === actor.personId) || a.name.localeCompare(b.name));
}
