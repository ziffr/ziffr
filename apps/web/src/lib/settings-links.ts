// Where the workspace's own pages are (spec 0006; GLOSSARY: Workspace, Workspace Role): one list that the sidebar's trees and the
// search draw from, so all always agree.
import type { WorkspaceRoleName } from "@ziffr/core/actor";

/** The workspace's pages a person with this role is shown. The Audit log is for Owners and Admins; its page decides
 * again who may read it. */
export function workspaceLinks(role: WorkspaceRoleName): { href: string; label: string }[] {
  const admin = role === "owner" || role === "admin";
  // A Guest only sees what is shared with them and creates nothing (GLOSSARY: Workspace Role): no member list or
  // Groups, no Workflows of their own to set up, no Packs, no Access Keys. The pages refuse or filter again in the core.
  const member = role !== "guest";
  return [
    // General shows Workspace-level facts (name, profile): the page sends a Guest away. Connections stays: it is where a Guest links their own Slack, Telegram or Teams account (the core strips the Workspace's facts).
    ...(member ? [{ href: "/settings/workspace", label: "General" }] : []),
    // The plan and its usage: Owners and Admins; the page refuses everyone else. In the menus it sits under the person's
    // name (app-shell), not in the Workspace's trees; it is listed here so search finds it.
    ...(admin ? [{ href: "/settings/plan", label: "Plan and billing" }] : []),
    ...(member ? [{ href: "/team", label: "Members and Groups" }] : []),
    { href: "/connectors", label: "Connections" },
    ...(member ? [{ href: "/workflows", label: "Workflows" }] : []),
    // Packs add to the Workspace; Guests see none of it (spec 0030).
    ...(member ? [{ href: "/settings/starter-kits", label: "Starter Kits" }] : []),
    // The Library holds View Designs, Analysis Recipes and the Playground (ticket #1030); everyone but Guests sees what they may, the Owner or Admin adds.
    ...(member ? [{ href: "/settings/library", label: "Library" }] : []),
    // Tags are listed from what a person sees; only Owners and Admins change them (spec 0038). Guests have no page.
    ...(member ? [{ href: "/settings/tags", label: "Tags" }] : []),
    ...(member ? [{ href: "/settings/keys", label: "Access Keys" }] : []),
    // Under Connections (spec 0095), listed so search finds them. Feeds write into the workspace without a person and
    // Webhooks send its data outside Ziffr, so only Owners and Admins (specs 0012, 0034); the pages and the core check again.
    ...(admin ? [{ href: "/connectors/coming-in/feeds", label: "Feeds" }] : []),
    ...(admin ? [{ href: "/connectors/going-out/webhooks", label: "Webhooks" }] : []),
    ...(admin ? [{ href: "/connectors/going-out/exports", label: "Scheduled Exports" }] : []),
    ...(admin ? [{ href: "/connectors/going-out/keys", label: "All Access Keys" }] : []),
    { href: "/changes", label: "Changes" },
    // What could be tidied: counts only, for those who manage the Workspace (spec 0031).
    ...(admin ? [{ href: "/settings/usage", label: "Usage" }] : []),
    ...(admin ? [{ href: "/audit", label: "Audit log" }] : []),
    // The whole Workspace as one file: its Owner only (spec 0040).
    ...(role === "owner" ? [{ href: "/settings/promotions", label: "Promotions" }, { href: "/settings/export", label: "Workspace Export" }] : []),
    ...(admin ? [{ href: "/kit-offers", label: "Kit offers" }] : []),
  ];
}

/** A link of the sidebar's trees. */
export type TreeLink = { href: string; label: string };

/** The sidebar's Workspace group (spec 0036, ticket #529): the pages people open daily, then Settings. Guests get no
 * Workspace group at all (#504 Q1); every row is one the role can use, so none leads to a refusal. */
export function workspaceTree(role: WorkspaceRoleName, packs = false): TreeLink[] {
  if (role === "guest") return [];
  return [
    { href: "/team", label: "Members and Groups" },
    // Content (spec 0084 part C): everything people made, for Owners and Admins; a Member's row is their own, "My content".
    { href: "/content", label: role === "member" ? "My content" : "Content" },
    { href: "/workflows", label: "Workflows" },
    // Sources, the Outbox and Who gets what are tabs of Connections (#532).
    { href: "/connectors", label: "Connections" },
    // Packs (spec 0080): for those `packsInSidebar` names; everyone else reaches it through Settings.
    ...(packs ? [{ href: "/settings/starter-kits", label: "Starter Kits" }] : []),
    { href: "/settings/workspace", label: "Settings" },
  ];
}

/** Whether Packs has a place of its own in the sidebar's Workspace group and under More, not a row of the Settings list (spec 0072): for an
 * Owner or Admin, and for a Member where My Packs is switched on (`packDrafts`). Never in the demo; never for Guests.
 * It only moves the link: who may open the page and what it shows is decided by the page and the core. */
export function packsInSidebar(role: WorkspaceRoleName, { demo, packDrafts }: { demo: boolean; packDrafts: boolean }): boolean {
  return !demo && (role === "owner" || role === "admin" || (role === "member" && packDrafts));
}

/** The one Settings page's grouped list (#529, spec 0095): what the Workspace itself is, in three groups. What connects it to
 * other systems is under Connections. Rows only for roles that can use them: Usage and the Audit log are for Owners and
 * Admins (specs 0031, 0033); Guests have none of it. Retention is a section of General. Organisation Requests is for Owners and Admins where the Organisation screens are on (`organisationRequests`, spec 0114). Packs is left out for whoever has it in the sidebar. The Import (a Workspace Export becomes a new Workspace) sits beside the Export for Owners where an Installation offers it (`importOffered`; hosted Ziffr does not). */
export function settingsGroups(role: WorkspaceRoleName, packsElsewhere = false, organisationRequests = false, importOffered = false): { label: string; links: TreeLink[] }[] {
  if (role === "guest") return [];
  const admin = role === "owner" || role === "admin";
  return [
    { label: "Workspace", links: [{ href: "/settings/workspace", label: "General" }, ...(admin && organisationRequests ? [{ href: "/settings/organisation-requests", label: "Organisation Requests" }] : []), ...(role === "owner" ? [{ href: "/settings/promotions", label: "Promotions" }, { href: "/settings/export", label: "Workspace Export" }] : []), ...(admin ? [{ href: "/kit-offers", label: "Kit offers" }] : []), ...(role === "owner" && importOffered ? [{ href: "/welcome/import", label: "Import a Workspace" }] : [])] },
    { label: "Design and content", links: [{ href: "/settings/appearance", label: "Appearance" }, { href: "/settings/library", label: "Library" }, { href: "/settings/tags", label: "Tags" }, ...(packsElsewhere ? [] : [{ href: "/settings/starter-kits", label: "Starter Kits" }])] },
    { label: "Records", links: [{ href: "/changes", label: "Changes" }, ...(admin ? [{ href: "/settings/usage", label: "Usage" }, { href: "/audit", label: "Audit log" }] : [])] },
  ];
}

/** Whether `path` is on `href` (its hash ignored) or below it. */
export function onPage(path: string, href: string): boolean {
  const page = href.split("#")[0];
  return path === page || path.startsWith(page + "/");
}

/** Whether `path` is a page of the Settings list, so the page shows it beside its content. */
export function inSettings(path: string, groups: { links: TreeLink[] }[]): boolean {
  return groups.some((g) => g.links.some((l) => onPage(path, l.href)));
}
