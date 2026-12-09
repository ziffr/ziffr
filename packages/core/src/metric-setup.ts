// What a Metric is set up to do, in plain words (GLOSSARY: Metric, Submission Rule, Submitter, Workflow, Alert, Share,
// Retention): how often it is counted, what a second value does, who is asked and by which way, who sees it, its
// target, Alert and Workflow. One summary for the Metric's page ("What you set up", then "How this Metric works") and
// for an assistant's answer after it made one (create_metric), so both say the same.
//
// Visibility is the product: every line is read for the person asking and says only what they may already see. A
// Metric they may not see is Forbidden. Who was asked is the Metric's owner's alone (they sent the requests); everyone
// else is told the names of Submitters only as the Metric's page shows them (a Guest sees nobody but themselves) and
// the people who see the Metric only as far as the sharing panel shows them. Alerts are the asking person's own.
import { assertScope, Forbidden, type Actor, type KeyActor } from "./actor";
import { listMyAlerts } from "./alerts";
import { describeAsking } from "./asking-schedule";
import { db } from "./db";
import { formatValue } from "./format";
import { audience, peopleFor, visibleMetricIds } from "./access";
import { storedRetention } from "./retention-words";
import { canEditMetric } from "./metrics";
import { openWorkflowRow } from "./workflow-rows";
import { workspaceClock } from "./workspace-clock";
import { workspaceNumberStyle } from "./workspace-settings";
import { getMetrics, getSeriesValues } from "./workspace-data";
import type { Metric, WorkflowConfig } from "./types";

/** One sentence of the summary: `id` names what it is about (for tests and screens), `label` is its short heading. */
export type SetupLine = { id: "counted" | "second_value" | "asked" | "submitters" | "sees" | "unit" | "target" | "alerts" | "workflow" | "next_step" | "retention"; label: string; text: string };

/** The summary of one Metric: its lines, the same as plain text, and what to do next, when there is something. */
export type MetricSetup = {
  name: string;
  lines: SetupLine[];
  /** The lines as plain text for an assistant to pass on, one per line. */
  text: string;
  /** A next step offered to someone who may change the Metric, such as adding a target; null for everyone else. */
  next_step: { label: string; tab: "targets" | "settings" } | null;
};

const EVERY = { day: "every day", week: "every week", month: "every month", quarter: "every quarter", year: "every year" } as const;
const UNIT = { day: "day", week: "week", month: "month", quarter: "quarter", year: "year" } as const;
const WAYS = ["mail", "slack", "teams", "telegram", "whatsapp"] as const;
const WAY_WORD: Record<(typeof WAYS)[number], string> = { mail: "email", slack: "Slack", teams: "Teams", telegram: "Telegram", whatsapp: "WhatsApp" };
/** The most names a line lists before it says how many more there are. */
const NAMES_MAX = 8;

const list = (words: string[]) => (words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
const names = (all: string[]) => list(all.length > NAMES_MAX ? [...all.slice(0, NAMES_MAX), `${all.length - NAMES_MAX} more`] : all);

/** Who of the Metric's Submitters this person may see, by name: as the Metric's page shows them. Not their stand-ins. */
async function submittersSeen(actor: Actor, metric: Pick<Metric, "id">): Promise<string[]> {
  const { data: tokens } = await db().from("tokens").select("submitter_id").eq("metric_id", metric.id).eq("workspace_id", actor.workspaceId).is("stands_in_for", null);
  const ids = [...new Set((tokens ?? []).map((t) => t.submitter_id as string))];
  if (!ids.length) return [];
  // A Guest is shown nobody but themselves (peopleFor), and no Feed.
  const [people, { data: feeds }] = await Promise.all([peopleFor(actor), actor.role === "guest" ? Promise.resolve({ data: [] }) : db().from("feeds").select("person_id, name").eq("workspace_id", actor.workspaceId).in("person_id", ids)]);
  const feed = new Map((feeds ?? []).map((f) => [f.person_id as string, f.name as string]));
  const person = new Map(people.map((p) => [p.id, p.name]));
  return ids.flatMap((id) => (feed.has(id) ? [feed.get(id)!] : person.has(id) ? [person.get(id)!] : [])).sort((a, b) => a.localeCompare(b));
}

/** Who sees the Metric and why, from the sharing panel's own answer: the owner, and those it is shared with or through a Group. */
async function whoSees(actor: Actor, metric: Pick<Metric, "id" | "owner_id">): Promise<string> {
  const a = await audience(actor.workspaceId, "metric", metric.id, actor.personId, actor.role);
  // A Guest does not see who else is in the Workspace: they are told only that it is shared with them.
  if (!a || actor.role === "guest") return "It is shared with you.";
  const people = new Map((await peopleFor(actor)).map((p) => [p.id, p.name]));
  const owner = people.get(a.owner) ?? "its owner";
  const shared = a.people.filter((p) => p.person !== a.owner).flatMap((p) => {
    const how = p.how.filter((h) => h.startsWith("shared as") || h.includes(" through ")).map((h) => h.replace(/^shared as /, "").replace(/ through .*$/, ""));
    return how.length && people.has(p.person) ? [`${people.get(p.person)} (${how.includes("Editor") ? "Editor" : "Viewer"})`] : [];
  });
  return shared.length ? `${owner} owns it. It is shared with ${names(shared)}.` : `${owner} owns it and has not shared it with anyone yet.`;
}

/** The Metric's setup for someone who sees it; Forbidden for anyone else. Needs `metrics:read` for a key. */
export async function metricSetupFor(actor: Actor | KeyActor, metricId: number): Promise<MetricSetup> {
  assertScope(actor, "metrics:read");
  const ws = actor.workspaceId;
  const metrics = await getMetrics(ws);
  const metric = metrics.find((m) => m.id === metricId);
  if (!metric || !(await visibleMetricIds(ws, actor.personId, metrics)).has(metric.id)) throw new Forbidden();
  const lines: SetupLine[] = [];
  const add = (id: SetupLine["id"], label: string, text: string) => lines.push({ id, label, text });
  const calculated = Boolean(metric.formula);
  const unit = UNIT[metric.period];
  const owner = metric.owner_id === actor.personId;

  add("counted", "How often", `${metric.name} is counted ${EVERY[metric.period]}.`);

  const { data: row } = await db().from("metrics").select("workflow_id, retention").eq("id", metric.id).eq("workspace_id", ws).single();
  const workflowId = (row?.workflow_id as number | null) ?? null;
  const w = workflowId === null || calculated ? null : await openWorkflowRow(ws, (await db().from("workflows").select("id, name, config").eq("id", workflowId).eq("workspace_id", ws).maybeSingle()).data);
  const config = w ? (w.config as WorkflowConfig) : null;

  if (calculated) {
    add("asked", "Who is asked", "Nobody is asked for it: it is worked out from other Metrics whenever they have values.");
  } else {
    // What a second value for the same period does (GLOSSARY: Submission Rule).
    const second = {
      reject: `Only the first value for a ${unit} counts; a second one is refused.`,
      overwrite: `A newer value for the same ${unit} replaces the older one.`,
      add: w ? `Several values in one ${unit} are added up; the total shows “so far” until the ${unit} is closed.` : `Several values in one ${unit} are added up.`,
      keep_both: `Every value for a ${unit} is kept, the older ones beside the newest.`,
    }[metric.submission_rule];
    add("second_value", "A second value", second);

    // Only the owner, who sent the requests, is told who was asked; an Editor, a Viewer or a Guest never is.
    const submitters = await submittersSeen(actor as Actor, metric);
    const ways = WAYS.filter((x) => metric.sources.includes(x)).map((x) => WAY_WORD[x]);
    const answers = list([...(metric.sources.includes("web_form") ? ["a personal form link"] : []), ...ways, ...(metric.sources.includes("api") ? ["a program"] : [])]);
    if (owner) {
      add("asked", "Who is asked", submitters.length ? `${names(submitters)} ${submitters.length === 1 ? "is" : "are"} asked${ways.length ? ` by ${list(ways)}` : ""}${w ? "" : ", but not on a schedule: no Workflow asks yet"}.` : "Nobody is asked yet: add Submitters under Who submits on the Settings tab.");
    }
    if (submitters.length) add("submitters", "Who may submit", `${names(submitters)} may send values${answers ? ` by ${answers}` : ""}.`);
    else if (!owner) add("submitters", "Who may submit", answers ? `Values can come in by ${answers}.` : "No way to send values is open.");
  }

  // The Workflow and when it asks: its name and schedule are shown to everyone who sees the Metric, as its page does.
  if (w && config) {
    const { timeZone, runHour } = await workspaceClock(actor as Actor);
    const asking = config.asking ?? { hour: null, days: { kind: "every_day" as const } };
    const steps = (config.steps ?? []).map((s) => s.type);
    const bits = [
      `It asks for values ${describeAsking(asking, runHour, timeZone).replace(/^Runs /, "")}`,
      config.dueWorkingDays > 0 ? `A value is due ${config.dueWorkingDays} working ${config.dueWorkingDays === 1 ? "day" : "days"} after the ${unit} ends.` : null,
      steps.includes("approve") ? "A value waits for approval before it counts as final." : null,
    ].filter(Boolean);
    add("workflow", "Workflow", `It follows the Workflow “${w.name}”. ${bits.join(" ")}`);
  }

  add("sees", "Who sees it", await whoSees(actor as Actor, metric));

  const style = await workspaceNumberStyle(actor);
  const place = metric.unit ? `in ${metric.unit}` : "as plain numbers";
  add("unit", "Unit", `Shown ${place}${metric.format === "percent" ? " (percent)" : ""}, with ${metric.decimals} ${metric.decimals === 1 ? "decimal" : "decimals"}.`);

  const targetSeries = ((await getSeriesValues(ws, [metric.id])).targets[metric.id] ?? []).length > 0;
  const range = metric.target_min !== null && metric.target_max !== null ? `between ${formatValue(metric, metric.target_min, style.style)} and ${formatValue(metric, metric.target_max, style.style)}` : metric.target_min !== null ? `at least ${formatValue(metric, metric.target_min, style.style)}` : metric.target_max !== null ? `at most ${formatValue(metric, metric.target_max, style.style)}` : null;
  if (range || targetSeries) add("target", "Target", `${range ? `The target is ${range}` : "It has a target for single periods"}${range && targetSeries ? ", and one for single periods" : ""}.`);
  const alerts = (await listMyAlerts(actor as Actor, metric.id)).length;
  if (alerts) add("alerts", "Alerts", `You have ${alerts === 1 ? "an Alert" : `${alerts} Alerts`} on it.`);

  const stored = storedRetention(row?.retention);
  if (stored) add("retention", "Retention", `Values are kept ${stored.keep_months % 12 === 0 ? `${stored.keep_months / 12} ${stored.keep_months === 12 ? "year" : "years"}` : `${stored.keep_months} months`}, then ${stored.then === "delete" ? "deleted" : `condensed into ${stored.into}s`}.`);

  let next: MetricSetup["next_step"] = null;
  if (!range && !targetSeries && !alerts && !w) {
    add("next_step", "Next", "No target, Alert or Workflow yet.");
    if (await canEditMetric(actor as Actor, metric.id)) next = { label: "Add a target", tab: "targets" };
  }
  const text = [metric.name, ...lines.map((l) => `- ${l.text}`), ...(next ? [`- You can add a target on its Targets tab.`] : [])].join("\n");
  return { name: metric.name, lines, text, next_step: next };
}

/** The same for a program or an assistant, by the Metric's slug. */
export async function metricSetupWithKey(actor: Actor | KeyActor, slug: string): Promise<MetricSetup> {
  assertScope(actor, "metrics:read");
  const metric = (await getMetrics(actor.workspaceId)).find((m) => m.slug === String(slug));
  if (!metric) throw new Forbidden();
  return metricSetupFor(actor, metric.id);
}
