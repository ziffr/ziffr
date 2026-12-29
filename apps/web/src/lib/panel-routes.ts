// The pages of the Installation's panel and where each lives (spec 0084 ticket B1; GLOSSARY: Installation Settings,
// Admin Address): one table that the navigation, the links between pages and the redirects of the old anchors share.
// The panel keeps its `/installation` paths on both addresses (spec 0066's middleware serves them at the Admin Address
// too, and sends its root here); `panelHref` is the one place that turns a page into an address for either.
import { installationHref } from "@ziffr/core/admin-address";

/** The pages of the panel. */
export type PanelPageId = "overview" | "start" | "users" | "workspaces" | "deletions" | "trials" | "usage" | "connections" | "messaging-limits" | "announcements" | "feature-access" | "license" | "administrators" | "second-factor" | "practice" | "keys" | "audit" | "health" | "feedback";

/** A page: its address under the panel, its words in the navigation and the group it sits in. */
export type PanelPage = { id: PanelPageId; path: string; label: string; group: string | null };

/** Every page in navigation order. Feedback is listed too, but shown only where the central version runs. */
export const PANEL_PAGES: readonly PanelPage[] = [
  { id: "overview", path: "/installation", label: "Overview", group: null },
  { id: "start", path: "/installation/start", label: "Start-up", group: null },
  { id: "users", path: "/installation/users", label: "Users", group: "People" },
  { id: "workspaces", path: "/installation/workspaces", label: "Workspaces", group: "People" },
  { id: "deletions", path: "/installation/deletions", label: "Deletions", group: "People" },
  { id: "trials", path: "/installation/trials", label: "Trials and limits", group: "Money" },
  { id: "usage", path: "/installation/usage", label: "Usage", group: "Money" },
  { id: "connections", path: "/installation/connections", label: "Connections", group: "Configure" },
  { id: "messaging-limits", path: "/installation/messaging-limits", label: "Messaging limits", group: "Configure" },
  { id: "announcements", path: "/installation/announcements", label: "Announcements", group: "Configure" },
  { id: "feature-access", path: "/installation/feature-access", label: "Feature access", group: "Configure" },
  { id: "license", path: "/installation/license", label: "License", group: "Configure" },
  { id: "administrators", path: "/installation/security/administrators", label: "Administrators", group: "Security" },
  { id: "second-factor", path: "/installation/security/second-factor", label: "Second factor", group: "Security" },
  { id: "keys", path: "/installation/security/keys", label: "Encryption and keys", group: "Security" },
  { id: "practice", path: "/installation/security/practice", label: "Nordwind Workspace", group: "Security" },
  { id: "audit", path: "/installation/audit", label: "Audit", group: null },
  { id: "health", path: "/installation/health", label: "Health", group: null },
  { id: "feedback", path: "/installation/feedback", label: "Feedback", group: null },
];

/** Which page holds each section of the old Settings page (and each section's anchor on it). */
const SECTION_PAGE: Record<string, PanelPageId> = {
  admins: "administrators", practice: "practice", encryption: "keys", changes: "audit", announcements: "announcements",
  mail: "connections", replies: "connections", mailbox: "connections", telegram: "connections", slack: "connections", teams: "connections",
  sending: "messaging-limits", keep: "messaging-limits",
  limits: "trials", trial_limits: "trials", trials: "trials", usage: "usage",
  slides: "feature-access", marketplace: "feature-access", bots: "feature-access", demo: "feature-access", feedback: "feature-access", exports: "feature-access", updates: "feature-access",
};

/** The path of a page, or of a field on it (`#anchor`), for use inside the app. */
export function panelPath(page: PanelPageId, anchor?: string): string {
  const p = PANEL_PAGES.find((x) => x.id === page)!;
  return anchor ? `${p.path}#${anchor}` : p.path;
}

/** The address of a page or field as a link from anywhere in Ziffr: the path alone, or at the Admin Address. */
function panelHref(page: PanelPageId, anchor?: string): string {
  return installationHref(panelPath(page, anchor));
}

/** The path an old Settings anchor (`mail`) now lives at, or null for one that never existed. */
export function sectionPath(sectionId: string): string | null {
  const page = SECTION_PAGE[sectionId];
  return page ? panelPath(page, sectionId) : null;
}
