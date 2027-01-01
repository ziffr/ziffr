// The pages and commands Search offers (ticket #530; GLOSSARY: Search, Workspace Role): every page by name and a few
// plain words people use for it ("invite" finds Members and Groups), and the things to do. Pure, so both the server
// (which knows the person's role) and the browser (Toggle sidebar, Switch Workspace) match with the same rules and it is
// tested on its own. What a role may open is decided from `workspaceLinks`, the same list the menus draw.
import type { WorkspaceRoleName } from "@ziffr/core/actor";
import { workspaceLinks } from "@/lib/settings-links";
import { GUEST_LEFT_OUT } from "@/lib/guest-menu";

/** A page or a command Search can lead to. `words` are the plain words that also find it. */
export type Entry = { kind: "page" | "command"; id: string; label: string; hint: string; words: string; href: string };

const page = (href: string, label: string, hint: string, words: string): Entry => ({ kind: "page", id: href, label, hint, words, href });
const command = (id: string, label: string, hint: string, words: string, href: string): Entry => ({ kind: "command", id, label, hint, words, href });

/** Every page with its plain words. A page the person's role has no link to is left out by `pageEntries`. */
const PAGES: Entry[] = [
  page("/schedule", "Schedule", "Waiting for you", "approval approve inbox actions questions tasks requests todo waiting prompt timeline asked"),
  page("/dashboards", "Dashboards", "Home", "home overview charts widgets"),
  page("/decks", "Decks", "Slides", "slides presentation present board report"),
  page("/metrics", "Metrics", "All numbers", "numbers kpi list values"),
  page("/analyze", "Analyze", "Compare and explain", "compare correlation explain chart analysis"),
  page("/settings/appearance#app-content", "App Content", "Colors and fonts", "colors colours fonts design slides branding look"),
  page("/settings/workspace", "General", "Workspace settings", "settings workspace name currency fiscal year language time zone country domain preferences"),
  page("/team", "Members and Groups", "Workspace settings", "invite people members groups roles guests team join users admin"),
  page("/connectors", "Connections", "Workspace settings", "email slack telegram whatsapp channels delivery integration"),
  page("/connectors/outbox", "Outbox", "Connections", "sent deliveries messages emails"),
  page("/connectors/who-gets-what", "Who gets what", "Connections", "delivery preferences reminders questions tasks team default"),
  page("/workflows", "Workflows", "Workspace settings", "approval approvals schedule asking reminders steps close lock process"),
  page("/connectors/coming-in", "Coming in", "Connections", "sources intake prompts messages incoming replies form links send values program api"),
  page("/connectors/going-out", "Going out", "Connections", "messages outbox release lists webhooks keys links"),
  page("/settings/starter-kits", "Starter Kits", "Ready-made sets", "packs templates marketplace export import setup ready-made"),
  page("/settings/library", "Library", "Workspace settings", "view designs recipes analysis playground write method custom"),
  page("/settings/keys", "Access Keys", "Your settings", "api token tokens key mcp calendar link spreadsheet links switch"),
  page("/connectors/coming-in/feeds", "Feeds", "Connections", "sql import automatic programs"),
  page("/connectors/going-out/keys", "All Access Keys", "Connections", "api token tokens key keys of the workspace calendar spreadsheet"),
  page("/connectors/going-out/webhooks", "Webhooks", "Connections", "webhook callback events http notify"),
  page("/connectors/going-out/exports", "Scheduled Exports", "Connections", "export schedule csv json warehouse bi s3 sftp files"),
  page("/changes", "Changes", "Workspace settings", "history versions activity log recent"),
  page("/settings/plan", "Plan and billing", "Your settings", "plan size upgrade billing invoices pay trial limit limits workspace limit"),
  page("/settings/workspace#retention", "Retention", "Workspace settings", "retention storage keep delete older values"),
  page("/settings/usage", "Usage", "Workspace settings", "usage tidy unused counts"),
  page("/audit", "Audit log", "Workspace settings", "security who did history export"),
  page("/settings/profile#spreadsheet-links", "Your Spreadsheet Links", "Your settings", "spreadsheet link google sheets excel importdata revoke"),
  page("/settings/schedule", "My schedule", "Your settings", "schedule calendar due away week month"),
  page("/settings/profile", "Profile", "Your settings", "settings profile name colour email sign-in account job limits practice"),
  page("/settings/deliveries", "Your channels", "Your settings", "your deliveries channels preferences email slack telegram teams whatsapp quiet hours away how to be asked"),
  page("/settings/emails", "Emails", "Your settings", "email preferences unsubscribe stop mail notifications tips heads-ups digest privacy gdpr"),
  page("/settings/alerts", "Your Alerts", "Your settings", "alerts alert notify threshold"),
  page("/settings/appearance", "Appearance", "Your settings", "appearance dark mode light theme night contrast display colours"),
  page("/settings/assistants", "Connected assistants", "Your settings", "assistant ai claude chatgpt mcp connect"),
  page("/settings/your-webhooks", "Your Webhooks", "Your settings", "personal webhook webhooks own address n8n automation tasks"),
];

/** Pages that no menu lists under the Workspace: who may open them. */
const NOT_FOR_GUESTS = new Set(["/settings/appearance#app-content", "/settings/your-webhooks", "/connectors/coming-in"]);
/** Pages only Owners and Admins have (a section of General, so no menu link lists it). */
const ADMINS_ONLY = new Set(["/settings/workspace#retention"]);
/** Pages everyone has. */
const EVERYONE = new Set(["/connectors/going-out", "/settings/emails", "/settings/profile#spreadsheet-links", "/schedule", "/dashboards", "/decks", "/metrics", "/analyze", "/settings/schedule", "/settings/profile", "/settings/deliveries", "/settings/alerts", "/settings/appearance", "/settings/assistants"]);

/** The pages this role may open: the ones everyone has, and those the Workspace menu draws for the role. */
export function pageEntries(role: WorkspaceRoleName): Entry[] {
  const menu = new Set(workspaceLinks(role).map((l) => l.href));
  // A Guest's menu leaves out Metrics and Analyze (#3086); search offers the pages the menu has. Schedule stays: the menu shows it only while something waits, which this pure list cannot know.
  return PAGES.filter((p) => !(role === "guest" && (GUEST_LEFT_OUT as readonly string[]).includes(p.id))).filter((p) => EVERYONE.has(p.id) || menu.has(p.id) || (role !== "guest" && NOT_FOR_GUESTS.has(p.id)) || ((role === "owner" || role === "admin") && ADMINS_ONLY.has(p.id)));
}

/** The things to do that this person may do: `create` makes Metrics, dashboards and decks; `invite` brings people in. */
export function commandEntries({ create, invite }: { create: boolean; invite: boolean }): Entry[] {
  return [
    ...(create ? [
      command("new-metric", "New metric", "Command", "add create metric number track", "/metrics/new"),
      command("new-dashboard", "New dashboard", "Command", "add create dashboard", "/dashboards"),
      command("new-deck", "New deck", "Command", "add create deck slides presentation", "/decks"),
      command("paste-values", "Paste values", "Command", "import csv spreadsheet excel upload add values", "/paste-values"),
    ] : []),
    ...(invite ? [command("invite", "Invite someone", "Command", "add member guest email link join people", "/team")] : []),
  ];
}

/** A word as compared: lower case, without accents. */
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** How well one word fits an entry: 0 the label starts with it, 1 a word of the label does, 2 the label holds it,
 * 3 one of its plain words starts with it; null when none does. */
function wordScore(e: Entry, term: string): number | null {
  const label = fold(e.label);
  if (label.startsWith(term)) return 0;
  if (label.split(/\s+/).some((w) => w.startsWith(term))) return 1;
  if (label.includes(term)) return 2;
  return fold(e.words).split(/\s+/).some((w) => w.startsWith(term)) ? 3 : null;
}

/** The entries every word of the search fits, best first (ties keep the list's order); at most `max`. */
export function matchEntries(entries: readonly Entry[], words: string, max = 6): Entry[] {
  const terms = fold(words).split(/[\s,;:]+/).filter(Boolean).slice(0, 6);
  if (!terms.length) return [];
  const scored: { e: Entry; score: number; i: number }[] = [];
  entries.forEach((e, i) => {
    let score = 0;
    for (const t of terms) {
      const s = wordScore(e, t);
      if (s === null) return;
      score += s;
    }
    scored.push({ e, score, i });
  });
  return scored.sort((a, b) => a.score - b.score || a.i - b.i).slice(0, max).map((s) => s.e);
}
