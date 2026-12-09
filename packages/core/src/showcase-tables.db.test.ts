// What a Showcase Workspace does with each table (spec 0098, #2388; GLOSSARY: Showcase Workspace): every table with a
// workspace_id is either refused to a Showcase Workspace (it has the practice_refuses trigger, as for a Practice Workspace)
// or named below as one the Showcase may hold. A NEW table fails this until somebody decides: if it could reach outside or
// let somebody in, attach practice_refuses to it; if it only holds the Workspace's own records, add it to the list.
import { describe, expect, it } from "vitest";
import { db } from "./db";

/** The tables a Showcase Workspace may hold rows in: its own records, nothing that reaches outside or lets anyone in. */
const SHOWCASE_MAY_HOLD: string[] = [
  "access_keys", "access_requests", "actions", "alert_day_counts",
  "alerts", "analysis_canvas", "ask_again_claims", "audit_events",
  "breakdown_history", "breakdown_rows", "business_functions", "capture_addresses",
  "capture_mails", "capture_turns", "catalog_metrics", "combined_form_links",
  "condensed_values", "dashboard_snapshots", "dashboards", "decks",
  "deleted_metric_readers", "deleted_metrics", "deliveries", "delivery_approvals",
  "delivery_preferences", "delivery_prompts", "email_opt_out_notices", "email_opt_outs",
  "feeds", "first_prompt_claims", "group_members", "groups",
  "heads_up_dismissed", "heads_up_mutes", "heads_up_pairs", "heads_up_scans",
  "heads_up_settings", "heads_up_told", "held_replies", "inbound_emails",
  "intake_log", "kept_messages", "mailbox_held", "memberships",
  "metric_tags", "metrics", "note_questions", "observation_history",
  "observations", "offered_canvas", "pack_drafts", "pack_installs",
  "pack_setup_items", "pack_setup_lines", "pack_setup_people", "pack_setups",
  "period_states", "person_settable_limits", "personal_webhook_ends", "pinned_dashboards",
  "practice_ways", "prompts", "publisher_domains", "quiet_hours",
  "recipient_invitation_emails", "recipient_sessions", "recipient_sign_ins", "release_confirmations",
  "release_import_links", "release_list_items", "release_list_recipients", "release_list_reminders",
  "release_lists", "release_notice_emails", "release_notices", "releases",
  "remembered_choices", "reply_offers", "retention_runs", "retention_state",
  "series_values", "setup_guide_people", "setup_guides", "shares",
  "slack_events", "slack_opt_outs", "tags", "team_templates",
  "teams_opt_outs", "telegram_opt_outs", "telegram_updates", "tell_states",
  "tell_stops", "test_message_sends", "themes", "thread_messages",
  "tokens", "total_parts", "trial_sends", "usage_counts",
  "usage_digests", "value_admissions", "value_notes", "value_recordings",
  "versions", "view_counts", "view_designs", "webhook_external_ids",
  "webhook_inbound_claims", "webhook_person_send_days", "webhook_send_days", "whatsapp_connections",
  "whatsapp_messages", "whatsapp_month_counts", "whatsapp_sends", "whatsapp_templates",
  "widgets", "workflow_asking_runs", "workflow_runs", "workflow_step_runs",
  "workflows", "workspace_announcements", "workspace_billing", "workspace_deletions",
  "workspace_imports", "workspace_keys", "workspace_seal_progress", "workspace_settable_limits",
  "workspace_usage_calls", "worth_a_look_dismissed",
];

describe("every table, for a Showcase Workspace", () => {
  it("is refused to it, or named as held", async () => {
    const { data: cols, error } = await db().rpc("demo_all_workspace_tables");
    expect(error).toBeNull();
    const refused = new Set(((await db().rpc("practice_refused_tables")).data ?? []) as string[]);
    const undecided = ((cols ?? []) as string[]).filter((t) => !refused.has(t) && !SHOWCASE_MAY_HOLD.includes(t));
    expect(undecided, `These tables have a workspace_id and no decision for a Showcase Workspace: ${undecided.join(", ")}. Attach practice_refuses to each that could reach outside or let somebody in; otherwise name it in SHOWCASE_MAY_HOLD.`).toEqual([]);
    expect(SHOWCASE_MAY_HOLD.filter((t) => refused.has(t)), "A table is both refused and held.").toEqual([]);
  });
});
