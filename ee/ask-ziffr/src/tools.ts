// The tools the model may call in Ask Ziffr (GLOSSARY: Ask Ziffr; spec 0119, "The model loop"): nine reads, all read-only, and
// `give_answer`, through which the model hands Ziffr its plan. This file holds only the definitions the provider is told, the facts
// one question collects from tool results, and the limits on what a result may hold. Nothing here reaches the database: `reads.ts`
// does, through core functions as the asker. Not given, on purpose: threads, comments, Notes, anything that changes data, lists
// of people, Access Keys, View Links, billing, settings and `ask_person`.
import type { ChatTool } from "@ziffr/core/model-provider";
import type { Takeaway } from "@ziffr/core/takeaways/takeaway";

/** The most values of one Metric a tool result holds. */
export const MAX_VALUES = 40;
/** The most characters of one tool result; a longer one is cut (what is sent to the provider stays small). */
const TOOL_RESULT_MAX_CHARS = 6_000;
/** The caps of one question (spec 0119): tool steps, input and output tokens, and wall time. */
export const CAPS = { steps: 6, inputTokens: 20_000, outputTokens: 1_500, wallMs: 30_000 } as const;

const slug = { type: "string", description: "The Metric's slug, as list_metrics or find shows it." } as const;

/** The tool list the provider is given. */
export const TOOL_DEFS: ChatTool[] = [
  { name: "list_metrics", description: "The Metrics the asker may see: slug, name, period and unit. At most 50.", input_schema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "get_metric", description: "One Metric's description and its latest values (at most 40, oldest first). `from` and `to` are period starts (YYYY-MM-DD).", input_schema: { type: "object", properties: { slug, from: { type: "string" }, to: { type: "string" } }, required: ["slug"], additionalProperties: false } },
  { name: "find", description: "Finds Metrics by words such as \"revenue march 2026\".", input_schema: { type: "object", properties: { query: { type: "string", maxLength: 100 } }, required: ["query"], additionalProperties: false } },
  { name: "period_status", description: "How a Workflow's period is going (values in of values asked for, published, locked). Without `workflow`, lists the Workflows.", input_schema: { type: "object", properties: { workflow: { type: "string", description: "The Workflow's id or name." }, period: { type: "string" } }, additionalProperties: false } },
  { name: "my_schedule", description: "The values the asker is asked for this week, late ones first.", input_schema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "list_takeaways", description: "What Ziffr already knows about one Metric (forecast, usual range, reaching its target), as Takeaways with a reference such as t1.", input_schema: { type: "object", properties: { slug }, required: ["slug"], additionalProperties: false } },
  { name: "list_heads_ups", description: "The Heads-ups shown to the asker, strongest first, as Takeaways with a reference.", input_schema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "list_analyses", description: "The analyses that fit the Metrics named.", input_schema: { type: "object", properties: { slugs: { type: "array", items: { type: "string" }, maxItems: 6 } }, required: ["slugs"], additionalProperties: false } },
  { name: "run_analysis", description: "Runs one analysis on Metrics and gives its Takeaway with a reference. `slots` maps each slot name to Metric slugs.", input_schema: { type: "object", properties: { method: { type: "string" }, slots: { type: "object", additionalProperties: { type: "array", items: { type: "string" }, maxItems: 6 } } }, required: ["method", "slots"], additionalProperties: false } },
  { name: "give_answer", description: "Finish. Say which figures and which Takeaways to show, in order; Ziffr writes them itself from what the tools returned. `reading` is optional, 2 sentences at most, with no numbers that the tools did not return and no links.", input_schema: { type: "object", properties: { items: { type: "array", maxItems: 8, items: { type: "object", properties: { type: { enum: ["figure", "takeaway"] }, metric: { type: "string" }, period: { type: "string" }, ref: { type: "string" } }, required: ["type"], additionalProperties: false } }, reading: { type: "string", maxLength: 800 } }, required: ["items"], additionalProperties: false } },
];

/** The names a tool call may have besides `give_answer`. */
export const READ_TOOLS: ReadonlySet<string> = new Set(TOOL_DEFS.map((t) => t.name).filter((n) => n !== "give_answer"));

/** A Metric as this question saw it: how to write its values, and the values a tool returned. */
export type MetricFact = { slug: string; name: string; period: string; unit: string | null; unit_position: "before" | "after" | null; decimals: number | null; values: Map<string, number>; fetched: boolean };
/** A Takeaway as this question saw it, to be inserted by Ziffr with its strength and footer. */
type TakeawayFact = { ref: string; text: string; strength: string | null; footer: string | null };

/** What one question has collected from its tool results: the only things its answer may show. */
export type Facts = { metrics: Map<string, MetricFact>; takeaways: Map<string, TakeawayFact>; numbers: Set<string>; tools: string[] };

/** An empty set of facts for a new question. */
export const newFacts = (): Facts => ({ metrics: new Map(), takeaways: new Map(), numbers: new Set(), tools: [] });

const NUMBER_IN_TEXT = /\d+(?:[.,]\d+)*/g;

/** The forms a number may be written in: "1,200" and "1.200" are both 1200 in one of the two styles, so both readings are kept. */
export function numberForms(token: string): string[] {
  const forms = new Set<string>();
  for (const s of [token.replace(/,/g, ""), token.replace(/\./g, "").replace(",", ".")]) { const n = Number(s); if (Number.isFinite(n)) forms.add(String(n)); }
  return [...forms];
}

/** Collects the numbers of a result: its number fields as they are, and the numbers written inside its sentences. */
function collectNumbers(v: unknown, into: Set<string>, depth = 0): void {
  if (depth > 6) return;
  if (typeof v === "number" && Number.isFinite(v)) into.add(String(v));
  else if (typeof v === "string") for (const m of v.matchAll(NUMBER_IN_TEXT)) for (const f of numberForms(m[0])) into.add(f);
  else if (Array.isArray(v)) for (const x of v) collectNumbers(x, into, depth + 1);
  else if (v && typeof v === "object") for (const x of Object.values(v)) collectNumbers(x, into, depth + 1);
}

/** Writes a result as the text the model gets, and keeps the numbers of `checked` (nothing by default): the reading's numbers are checked against these and nothing else. */
export function giveResult(facts: Facts, name: string, value: unknown, checked: unknown = undefined): string {
  let text = JSON.stringify(value);
  if (text.length > TOOL_RESULT_MAX_CHARS) text = `${text.slice(0, TOOL_RESULT_MAX_CHARS)}…(cut)`;
  // Only the fields a tool names as trusted (values, targets, counts) count: names, slugs, units and refusal words are written by people.
  if (checked !== undefined) collectNumbers(checked, facts.numbers);
  facts.tools.push(name);
  return text;
}

/** Notes a Takeaway in the facts under a new reference and returns that reference. Its words are Ziffr's, copied, never rewritten. */
export function noteTakeaway(facts: Facts, t: Takeaway): string {
  const ref = `t${facts.takeaways.size + 1}`;
  const text = t.kind === "answer" ? t.sentence : t.refusal;
  // Only the computed figures count, never the sentence: it holds Metric names and units, which people wrote.
  collectNumbers([(t.figures ?? []).map((f) => f.value), t.range ? [t.range.lo, t.range.hi] : []], facts.numbers);
  facts.takeaways.set(ref, { ref, text: (text ?? "").slice(0, 600), strength: t.kind === "answer" ? t.strengthText : null, footer: t.kind === "answer" ? t.footer : null });
  return ref;
}

/** Runs one read tool: its name, the model's input (untrusted), the facts of the question. Returns the text the model gets. */
export type RunTool = (name: string, input: Record<string, unknown>, facts: Facts) => Promise<string>;
