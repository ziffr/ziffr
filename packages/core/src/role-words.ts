// The four Workspace Roles in words (GLOSSARY: Workspace Role): one place for the name and the one line that says what the
// role may do, used by the Team page, the Setup Guide's Team step and anything else that explains a role. Pure.
import type { WorkspaceRoleName } from "./actor";

/** Each Workspace Role's name and the one line that says what it may do. */
export const WORKSPACE_ROLE_WORDS: Record<WorkspaceRoleName, { label: string; line: string }> = {
  owner: { label: "Owner", line: "Can do everything, including billing and making or removing other Owners. A Workspace can have several." },
  admin: { label: "Admin", line: "Manages settings, Groups and members, but not billing, and cannot make or remove Owners." },
  member: { label: "Member", line: "Makes and shares Metrics, dashboards and decks, and sends in values. Cannot manage settings or people." },
  guest: { label: "Guest", line: "Sees only what is shared with them, answers questions and sends in values. Makes nothing." },
};

/** The roles in the order they are explained. */
export const WORKSPACE_ROLE_ORDER: readonly WorkspaceRoleName[] = ["owner", "admin", "member", "guest"];
