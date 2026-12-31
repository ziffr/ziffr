// The events a Webhook can choose (GLOSSARY: Webhook; specs 0034, 0132, 0148), in the order a screen lists them, each with
// the subject group it folds under and its plain words. Pure and safe in a browser: names only, nothing of a Workspace.

/** The subject groups, in the order a screen shows them. */
export const WEBHOOK_EVENT_GROUPS = ["Asking", "Values", "Checking", "Closing", "Tasks and Questions", "Alerts", "Exports"] as const;

/** One subject group of events. */
export type WebhookEventGroup = (typeof WEBHOOK_EVENT_GROUPS)[number];

/** Every event, grouped by subject. `personal` is false for the events a Personal Webhook cannot choose. */
export const WEBHOOK_EVENT_LIST = [
  { type: "value.asked", group: "Asking", label: "Someone is asked for a number", personal: true },
  { type: "value.reminded", group: "Asking", label: "Someone is reminded", personal: true },
  { type: "value.update_requested", group: "Asking", label: "A Feed is asked to run now", personal: false },
  { type: "value.missing", group: "Asking", label: "A number is missing after its Due Date", personal: true },
  { type: "value.submitted", group: "Values", label: "A number is sent in", personal: true },
  { type: "value.recorded", group: "Values", label: "A number counts or is replaced", personal: true },
  { type: "value.unusual", group: "Values", label: "A number looks unusual", personal: true },
  { type: "value.corrected", group: "Values", label: "A recorded number is changed", personal: true },
  { type: "correction.proposed", group: "Values", label: "A Correction is proposed", personal: true },
  { type: "value.approval_requested", group: "Checking", label: "A number waits for Approval or a Self-check", personal: true },
  { type: "value.approved", group: "Checking", label: "A number is approved or confirmed", personal: true },
  { type: "value.sent_back", group: "Checking", label: "A number is sent back", personal: true },
  { type: "value.published", group: "Closing", label: "A number is published", personal: true },
  { type: "value.locked", group: "Closing", label: "A period is locked", personal: true },
  { type: "value.unlocked", group: "Closing", label: "A period is unlocked", personal: true },
  { type: "period.finished", group: "Closing", label: "A Workflow's period is finished", personal: true },
  { type: "snapshot.sent", group: "Closing", label: "A Snapshot is sent", personal: true },
  { type: "action.created", group: "Tasks and Questions", label: "A Task or Question is created", personal: true },
  { type: "action.updated", group: "Tasks and Questions", label: "A Task or Question changes", personal: true },
  { type: "action.answered", group: "Tasks and Questions", label: "A Question is answered", personal: true },
  { type: "action.done", group: "Tasks and Questions", label: "A Task or Question is done", personal: true },
  { type: "workflow.step", group: "Alerts", label: "A Workflow step calls", personal: true },
  { type: "alert.fired", group: "Alerts", label: "An Alert fires", personal: true },
  { type: "export.ready", group: "Exports", label: "A Scheduled Export is ready", personal: false },
  { type: "export.failed", group: "Exports", label: "A Scheduled Export fails", personal: false },
] as const satisfies readonly { type: string; group: WebhookEventGroup; label: string; personal: boolean }[];

/** The name of one event, as a Webhook chooses it and a message carries it. */
export type WebhookEventName = (typeof WEBHOOK_EVENT_LIST)[number]["type"];

/** The events about one Metric's number in one period, apart from `value.unusual` (an older message of its own). */
export const JOURNEY_EVENTS = [
  "value.asked", "value.reminded", "value.missing", "value.submitted", "value.recorded", "value.approval_requested", "value.approved",
  "value.sent_back", "value.corrected", "correction.proposed", "value.published", "value.locked", "value.unlocked", "workflow.step", "value.update_requested",
] as const satisfies readonly WebhookEventName[];

/** The events about a Workflow's period and no one Metric. */
export const WORKFLOW_EVENTS = ["period.finished", "snapshot.sent"] as const satisfies readonly WebhookEventName[];
