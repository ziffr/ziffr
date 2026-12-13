// Why Delete account is not offered yet (GLOSSARY: User, Workspace; issue 2946 part 1): the line shown before the click, from the
// Role counts the Users page already reads. It is only help: the core still refuses, and its refusals are unchanged.
import type { RoleCounts } from "@ziffr/core/installation-users";

/** The one line that says why this person's account cannot be deleted yet, or null when nothing is known to stand in the way. */
export function deleteAccountReason(roles: RoleCounts | undefined): string | null {
  if (!roles || roles.owner + roles.admin + roles.member + roles.guest === 0) return null;
  return 'This person is in a Workspace. Remove them from it first or use "Delete account and its Workspaces" (coming).';
}
