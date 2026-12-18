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
export type MetricFact = { slug: string; name: string; period: string; unit: string | null; unit_position: "before" | "after" | null; decimals: number | null; values: Map<string, number>; fetched: boolean; ranges: [string, string][] };
/** A Takeaway as this question saw it, to be inserted by Ziffr with its strength and footer. */
type TakeawayFact = { ref: string; text: string; strength: string | null; footer: string | null };

/** What one question has collected from its tool results: the only things its answer may show. */
export type Facts = { metrics: Map<string, MetricFact>; takeaways: Map<string, TakeawayFact>; numbers: Set<string>; tools: string[] };

/** An empty set of facts for a new question. */
export const newFacts = (): Facts => ({ metrics: new Map(), takeaways: new Map(), numbers: new Set(), tools: [] });

/** Whether a whole part is written with the grouping mark `sep`: every group after the first has exactly three digits ("1,500", not "15,00"). */
function groupedWith(whole: string, sep: string): boolean {
  const g = whole.split(sep);
  return g.length === 1 || (g[0].length >= 1 && g[0].length <= 3 && g.slice(1).every((x) => x.length === 3));
}

/** The values a written number may mean: in the style "1,500.5" (comma groups, point decimal) and in the style "1.500,5" (point groups, comma decimal). A style counts only where its grouping is regular, so "15.00" is not 1500 and "0.1500" is not 1500. */
export function numberForms(token: string): string[] {
  const forms = new Set<string>();
  const add = (s: string) => { const n = Number(s); if (Number.isFinite(n)) forms.add(String(n)); };
  if (/^\d+$/.test(token)) add(token);
  else {
    const pt = token.split(".");
    if (pt.length <= 2 && groupedWith(pt[0], ",")) add(`${pt[0].replace(/,/g, "")}${pt[1] !== undefined ? `.${pt[1]}` : ""}`);
    const cm = token.split(",");
    if (cm.length <= 2 && groupedWith(cm[0], ".") && !cm[0].includes(",")) add(`${cm[0].replace(/\./g, "")}${cm[1] !== undefined ? `.${cm[1]}` : ""}`);
  }
  return [...forms];
}

/** What a tool may let a reading rely on from a Metric: the numeric values and the targets (not how many values were read: the reading may not lean on a count); never a period, name or other text. */
export function metricChecked(m: { target_min: number | null; target_max: number | null }, values: { value: number }[]): unknown {
  return { target_min: m.target_min, target_max: m.target_max, values: values.map((v) => v.value) };
}

/** Raised by a read that finds the wall time of the question used up; the loop answers it with the cap's words. */
export class OutOfTime extends Error {}
/** What a read may ask about the time left of the question. */
export type Budget = { remainingMs(): number };

/** Collects the numbers of a result: its number fields only, never digits found in a text (a period such as 2026-12-01 or a name is not a figure). */
function collectNumbers(v: unknown, into: Set<string>, depth = 0): void {
  if (depth > 6) return;
  if (typeof v === "number" && Number.isFinite(v)) into.add(String(v));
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
export type RunTool = (name: string, input: Record<string, unknown>, facts: Facts, budget?: Budget) => Promise<string>;
