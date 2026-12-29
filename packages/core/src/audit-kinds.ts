// What the Audit Log records and how it is filtered and written out (spec 0008, GLOSSARY: Audit Log). Pure: the kinds
// of event, their words, the filter as it may be used, and CSV cells that a spreadsheet cannot run as formulas.

/** Every kind of event the Audit Log records, with the words the page and the export use for it. */
export const AUDIT_KINDS = {
  "member.added_by_solution": "added someone who fills a role of a Starter Kit:",
  "member.role_changed": "changed the Workspace Role of",
  "member.removed": "removed and handed over the things of",
  "metric.taken_off_hidden": "took their Metric off dashboards and decks they cannot see:",
  "member.metrics_left_off": "took Metrics off the dashboards and decks of, before handing them over,",
  "member.blocked_ends": "ended, because the Installation blocked their account, the View Links, keys and Webhooks of",
  "member.ownership_transferred": "transferred ownership to",
  "billing.offered": "offered billing of the Workspace to",
  "billing.accepted": "took over billing of the Workspace",
  "billing.declined": "declined billing of the Workspace",
  "billing.cancelled": "withdrew the offer of billing to",
  "invitation.created": "invited",
  "invitation.revoked": "revoked the invitation for",
  "invitation.accepted": "accepted an invitation",
  "join_request.created": "asked to join",
  "join_request.approved": "let in",
  "join_request.declined": "declined the request to join of",
  "domain_joining.on": "switched Domain Joining on",
  "domain_joining.off": "switched Domain Joining off",
  "org_add.on": "switched on adding people without asking for the Organisation's Admins",
  "org_add.off": "switched off adding people without asking for the Organisation's Admins",
  "contact.added": "added the Contact",
  "contact.removed": "removed the Contact",
  "share.granted": "shared",
  "share.removed": "stopped sharing",
  "group.created": "created the Group",
  "group.renamed": "renamed the Group",
  "group.deleted": "deleted the Group",
  "group.member_added": "added someone to the Group",
  "group.member_removed": "took someone out of the Group",
  "view_link.created": "made a View Link to",
  "view_link.revoked": "revoked a View Link to",
  "view_link.names_changed": "changed whether a View Link shows names, on",
  "view_link.notes_changed": "changed whether a View Link shows notes, on",
  "share_proposal.proposed": "received a Share Proposal, from an assistant or program, for",
  "share_proposal.confirmed": "confirmed a Share Proposal for",
  "share_proposal.declined": "declined a Share Proposal for",
  "feed_proposal.proposed": "received a Feed Proposal, from an assistant or program, for",
  "feed_proposal.confirmed": "confirmed a Feed Proposal for",
  "feed_proposal.declined": "declined a Feed Proposal for",
  "feed_proposal.new_code": "asked for a new code of the Feed Proposal for",
  "feed_proposal.claimed": "had the Feed Key fetched by a program on their machine for",
  "feed_proposal.claim_failed": "had a claim of a Feed code refused for",
  "access_key.created": "created the Access Key",
  "access_key.revoked": "revoked the Access Key",
  "action_link.created": "made a link to answer or approve without signing in, for",
  "action_link.opened": "opened, for the first time, a link to answer or approve, of",
  "action_link.acted": "used a link to answer or approve, as",
  "action_link.revoked": "ended the links to answer or approve, of",
  "action_link.allowed": "allowed links to answer or approve again, for",
  "action_link.reopened": "reopened a Question that was answered through a link",
  "calendar_link.made": "made a Calendar Link for",
  "schedule.read": "read the Schedule of",
  "calendar_link.revoked": "revoked the Calendar Link of",
  "spreadsheet_link.made": "made a Spreadsheet Link for",
  "spreadsheet_link.revoked": "revoked a Spreadsheet Link of",
  "spreadsheet_link.switched": "switched Spreadsheet Links on or off in",
  "release_import_link.made": "made an Import Link on a Release List in",
  "release_import_link.revoked": "stopped an Import Link on a Release List in",
  "calendar_link.names_changed": "changed whether the Calendar Link shows names, of",
  "assistant.connected": "connected the assistant",
  "assistant.workspace_created": "created a Workspace through an assistant or a program",
  "assistant.disconnected": "disconnected the assistant",
  "assistant.scopes_changed": "changed what the assistant may do, for",
  "feed.created": "created the Feed",
  "feed.renamed": "renamed the Feed",
  "feed.update_mode_changed": "changed how the Feed updates",
  "feed.wins_over_people_changed": "changed whether the Feed wins over other channels",
  "feed.schedule_changed": "changed how often the Feed runs",
  "feed.deleted": "deleted the Feed",
  "feed.figure_set": "set the figure a Feed brings in for a Metric of",
  "feed.check_run": "ran Check my setup for",
  "feed.key_created": "created a Feed Key for",
  "feed.key_revoked": "revoked a Feed Key of",
  "feed.template_downloaded": "downloaded an automation template for",
  "feed.template_steps_mailed": "emailed the steps of an automation template for",
  "feed.zapier_blocks_made": "made Zapier copy blocks for",
  "webhook.created": "added the Webhook",
  "webhook.changed": "changed the Webhook",
  "webhook.secret_replaced": "replaced the secret of the Webhook",
  "webhook.switched_on": "switched on the Webhook",
  "webhook.switched_off": "switched off the Webhook",
  "webhook.deleted": "deleted the Webhook",
  "webhook.resent": "sent a message again to the Webhook",
  "webhook.personal_added": "added their own Webhook",
  "webhook.personal_changed": "changed their own Webhook",
  "webhook.personal_secret_replaced": "replaced the secret of their own Webhook",
  "webhook.personal_switched_on": "switched on their own Webhook",
  "webhook.personal_switched_off": "switched off their own Webhook",
  "webhook.personal_switched_off_failing": "switched off, because it kept failing, the Personal Webhook",
  "webhook.personal_deleted": "deleted their own Webhook",
  "webhook.personal_removed": "removed the Personal Webhook",
  "webhook.personal_ended": "ended, with its person's place in the Workspace, the Personal Webhook",
  "webhook.marked_done": "marked a Task done, through the Webhook",
  "webhook.replied": "replied to a Thread, through the Webhook",
  "webhook.answered": "answered a Question, through the Webhook",
  "webhook.reopened": "reopened a Task, through the Webhook",
  "view_design.added": "added the View Design",
  "view_design.changed": "changed the View Design",
  "view_design.removed": "removed the View Design",
  "template.added": "added the Template",
  "template.changed": "changed the Template",
  "template.design_added": "brought a new View Design in with the Template",
  "theme.added": "added the standard Theme",
  "theme.imported": "imported the Theme",
  "theme.changed": "changed the Theme",
  "workspace.imported": "finished importing a Workspace Export into",
  "workspace.moved_in_by_ziffr": "moved in from a Workspace Export, at the Owner's request, the Workspace",
  "kit_offer.sent_by_key": "offered with an Access Key the Starter Kit",
  "kit_offer.accepted": "accepted the offered Starter Kit",
  "kit_offer.unlocked": "entered an unlock code for the kit",
  "pack.solution_installed": "installed a Starter Kit that made Workspaces",
  "pack.solution_removed": "removed a Starter Kit and the Workspaces it made",
  "kit_offer.declined": "declined the offered Starter Kit",
  "kit_offer.flows_reported": "installed by release job the flows of the Starter Kit",
  "pack.installed": "installed the Starter Kit",
  "pack.updated": "updated the Starter Kit",
  "pack.uninstalled": "uninstalled the Starter Kit",
  "pack.set_up": "set up Metrics, a dashboard or a Workflow from the Starter Kit",
  "pack.handed_over": "handed over to the Marketplace the Starter Kit",
  "dashboard.created": "created the dashboard",
  "dashboard.deleted": "deleted the dashboard",
  "dashboard.auto_snapshots_set": "changed the automatic Snapshots of the dashboard",
  "content.handed_over": "handed over a dashboard or deck",
  "content.view_links_created": "made View Links from Content",
  "content.deleted": "deleted a deck or deck template from Content",
  "metric.created": "created the Metric",
  "metrics.created_from_file": "made Metrics from a Metric File",
  "hierarchy.created": "made a Hierarchy from a file",
  "promotion.applied": "promoted changes between Workspaces",
  "promotion.undone": "undid a Promotion",
  "hierarchy.item_added": "added a Hierarchy Item",
  "hierarchy.item_moved": "moved a Hierarchy Item",
  "hierarchy.item_ended": "ended a Hierarchy Item",
  "hierarchy.number_added": "added a number to a Hierarchy",
  "hierarchy.number_changed": "changed a number of a Hierarchy",
  "hierarchy.number_removed": "removed a number from a Hierarchy",
  "hierarchy.number_restored": "brought back a number of a Hierarchy",
  "hierarchy.rollup_changed": "changed which figure of a Hierarchy rolls up",
  "hierarchy.access_given": "gave access to a Hierarchy Item",
  "hierarchy.access_removed": "removed access to a Hierarchy Item",
  "metric.deleted": "deleted the Metric",
  "metric.handed_over": "handed over the Metric",
  "metric.allowed_range_changed": "changed the allowed range of",
  "metric.archived": "archived the Metric",
  "metric.readings_consolidated": "consolidated the readings of a period of",
  "metric.restored": "brought back the Metric",
  "metric.hidden": "hid the Metric from lists",
  "metric.unhidden": "showed the Metric in lists again",
  "metric.cell_marked": "made a Hierarchy cell of",
  "metric.cell_unmarked": "made an ordinary Metric again of",
  "metric.retention_set": "set the Retention of",
  "metric.retention_cancelled": "cancelled the Retention of",
  "retention.run": "ran the Retention of",
  "retention.mismatch": "left a span alone, as its check did not match, in the Retention of",
  "retention.needs_confirmation": "held back the Retention of, as it would take more than was confirmed,",
  "retention.stopped": "stopped the Retention of, after three failed runs,",
  "metric.submitter_added": "added a Submitter to",
  "metric.submitter_removed": "removed a Submitter from",
  "metric.workflow_set": "chose the Workflow of",
  "metric.details_changed": "changed the description of",
  "metric.total_changed": "changed what is added up by",
  "metric.total_opened": "opened to people who do not see every Metric it adds up",
  "metric.total_closed": "closed to people who do not see every Metric it adds up",
  "period.locked": "locked a period of",
  "period.unlocked": "unlocked a period of",
  "period.closed": "closed a period of the Workflow",
  "workflow.run_now": "ran today's Workflow steps now",
  "workflow.webhooks_set": "changed the Webhooks the Tell steps tell, of the Workflow",
  "workflow.checklist_set": "changed the checklist of the Workflow",
  "workflow.send_snapshot_set": "changed who gets the Snapshot of the Workflow",
  "workflow.snapshot_sent": "sent the Snapshot of a period of the Workflow",
  "away.set": "set the Away dates of",
  "away.cleared": "cleared the Away dates of",
  "person.organisation_blocked": "paused, for the whole Organisation, the access of",
  "member.removed_now": "removed at once, for the Organisation, and handed to an Owner the things of",
  "person.organisation_unblocked": "brought back, for the whole Organisation, the access of",
  "value.filled_in": "filled in a value for someone, of",
  "approval.given": "approved a value of",
  "value.approved_outside_range": "approved a value outside the allowed range of",
  "approval.sent_back": "sent back a value of",
  "approval.moved": "moved an Approval to someone else, for a value of",
  "approval.skipped": "counted without Approval, as nobody else could approve it, a value of",
  "self_check.confirmed": "confirmed, as its submitter, a value of",
  "self_check.corrected": "corrected, as its submitter, a value of",
  "correction.accepted": "accepted a Correction to",
  "correction.declined": "declined a Correction to",
  "value_note.removed": "removed a note on",
  "value_note.deleted": "deleted for good the words of a note on",
  "workspace.quiet_hours_changed": "changed the Workspace's default quiet hours",
  "setup.step_skipped": "skipped a step of the Setup Guide",
  "setup.finished": "finished the Setup Guide",
  "person.business_function_changed": "changed their Business Function",
  "workspace.clock_changed": "changed the workspace's time zone, run hour or first day of the week",
  "workspace.renamed": "renamed the workspace",
  "workspace.app_look_added": "added a saved App Look",
  "workspace.app_look_changed": "changed the Workspace's App Look",
  "workspace.app_look_renamed": "renamed a saved App Look",
  "workspace.app_look_deleted": "deleted a saved App Look",
  // The Organisation has no log of its own: the entry is in each of its Workspaces, by "An Organisation Admin" and no person.
  "organisation.renamed": "renamed the Organisation",
  "own_powerpoint.uploaded": "uploaded an Own PowerPoint",
  "own_powerpoint.replaced": "replaced an Own PowerPoint",
  "own_powerpoint.deleted": "deleted an Own PowerPoint",
  "own_powerpoint.downloaded": "downloaded a Filled Copy",
  "workspace.personal_webhooks_allowed": "allowed people to add their own Webhooks",
  "workspace.personal_webhooks_refused": "stopped people from having their own Webhooks, pausing the existing ones",
  "workspace.limit_changed": "changed the Workspace Limit",
  "workspace.raw_allowance_changed": "changed the allowance on Raw Records",
  "workspace.closed_cancelled": "closed the Workspace because its plan was cancelled",
  "workspace.reopened": "opened the Workspace again after its plan was cancelled",
  "workspace.trial_extended": "gave the trial more days in",
  "workspace.trial_ended": "ended the trial of",
  "workspace.key_changed": "changed the Workspace Key",
  "workspace.practice_filled": "filled Metrics of their Nordwind Workspace with made-up numbers in",
  "workspace.practice_way_on": "switched on, in their Nordwind Workspace, sending to themself by",
  "workspace.practice_way_off": "switched off, in their Nordwind Workspace, sending to themself by",
  "workspace.profile_changed": "changed the Workspace Profile",
  "workspace.year_start_changed": "changed the month the workspace's year starts in",
  "workspace.number_style_changed": "changed how the workspace writes numbers",
  "workspace.answer_languages_changed": "changed the languages answers are read in",
  "workspace.retention_default_set": "set the Workspace's default Retention",
  "workspace.attainment_method_changed": "changed how the workspace computes Attainment",
  "workspace.quick_add_changed": "switched Quick add on or off",
  "workspace.stage_changed": "changed the Stage of the workspace",
  "workspace.hold_on": "turned on Hold what goes out",
  "workspace.hold_off": "turned off Hold what goes out",
  "workspace.testers_changed": "changed the testers",
  "workspace.made_up_filled": "filled in made-up values",
  "workspace.made_up_removed": "removed made-up values",
  "workspace.assistants_act_after_yes_changed": "switched “Assistants act after a yes” on or off",
  // Offers (spec 0088): the source's log names the Metric and the target; the target's log names the Metric and the source,
  // which an Offered Metric shows its members anyway, and never the person who made it (another Workspace's member).
  "offer.made": "offered the Metric to another Workspace of the Organisation",
  "offer.withdrawn": "withdrew an Offer of the Metric",
  "offer.ended": "saw an Offer of the Metric end, because the person who made it no longer may offer it,",
  "offer.received": "offered a Metric to",
  "offer.received_ended": "ended an Offer of a Metric to",
  "offer.beyond_changed": "switched, for an Offer of the Metric, whether people outside the other Workspace's members may see it, to",
  "offer.calculations_changed": "switched, for an Offer of the Metric, whether the other Workspace may keep a copy of its numbers inside a calculation, to",
  // Calculations over offered numbers (spec 0104 decision 8): counts and ids only, never a value or the name of a calculated Metric in the source's log.
  "offer.calculations_stopped": "had calculated Metrics stop, because an Offer of the Metric ended or its calculation switch went off, for",
  "offer.calculation_made": "calculated a Metric from numbers offered by another Workspace:",
  "offer.calculation_recalculated": "had the values of a calculated Metric worked out again after an offered number changed:",
  "offer.calculation_stopped": "had a calculated Metric stop taking values:",
  "offer.calculation_share_refused": "was refused sharing a calculated Metric outside the Workspace:",
  "offer.anonymous_changed": "switched, for an Offer of the Metric, whether the other Workspace may count it in its anonymous standing view, to",
  "offer.received_anonymous_changed": "changed whether an offered Metric may count in this Workspace's anonymous standing view, for",
  "peer_standing.published": "published an anonymous standing view to the Workspace",
  "peer_standing.withdrawn": "withdrew the anonymous standing view of the Workspace",
  "peer_standing.received_published": "received an anonymous standing view of how it stands among its peers, from",
  "peer_standing.received_withdrawn": "lost an anonymous standing view, withdrawn by",
  "offer.received_beyond_changed": "changed whether people outside the Workspace's members may see an offered Metric, for",
  "workspace.accepts_offers_changed": "switched Accepts Offers on or off for the Workspace",
  "workspace.settable_limit_changed": "changed a limit of the workspace",
  "person.settable_limit_changed": "changed a limit of their own",
  "connector.test_sent": "sent themselves a Test Message by",
  "connector.channel_test_sent": "sent themselves a Channel Test by",
  "connector.channel_test_confirmed": "confirmed with a reply that a channel works:",
  "connector.sample_sent": "sent themselves a sample message by",
  "practice.shown": "had a made-up person show them something in their Nordwind Workspace",
  "practice.inbox_reply": "answered a message in the Inbox of their Nordwind Workspace",
  "connector.screen_link_sent": "asked for a Screen Link by email to",
  "whatsapp.connected": "connected the Workspace's WhatsApp",
  "whatsapp.account_disconnected": "disconnected, from the email's link, the WhatsApp account of",
  "whatsapp.disconnected": "disconnected WhatsApp",
  "whatsapp.enabled": "switched WhatsApp on for this Workspace",
  "whatsapp.disabled": "switched WhatsApp off for this Workspace",
  "whatsapp.cap_changed": "changed the monthly cap of WhatsApp messages",
  "whatsapp.templates_submitted": "submitted the WhatsApp message templates again",
  "whatsapp.marketing_templates_changed": "changed whether WhatsApp templates Meta classes as marketing may be used",
  "ask_ziffr.key_set": "added the Model Key of Ask Ziffr, after accepting that questions and the numbers needed to answer them go to the provider, for",
  "ask_ziffr.key_replaced": "replaced the Model Key of Ask Ziffr, after accepting that questions and the numbers needed to answer them go to the provider, for",
  "ask_ziffr.key_removed": "removed the Model Key of Ask Ziffr for",
  "ask_ziffr.enabled": "switched Ask Ziffr on for this Workspace",
  "ask_ziffr.disabled": "switched Ask Ziffr off for this Workspace",
  "ask_ziffr.chat_writes_on": "switched Chat writes on for this Workspace",
  "ask_ziffr.chat_writes_off": "switched Chat writes off for this Workspace",
  "ask_ziffr.memory_set": "set how long Ask Ziffr remembers a conversation",
  "ask_ziffr.quality_set": "set the model quality of Ask Ziffr",
  "ask_ziffr.memory_forgotten": "erased their own Ask Ziffr conversation memory",
  "ask_ziffr.proposal_made": "prepared a change in chat for confirmation, for",
  "ask_ziffr.proposal_confirmed": "confirmed a change prepared in chat, as",
  "ask_ziffr.proposal_declined": "declined a change prepared in chat, as",
  "ask_ziffr.proposal_expired": "let a change prepared in chat run out, for",
  "ask_ziffr.proposal_replaced": "replaced a change prepared in chat with a newer one, for",
  "ask_ziffr.proposal_refused": "was refused a change prepared in chat, as",
  "assistant_proposal.proposed": "had an assistant prepare a change",
  "assistant_proposal.confirmed": "confirmed a change an assistant prepared, after a spoken yes, as the assistant reported",
  "assistant_proposal.stopped": "stopped a change an assistant had prepared, before it left",
  "assistant_proposal.undone": "undid a change an assistant prepared",
  "assistant_proposal.failed": "confirmed a change an assistant prepared that was refused or did not clearly finish",
  "ask_ziffr.caps_changed": "changed the daily question limits of Ask Ziffr",
  "slack.connected": "connected a Slack workspace",
  "slack.disconnected": "disconnected Slack",
  "slack.enabled": "switched on Slack for this Workspace",
  "slack.disabled": "switched off Slack for this Workspace",
  "slack.account_left": "disconnected their own Slack account",
  "slack.account_disconnected": "disconnected, from the email's link, the Slack account of",
  "teams.account_disconnected": "disconnected, from the email's link, the Teams account of",
  "teams.connected": "connected a Microsoft Teams organisation",
  "teams.disconnected": "disconnected Microsoft Teams",
  "telegram.turned_on": "turned Telegram on",
  "telegram.turned_off": "turned Telegram off",
  "telegram.account_disconnected": "disconnected, from the email's link, the Telegram account of",
  "tag.renamed": "renamed the Tag",
  "tag.merged": "merged the Tag",
  "tag.deleted": "deleted the Tag",
  "snapshot.taken": "took a Snapshot of",
  "snapshot.shown": "showed a Snapshot of",
  "snapshot.deleted": "deleted a Snapshot of",
  "export.audit_log": "exported the Audit Log",
  "export.workspace": "started downloading a Workspace Export of",
  "export.workspace_finished": "finished or stopped downloading a Workspace Export of",
  "export.deck": "exported the deck",
  "deck_mail.prepared": "received a Deck Mail to send, from an assistant or program, with",
  "deck_mail.sent": "mailed the deck",
  "deck_mail.failed": "could not mail the deck",
  "deck_mail.figures_sent": "mailed figures to an address outside the Workspace, as",
  "deck_mail.declined": "declined a Deck Mail with",
  "deck_mail.address_approved": "approved an address for Deck Mails by spoken yes",
  "deck_mail.address_removed": "removed an approved address for Deck Mails",
  "export.metric_values": "downloaded the values of chosen Metrics",
  "export.content_record": "downloaded the record of Content, as is asked before deleting it",
  "export.metric_record": "downloaded the record of Metrics, as is asked before deleting them",
  "export.retention_values": "exported the values a Retention would remove from",
  "email_reply.held": "held an email reply that no provider vouched for, until the person it went to confirms it, of",
  "email_reply.confirmed": "confirmed a held email reply",
  "quick_add_address.made": "made their own address for sending values by email",
  "quick_add_address.removed": "removed their own address for sending values by email",
  "person.signed_in": "signed in",
  "showcase.link_made": "made a one-time sign-in link to a Showcase for",
  "showcase.signed_in": "signed in to a Showcase with a one-time link, as",
  "showcase.word_made": "made an Access Word for a Showcase, opening as",
  "showcase.word_revoked": "revoked an Access Word for a Showcase, opening as",
  "showcase.skill_read": "fetched the Showcase skill text with a Showcase Key, as",
  "showcase.kpis_read": "asked for KPI suggestions with a Showcase Key, as",
  "showcase.word_opened": "opened a Showcase with an Access Word, as",
  "announcement.created": "made the Announcement",
  "announcement.changed": "changed the Announcement",
  "announcement.switched_on": "switched on the Announcement",
  "announcement.switched_off": "switched off the Announcement",
  "announcement.deleted": "deleted the Announcement",
  "scheduled_export.created": "made the Scheduled Export",
  "scheduled_export.changed": "changed the Scheduled Export",
  "scheduled_export.deleted": "deleted the Scheduled Export",
  "scheduled_export.destination_set": "set where a Scheduled Export sends its files",
  "scheduled_export.destination_removed": "removed the destination of the Scheduled Export",
  "scheduled_export.destination_tested": "tested the destination of the Scheduled Export",
  "scheduled_export.host_key_confirmed": "confirmed the host key of the SFTP server of the Scheduled Export",
  "scheduled_export.run_now": "ran the Scheduled Export",
  "scheduled_export.file_read": "read a file of the Scheduled Export",
} as const;

/** A kind of Audit Log event, such as "share.granted". */
export type AuditKind = keyof typeof AUDIT_KINDS;

/** The groups of kinds the page filters by, each with its label. */
export const AUDIT_CATEGORIES = {
  member: "Members", invitation: "Invitations", join_request: "Join requests", domain_joining: "Domain Joining", org_add: "Organisation adding", contact: "Contacts",
  share: "Shares", group: "Groups", view_link: "View Links", share_proposal: "Share Proposals", feed_proposal: "Feed Proposals", deck_mail: "Deck Mails", access_key: "Access Keys", calendar_link: "Calendar Links", spreadsheet_link: "Spreadsheet Links", release_import_link: "Import Links", action_link: "Action links", schedule: "Schedules", assistant: "Assistants", feed: "Feeds", webhook: "Webhooks", view_design: "View Designs", theme: "Themes", template: "Templates", pack: "Starter Kits", kit_offer: "Kit Offers", own_powerpoint: "Own PowerPoints", dashboard: "Dashboards", content: "Content", metric: "Metrics", metrics: "Metrics from a file", hierarchy: "Hierarchies", organisation: "Organisation", offer: "Offers", tag: "Tags", promotion: "Promotions", period: "Locks", value: "Filled-in Values", away: "Away",
  assistant_proposal: "Assistant Proposals", ask_ziffr: "Ask Ziffr", peer_standing: "Peer standing", showcase: "Showcase visits", workflow: "Workflow runs", retention: "Retention runs", approval: "Approvals", self_check: "Self-checks", correction: "Corrections", value_note: "Value Notes", workspace: "Settings", setup: "Setup Guide", connector: "Connections", slack: "Slack", telegram: "Telegram", teams: "Microsoft Teams", whatsapp: "WhatsApp", snapshot: "Snapshots", export: "Exports", scheduled_export: "Scheduled Exports", email_reply: "Email replies", quick_add_address: "Quick add", person: "Sign-ins", announcement: "Announcements", billing: "Billing", practice: "Nordwind Workspace",
} as const;

/** What an Audit Log event can be about. */
export type AuditObjectType = "workspace" | "person" | "invitation" | "group" | "metric" | "dashboard" | "deck" | "access_key" | "feed" | "webhook" | "view_design" | "theme" | "template" | "workflow" | "pack" | "tag" | "scheduled_export" | "audit_log" | "feed_proposal";

/** Every object type, for checking a filter. */
export const AUDIT_OBJECT_TYPES: AuditObjectType[] = ["workspace", "person", "invitation", "group", "metric", "dashboard", "deck", "access_key", "feed", "webhook", "view_design", "theme", "template", "workflow", "pack", "tag", "scheduled_export", "audit_log", "feed_proposal"];

/** Objects whose names only people who see them may read: Owners and Admins do not see every Metric, dashboard or deck, nor every Tag (a Tag is seen through the Metrics carrying it). */
export const NAMED_IF_SEEN: AuditObjectType[] = ["metric", "dashboard", "deck", "tag"];

/** Small structured facts about an event, such as the old and the new role. Never a value or a message body. */
export type AuditDetails = Record<string, string | number | boolean | null | string[]>;

/** A filter for the Audit Log, cleaned: every part known or left out. */
export type AuditFilter = { person?: string; kind?: AuditKind; category?: keyof typeof AUDIT_CATEGORIES; objectType?: AuditObjectType; objectId?: string; from?: string; to?: string };

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const realDay = (v: unknown) => typeof v === "string" && DAY.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);

/** A filter from untrusted input (a page's or a link's query): parts that are not known kinds, ids or days are
 * dropped, so nothing a browser sends reaches a query as text. */
export function cleanAuditFilter(raw: Record<string, unknown> | null | undefined): AuditFilter {
  const r = raw ?? {};
  const f: AuditFilter = {};
  const one = (v: unknown) => (Array.isArray(v) ? v[0] : v);
  const person = one(r.person), kind = one(r.kind), type = one(r.type), id = one(r.id), from = one(r.from), to = one(r.to);
  if (typeof person === "string" && ID.test(person)) f.person = person;
  if (typeof kind === "string" && kind in AUDIT_KINDS) f.kind = kind as AuditKind;
  else if (typeof kind === "string" && kind in AUDIT_CATEGORIES) f.category = kind as keyof typeof AUDIT_CATEGORIES;
  if (typeof type === "string" && (AUDIT_OBJECT_TYPES as string[]).includes(type)) {
    f.objectType = type as AuditObjectType;
    if (typeof id === "string" && ID.test(id)) f.objectId = id;
  }
  if (realDay(from)) f.from = from as string;
  if (realDay(to)) f.to = to as string;
  if (f.from && f.to && f.to < f.from) [f.from, f.to] = [f.to, f.from];
  return f;
}

/** The kinds a filter's category stands for. */
export function kindsOf(category: keyof typeof AUDIT_CATEGORIES): AuditKind[] {
  return (Object.keys(AUDIT_KINDS) as AuditKind[]).filter((k) => k.startsWith(`${category}.`));
}

/** Details as they may be stored: at most 12 keys of letters, short strings, finite numbers, booleans and short lists. */
export function cleanDetails(details: AuditDetails | undefined): AuditDetails {
  const out: AuditDetails = {};
  for (const [k, v] of Object.entries(details ?? {}).slice(0, 12)) {
    // "sealed" holds the sealed details themselves (spec 0028): never a detail of its own.
    if (!/^[a-z_]{1,30}$/.test(k) || k === "sealed") continue;
    if (v === null || typeof v === "boolean") out[k] = v;
    else if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    else if (typeof v === "string") out[k] = v.slice(0, 120);
    else if (Array.isArray(v)) out[k] = v.slice(0, 10).map((x) => String(x).slice(0, 40));
  }
  return out;
}

/** One CSV cell, quoted. A cell that starts with = + - @, a tab or a carriage return gets an apostrophe first, so a
 * spreadsheet shows it as text instead of running it as a formula (CSV injection): names are chosen by people. */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** One CSV line of cells, ended with CRLF as RFC 4180 says. */
export function csvLine(cells: unknown[]): string {
  return `${cells.map(csvCell).join(",")}\r\n`;
}
