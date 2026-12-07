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
    // General shows Workspace-level facts (name, profile): the page sends a Guest away. Connectors stays: it is where a Guest links their own Slack, Telegram or Teams account (the core strips the Workspace's facts).
    ...(member ? [{ href: "/settings/workspace", label: "General" }] : []),
    // The plan and its usage: Owners and Admins; the page refuses everyone else.
    ...(admin ? [{ href: "/settings/plan", label: "Plan" }] : []),
    ...(member ? [{ href: "/team", label: "Members and Groups" }] : []),
    { href: "/connectors", label: "Connectors" },
    ...(member ? [{ href: "/workflows", label: "Workflows" }] : []),
    // Packs add to the Workspace; Guests see none of it (spec 0030).
    ...(member ? [{ href: "/settings/packs", label: "Packs" }] : []),
    // The Library holds View Designs, Analysis Recipes and the Playground (ticket #1030); everyone but Guests sees what they may, the Owner or Admin adds.
    ...(member ? [{ href: "/settings/library", label: "Library" }] : []),
    // Tags are listed from what a person sees; only Owners and Admins change them (spec 0038). Guests have no page.
    ...(member ? [{ href: "/settings/tags", label: "Tags" }] : []),
    ...(member ? [{ href: "/settings/keys", label: "Access Keys" }] : []),
    // Feeds write into the workspace without a person, so only Owners and Admins set them up (spec 0012).
    ...(admin ? [{ href: "/settings/feeds", label: "Feeds" }] : []),
    // Webhooks send Workspace data to addresses outside Ziffr, so the same people set them (spec 0034).
    ...(admin ? [{ href: "/settings/webhooks", label: "Webhooks" }] : []),
    { href: "/changes", label: "Changes" },
    // What could be tidied: counts only, for those who manage the Workspace (spec 0031).
    ...(admin ? [{ href: "/settings/usage", label: "Usage" }] : []),
    ...(admin ? [{ href: "/audit", label: "Audit log" }] : []),
    // The whole Workspace as one file: its Owner only (spec 0040).
    ...(role === "owner" ? [{ href: "/settings/export", label: "Workspace Export" }] : []),
  ];
}

/** A link of the sidebar's trees. */
export type TreeLink = { href: string; label: string };

/** The sidebar's Workspace group (spec 0036, ticket #529): the pages people open daily, then Settings. Guests get no
 * Workspace group at all (#504 Q1); every row is one the role can use, so none leads to a refusal. */
export function workspaceTree(role: WorkspaceRoleName, packs = false, demo = false): TreeLink[] {
  if (role === "guest") return [];
  return [
    { href: "/team", label: "Members and Groups" },
    // Content (spec 0084 part C): everything people made, for Owners and Admins; a Member's row is their own, "My content".
    { href: "/content", label: role === "member" ? "My content" : "Content" },
    { href: "/workflows", label: "Workflows" },
    // Sources, the Outbox and Who gets what are tabs of Connectors (#532).
    { href: "/connectors", label: "Connectors" },
    // Packs (spec 0080): for those `packsInSidebar` names; everyone else reaches it through Settings.
    ...(packs ? [{ href: "/settings/packs", label: "Packs" }] : []),
    // Plan: for those who see the plan and its usage (spec 0029); the demo has none.
    ...(!demo && (role === "owner" || role === "admin") ? [{ href: "/settings/plan", label: "Plan" }] : []),
    { href: "/settings/workspace", label: "Settings" },
  ];
}

/** Whether Packs has a place of its own in the sidebar's Workspace group and under More, not a row of the Settings list (spec 0072): for an
 * Owner or Admin, and for a Member where My Packs is switched on (`packDrafts`). Never in the demo; never for Guests.
 * It only moves the link: who may open the page and what it shows is decided by the page and the core. */
export function packsInSidebar(role: WorkspaceRoleName, { demo, packDrafts }: { demo: boolean; packDrafts: boolean }): boolean {
  return !demo && (role === "owner" || role === "admin" || (role === "member" && packDrafts));
}

/** The one Settings page's grouped list (#529): what Owners and Admins set up, in three groups. Rows only for roles that
 * can use them: Feeds, Webhooks, Plan, Retention, Usage and the Audit log are for Owners and Admins (specs 0012,
 * 0029, 0031, 0033, 0034); Guests have none of it. Release Lists (spec 0081) show for an Owner only, and only where Feature Access has it on. Packs is left out for whoever has it in the sidebar. */
export function settingsGroups(role: WorkspaceRoleName, packsElsewhere = false, releaseLists = false, demo = false): { label: string; links: TreeLink[] }[] {
  if (role === "guest") return [];
  const admin = role === "owner" || role === "admin";
  return [
    { label: "Workspace", links: [{ href: "/settings/workspace", label: "General" }, ...(admin && !demo ? [{ href: "/settings/plan", label: "Plan" }] : []), ...(admin ? [{ href: "/settings/workspace#retention", label: "Retention" }] : []), { href: "/themes", label: "Themes" }, ...(packsElsewhere ? [] : [{ href: "/settings/packs", label: "Packs" }]), { href: "/settings/library", label: "Library" }, { href: "/settings/tags", label: "Tags" }, ...(role === "owner" ? [{ href: "/settings/export", label: "Workspace Export" }] : [])] },
    { label: "Programs", links: [{ href: "/settings/keys", label: "Access Keys" }, ...(admin ? [{ href: "/settings/feeds", label: "Feeds" }, { href: "/settings/webhooks", label: "Webhooks" }] : []), ...(role === "owner" && releaseLists ? [{ href: "/settings/release-lists", label: "Release Lists" }] : [])] },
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
