// What an Access Key (GLOSSARY: Access Key) may do, as the Access Keys page lists it: the groups the boxes stand in,
// and which of them a person is offered. Display only; the core checks every scope again.
import { can, CREATING_SCOPES, type Scope, type WorkspaceRoleName } from "@ziffr/core/actor";

const GROUPS = [
  { title: "Metrics", scopes: ["metrics:read", "values:submit", "metrics:write", "metrics:edit"] },
  { title: "Dashboards", scopes: ["dashboards:read", "dashboards:write", "view-links:write"] },
  { title: "Decks", scopes: ["decks:read", "decks:send"] },
  { title: "Questions and approvals", scopes: ["actions:read", "actions:write", "actions:ask", "away:write", "values:approve"] },
  { title: "Workflows", scopes: ["workflows:write", "workflows:run", "workflows:people"] },
  { title: "People and sharing", scopes: ["shares:write", "shares:propose", "groups:write", "people:write"] },
  { title: "Workspace", scopes: ["alerts:write", "usage:read", "tags:write", "feeds:write", "exports:read", "promotions:propose", "workspace:write", "kits:offer"] },
  { title: "Partner Kits", scopes: ["partner-kits:read", "partner-kits:send"] },
] as const satisfies readonly { title: string; scopes: readonly Scope[] }[];

/** The permissions for acting after a yes (spec 0134) are an assistant's only: no key made on this page holds them. */
type AssistantOnly = "workspaces:create" | "people:invite" | "shares:confirm" | "figures:send" | "addresses:new";

/** Fails the typecheck when a scope is in no group, so a new one cannot silently be missing from the page. */
const EVERY_SCOPE_IS_GROUPED: [Exclude<Scope, (typeof GROUPS)[number]["scopes"][number] | AssistantOnly>] extends [never] ? true : never = true;
void EVERY_SCOPE_IS_GROUPED;

/** The scopes only a program's own key may hold (ticket #434) need a role with the matching right, as the core checks. */
const ROLE_SCOPE: Partial<Record<Scope, "share" | "manage-groups" | "manage-members">> = { "shares:write": "share", "groups:write": "manage-groups", "people:write": "manage-members" };
/** Offered to Owners and Admins only. */
const ADMIN_SCOPES: Scope[] = ["usage:read", "tags:write", "feeds:write", "workflows:run", "exports:read", "workspace:write", "partner-kits:read", "partner-kits:send", "kits:offer"];

/** The groups this person is offered, each with only its offered scopes; a group with none is left out. */
export function offeredScopeGroups({ canCreate, canReadUsage, role }: { canCreate: boolean; canReadUsage: boolean; role: WorkspaceRoleName }): { title: string; scopes: Scope[] }[] {
  const offered = (s: Scope) => {
    const right = ROLE_SCOPE[s];
    // A key may create Metrics or build dashboards only if its creator may (Guests may not); the core refuses it too.
    return (canCreate || !CREATING_SCOPES.includes(s)) && (canReadUsage || !ADMIN_SCOPES.includes(s)) && (!right || can({ personId: "", workspaceId: "", role }, right));
  };
  return GROUPS.map((g) => ({ title: g.title, scopes: (g.scopes as readonly Scope[]).filter(offered) })).filter((g) => g.scopes.length > 0);
}
