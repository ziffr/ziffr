// The signed-in person's own account as the paused page sees it (GLOSSARY: Organisation Block, Deleted person; spec 0114,
// spec 0071). A paused person may have no Workspace left to act in, and deleting one's account needs none.
import type { Actor } from "@ziffr/core/actor";
import { organisationsPausingAccessOf } from "@ziffr/core/organisation-block-state";
import { isDemo } from "@/lib/auth";
import { viewerId } from "@/lib/viewer";

/** The paused person for the account-deletion calls, which read the person alone; null for anyone who is not paused, so
 * neither the demo nor a Showcase visit (whose made-up people cannot be paused) gets here. */
export async function pausedPerson(): Promise<Actor | null> {
  if (await isDemo()) return null;
  const personId = await viewerId();
  if (!(await organisationsPausingAccessOf(personId)).length) return null;
  return { personId, workspaceId: "", role: "member" };
}
