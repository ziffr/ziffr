// Pack suggestions (specs 0052 and 0072; GLOSSARY: Pack, Pack Audience, Workspace Profile, Business Function): the
// answers the ranking compares a Pack Audience with, read from the Workspace for one person. The ranking itself is pure
// (pack-ranking.ts) and runs in the Installation: nothing read here is sent anywhere.
import { db } from "./db";
import type { Actor } from "./actor";
import type { RankAnswers } from "./pack-ranking";
import { businessFunctions, myBusinessFunction, type BusinessFunction } from "./business-function";
import { workspaceProfile } from "./workspace-settings";

/** The Workspace Profile, the viewer's own Business Function and those of the Workspace's Owners and Admins (whom the
 * viewer may see them of anyway). For the Installation's own ordering only: never part of a request to a Marketplace,
 * and callers hand on at most which parts matched, never a person. Callers check who is asking. */
export async function rankAnswers(actor: Actor): Promise<RankAnswers> {
  const [profile, mine, all, { data: managers }] = await Promise.all([
    workspaceProfile(actor), myBusinessFunction(actor), businessFunctions(actor),
    db().from("memberships").select("user_id").eq("workspace_id", actor.workspaceId).in("role", ["owner", "admin"]),
  ]);
  const managing = new Set((managers ?? []).map((m) => String(m.user_id)));
  const functions = new Set<BusinessFunction>(all.filter((f) => managing.has(f.personId)).map((f) => f.function));
  if (mine) functions.add(mine);
  return { industry: profile.industry, segment: profile.segment, country: profile.country, employeeBand: profile.employeeBand, revenueBand: profile.revenueBand, functions: [...functions] };
}
