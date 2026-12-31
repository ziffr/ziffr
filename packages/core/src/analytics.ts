// Product analytics on hosted Ziffr (GLOSSARY: Usage is the Workspace's own counts; this is the operator's view of how
// the product is used, sent to PostHog EU from the server only). `track` does nothing unless ZIFFR_POSTHOG_KEY and
// ZIFFR_ANALYTICS_SALT are set, so a self-hosted Installation sends nothing and needs no switch. Only the events and
// property keys in EVENTS leave the system, and their values are short enums, numbers or booleans: never a name, a value,
// a note, a comment or an address. The person is a salted hash, the Workspace a group, no profile and no IP address.
import { showcaseOnly } from "./showcase-switch";
import { createHash, createHmac } from "node:crypto";
import { settingsInEffectStrict } from "./settings-in-effect";
import { INCLUDED_PACK_ORDER } from "./included-pack-order";
import type { TemplateId } from "./types";

/** A property's allowed values: a list of words, or any finite number, or true/false. Anything else is dropped. */
/** A property is a fixed list of words, a number, yes/no, or fixed words plus one validated public slug (anything else becomes "custom"). */
type Allowed = readonly string[] | "number" | "boolean" | { words: readonly string[]; slug: true };
/** What a public Marketplace slug looks like; at most 63 characters. Checked here as well as where it is read (defence in depth). */
export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,62}$/;

const ROLES = ["owner", "admin", "member", "guest"] as const;
/** How a value or an answer arrived: the Source's own word (mail is "email", the web form "web"), a Feed or a program. */
const CHANNELS = ["web", "email", "slack", "telegram", "teams", "api", "feed"] as const;
/** The kinds of widget, by the View's own id (a public word of the product). */
const WIDGET_VIEWS = ["number", "big-number", "line", "bars", "gauge", "table", "forecast", "correlation", "matrix", "drivers", "scoreboard", "progress", "stacked", "pareto", "slope", "running-total", "bump", "heatmap", "histogram", "control", "funnel", "cohort", "ranked", "share", "pictogram", "story-line", "story", "canvas", "note", "section", "design", "slide"] as const satisfies readonly TemplateId[];
/** What a Share was made on. */
const SHARED = ["metric", "dashboard", "deck"] as const;
/** The MCP Server's tools, as `registerTool` names them in packages/mcp/src/server.ts (a test keeps the two equal); any other word is sent as "other". */
export const MCP_TOOLS = [
  "create_metric", "update_metric", "get_total", "create_total", "add_to_total", "set_metric_workflow", "preview_metric_changes", "change_metrics", "get_starter", "propose_share", "list_feed_templates", "propose_feed", "feed_proposal_status", "check_setup", "list_promotions", "preview_promotion", "propose_promotion", "list_workflows", "get_workflow", "create_workflow", "update_workflow", "delete_workflow",
  "list_analyses", "run_analysis", "list_takeaways", "metric_flow", "list_heads_ups", "list_alerts", "create_alert", "update_alert", "delete_alert", "list_snapshots", "get_snapshot", "take_snapshot",
  "list_actions", "ask_person", "reply_to_action", "set_action_status", "mark_task_done", "self_check", "submit_value", "submit_values", "submit_values_table", "undo_value", "add_value_note", "list_metrics", "list_hierarchies", "get_hierarchy_item", "get_hierarchy", "create_hierarchy", "change_hierarchy", "list_tags", "rename_tag",
  "merge_tags", "find", "get_metric", "get_thread", "delete_metric", "archive_metric", "restore_metric", "list_submitters", "set_submitters", "list_feeds", "list_target_series",
  "set_target_series", "list_projections", "set_projections", "get_unusual_value_check", "set_unusual_value_check", "get_workspace", "update_workspace_settings", "list_workspaces", "set_workspace", "my_schedule", "get_away", "set_away", "clear_away", "period_status", "list_people",
  "list_dashboards", "get_dashboard", "list_templates", "list_template_files", "get_template_file", "save_template_file", "get_widget_settings", "save_widget_settings", "rename_template", "delete_template", "create_dashboard_from_template", "create_dashboard", "add_widget", "update_widget", "remove_widget", "update_dashboard", "list_themes", "save_theme", "get_theme_pictures", "list_view_designs", "save_view_design",
  "list_view_links", "revoke_view_link",
  "add_finding", "update_finding",
  "create_feed", "rename_feed", "delete_feed",
  "list_workflow_templates", "create_workflow_from_template", "run_workflow",
  "list_decks", "get_deck", "get_deck_file", "create_deck", "get_deck_definition", "change_deck", "delete_deck", "list_saved_analyses", "save_analysis", "change_saved_analysis", "delete_saved_analysis", "list_analysis_recipes", "save_analysis_recipe",
  "prepare_deck_mail", "send_prepared_deck_mail",
  "propose_invitation", "propose_workspace", "propose_figures", "propose_deck_mail", "propose_update_request", "confirm_proposal", "undo_confirmed", "list_invitations",
] as const;
/** The tool of an MCP call as it may be sent: a name on the fixed list, else "other". */
export const mcpToolWord = (name: unknown): string => (typeof name === "string" && (MCP_TOOLS as readonly string[]).includes(name) ? name : "other");
/** The Pack of a set-up as it may be sent: one of Ziffr's own Packs by its id, or a signed Marketplace Pack by its public slug
 * (the part of its id after the handle, never a title or description); any other Pack (private, uploaded, made here) is "custom". */
export const packWord = (packId: unknown, signed: unknown, source?: unknown): string => {
  if (signed !== true || typeof packId !== "string") return "custom";
  if ((INCLUDED_PACK_ORDER as readonly string[]).includes(packId)) return packId;
  if (source !== "marketplace") return "custom";
  const slug = packId.split("/")[1] ?? "";
  return packId.split("/").length === 2 && SLUG_PATTERN.test(slug) ? slug : "custom";
};
/** How long a Prompt waited for its answer, as a word. */
export const answerWait = (minutes: number): "under_1h" | "under_1d" | "over_1d" => (minutes < 60 ? "under_1h" : minutes < 1440 ? "under_1d" : "over_1d");
/** A Source's word for the events: a Feed is told apart from other programs. */
export const channelWord = (source: string, feed = false): (typeof CHANNELS)[number] | null =>
  source === "web_form" ? "web" : source === "mail" ? "email" : source === "api" ? (feed ? "feed" : "api") : source === "slack" || source === "telegram" || source === "teams" ? source : null;

/** Every event that may be sent and, for each, the property keys that may go with it. Add here, nowhere else. */
export const EVENTS = {
  workspace_created: {},
  metric_created: { how: ["app", "access_key"] },
  invitation_sent: { role: ROLES, by: ["email", "link"] },
  invitation_accepted: { role: ROLES },
  dashboard_created: {},
  snapshot_taken: { trigger: ["person", "automatic", "access_key"] },
  alert_created: {},
  access_key_created: { scopes: "number" },
  deck_exported: { format: ["pptx", "pdf"] },
  weekly_active_workspace: { views: "number" },
  // The rest of the list (ticket "Product analytics: send the remaining events", follow-up to #1772).
  account_created: { method: ["email", "google", "other"] },
  first_steps_step_done: { step: ["first_metric", "who_sends", "first_value", "ways_in_and_out"] },
  value_submitted: { channel: CHANNELS, on_time: "boolean" },
  prompt_answered: { channel: CHANNELS, minutes_to_answer: ["under_1h", "under_1d", "over_1d"] },
  pack_set_up: { pack: { words: ["custom", ...INCLUDED_PACK_ORDER], slug: true }, steps_done: "number" },
  connector_connected: { kind: ["slack", "telegram", "teams", "feed", "whatsapp"] },
  widget_added: { view: WIDGET_VIEWS },
  share_created: { kind: ["person", "group", "view_link"], on: SHARED },
  takeaway_opened: {},
  comment_posted: { on: ["value", "metric", "other"] },
  action_resolved: {},
  mcp_call: { tool: [...MCP_TOOLS, "other"] },
  trial_started: {},
  trial_ended: { outcome: ["converted", "expired", "ended_early"] },
} as const satisfies Record<string, Record<string, Allowed>>;

/** The name of an event that may be sent. */
export type EventName = keyof typeof EVENTS;

/** Who an event is about: the person (null for the Workspace itself, as in the weekly job) and their Workspace (null before the person has one: a new account). */
export type TrackWho = { personId: string | null; workspaceId: string | null };

const MAX_NUMBER = 1e9;

/** The properties of an event cut down to its allowlist: unlisted keys and values of the wrong kind are dropped. */
export function allowedProps(event: string, props: Record<string, unknown> | undefined): Record<string, string | number | boolean> | null {
  if (!Object.hasOwn(EVENTS, event)) return null;
  const spec = EVENTS[event as EventName] as Record<string, Allowed>;
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(props ?? {})) {
    if (!Object.hasOwn(spec, key)) continue;
    const allowed = spec[key];
    if (allowed === "number") {
      if (typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= MAX_NUMBER) out[key] = value;
    } else if (allowed === "boolean") {
      if (typeof value === "boolean") out[key] = value;
    } else if ("slug" in allowed) {
      out[key] = typeof value === "string" && (allowed.words.includes(value) || SLUG_PATTERN.test(value)) ? value : "custom";
    } else if (typeof value === "string" && allowed.includes(value)) out[key] = value;
  }
  return out;
}

/** The anonymous id of a person (or, with no person, of a Workspace): HMAC-SHA256 with the server's salt, in hex. It
 * is the same every time and does not hold the id it was made from. */
export function distinctId(salt: string, who: TrackWho): string {
  return createHmac("sha256", salt).update(who.personId ? `person:${who.personId}` : `workspace:${who.workspaceId ?? ""}`).digest("hex");
}

/** The body of PostHog's capture call, or null when the event may not be sent. `uuid` lets PostHog drop a repeat. */
export function captureBody(key: string, salt: string, who: TrackWho, event: string, props?: Record<string, unknown>, uuid?: string): Record<string, unknown> | null {
  const kept = allowedProps(event, props);
  if (!kept) return null;
  return {
    api_key: key,
    event,
    distinct_id: distinctId(salt, who),
    ...(uuid ? { uuid } : {}),
    properties: { ...kept, ...(who.workspaceId ? { $groups: { workspace: who.workspaceId } } : {}), $process_person_profile: false, $ip: null, $lib: "ziffr-server" },
  };
}

/** A stable id for an event that must be counted once (a Workspace's week), shaped like a UUID. */
export function onceId(...parts: string[]): string {
  const h = createHash("sha256").update(parts.join("|")).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const GATE_MS = 60_000;
let gate: { on: boolean; at: number } | null = null;

/** Whether the Installation Setting "Product analytics" (ZIFFR_USAGE_STATISTICS) is on: on unless set to "false". Read
 * at most once a minute per process; when the read fails the answer is off, the safe side. Never throws. */
export async function productAnalyticsOn(): Promise<boolean> {
  if (gate && Date.now() - gate.at < GATE_MS) return gate.on;
  let on = false;
  try {
    on = (await settingsInEffectStrict()).ZIFFR_USAGE_STATISTICS?.trim().toLowerCase() !== "false";
  } catch {
    on = false;
  }
  gate = { on, at: Date.now() };
  return on;
}

/** Forgets the minute's answer (tests, and after the setting is saved). */
export function forgetProductAnalyticsGate(): void {
  gate = null;
}

/** Sends one event to PostHog, fire and forget: never throws, never waits for the answer, gives up after two seconds.
 * Call it after the change has succeeded. A no-op without the key and the salt (so on the demo and on every self-hosted
 * Installation), for a host that is not https, and when an Installation Admin switched Product analytics off. */
export function track(who: TrackWho, event: EventName, props?: Record<string, unknown>, opts: { uuid?: string; env?: Record<string, string | undefined>; send?: typeof fetch; on?: () => Promise<boolean> } = {}): void {
  try {
    const env = opts.env ?? process.env;
    const key = env.ZIFFR_POSTHOG_KEY?.trim();
    const salt = env.ZIFFR_ANALYTICS_SALT?.trim();
    if (!key || !salt) return;
    const host = (env.ZIFFR_POSTHOG_HOST?.trim() || "https://eu.i.posthog.com").replace(/\/+$/, "");
    if (!host.startsWith("https://")) return;
    // A Showcase-only Installation calls nothing outside (spec 0101 decision 30), not even to count.
    if (showcaseOnly(env)) return;
    const body = captureBody(key, salt, who, event, props, opts.uuid);
    if (!body) return;
    void (async () => {
      try {
        // A Showcase is made up: what a run of the Runner does in one is never counted.
        if (who.workspaceId && (await import("./practice").then((m) => m.isShowcaseWorkspace(who.workspaceId!)).catch(() => false))) return;
        if (!(await (opts.on ?? productAnalyticsOn)())) return;
        await (opts.send ?? fetch)(`${host}/capture/`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(2000),
        });
      } catch {
        // Analytics never fails a request.
      }
    })();
  } catch {
    // Analytics never fails a request.
  }
}

/** Counts the tool calls in one MCP request body (a message or a batch, at most 10 counted): only the tool's name from the fixed list, never its arguments.
 * Counted once the credential is accepted, not once the tool succeeded. */
export function trackMcpCalls(who: TrackWho, body: unknown): void {
  for (const m of (Array.isArray(body) ? body : [body]).slice(0, 10)) {
    const r = m as { method?: unknown; params?: { name?: unknown } } | null;
    if (r?.method === "tools/call") track(who, "mcp_call", { tool: mcpToolWord(r.params?.name) });
  }
}

/** Counts a new account, with how it signed in as one of a few words ("google", "email", else "other"). No Workspace yet, so no group. */
export function trackAccountCreated(personId: string, provider: unknown): void {
  track({ personId, workspaceId: null }, "account_created", { method: provider === "google" || provider === "email" ? provider : "other" });
}
