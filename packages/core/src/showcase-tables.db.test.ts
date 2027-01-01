// What a Showcase Workspace does with each table (spec 0098, #2388; GLOSSARY: Showcase Workspace): every table with a
// workspace_id is either refused to a Showcase Workspace (it has the practice_refuses or showcase_refuses trigger)
// or named below as one the Showcase may hold. A NEW table fails this until somebody decides: if it could reach outside or
// let somebody in, attach practice_refuses to it; if it only holds the Workspace's own records, add it to the list.
import { describe, expect, it } from "vitest";
import { db } from "./db";

/** The tables a Showcase Workspace may hold rows in: its own records, nothing that reaches outside or lets anyone in. */
const SHOWCASE_MAY_HOLD: string[] = [
  // A person's own questions on the Analyze page, without any result: only they read them, and they reach nothing outside (spec 0153).
  "analysis_answers",
  "spreadsheet_sources", "spreadsheet_places", "spreadsheet_names", "spreadsheet_confirmations",
  // The short lock on who writes the Installation's figures into a Workspace (#2348): a time only; it sends nothing and lets nobody in.
  "operations_figures_claims",
  // Saved App Looks are colours, fonts and corners: they reach nothing outside and let nobody in (#3704).
  "app_looks",
  // A sealed Undo record only its own person reads; it reaches nothing outside and lets nobody in (spec 0138).
  "metric_change_batches",
  // The unlock number of a kit installed there (spec 0006): a number and a signed code; it sends nothing and lets nobody in.
  "kit_unlock_workspaces",
  // The trial and the things of a priced Starter Kit (spec 0006): words, days and ids; they only lock, send nothing and let nobody in.
  "kit_objects",
  "kit_terms",
  // Asking for today's numbers (spec 0149): the Workspace's own requests and the values answered; they are asked the way prompts are, and let nobody in.
  "provisional_values", "update_requests", "update_request_metrics",
  // Where a Feed's automation takes "Ziffr asks" (spec 0149): an outbound address and its secret, never carried.
  "feed_runs",
  // Which Webhook events were already told once: keys and days; the sending itself is the Webhooks' own.
  "webhook_events_once",
  // The automation flows kept from a Starter Kit (spec 0142): files to read and download; Ziffr never runs them, and they send nothing and let nobody in.
  "pack_flows",
  // Which Webhook events were already told once: keys and days; the sending itself is the Webhooks' own.
  "webhook_events_once",
  "access_requests", "actions", "alert_day_counts",
  "alerts", "analysis_canvas", "ask_again_claims", "audit_events",
  "breakdown_history", "breakdown_rows", "business_functions",
  "capture_mails", "capture_turns", "chat_act_state", "chat_ask_drafts", "catalog_metrics", "combined_form_links",
  "condensed_values", "dashboard_snapshots", "dashboards", "deck_file_uses", "deck_print_passes", "decks",
  "deleted_metric_readers", "feed_check_calls", "feed_expected_metrics", "feed_metric_figures", "deleted_metrics", "deliveries", "delivery_approvals",
  "delivery_preferences", "delivery_prompts", "email_opt_out_notices", "email_opt_outs",
  "feeds", "first_prompt_claims", "forecasts", "group_members", "groups",
  "heads_up_dismissed", "heads_up_mutes", "heads_up_pairs", "heads_up_scans",
  "heads_up_settings", "heads_up_told", "held_replies",
  "hierarchies", "hierarchy_access", "hierarchy_items", "hierarchy_lead_tells", "hierarchy_memberships", "hierarchy_numbers", "hierarchy_rollups", "hierarchy_sum_marks", "hierarchy_sum_moves", "hierarchy_sum_runs", "hierarchy_sums", "inbound_emails",
  "intake_log", "kept_messages", "kit_word_claims",
  "mail_block_sources", "mail_sent_marks", "mailbox_held", "memberships",
  "metric_tags", "metrics", "note_questions", "observation_history",
  "observations", "offered_canvas", "offered_notes", "own_powerpoints", "pack_drafts", "pack_installs",
  "pack_setup_items", "pack_setup_lines", "pack_setup_people", "pack_setups",
  "period_states", "person_settable_limits", "personal_webhook_ends", "pinned_dashboards", "pinned_metrics", "practice_inbox", "dashboard_metrics",
  "practice_replies", "practice_ways", "prompts",
  // The count of a person's Workspaces made by an assistant or program (spec 0134): a row for the limits; it sends nothing and lets nobody in.
  "assistant_workspace_creations",
  // A Promotion's record and Undo journal: two Workspaces of this Installation, definitions only; it sends nothing and lets nobody in.
  "promotions", "quiet_hours",
  "recipient_sessions", "recipient_sign_ins", "release_confirmations",
  "release_import_links", "release_list_items", "release_list_reminders",
  "release_lists", "release_notices", "releases",
  // Which repository a Workspace follows (spec 0144): a name, it sends nothing and lets nobody in.
  "github_connections",
  "sheet_connections",
  "remembered_choices", "reply_offers", "retention_runs", "retention_state",
  "raw_records", "series_values", "setup_guide_people", "setup_guides", "shares",
  "slack_events", "slack_opt_outs", "tags", "team_templates",
  "teams_opt_outs", "telegram_opt_outs", "telegram_updates", "tell_states",
  "tell_claims", "tell_message_rows", "tell_stops", "themes", "thread_messages",
  "tokens", "total_parts", "trial_sends", "usage_counts",
  "usage_digests", "value_admissions", "value_notes", "value_recordings",
  "versions", "view_counts", "view_designs", "webhook_external_ids", "workflow_webhook_starts",
  "webhook_person_send_days", "webhook_send_days",
  "whatsapp_messages", "whatsapp_month_counts",
  "offers", "organisation_log", "organisation_request_workspaces", "profiles", "widgets", "workflow_asking_runs", "workflow_runs", "workflow_step_runs",
  "workflows", "workspace_announcements", "workspace_deletions",
  "workspace_imports", "workspace_keys", "workspace_seal_progress", "workspace_settable_limits",
  "workspace_usage_calls", "worth_a_look_dismissed",
  // Made by a trigger on memberships, so a Showcase Workspace has one; it only names who would pay.
  "workspace_billing",
];


describe("every table, for a Showcase Workspace", () => {
  it("is refused to it, or named as held", async () => {
    const { data: cols, error } = await db().rpc("demo_all_workspace_tables");
    expect(error).toBeNull();
    const refused = new Set(((await db().rpc("showcase_refused_tables")).data ?? []) as string[]);
    const undecided = ((cols ?? []) as string[]).filter((t) => !refused.has(t) && !SHOWCASE_MAY_HOLD.includes(t));
    expect(undecided, `These tables have a workspace_id and no decision for a Showcase Workspace: ${undecided.join(", ")}. Attach practice_refuses to each that could reach outside or let somebody in; otherwise name it in SHOWCASE_MAY_HOLD.`).toEqual([]);
    expect(SHOWCASE_MAY_HOLD.filter((t) => refused.has(t)), "A table is both refused and held.").toEqual([]);
    // Every named table still exists, so a renamed one does not hide in a list.
    const all = new Set((cols ?? []) as string[]);
    expect(SHOWCASE_MAY_HOLD.filter((t) => !all.has(t)), "A listed table is gone.").toEqual([]);
  });
});
