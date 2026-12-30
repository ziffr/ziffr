// The write tools an assistant is given: ONE definition each (name, description, input schema, annotations), used by the MCP
// server (packages/mcp) and, from ticket 7 of spec 0123, by Ask Ziffr in chat as `propose_` tools (ee/ask-ziffr). Like
// read-tools.ts this is data only: each side keeps its own transport and handler, and it imports nothing from the core or
// from `ee/`. Every write tool the MCP server has also gets a risk class and a chat disposition, so that a tool added to
// MCP without a decision about the chat fails the drift test instead of drifting (spec 0123, section 4). The first release
// of chat writes was recording values and undoing them; spec 0138 added changing many Metrics. Everything else is listed under MCP_WRITE_TOOLS_NOT_IN_CHAT.
// GLOSSARY terms: Metric, Undo, Task, Question, Access Key.

import type { ToolSchema } from "./read-tools.js";

/** How much harm a write tool can do, the classes of spec 0123 section 2: what decides whether the chat may ever offer it. */
export type WriteRisk = "undoable" | "reaches_people" | "destructive" | "access_or_settings" | "builds";

/** What the chat does with an MCP write tool: `propose` (a `propose_` variant), `later` (planned, with safeguards) or `never`. */
export type ChatDisposition = "propose" | "later" | "never";

/** One write tool both sides tell to a model (recording values, undoing them, changing many Metrics). */
export type WriteToolDef = {
  name: string;
  /** The MCP server's title for the tool. */
  title: string;
  /** What the tool does, as the MCP server tells it. */
  description: string;
  /** The inputs; `required` names the ones that must be given. */
  properties: Record<string, ToolSchema>;
  required: readonly string[];
  annotations: { readOnlyHint: false; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean };
  risk: WriteRisk;
  /** What the MCP tool offers instead, where it offers less than the chat: its description and its inputs. */
  mcp?: { description: string; properties: Record<string, ToolSchema> };
  chat: {
    disposition: "propose";
    /** The chat tool that prepares this change; the model proposes, the person confirms, nothing runs on the model's say-so. */
    proposeName: string;
    /** Set when another definition's chat tool already covers this one (one value is a list of one). */
    coveredBy?: string;
  };
};

/** The periods a person may name in words; the same list as the SDK's PERIOD_WORDS (a test pins it, an import would be circular). */
export const WRITE_PERIOD_WORDS = ["current", "last", "today", "yesterday", "this_week", "last_week", "this_month", "last_month", "this_quarter", "last_quarter", "this_year", "last_year"] as const;

const PERIOD_AS_SAID = "The period as the user said it, which Ziffr works out: today, yesterday, this_week, last_week (the same for month, quarter and year), last (the Metric's period that ended last) or current. Never work out a date yourself. Only for a date, month, quarter or year the user named: that period's first day, YYYY-MM-DD.";
const DAY = "^\\d{4}-\\d{2}-\\d{2}$";
const SLUG = "^[a-z0-9][a-z0-9-]{0,99}$";
// A date or a period word. A date has no message here: the server words it.
const periodAnyOf = [{ type: "string", pattern: DAY }, { type: "string", enum: [...WRITE_PERIOD_WORDS] }];
const valuePeriod = (description: string): ToolSchema => ({ anyOf: periodAnyOf, description });
const slug: ToolSchema = { type: "string", pattern: SLUG, description: "The Metric's slug, from list_metrics." };
// The words are trimmed, then must not be empty (the MCP server does that, as it always has).
const slugOrWords: Record<string, ToolSchema> = {
  slug: { ...slug, description: "The Metric's slug, from list_metrics. Give slug or metric_words, never both." },
  metric_words: { type: "string", minLength: 1, maxLength: 200, description: "Instead of slug: only the user's words for the Metric, its name or Other Name (such as \"kcal\"), without the number, the period or a word like \"my\". Ziffr records only when exactly one Metric they send values to fits." },
};
const value: ToolSchema = { type: "number", description: "The value." };
const breakdown: ToolSchema = {
  type: "array",
  maxItems: 500,
  items: {
    type: "object",
    properties: {
      label: { type: "string", minLength: 1, maxLength: 200 },
      value: { type: "number" },
      parent: { anyOf: [{ type: "string", maxLength: 200 }, { type: "null" }], description: "The label of the row this one is a part of (same list, at most 4 levels, 200 rows); left out at the top." },
    },
    required: ["label", "value"],
  },
  description: "The value's parts, such as per shop.",
};
const idempotencyKey = (description: string): ToolSchema => ({ type: "string", minLength: 1, maxLength: 200, description });
const OPEN_WORLD_OFF = { readOnlyHint: false, openWorldHint: false } as const;

/** The most values one `submit_values` call takes (the SDK's VALUES_PER_CALL_MAX, pinned by a test). */
export const WRITE_VALUES_PER_CALL_MAX = 50;

const METRIC_CHANGES = {
  name: "change_metrics",
  title: "Change several Metrics",
  description: "Makes one kind of change to many Metrics at once (at most 200), as the key's creator: add or remove Tags, Submitters or access, assign or remove a Workflow, set the period, unit, format, direction, Target Range, Allowed range or how values are collected, archive or restore. Call preview_metric_changes with the same inputs first, tell the user what will change, what already has it and what cannot with each reason, and call this only after their clear yes. Each Metric follows the rules of changing it alone; one that cannot change never stops the others. There is no undo: to take it back, send the opposite change. Handing a Metric over to another owner, hiding it in lists and Retention are set by a person in Ziffr, never here.",
  properties: {
    change: { type: "string", enum: ["tags", "archive", "restore", "submitters", "access", "workflow", "period", "numbers", "targets", "allowed", "collecting"], description: "The kind of change. Give only the inputs of that kind." },
    metrics: { type: "array", minItems: 1, maxItems: 200, items: { type: "string", pattern: SLUG }, description: "The Metrics' slugs, from list_metrics." },
    mode: { type: "string", enum: ["add", "remove"], description: "For tags, submitters and access." },
    names: { type: "array", minItems: 1, maxItems: 10, items: { type: "string", minLength: 1, maxLength: 100 }, description: "For tags: the Tags to add or remove." },
    person: { type: "string", minLength: 1, maxLength: 64, description: "For submitters and access: a person's id, from list_people." },
    group: { type: "integer", minimum: 1, description: "For access: a Group's id, instead of person." },
    role: { type: "string", enum: ["viewer", "editor"], description: "For access: viewer (default) looks, editor may also change." },
    ask_now: { type: "boolean", description: "For adding a Submitter: send them one message now that lists these Metrics. Only when the user asked for it." },
    workflow: { anyOf: [{ type: "integer", minimum: 1 }, { type: "null" }], description: "For workflow: the id of one of the user's own Workflows (list_workflows), or null to take it off." },
    period: { type: "string", enum: ["day", "week", "month", "quarter", "year"], description: "For period: how often the number is kept." },
    unit: { type: "string", maxLength: 20, description: "For numbers." },
    format: { type: "string", enum: ["number", "currency", "percent"], description: "For numbers." },
    polarity: { type: "string", enum: ["higher", "lower", "target"], description: "For numbers: whether higher or lower is better, or a range (target)." },
    target_min: { anyOf: [{ type: "number" }, { type: "null" }], description: "For targets: the low end of the Target Range; null for none." },
    target_max: { anyOf: [{ type: "number" }, { type: "null" }], description: "For targets: the high end of the Target Range; null for none." },
    allowed_min: { anyOf: [{ type: "number" }, { type: "null" }], description: "For allowed: the lowest value the Metrics can hold; null for none." },
    allowed_max: { anyOf: [{ type: "number" }, { type: "null" }], description: "For allowed: the highest value the Metrics can hold; null for none." },
    submission_rule: { type: "string", enum: ["reject", "overwrite", "add", "keep_both", "average", "min", "max"], description: "For collecting: how a period's value is made from several values." },
    ask_for_note: { type: "string", enum: ["always", "off_target_or_unusual", "never"], description: "For collecting: when whoever sends only a number is asked what is behind it." },
    accepts_future_periods: { type: "boolean", description: "For collecting: whether a value may be given for a period not yet begun." },
    confirmed: { type: "array", maxItems: 200, items: { type: "string", pattern: SLUG }, description: "Slugs the preview marked needs_confirmation (they hold values) whose unit, format, direction or range may change, only after the user was told which and said yes." },
  },
  required: ["change", "metrics"],
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  risk: "access_or_settings",
} as const satisfies Omit<WriteToolDef, "chat">;

// Access is never changed through an assistant over MCP (the API refuses it too): only the chat, where the person confirms, offers it.
const mcpChangeProperties: Record<string, ToolSchema> = { ...METRIC_CHANGES.properties };
delete mcpChangeProperties.group;
delete mcpChangeProperties.role;

/** The MCP tool that changes several Metrics at once (spec 0138), shared with the chat as `propose_change_metrics` (SHARED_WRITE_TOOLS). */
export const METRIC_CHANGES_TOOL = {
  ...METRIC_CHANGES,
  mcp: {
    description: METRIC_CHANGES.description.replace("Tags, Submitters or access,", "Tags or Submitters,").replace("are set by a person in Ziffr, never here.", "are set by a person in Ziffr, never here. Who has access is never changed here."),
    properties: {
      ...mcpChangeProperties,
      change: { ...METRIC_CHANGES.properties.change, enum: METRIC_CHANGES.properties.change.enum.filter((c) => c !== "access") },
      mode: { ...METRIC_CHANGES.properties.mode, description: "For tags and submitters." },
      person: { ...METRIC_CHANGES.properties.person, description: "For submitters: a person's id, from list_people." },
    },
  },
} satisfies Omit<WriteToolDef, "chat">;

/** The write tools the chat has as `propose_` variants, in the order the chat lists them. */
export const SHARED_WRITE_TOOLS: readonly WriteToolDef[] = [
  {
    name: "submit_value",
    title: "Submit a value",
    description: "Records a value for a Metric as the key's creator. Only when the user asks to record it. A clear value needs no second yes, since it can be undone: ask first only when the number, the Metric or the period is unclear, it has a breakdown (that cannot be undone) or it looks absurd (\"13,573 km in a day?\"). Name the Metric with slug or metric_words; words that fit several Metrics or none record nothing and the answer says which_metric or no_metric. Name a period only when the user said which, and pass it on as they said it (\"last week\" is last_week): Ziffr works out the date, you never do. A word of another unit than the Metric's period is refused: ask which period they mean. With none, the current period takes it, unless the period that ended last still has no value although it is asked for: then nothing is recorded and you ask which of the two they mean. The Metric's rules apply: it may wait for Approval, or be refused when the period is locked or the Metric does not take values from the API (the refusal names the Sources it accepts: update_metric can turn the API Source on, once the user agreed). A refusal that names a way out (a Source, being a Submitter) is yours to fix with the user's agreement. A value that is only unusual is recorded and the answer says so (`unusual`: why, and what was expected, with a note): pass that on plainly, never as a refusal. Afterwards read back the recorded number, Metric and period, as the answer gives them. undo_value takes it back within 24 hours, when the user asks. The answer carries the Metric's url and when it is asked next.",
    properties: {
      ...slugOrWords,
      value,
      period: valuePeriod(`${PERIOD_AS_SAID} Leave it out when they named none.`),
      breakdown,
      value_note: { type: "string", minLength: 1, maxLength: 1000, description: "The user's own words about this value, kept with it as a Value Note. Only words they said; never write a note yourself." },
      idempotency_key: idempotencyKey("Send the same key again to retry without recording twice."),
    },
    required: ["value"],
    annotations: { ...OPEN_WORLD_OFF, destructiveHint: false, idempotentHint: false },
    risk: "undoable",
    chat: { disposition: "propose", proposeName: "propose_record_values", coveredBy: "submit_values" },
  },
  {
    name: "submit_values",
    title: "Submit several values",
    description: "Records several values at once, of one or several Metrics, as the key's creator: use it when the user gave more than one number, and submit_value for a single one. Only when the user asks to record them. Clear values need no second yes, since they can be undone: send those, and ask first about any whose number, Metric or period is unclear, that has a breakdown or looks absurd. Name each Metric with slug or metric_words; one whose words fit several Metrics or none comes back as which_metric or no_metric, nothing recorded for it. Each follows submit_value's rules and is answered on its own in `results`, in the order sent: one that is refused does not stop the others, so report each one, reading back the recorded number, Metric and period. Pass each period on as the user said it and never work out a date; leave it out when they named none. With no period, while the period that ended last is still missing, that value comes back as which_period with nothing recorded: ask the user, then send only those again, with the period and a new idempotency_key. Never send a recorded value again. Put a note on a value only with words the user gave about it. A recorded value can be taken back with undo_value.",
    properties: {
      values: {
        type: "array",
        minItems: 1,
        maxItems: WRITE_VALUES_PER_CALL_MAX,
        items: {
          type: "object",
          properties: {
            ...slugOrWords,
            value,
            period: valuePeriod(`${PERIOD_AS_SAID} Leave it out when they named none.`),
            note: { type: "string", minLength: 1, maxLength: 1000, description: "The user's own words about this value, kept with it as a note. Never words of your own." },
            breakdown,
          },
          required: ["value"],
          additionalProperties: false,
        },
        description: "The values, in the order to record them.",
      },
      idempotency_key: idempotencyKey("Send the same key again, with the same list, to retry without recording twice."),
    },
    required: ["values"],
    annotations: { ...OPEN_WORLD_OFF, destructiveHint: false, idempotentHint: false },
    risk: "undoable",
    chat: { disposition: "propose", proposeName: "propose_record_values" },
  },
  {
    name: "undo_value",
    title: "Undo a value",
    description: "Takes back the latest value this connection sent for a Metric's period, within 24 hours: what was there before is restored, and the undone value stays in the Metric's history. Only when the user asks to undo or take back that value, never to tidy up or retry on your own. Not a value the user or anyone else entered another way, not one with a breakdown, and not once someone else has approved it, the period is locked or it was corrected: the refusal says what Ziffr will tell, and the user changes it in Ziffr. Afterwards tell the user in plain words what happened.",
    properties: {
      slug,
      period: valuePeriod("The period's first day, YYYY-MM-DD, as submit_value answered it. Without that answer, the user's own word for it, such as last_week or yesterday, which Ziffr works out: never a date you worked out yourself."),
      idempotency_key: idempotencyKey("Send the same key again to retry the same undo."),
    },
    required: ["slug", "period"],
    annotations: { ...OPEN_WORLD_OFF, destructiveHint: true, idempotentHint: false },
    risk: "undoable",
    chat: { disposition: "propose", proposeName: "propose_undo_value" },
  },
  { ...METRIC_CHANGES_TOOL, chat: { disposition: "propose", proposeName: "propose_change_metrics" } },
];

/** The fixed description every `propose_` tool has in chat: the model prepares, the person confirms. */
export const PROPOSE_DESCRIPTION = "Prepares this change for the person to confirm. Nothing happens until they confirm.";

/** The input schema the chat gives the model for a `propose_` tool: the shared inputs only, nothing extra accepted. */
export function proposeInputSchema(def: WriteToolDef): ToolSchema {
  return { type: "object", properties: def.properties, ...(def.required.length ? { required: [...def.required] } : {}), additionalProperties: false };
}

/** The `propose_` tools the chat gets from the shared definitions (one per chat tool name; a tool covered by another is left out). */
export function proposeTools(): { name: string; description: string; input_schema: ToolSchema }[] {
  return SHARED_WRITE_TOOLS.filter((d) => !d.chat.coveredBy).map((d) => ({ name: d.chat.proposeName, description: PROPOSE_DESCRIPTION, input_schema: proposeInputSchema(d) }));
}

/** An MCP write tool the chat does not get in the first release, with its risk class, its disposition and why. */
export type WriteException = { risk: WriteRisk; chat: Exclude<ChatDisposition, "propose">; reason: string };

const never = (risk: WriteRisk, reason: string): WriteException => ({ risk, chat: "never", reason });
const later = (risk: WriteRisk, reason: string): WriteException => ({ risk, chat: "later", reason });
const inApp = "Later, in the app: needs a form's worth of choices that a tap cannot show; the MCP server proposes defaults and asks in the conversation.";
const reachesPeople = "Never in chat: the model could be made to send text to people as the person.";
const deletes = "Never in chat: not undoable, and the record download that deleting needs cannot be met on a phone.";
const settings = "Never in chat: what grants or takes away access or changes settings needs the person's sign-in in the app.";

/** The write tools the MCP server has and the chat does not, each with risk class and why: a new MCP write tool must be added here or shared above. */
export const MCP_WRITE_TOOLS_NOT_IN_CHAT: Readonly<Record<string, WriteException>> = {
  propose_workspace: later("reaches_people", "MCP only: acting after a yes is for an assistant's connection (spec 0134); the chat creates no Workspace."),
  propose_invitation: later("reaches_people", "MCP only: acting after a yes is for an assistant's connection (spec 0134); the chat invites nobody."),
  propose_figures: later("reaches_people", "MCP only: acting after a yes is for an assistant's connection (spec 0134); the chat sends no figures."),
  propose_deck_mail: later("reaches_people", "MCP only: acting after a yes is for an assistant's connection (spec 0134); the chat has its own Deck Mail confirmation."),
  confirm_proposal: later("reaches_people", "MCP only: runs what the assistant proposed, after the person's yes (spec 0134); the chat has its own confirmation."),
  undo_confirmed: later("undoable", "MCP only: takes back what confirm_proposal did (spec 0134)."),
  add_value_note: later("undoable", "Later: a note on a value recorded earlier; in chat a note goes with the value (submit_values)."),
  set_away: later("undoable", "Later: the chat apps read the same words themselves (chat-away.ts), before any model."),
  clear_away: later("undoable", "Later: the chat apps read the same words themselves (chat-away.ts), before any model."),
  mark_task_done: later("undoable", "Later: needs the Task number typed in this turn, a check whether marking it done tells the person who asked, a way back (Reopen) and only the person's own open Task (spec 0123)."),
  reply_to_action: later("reaches_people", "Later: a message another person reads, so it needs the most safeguards (spec 0123); it keeps the class reaches_people and is the one owner-approved exception when it comes."),
  set_action_status: later("undoable", "Later: reopening another person's Action is not \"mine\"; needs its own look (spec 0123)."),
  self_check: later("undoable", "Later: touches an Approval path; the Approval rules are read first (spec 0123)."),
  submit_values_table: later("undoable", "Later: a table pasted in bulk with breakdowns cannot be undone and needs a form's worth of checks; not part of the first set."),
  create_metric: later("builds", inApp),
  update_metric: later("builds", inApp),
  create_total: later("builds", inApp),
  add_to_total: later("builds", inApp),
  set_metric_workflow: later("builds", inApp),
  set_submitters: later("builds", "Later, in the app: names who is asked for values, which reaches people with Prompts."),
  set_target_series: later("builds", inApp),
  set_projections: later("builds", inApp),
  set_unusual_value_check: later("builds", inApp),
  create_workflow: later("builds", inApp),
  update_workflow: later("builds", inApp),
  create_workflow_from_template: later("builds", inApp),
  create_alert: later("builds", inApp),
  update_alert: later("builds", inApp),
  create_feed: later("builds", inApp),
  rename_feed: later("builds", inApp),
  create_dashboard: later("builds", inApp),
  create_dashboard_from_template: later("builds", inApp),
  update_dashboard: later("builds", inApp),
  add_widget: later("builds", inApp),
  update_widget: later("builds", inApp),
  remove_widget: later("builds", inApp),
  add_finding: later("builds", inApp),
  update_finding: later("builds", inApp),
  take_snapshot: later("builds", inApp),
  rename_tag: later("builds", inApp),
  merge_tags: later("builds", inApp),
  archive_metric: later("destructive", "Later, with a stronger proof: it hides a Metric from people, so it needs the person's sign-in in the app."),
  restore_metric: later("destructive", "Later, with a stronger proof: the way back from archiving is itself a visible change."),
  ask_person: never("reaches_people", reachesPeople),
  prepare_deck_mail: never("reaches_people", reachesPeople),
  send_prepared_deck_mail: never("reaches_people", reachesPeople),
  run_workflow: never("reaches_people", "Never in chat: a Workflow run can message people as the person."),
  propose_promotion: never("access_or_settings", "Never in chat: a Promotion changes another Workspace; a person applies it on screen."),
  propose_feed: never("access_or_settings", "Never in chat: a Feed gets a key and writes values; a person confirms it on screen."),
  propose_share: never("access_or_settings", "Never in chat: sharing leaves Ziffr's access rules by design; the Share Proposal confirmed in the app is the one way."),
  revoke_view_link: never("access_or_settings", settings),
  update_workspace_settings: never("access_or_settings", settings),
  save_theme: never("access_or_settings", settings),
  save_view_design: never("access_or_settings", settings),
  create_deck: later("builds", inApp),
  change_deck: later("builds", inApp),
  delete_deck: never("destructive", deletes),
  save_analysis: later("builds", inApp),
  change_saved_analysis: later("builds", inApp),
  delete_saved_analysis: never("destructive", deletes),
  save_analysis_recipe: never("access_or_settings", settings),
  create_hierarchy: never("access_or_settings", settings),
  change_hierarchy: never("access_or_settings", settings),
  save_widget_settings: never("access_or_settings", "Never in chat: it sets a widget's full settings, which is developer work; widgets are set up on screen."),
  save_template_file: never("access_or_settings", "Never in chat: it moves a whole template file between Ziffrs, which is developer work; templates are saved on screen."),
  rename_template: never("access_or_settings", settings),
  delete_template: never("destructive", deletes),
  delete_workflow: never("destructive", deletes),
  delete_alert: never("destructive", deletes),
  delete_feed: never("destructive", deletes),
};
