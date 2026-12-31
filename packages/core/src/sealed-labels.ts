// The words the Installation Settings page uses for each sealed column (spec 0028, ticket #247; GLOSSARY: Workspace Key).
// Pure, with no imports, so a client component may use it; a test keeps it, SEALED_COLUMNS and the job's SQL in step.

/** The columns' words, as the page says them; a test keeps this list, SEALED_COLUMNS and the job's SQL in step. */
export const SEALED_LABELS: Record<string, string> = {
  "thread_messages.body": "Thread messages", "thread_messages.correction_rows": "Breakdown rows of late values", "actions.question": "Questions and Tasks", "actions.breakdown_label": "Breakdown rows Actions point at", "contacts.email": "Contacts' addresses", "contacts.slack_handle": "Contacts' Slack handles",
  "contacts.phone": "Contacts' phone numbers", "profiles.name": "Contacts' names", "prompts.text": "Prompt texts", "deliveries.subject": "Outbox subjects", "deliveries.body": "Outbox texts",
  "intake_log.sender": "Intake senders", "intake_log.raw": "Intake texts", "intake_log.detail": "Intake details", "audit_events.object_name": "Audit Log names",
  "audit_events.details": "Audit Log details", "alerts.level": "Alert levels", "webhooks.url": "Webhook addresses", "webhooks.secret": "Webhook secrets", "webhooks.secret_previous": "Webhook previous secrets", "condensed_values.payload": "Condensed values", "dashboards.intro": "Dashboard introductions", "widgets.title": "Widget titles", "metrics.description": "Metric descriptions", "metrics.calculation_note": "Calculation notes", "metrics.other_names": "Other names", "webhook_external_ids.external_id": "External task ids", "webhook_external_ids.url": "External task addresses",
  "breakdown_rows.label": "Breakdown labels", "breakdown_history.label": "Breakdown label history", "widgets.settings": "Finding words", "dashboard_snapshots.words": "Snapshot words", "dashboard_snapshots.frozen": "Snapshot data",
  "versions.snapshot": "Version words", "view_links.frozen": "View Link copies", "workflows.config": "Workflow numbers", "view_links.snapshot_words": "View Link Snapshot words",
  "metrics.name": "Metric names", "metrics.target_min": "Metric targets (from)", "metrics.target_max": "Metric targets (to)", "metrics.allowed_min": "Metric allowed ranges (lowest)", "metrics.allowed_max": "Metric allowed ranges (highest)", "thread_messages.correction_value": "Proposed Corrections",
  "observations.value": "Values", "forecasts.value": "Forecasts", "forecasts.breakdown": "Forecasts' Breakdowns", "forecasts.note": "Forecasts' notes", "forecasts.submitted_by_name": "Names of imported forecasts' submitters", "forecasts.entered_by_name": "Names of who entered imported forecasts", "observations.submitted_by_name": "Names of imported values' submitters", "observations.entered_by_name": "Names of who entered imported values", "observations.original_value": "Values before a Correction", "observation_history.value": "Replaced values", "breakdown_rows.value": "Breakdown row values",
  "breakdown_history.value": "Replaced Breakdown row values", "series_values.value": "Targets and Projections", "raw_records.value": "Values of Raw Records",
  "period_states.note": "Period notes", "slack_installations.bot_token": "Slack bot tokens", "tags.name": "Tag names", "pack_setup_lines.name": "Names of Set up lines",
  "value_notes.words": "Value Notes", "value_notes.said_of": "Values notes were said of",
  "hierarchies.name": "Names of Hierarchies", "hierarchy_items.name": "Names of Hierarchy Items", "hierarchy_numbers.name": "Names of Hierarchy Numbers", "hierarchy_sums.value": "Sums of Hierarchies", "own_powerpoints.name": "Names of Own PowerPoints", "own_powerpoints.content": "Own PowerPoints", "own_powerpoints.spots": "Fill Spots", "pack_drafts.document": "Pack Drafts", "pack_drafts.name": "Names of Pack Drafts", "pack_drafts.github_address": "GitHub addresses of Pack Drafts",
  "pack_drafts.publishing": "Files Pack Drafts handed over, and their Status Keys", "pack_drafts.publish_status": "What the Marketplace said of Pack Drafts", "pack_drafts.flows": "Automations kept with Pack Drafts",
  "remembered_choices.words": "Words of remembered choices",
  "kept_messages.words": "Kept messages",
  "release_lists.name": "Names of Release Lists", "release_list_recipients.email": "Addresses of Release List Recipients",
  "releases.metric_name": "Metric names in Releases", "releases.reason": "Reasons of Releases", "releases.withdrawn_reason": "Reasons Releases were withdrawn", "releases.value": "Values of Releases",
  "publisher_domains.domain": "Publisher Domains", "publisher_domains.challenge": "Challenges of Publisher Domains",
  "whatsapp_connections.app_secret": "WhatsApp app secrets", "whatsapp_connections.token": "WhatsApp tokens",
  "workspace_model_keys.model_key": "Model Keys of Ask Ziffr", "ask_log.words": "Questions and answers of Ask Ziffr", "practice_inbox.content": "Inbox messages of a Nordwind Workspace", "ask_dialog_turns.words": "Remembered conversations of Ask Ziffr", "assistant_proposals.args": "Changes assistants proposed", "assistant_proposals.result": "Changes assistants proposed", "chat_proposals.args": "Changes Ask Ziffr proposed in chat", "chat_proposals.before": "Changes Ask Ziffr proposed in chat",
  "export_destinations.access_key_id": "Storage logins of Scheduled Exports", "export_destinations.secret_key": "Storage logins of Scheduled Exports",
  "export_destinations.sftp_account": "Storage logins of Scheduled Exports", "export_destinations.sftp_password": "Storage logins of Scheduled Exports",
  "export_destinations.sftp_key": "Storage logins of Scheduled Exports", "export_destinations.sftp_passphrase": "Storage logins of Scheduled Exports",
  "whatsapp_links.wa_id": "WhatsApp accounts of people", "whatsapp_links.phone": "WhatsApp numbers of people",
  "whatsapp_link_codes.wa_id": "WhatsApp accounts waiting to be confirmed", "whatsapp_link_codes.phone": "WhatsApp numbers waiting to be confirmed", "whatsapp_link_codes.digits": "Digits waiting to be sent to WhatsApp",
  "spreadsheet_sources.name": "Spreadsheet names", "spreadsheet_places.detail": "Places in spreadsheets", "spreadsheet_names.name": "Names used in spreadsheets",
  "provisional_values.value": "Provisional values",
  "feed_runs.url": "Addresses that run a Feed", "feed_runs.secret": "Secrets for running a Feed", "feed_runs.suggested_url": "Suggested addresses that run a Feed",
};
