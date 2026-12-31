// The messages a Webhook is sent (GLOSSARY: Webhook; spec 0034, "Events"): one JSON object, the same shape for every
// event, built from facts the caller loaded for the moment of sending. Pure. SECURITY (AGENTS.md rule 3): `data` holds
// only what the event needs and nothing a Member could not see; an Action whose words are not Everyone's goes out
// redacted (webhookMayHear in visibility.ts decides which), with the structure only: never the words of its question or
// Thread and no numbers. In full it also has what webhook-task-facts.ts loads (the Workspace's name, the period's value and
// target, the periods before and the latest Thread comment); never a Breakdown, Contact, Share list or a name other than the
// assignee's and (in full) the asker's and the comment's author. The
// published schema (docs/reference/webhook-events.schema.json) is generated from the definitions below.
import { JOURNEY_EVENTS, WORKFLOW_EVENTS } from "./webhook-event-list";
import type { TaskFacts } from "./webhook-task-facts";
import type { ChangeSource, DoneReason } from "./webhook-events";

/** Longest title of an Action in a message, in characters. */
export const TITLE_MAX = 200;
/** Longest whole text of an Action in a message (field `text`, line breaks kept), in characters: an Action holds at most
 * 2,000, and a key's "(via …)" is added to it. */
export const TEXT_MAX = 2_500;
/** The same in UTF-8 bytes, so that a message with everything else in it stays under WEBHOOK_MESSAGE_MAX_BYTES. */
export const TEXT_BYTES_MAX = 6_144;
/** Longest reply text in a message, in characters. */
export const REPLY_MAX = 1_000;
/** Longest Thread comment text in a message, in characters. */
export const COMMENT_MAX = 500;

/** The kinds of source a change has, for the schema. */
export const SOURCE_TYPES = ["app", "api", "mcp", "email", "slack", "teams", "telegram", "whatsapp", "web_form", "ticket_system", "workflow", "system", "webhook"] as const;
/** The reasons an Action is done, for the schema. */
export const DONE_REASONS = ["done", "answered", "closed", "metric_archived", "metric_deleted", "assignee_left", "workspace_closing"] as const;

/** A person as the receiving system finds them: by the address, as the ticket-system Connector does. */
export type PersonFacts = { id: string; name: string; email: string | null };
/** An external task an Action is linked to by this Webhook (ticket 5 fills them; each Webhook gets only its own). */
export type ExternalId = { system: string; external_id: string; url: string | null };

/** What an Action message is built from; the words are already opened. */
export type ActionFacts = {
  ref: string; kind: "task" | "question"; /** The Action's own purpose, when it has one. */ purpose?: string | null; status: "open" | "answered" | "closed"; title: string; due: string | null;
  metric: { id: number; name: string }; period: string; assignee: PersonFacts; askerName: string; link: string; updatedAt: string;
  /** The numbers and words around it; only a full message sends them. */
  facts?: TaskFacts;
};

/** What every message has besides its facts. */
export type MessageEnvelope = { eventId: string; createdAt: string; workspaceId: string; source: ChangeSource; reason: DoneReason | null; replyText: string | null; externalIds: ExternalId[] };

/** A message as sent. */
export type WebhookMessage = { id: string; type: string; created_at: string; workspace?: { id: string }; data: Record<string, unknown> };

/** A message's source as it goes out: the kind, and the Webhook's own id for `webhook`; nothing about a person. */
export const sourceOf = (s: ChangeSource) => (s.type === "webhook" ? { type: s.type, webhook_id: s.webhookId } : { type: s.type });

const cut = (text: string, max: number) => (text.length > max ? `${Array.from(text).slice(0, max - 1).join("")}…` : text);
// Control characters other than the line break and the tab say nothing and take six bytes each in JSON.
// eslint-disable-next-line no-control-regex
const plain = (text: string) => text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");
const cutText = (text: string) => {
  let out = cut(plain(text), TEXT_MAX);
  // Measured as it is sent: quotes, backslashes and line breaks grow when written as JSON.
  while (Buffer.byteLength(JSON.stringify(out)) > TEXT_BYTES_MAX) out = cut(out, Math.floor(Array.from(out).length * 0.9));
  return out;
};
/** What an Action is for, as `purpose` says it: an Approval, a Self-check or an Escalation, else its kind. */
export const ACTION_PURPOSES = ["question", "task", "approval", "self_check", "escalation"] as const;
const purposeOf = (a: Pick<ActionFacts, "kind" | "purpose">) => (ACTION_PURPOSES as readonly (string | null | undefined)[]).includes(a.purpose) ? (a.purpose as string) : a.kind;

const person = (p: PersonFacts) => ({ id: p.id, name: p.name, email: p.email });

// The wire form of the facts: what is absent is left out.
const factsData = (f: TaskFacts) => ({
  workspace_name: f.workspaceName, period_label: f.periodLabel, ...(f.dueLabel ? { due_label: f.dueLabel } : {}),
  ...(f.value !== null ? { value: f.value } : {}), ...(f.value !== null && f.valueUpdated ? { value_updated: f.valueUpdated.date, value_updated_label: f.valueUpdated.label } : {}), ...(f.target !== null ? { target: f.target } : {}), ...(f.figures !== null ? { figures: f.figures } : {}),
  ...(f.history.length ? { history: f.history } : {}),
  ...(f.comment ? { comment: { author: f.comment.author, text: cut(plain(f.comment.text), COMMENT_MAX) } } : {}),
});

/** An Action event. Redacted, it has the structure only (ref, kind, status, due, assignee, updated_at, link) with
 * `redacted: true`, and also `source`, `reason` and `external_ids`, which hold no words of the Workspace's and which a
 * receiver needs to act (to ignore its own echo, to close the right external task); a full one adds the words. */
export function buildActionMessage(type: "action.created" | "action.updated" | "action.answered" | "action.done", hearing: "full" | "redacted", a: ActionFacts, env: MessageEnvelope): WebhookMessage {
  const structure = { ref: a.ref, kind: a.kind, purpose: purposeOf(a), status: a.status, due: a.due, assignee: person(a.assignee), link: a.link, updated_at: a.updatedAt, source: sourceOf(env.source), external_ids: env.externalIds, ...(type === "action.done" && env.reason ? { reason: env.reason } : {}) };
  const data = hearing === "redacted"
    ? { ...structure, redacted: true }
    : { ...structure, title: cut(plain(a.title), TITLE_MAX), text: cutText(a.title), metric: a.metric, period: a.period, asker: { name: a.askerName }, ...(a.facts ? factsData(a.facts) : {}), ...(env.replyText ? { reply: { text: cut(plain(env.replyText), REPLY_MAX) } } : {}) };
  return { id: env.eventId, type, created_at: env.createdAt, workspace: { id: env.workspaceId }, data };
}

/** `value.unusual`: it carries no value (a number its Approver may send back is a rumour): the Metric, the period and a
 * link. A Personal Webhook (spec 0037) adds `value` as text, only when its person may see a value waiting for Approval. */
export function buildValueUnusualMessage(f: { metric: { id: number; name: string }; period: string; link: string; value?: string }, env: Pick<MessageEnvelope, "eventId" | "createdAt" | "workspaceId">): WebhookMessage {
  return { id: env.eventId, type: "value.unusual", created_at: env.createdAt, workspace: { id: env.workspaceId }, data: { metric: f.metric, period: f.period, ...(f.value !== undefined ? { value: f.value } : {}), link: f.link } };
}

/** The condition of a Tell step as a message says it: the kind and its level (a number as plain decimal text; for the
 * shares, a percentage). */
export type AlertFiredCondition = { kind: "share_of_target" | "at_or_above" | "below" | "changed_more"; level: string | null } | { kind: "value_arrives" | "all_values_in" | "missing_after_due"; level: null };

/** `alert.fired`: what an Alert's message says and nothing more: the Metric, the period, the value and the target as
 * text, the condition that became true and a link. Only for a Metric Everyone sees, and only through a Tell step. */
export function buildAlertFiredMessage(f: { metric: { id: number; name: string }; period: string; value: string; target: string | null; condition: AlertFiredCondition; link: string }, env: Pick<MessageEnvelope, "eventId" | "createdAt" | "workspaceId">): WebhookMessage {
  return { id: env.eventId, type: "alert.fired", created_at: env.createdAt, workspace: { id: env.workspaceId }, data: { metric: f.metric, period: f.period, value: f.value, target: f.target, condition: { kind: f.condition.kind, level: f.condition.level }, link: f.link } };
}

/** `export.ready` and `export.failed` (spec 0132): ids, counts, sizes and the API address. No values, no names of the
 * export, its Metrics or its files, and nothing about a destination. A failed run has no counts. */
export function buildExportMessage(type: "export.ready" | "export.failed", f: { exportId: string; run: number; counts: { rows: number; metrics: number; left_out: number; files: number; size_bytes: number } | null; apiUrl: string }, env: Pick<MessageEnvelope, "eventId" | "createdAt" | "workspaceId">): WebhookMessage {
  return { id: env.eventId, type, created_at: env.createdAt, workspace: { id: env.workspaceId }, data: { export: { id: f.exportId }, run: f.run, ...f.counts, api_url: f.apiUrl } };
}

/** What a journey event is built from (spec 0148). A part the receiver may not have is left out by the caller: a Metric the
 * Webhook may not hear in words is its id alone. */
export type JourneyFacts = {
  workflow?: { id: number; name?: string } | null;
  metric?: { id: number; name?: string } | null;
  period: string;
  value?: string | null;
  target?: string | null;
  /** The Feed concerned, named where it did not deliver or where it sent. */
  feed?: { name: string } | null;
  /** The person concerned: asked, sending, approving, correcting or locking. */
  person?: PersonFacts | null;
  /** `workflow.step`: the step's short name. */
  step?: { name: string } | null;
  /** `workflow.step`: whether the value is in. */
  valueIn?: boolean | null;
  /** `value.submitted`: whether it then waits for a check or an Approval. */
  waiting?: boolean | null;
  /** A number for a running period, given for an Update Request (spec 0149): not the final one. */
  provisional?: boolean | null;
  link: string;
};

/** A journey event of a Metric or a Workflow (spec 0148): the value events of one Metric and period join on `metric.id`
 * and `period`. */
export function buildJourneyMessage(type: string, f: JourneyFacts, env: Pick<MessageEnvelope, "eventId" | "createdAt" | "workspaceId" | "source">): WebhookMessage {
  const data = {
    ...(f.workflow ? { workflow: f.workflow } : {}), ...(f.metric ? { metric: f.metric } : {}), period: f.period,
    ...(f.value != null ? { value: f.value } : {}), ...(f.target != null ? { target: f.target } : {}),
    ...(f.feed ? { feed: f.feed } : {}), ...(f.person ? { person: person(f.person) } : {}),
    ...(f.waiting != null ? { waiting: f.waiting } : {}), ...(f.provisional ? { provisional: true } : {}), ...(f.step ? { step: f.step } : {}), ...(f.valueIn != null ? { value_in: f.valueIn } : {}), source: sourceOf(env.source), link: f.link,
  };
  return { id: env.eventId, type, created_at: env.createdAt, workspace: { id: env.workspaceId }, data };
}

/** `ping`, for the test button: the Webhook's name and nothing of the Workspace. */
export function buildPingMessage(webhookName: string, env: Pick<MessageEnvelope, "eventId" | "createdAt">): WebhookMessage {
  return { id: env.eventId, type: "ping", created_at: env.createdAt, data: { webhook: { name: webhookName } } };
}

const str = { type: "string" } as const;
const nullable = (s: object) => ({ anyOf: [s, { type: "null" }] });
const person_ = { type: "object", required: ["id", "name", "email"], properties: { id: str, name: str, email: nullable(str) }, additionalProperties: false } as const;
const metric_ = { type: "object", required: ["id", "name"], properties: { id: { type: "integer" }, name: str }, additionalProperties: false } as const;
const int_ = { type: "integer" } as const;
const export_ = { type: "object", required: ["id"], properties: { id: str }, additionalProperties: false } as const;
const source_ = { type: "object", required: ["type"], properties: { type: { enum: [...SOURCE_TYPES] }, webhook_id: str }, additionalProperties: false } as const;
const external_ = { type: "object", required: ["system", "external_id", "url"], properties: { system: str, external_id: str, url: nullable(str) }, additionalProperties: false } as const;

const factsSchema = {
  workspace_name: str, period_label: str, due_label: str, value: str, value_updated: str, value_updated_label: str, target: str, figures: str,
  history: { type: "array", maxItems: 3, items: { type: "object", required: ["period", "label", "value", "target"], properties: { period: str, label: str, value: str, target: nullable(str) }, additionalProperties: false } },
  comment: { type: "object", required: ["author", "text"], properties: { author: str, text: { type: "string", maxLength: COMMENT_MAX } }, additionalProperties: false },
} as const;

const actionData = (full: boolean) => ({
  type: "object",
  required: ["ref", "kind", "purpose", "status", "due", "assignee", "link", "updated_at", "source", "external_ids", ...(full ? ["title", "metric", "period", "asker"] : ["redacted"])],
  properties: {
    ref: { type: "string", pattern: "^ZIF-[0-9]+$" }, kind: { enum: ["task", "question"] }, purpose: { enum: [...ACTION_PURPOSES] }, status: { enum: ["open", "answered", "closed"] }, due: nullable(str),
    assignee: person_, link: str, updated_at: str, source: source_, external_ids: { type: "array", maxItems: 10, items: external_ }, reason: { enum: [...DONE_REASONS] },
    ...(full ? { title: { type: "string", maxLength: TITLE_MAX }, text: { type: "string", maxLength: TEXT_MAX }, metric: metric_, period: str, asker: { type: "object", required: ["name"], properties: { name: str }, additionalProperties: false }, ...factsSchema, reply: { type: "object", required: ["text"], properties: { text: { type: "string", maxLength: REPLY_MAX } }, additionalProperties: false } } : { redacted: { const: true } }),
  },
  additionalProperties: false,
});
const ref_ = { type: "object", required: ["id"], properties: { id: { type: "integer" }, name: str }, additionalProperties: false } as const;
const journey_ = (required: string[]) => ({
  type: "object", required: [...required, "period", "source", "link"],
  properties: {
    workflow: ref_, metric: ref_, period: str, value: str, target: str, feed: { type: "object", required: ["name"], properties: { name: str }, additionalProperties: false },
    person: person_, waiting: { type: "boolean" }, provisional: { type: "boolean" }, step: { type: "object", required: ["name"], properties: { name: str }, additionalProperties: false }, value_in: { type: "boolean" }, source: source_, link: str,
  },
  additionalProperties: false,
});
const envelope = (type: string, data: object, withWorkspace = true) => ({
  type: "object", required: ["id", "type", "created_at", ...(withWorkspace ? ["workspace"] : []), "data"],
  properties: { id: { type: "string", pattern: "^evt_[0-9a-f]{32}$" }, type: { const: type }, created_at: str, ...(withWorkspace ? { workspace: { type: "object", required: ["id"], properties: { id: str }, additionalProperties: false } } : {}), data },
  additionalProperties: false,
});

/** The JSON Schema of every message a Webhook is sent (published as docs/reference/webhook-events.schema.json, generated
 * from here): one entry per event type; the Action events are either full or redacted. Receivers ignore fields they do not know. */
export const WEBHOOK_EVENTS_SCHEMA = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  title: "Ziffr Webhook message",
  description: "The JSON body of every message a Ziffr Webhook is sent, by `type`. Action events are `redacted` when the Metric is not shared with Everyone or the Thread is limited to a Group. Signed as described in the Webhooks guide; the same `id` on every retry.",
  oneOf: [
    ...(["action.created", "action.updated", "action.answered", "action.done"] as const).map((t) => ({ ...envelope(t, { oneOf: [actionData(true), actionData(false)] }) })),
    // Without `value` on a Workspace Webhook for a Metric not every Member sees (spec 0148).
    ...JOURNEY_EVENTS.map((t) => envelope(t, journey_(["metric"]))),
    ...WORKFLOW_EVENTS.map((t) => envelope(t, journey_(["workflow"]))),
    envelope("value.unusual", { type: "object", required: ["metric", "period", "link"], properties: { metric: metric_, period: str, value: str, link: str }, additionalProperties: false }),
    envelope("alert.fired", { type: "object", required: ["metric", "period", "value", "target", "condition", "link"], properties: { metric: metric_, period: str, value: str, target: nullable(str), condition: { type: "object", required: ["kind", "level"], properties: { kind: { enum: ["share_of_target", "at_or_above", "below", "changed_more", "value_arrives", "all_values_in", "missing_after_due"] }, level: nullable(str) }, additionalProperties: false }, link: str }, additionalProperties: false }),
    envelope("export.ready", { type: "object", required: ["export", "run", "rows", "metrics", "left_out", "files", "size_bytes", "api_url"], properties: { export: export_, run: int_, rows: int_, metrics: int_, left_out: int_, files: int_, size_bytes: int_, api_url: str }, additionalProperties: false }),
    envelope("export.failed", { type: "object", required: ["export", "run", "api_url"], properties: { export: export_, run: int_, api_url: str }, additionalProperties: false }),
    envelope("ping", { type: "object", required: ["webhook"], properties: { webhook: { type: "object", required: ["name"], properties: { name: str }, additionalProperties: false } }, additionalProperties: false }, false),
  ],
} as const;
