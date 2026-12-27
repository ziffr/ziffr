// The tools the model may call in Ask Ziffr (GLOSSARY: Ask Ziffr; spec 0119, "The model loop"): eleven reads (their definitions are the SDK's, shared with the MCP server), all read-only, and
// `give_answer`, through which the model hands Ziffr its plan. This file holds only the definitions the provider is told, the facts
// one question collects from tool results, and the limits on what a result may hold. Nothing here reaches the database: `reads.ts`
// does, through core functions as the asker. Not given, on purpose: threads, comments, Notes, anything that changes data, lists
// of people, Access Keys, View Links, billing, settings and `ask_person`.
import type { ChatTool } from "@ziffr/core/model-provider";
import { chatInputSchema, proposeTools, SHARED_READ_TOOLS } from "@ziffr/sdk";
import type { Takeaway } from "@ziffr/core/takeaways/takeaway";

/** The most values of one Metric a tool result holds. */
export const MAX_VALUES = 40;
/** The most characters of one tool result; a longer one is cut (what is sent to the provider stays small). */
const TOOL_RESULT_MAX_CHARS = 6_000;
/** The caps of one question (spec 0119): tool steps, input and output tokens, and wall time. */
export const CAPS = { steps: 6, inputTokens: 30_000, outputTokens: 1_500, wallMs: 30_000 } as const;

/** The tool list the provider is given: the read tools both Ask Ziffr and the MCP server have, from the SDK's one definition (ticket #3292), then `give_answer`. */
export const TOOL_DEFS: ChatTool[] = [
  ...SHARED_READ_TOOLS.map((t): ChatTool => ({ name: t.name, description: t.description, input_schema: chatInputSchema(t) })),
  { name: "give_answer", description: "Finish: call this as soon as you have read what you need (you have at most 6 steps). Say which figures and which Takeaways to show, in order; Ziffr writes them itself from what the tools returned. `reading` is optional, 2 sentences at most, with no numbers or figures of any kind (Ziffr writes the figures itself), no links.", input_schema: { type: "object", properties: { items: { type: "array", maxItems: 30, items: { type: "object", properties: { type: { enum: ["figure", "takeaway"] }, metric: { type: "string", description: "For a figure: the Metric's slug exactly as a tool returned it, not its display name." }, period: { type: "string" }, ref: { type: "string" } }, required: ["type"], additionalProperties: false } }, reading: { type: "string", maxLength: 800 } }, required: ["items"], additionalProperties: false } },
];

/** In chat the model passes the period in the person's own words ("August", "last month"), as the loop prompt says: a short string. Ziffr takes the period only from the words of the person's message (propose.ts), never from this text. The MCP server keeps its stricter schema. */
const CHAT_PERIOD = { type: "string", minLength: 1, maxLength: 40, description: "The period in the user's own words (\"August\", \"last month\", \"yesterday\"), or a day YYYY-MM-DD the user wrote. Leave it out when they named none. Ziffr works the period out from the user's message itself." };
function withChatPeriod(schema: Record<string, unknown>): Record<string, unknown> {
  const props = schema.properties as Record<string, Record<string, unknown>>;
  const values = props.values as { items?: { properties?: Record<string, unknown> } } | undefined;
  const items = values?.items?.properties ? { ...props.values, items: { ...values.items, properties: { ...values.items.properties, period: CHAT_PERIOD } } } : undefined;
  return { ...schema, properties: { ...props, ...(items ? { values: items } : {}), ...("period" in props ? { period: CHAT_PERIOD } : {}) } };
}

/** Whom a change to many names, in chat: the person's own words, which Ziffr resolves (the model never gets a list of people, spec 0119). */
const CHAT_NAME = (what: string) => ({ type: "string", minLength: 1, maxLength: 100, description: `${what}, in the user's own words. Ziffr finds it.` });
function chatChangeSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const { confirmed: _confirmed, ...props } = schema.properties as Record<string, unknown>;
  return { ...schema, properties: { ...props, person: CHAT_NAME("For submitters and access: the person's name, or \"me\""), group: CHAT_NAME("For access: a Group's name, instead of person"), workflow: { anyOf: [CHAT_NAME("For workflow: the name of one of the user's own Workflows"), { type: "null" }] } } };
}

/** The `propose_` tools (spec 0123, ticket 7; spec 0138), generated from the SDK's shared write definitions: record values, undo a value, change many Metrics. The loop adds them to the model's list only for a question that can be proposed from (a chat message to tie it to, and the proposing code); they change nothing themselves. */
export const PROPOSE_DEFS: ChatTool[] = proposeTools().map((t): ChatTool => ({ name: t.name, description: t.description, input_schema: t.name === "propose_change_metrics" ? chatChangeSchema(t.input_schema) : withChatPeriod(t.input_schema) }));
/** The names of the `propose_` tools. */
export const PROPOSE_TOOLS: ReadonlySet<string> = new Set(PROPOSE_DEFS.map((t) => t.name));

/** The names a tool call may have besides `give_answer`. */
export const READ_TOOLS: ReadonlySet<string> = new Set(TOOL_DEFS.map((t) => t.name).filter((n) => n !== "give_answer"));

/** A Metric as this question saw it: how to write its values, and the values a tool returned. */
export type MetricFact = { slug: string; name: string; period: string; unit: string | null; unit_position: "before" | "after" | null; decimals: number | null; values: Map<string, number>; fetched: boolean; ranges: [string, string][]; /** A Hierarchy cell read through `get_hierarchy_item`: by period start, the line Ziffr wrote for it, shown wherever the model asks for its figure. */ shown?: Map<string, { en: string; de: string; figure: { en: string; de: string } }> };
/** A Takeaway as this question saw it, to be inserted by Ziffr with its strength and footer. */
type TakeawayFact = { ref: string; text: string; strength: string | null; footer: string | null; /** A line Ziffr wrote that is not a Takeaway (a row of a Hierarchy): shown as it is, `de` in a German answer. */ plain?: boolean; de?: string };

/** One successful `get_hierarchy_item`: the items read (the asked one first) and the references of the lines Ziffr wrote about them. */
export type HierarchyRead = { /** The number and period start read. */ numberId: string; period: string; rows: { itemId: string; name: string; ref: string; hasBelow: boolean }[]; notShown: string | null; changes: string[]; highest: string | null; missing: string[] };

/** What one question has collected from its tool results: the only things its answer may show. */
export type Facts = { /** The Hierarchy items read, in order, for the answer Ziffr writes itself. */ reads: HierarchyRead[]; metrics: Map<string, MetricFact>; takeaways: Map<string, TakeawayFact>; tools: string[]; /** Slugs of every Metric a tool result was about, shown or not (for what a remembered turn is about). */ touched: Set<string>; /** A result was used whose Metrics are not known: the turn is not remembered. */ unknown: boolean; /** A Hierarchy item was read in this question. */ hierarchy?: boolean; /** A read failed for a reason that is not the asker's view: the answer says part was not checked. */ failed?: boolean; /** An item was asked for by id that the asker has no such item for, hidden and made up alike. */ unseen?: boolean; /** Names the Hierarchy an item Ziffr picked itself is from, where it could not look everywhere for the same name. */ from?: string; /** What is remembered of an answer about a Hierarchy, in place of its words: which items, numbers and periods were read, written by Ziffr with no figure and no person in it. */ about: Set<string>; /** Names of Hierarchies and items `list_hierarchies` gave. */ listed: Set<string> };

/** An empty set of facts for a new question. */
export const newFacts = (): Facts => ({ reads: [], metrics: new Map(), takeaways: new Map(), tools: [], touched: new Set(), unknown: false, about: new Set(), listed: new Set() });

/** Raised by a read that finds the wall time of the question used up; the loop answers it with the cap's words. */
export class OutOfTime extends Error {}
/** What a read may ask about the time left of the question. */
export type Budget = { remainingMs(): number };

/** Writes a result as the text the model gets (cut where long) and notes the tool in the facts. */
export function giveResult(facts: Facts, name: string, value: unknown): string {
  let text = JSON.stringify(value);
  if (text.length > TOOL_RESULT_MAX_CHARS) text = `${text.slice(0, TOOL_RESULT_MAX_CHARS)}…(cut)`;
  facts.tools.push(name);
  return text;
}

/** Notes a Takeaway in the facts under a new reference and returns that reference. Its words are Ziffr's, copied, never rewritten. */
export function noteTakeaway(facts: Facts, t: Takeaway): string {
  const ref = `t${facts.takeaways.size + 1}`;
  const text = t.kind === "answer" ? t.sentence : t.refusal;
  facts.takeaways.set(ref, { ref, text: (text ?? "").slice(0, 600), strength: t.kind === "answer" ? t.strengthText : null, footer: t.kind === "answer" ? t.footer : null });
  return ref;
}

/** Notes a line Ziffr wrote itself, in English and German, under a reference; the answer shows it as it is (no "Takeaway:"). */
export function noteLine(facts: Facts, en: string, de: string): string {
  const ref = `t${facts.takeaways.size + 1}`;
  facts.takeaways.set(ref, { ref, text: en, strength: null, footer: null, plain: true, de });
  return ref;
}

/** Runs one read tool: its name, the model's input (untrusted), the facts of the question. Returns the text the model gets. */
export type RunTool = (name: string, input: Record<string, unknown>, facts: Facts, budget?: Budget) => Promise<string>;
