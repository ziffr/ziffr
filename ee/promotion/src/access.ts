// Promotion (spec 0136): who may promote. An Owner of both Workspaces of one Organisation, in person: no key. The plan
// is checked on the target. A refusal does not say whether a Workspace the person is no Owner of exists.
import { db } from "@ziffr/core/db";
import { Forbidden, Refused, type Actor } from "@ziffr/core/actor";
import { admitPaced, type Pace } from "@ziffr/core/form-pace";
import { assertFeature } from "@ziffr/core/feature-access";
import { personBlockedIn } from "@ziffr/core/user-block";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** How often one person may compare or pair in a minute, in one process: each ask reads two whole Workspaces. */
const PROMOTION_PER_MINUTE = 30;
const paces = new Map<string, Pace>();

/** Runs one ask of a person within their pace, or says how long to wait. */
export async function paced<T>(actor: Actor, run: () => Promise<T>): Promise<T> {
  const admitted = admitPaced(paces, [{ key: actor.personId, atOnce: 2, perMinute: PROMOTION_PER_MINUTE, busyRetry: 2 }], Date.now());
  if (!admitted.ok) throw new Refused(admitted.message);
  try {
    return await run();
  } finally {
    admitted.done();
  }
}

/** The two ends of a Promotion, each with the person as its Owner, and the Organisation they share. */
export type Ends = { source: Actor; target: Actor; organisationId: string; names: { source: string; target: string } };

/** `read` lets the person a key acts for (`creatorOf`, so `viaKey` stays and the key's limits hold) look without changing;
 * only api.ts passes it. A raw key is refused either way. */
export type Reading = { read?: boolean };

/** Checks that the actor may promote from their Workspace into the named one, or throws. */
export async function promotionEnds(actor: Actor, targetWorkspaceId: unknown, opts: Reading = {}): Promise<Ends> {
  if (actor.key || (actor.viaKey && !opts.read)) throw new Forbidden("A key cannot promote.");
  if (typeof targetWorkspaceId !== "string" || !UUID.test(targetWorkspaceId) || targetWorkspaceId === actor.workspaceId) throw new Forbidden();
  const ids = [actor.workspaceId, targetWorkspaceId];
  const [members, workspaces] = await Promise.all([
    db().from("memberships").select("workspace_id, role").eq("user_id", actor.personId).in("workspace_id", ids).throwOnError(),
    db().from("workspaces").select("id, name, organisation_id, practice_for, closed_by_admin_at, importing_at, deleting_at").in("id", ids).throwOnError(),
  ]);
  if (ids.some((id) => !members.data?.some((m) => m.workspace_id === id && m.role === "owner"))) throw new Forbidden("Only an Owner of both Workspaces promotes.");
  const source = workspaces.data?.find((w) => w.id === actor.workspaceId);
  const target = workspaces.data?.find((w) => w.id === targetWorkspaceId);
  if (!source || !target) throw new Forbidden();
  // Neither end may be closed, half imported or on its way out, and the person may be blocked or paused for neither.
  if ([source, target].some((w) => w.closed_by_admin_at || w.importing_at || w.deleting_at)) throw new Refused("A Workspace that is closed, being imported or being deleted takes no part in a Promotion.");
  if ((await Promise.all(ids.map((id) => personBlockedIn(actor.personId, id)))).some(Boolean)) throw new Forbidden("Your access is paused.");
  if (!source.organisation_id || source.organisation_id !== target.organisation_id) throw new Refused("Both Workspaces must belong to the same Organisation.");
  if (source.practice_for || target.practice_for) throw new Refused("A Nordwind Workspace takes no part in a Promotion.");
  const at = (workspaceId: string): Actor => ({ workspaceId, personId: actor.personId, role: "owner", ...(actor.viaKey ? { viaKey: true as const } : {}) });
  const ends = { source: at(actor.workspaceId), target: at(targetWorkspaceId), organisationId: source.organisation_id as string, names: { source: source.name as string, target: target.name as string } };
  await assertFeature(ends.target, "promotion");
  return ends;
}
