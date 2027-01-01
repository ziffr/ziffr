// What a Metric is set up to do, in plain words (GLOSSARY: Metric, In-period Aggregation, Submitter, Workflow, Alert, Share,
// Retention): how often it is counted, what a second value does, who is asked and by which way, who sees it, its
// target, Alert and Workflow. One summary for the Metric's page ("What you set up", then "How this Metric works") and
// for an assistant's answer after it made one (create_metric), so both say the same.
//
// Visibility is the product: every line is read for the person asking and says only what they may already see. A
// Metric they may not see is Forbidden. Who was asked is the Metric's owner's alone (they sent the requests); everyone
// else is told the names of Submitters only as the Metric's page shows them (a Guest sees nobody but themselves) and
// the people who see the Metric only as far as the sharing panel shows them. Alerts are the asking person's own.
//
// Two texts per line. The screen's `text` speaks to the viewer as "you" and names other people plainly (the screen
// escapes them). The assistant's `text` keeps Ziffr's sentences fixed and puts every word other people wrote (Metric,
// Workflow, Feed and people's names, the unit) inside quotes, cleaned and cut by `quoted`, so it reads as data and never
// as an instruction.
import { choiceOf } from "./metric-choices";
import { tokenFacts } from "./access";
import { metricRow } from "./workspace-data";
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
export type SetupLine = { id: "counted" | "second_value" | "asked" | "submitters" | "waiting" | "sees" | "unit" | "target" | "alerts" | "workflow" | "next_step" | "retention"; label: string; text: string };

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

/** Words other people wrote, for the assistant's text: in quotes, without quote marks, line breaks or control characters, cut to 80. */
export const quoted = (s: string) => `“${s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029"“”„‟«»]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80)}”`;
/** A person in a line: their name, and whether it is the viewer. */
export type Party = { name: string; self: boolean; /** A Feed, not a person. */ system?: boolean; /** Named, not asked yet (GLOSSARY: Waiting Submitter). */ waits?: boolean };
/** Parties as words: for the screen the viewer is "you" (first) and the others plain; for the assistant every name is quoted. */
const partyWords = (all: Party[], say: boolean) => (say ? all.map((p) => quoted(p.name)) : [...all.filter((p) => p.self).map(() => "you"), ...all.filter((p) => !p.self).map((p) => p.name)]);

const list = (words: string[]) => (words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
const names = (all: string[]) => list(all.length > NAMES_MAX ? [...all.slice(0, NAMES_MAX), `${all.length - NAMES_MAX} more`] : all);

/** Who of the Metric's Submitters this person may see, by name: as the Metric's page shows them. Not their stand-ins. The caller has checked that the person sees the Metric. */
export async function submittersSeen(actor: Actor, metric: Pick<Metric, "id">): Promise<Party[]> {
  const tokens = (await tokenFacts(actor.workspaceId)).filter((t) => t.metric_id === metric.id && !t.stands_in_for);
  const ids = [...new Set(tokens.map((t) => t.submitter_id as string))];
  if (!ids.length) return [];
  // A Guest is shown nobody but themselves (peopleFor), and no Feed.
  const [people, { data: feeds }, { data: waiting, error }] = await Promise.all([
    peopleFor(actor),
    actor.role === "guest" ? Promise.resolve({ data: [] }) : db().from("feeds").select("person_id, name").eq("workspace_id", actor.workspaceId).in("person_id", ids),
    db().from("waiting_submitters").select("person_id").eq("metric_id", metric.id).eq("workspace_id", actor.workspaceId),
  ]);
  if (error) throw new Error("Who is waiting could not be read.");
  const waits = new Set((waiting ?? []).map((w) => w.person_id as string));
  const feed = new Map((feeds ?? []).map((f) => [f.person_id as string, f.name as string]));
  const person = new Map(people.map((p) => [p.id, p.name]));
  return ids.flatMap((id): Party[] => (feed.has(id) ? [{ name: feed.get(id)!, self: id === actor.personId, system: true }] : person.has(id) ? [{ name: person.get(id)!, self: id === actor.personId, ...(waits.has(id) ? { waits: true } : {}) }] : [])).sort((a, b) => a.name.localeCompare(b.name));
}

/** Who sees the Metric and why, from the sharing panel's own answer: the owner, and those it is shared with or through a Group.
 * Only for its Metric Owner and the Workspace Owners; anyone else is told only that it is shared with them: no names, no counts. */
async function whoSees(actor: Actor, metric: Pick<Metric, "id" | "owner_id">): Promise<{ screen: string; say: string }> {
  // The rule of maySeeMetricAccess on what the page has already read: the Metric is one the actor sees, and the role is
  // this request's. Asking again would cost reads on every Metric page.
  const may = actor.role !== "guest" && (metric.owner_id === actor.personId || actor.role === "owner");
  const a = may ? await audience(actor.workspaceId, "metric", metric.id, actor.personId, actor.role) : null;
  if (!a) return { screen: "It is shared with you.", say: "It is shared with the person asking." };
  const people = new Map((await peopleFor(actor)).map((p) => [p.id, p.name]));
  const ownerName = people.get(a.owner) ?? "its owner";
  const mine = a.owner === actor.personId;
  const shared = a.people.filter((p) => p.person !== a.owner).flatMap((p) => {
    const how = p.how.filter((h) => h.startsWith("shared as") || h.includes(" through ")).map((h) => h.replace(/^shared as /, "").replace(/ through .*$/, ""));
    return how.length && people.has(p.person) ? [{ name: people.get(p.person)!, self: p.person === actor.personId, role: how.includes("Editor") ? "Editor" : "Viewer" }] : [];
  });
  const screenList = names([...shared.filter((p) => p.self), ...shared.filter((p) => !p.self)].map((p) => `${p.self ? "you" : p.name} (${p.role})`));
  const sayList = names(shared.map((p) => `${quoted(p.name)} (${p.role})`));
  const screenOwner = mine ? "You own it" : `${ownerName} owns it`;
  const sayOwner = mine ? "The person asking owns it" : `${quoted(ownerName)} owns it`;
  return {
    screen: shared.length ? `${screenOwner}. It is shared with ${screenList}.` : `${screenOwner} and ${mine ? "have" : "has"} not shared it with anyone yet.`,
    say: shared.length ? `${sayOwner}. It is shared with ${sayList}.` : `${sayOwner} and has not shared it with anyone yet.`,
  };
}

/** The Metric's setup for someone who sees it; Forbidden for anyone else. Needs `metrics:read` for a key. */
export async function metricSetupFor(actor: Actor | KeyActor, metricId: number): Promise<MetricSetup> {
  assertScope(actor, "metrics:read");
  const ws = actor.workspaceId;
  const metrics = await getMetrics(ws);
  const metric = metrics.find((m) => m.id === metricId);
  if (!metric || !(await visibleMetricIds(ws, actor.personId, metrics)).has(metric.id)) throw new Forbidden();
  const lines: SetupLine[] = [];
  const says: string[] = [];
  // `text` is for the screen (you), `say` for the assistant (names quoted); the same when no name is in it.
  const add = (id: SetupLine["id"], label: string, text: string, say: string = text) => { lines.push({ id, label, text }); says.push(say); };
  const calculated = Boolean(metric.formula);
  const unit = UNIT[metric.period];
  const owner = metric.owner_id === actor.personId;

  add("counted", "How often", `${metric.name} is counted ${EVERY[metric.period]}.`, `${quoted(metric.name)} is counted ${EVERY[metric.period]}.`);

  const { data: row } = await metricRow(ws, metric.id);
  const workflowId = (row?.workflow_id as number | null) ?? null;
  const w = workflowId === null || calculated ? null : await openWorkflowRow(ws, (await db().from("workflows").select("id, name, config").eq("id", workflowId).eq("workspace_id", ws).maybeSingle()).data);
  const config = w ? (w.config as WorkflowConfig) : null;

  if (calculated) {
    add("asked", "Who is asked", "Nobody is asked for it: it is worked out from other Metrics whenever they have values.");
  } else {
    // What a second value for the same period does (GLOSSARY: In-period Aggregation).
    const second = {
      reject: `Only the first value for a ${unit} counts; a second one is refused.`,
      overwrite: `A newer value for the same ${unit} replaces the older one.`,
      add: w ? `Several values in one ${unit} are added up; the total shows “so far” until the ${unit} is closed.` : `Several values in one ${unit} are added up.`,
      keep_both: `Every value for a ${unit} is kept, the older ones beside the newest.`,
      average: `Every value for a ${unit} counts: the ${unit} shows their average.`,
      min: `Every value for a ${unit} counts: the ${unit} shows the lowest.`,
      max: `Every value for a ${unit} counts: the ${unit} shows the highest.`,
    }[choiceOf(metric)];
    add("second_value", "A second value", second);

    // Only the owner, who sent the requests, is told who was asked; an Editor, a Viewer or a Guest never is.
    const named = await submittersSeen(actor as Actor, metric);
    // Somebody not asked yet has no way to send a value, so no line says they are asked or may send one.
    const submitters = named.filter((p) => !p.waits);
    const waiting = named.filter((p) => p.waits);
    const ways = WAYS.filter((x) => metric.sources.includes(x)).map((x) => WAY_WORD[x]);
    // Which way values may come in, for a line about someone's own way ("your") or about others ("a").
    const chat = metric.sources.some((x) => x === "slack" || x === "teams" || x === "telegram" || x === "whatsapp");
    const answers = (own: boolean) => list([...(metric.sources.includes("web_form") ? [own ? "your personal form link" : "a personal form link"] : []), ...(metric.sources.includes("mail") ? ["email"] : []), ...(chat ? ["chat apps"] : []), ...(metric.sources.includes("api") ? ["a program"] : [])]);
    const self = submitters.some((p) => p.self);
    const cap = (t: string) => t.replace(/^./, (c) => c.toUpperCase());
    if (owner) {
      const askedLine = (say: boolean) => {
        const who = partyWords(submitters, say);
        return cap(`${list(who)} ${who.length === 1 && !(self && !say) ? "is" : "are"} asked ${EVERY[metric.period]}${ways.length ? ` by ${list(ways)}` : ""}.`);
      };
      if (!named.length) add("asked", "Who is asked", "Nobody is asked yet: add Submitters under Who submits on the Settings tab.");
      else if (!submitters.length) add("asked", "Who is asked", "Nobody is asked yet.");
      else if (!w) add("asked", "Who is asked", `Nobody is asked on a schedule yet. A Workflow asks someone ${EVERY[metric.period]}: add one to start.`);
      else add("asked", "Who is asked", askedLine(false), askedLine(true));
    }
    if (submitters.length) {
      const line = (say: boolean) => {
        if (!say && self && submitters.length === 1) return `You can send values${answers(true) ? ` by ${answers(true)}` : ""}.`;
        return `${cap(list(partyWords(submitters, say)))} may send values${answers(false) ? ` by ${answers(false)}` : ""}.`;
      };
      add("submitters", "Who may submit", line(false), line(true));
    } else if (!owner) add("submitters", "Who may submit", answers(false) ? `Values can come in by ${answers(false)}.` : "No way to send values is open.");
    // Who waits is the owner's and the Editors' to know, as on the Metric's page; others are simply not told of them.
    if (waiting.length && "role" in actor && (await canEditMetric(actor as Actor, metric.id))) {
      const line = (say: boolean) => `${cap(list(partyWords(waiting, say)))} ${waiting.length === 1 ? "is" : "are"} not asked yet. Who submits on the Settings tab says why.`;
      add("waiting", "Not asked yet", line(false), line(true));
    }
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
    add("workflow", "Workflow", `It follows the Workflow “${w.name}”. ${bits.join(" ")}`, `It follows the Workflow ${quoted(w.name)}. ${bits.join(" ")}`);
  }

  const seen = await whoSees(actor as Actor, metric);
  add("sees", "Who sees it", seen.screen, seen.say);

  const style = await workspaceNumberStyle(actor);
  const places = metric.decimals === 0 ? "whole numbers" : `with ${metric.decimals} ${metric.decimals === 1 ? "decimal" : "decimals"}`;
  const shown = (place: string) => (!metric.unit && metric.decimals === 0 ? `Shown as whole numbers${metric.format === "percent" ? " (percent)" : ""}.` : `Shown ${place}${metric.format === "percent" ? " (percent)" : ""}, ${places}.`);
  add("unit", "Unit", shown(metric.unit ? `in ${metric.unit}` : "as plain numbers"), shown(metric.unit ? `in ${quoted(metric.unit)}` : "as plain numbers"));

  const targetSeries = ((await getSeriesValues(ws, [metric.id])).targets[metric.id] ?? []).length > 0;
  // The target as words, for the screen with the Metric's own unit, and for the assistant with the unit quoted as data (a unit is typed by a person).
  const rangeWith = (n: (v: number) => string): string | null => metric.target_min !== null && metric.target_max !== null ? `between ${n(metric.target_min)} and ${n(metric.target_max)}` : metric.target_min !== null ? `at least ${n(metric.target_min)}` : metric.target_max !== null ? `at most ${n(metric.target_max)}` : null;
  const range = rangeWith((v) => formatValue(metric, v, style.style));
  const sayRange = rangeWith((v) => `${formatValue({ ...metric, unit: "" }, v, style.style)}${metric.unit ? ` ${quoted(metric.unit)}` : ""}`);
  const targetWords = (r: string | null) => `${r ? `The target is ${r}` : "It has a target for single periods"}${r && targetSeries ? ", and one for single periods" : ""}.`;
  if (range || targetSeries) add("target", "Target", targetWords(range), targetWords(sayRange));
  const alerts = (await listMyAlerts(actor as Actor, metric.id)).length;
  if (alerts) add("alerts", "Alerts", `You have ${alerts === 1 ? "an Alert" : `${alerts} Alerts`} on it.`);

  const stored = storedRetention(row?.retention);
  if (stored) add("retention", "Retention", `Values are kept ${stored.keep_months % 12 === 0 ? `${stored.keep_months / 12} ${stored.keep_months === 12 ? "year" : "years"}` : `${stored.keep_months} months`}, then ${stored.then === "delete" ? "deleted" : `condensed into ${stored.into}s`}.`);

  let next: MetricSetup["next_step"] = null;
  if (!range && !targetSeries && !alerts && !w) {
    add("next_step", "Next", "No target, Alert or Workflow yet.");
    if (await canEditMetric(actor as Actor, metric.id)) next = { label: "Add a target", tab: "targets" };
  }
  const text = [quoted(metric.name), ...says.map((t) => `- ${t.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ")}`), ...(next ? [`- You can add a target on its Targets tab.`] : [])].join("\n");
  return { name: metric.name, lines, text, next_step: next };
}

/** The same for a program or an assistant, by the Metric's slug. */
export async function metricSetupWithKey(actor: Actor | KeyActor, slug: string): Promise<MetricSetup> {
  assertScope(actor, "metrics:read");
  const metric = (await getMetrics(actor.workspaceId)).find((m) => m.slug === String(slug));
  if (!metric) throw new Forbidden();
  return metricSetupFor(actor, metric.id);
}
