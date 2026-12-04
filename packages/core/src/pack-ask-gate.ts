// Whether a Pack's set-up may ask people at once (spec 0080, ticket 13; GLOSSARY: Trial Workspace, Practice Workspace,
// Invitation). Apart from pack-after-ask.ts so that the guided set-up can read it without a cycle.
// Security: Owners and Admins only (assertSetsUp); it answers one yes or no and nothing of anyone else.
import type { Actor } from "./actor";
import { inviteGate } from "./invite-gate";
import { assertSetsUp } from "./pack-setup-install";
import { isPracticeWorkspace } from "./practice";

/** Whether a set-up may ask at once: not in a Practice Workspace, and not in a Trial Workspace whose invitations are still
 * locked (its Owner has no value of their own yet) or whose trial ended. Owners and Admins only. */
export async function askingOpen(actor: Actor): Promise<boolean> {
  assertSetsUp(actor);
  if (await isPracticeWorkspace(actor.workspaceId)) return false;
  const gate = await inviteGate(actor);
  return gate.state === "open" || gate.state === "full";
}
