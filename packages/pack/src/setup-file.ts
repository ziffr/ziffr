// The Set-up File format, ziffr.setup/1 (spec 0135; GLOSSARY: Set-up File, Pack, Position, Repeat, Contact, Submitter,
// Share): one JSON file that says everything about setting up a Workspace. Its structure part is a Starter Kit, unchanged
// (checked by checkPack, not here); the rest is what a Starter Kit cannot hold, since it names people. This module holds
// the published JSON Schema and the rules that need no Workspace. What depends on the Workspace is in the core.
// Security: the file is untrusted input. It is bounded in size and depth, unknown fields are refused, every key is held
// in a Map or Set (never used as an object's property), and nothing in it is run.
import { PLAIN } from "./file-text.js";
import { checkFormat, parseJson, type Problem, type Schema } from "./json-check.js";

/** The format and its version. */
export const SETUP_FORMAT = "ziffr.setup/1";

/** The limits of a Set-up File: bytes and nesting of the whole file, and how many entries its lists take. */
export const SETUP_LIMITS = { bytes: 1_048_576, depth: 24, people: 200, metrics: 200, groups: 40, rows: 2000, list: 500, requirements: 500 } as const;

const text = (max: number, description?: string): Schema => ({ type: "string", minLength: 1, maxLength: max, pattern: PLAIN, ...(description ? { description } : {}) });
const prose = (max: number, description?: string): Schema => ({ type: "string", maxLength: max, ...(description ? { description } : {}) });
const list = (items: Schema, max: number, description?: string): Schema => ({ type: "array", items, maxItems: max, ...(description ? { description } : {}) });
const object = (properties: Record<string, Schema>, required: string[] = [], description?: string): Schema => ({ type: "object", properties, additionalProperties: false, ...(required.length ? { required } : {}), ...(description ? { description } : {}) });
const whole = (minimum: number, maximum: number, description?: string): Schema => ({ type: "integer", minimum, maximum, ...(description ? { description } : {}) });
const one = (values: (string | number)[], description?: string): Schema => ({ type: "string", enum: values, ...(description ? { description } : {}) });
const number: Schema = { type: "number", minimum: -1e15, maximum: 1e15 };

// A key of a Starter Kit's Position, Repeat, Metric, dashboard or Workflow, as the guided set-up accepts it.
const KIT_KEY: Schema = { type: "string", pattern: "^[a-z][a-z0-9-]{0,39}$", description: "a key of the Starter Kit: lower-case letters, digits and hyphens" };
const PERSON_KEY: Schema = { type: "string", pattern: "^[a-z][a-z0-9_-]{0,39}$", description: "a person's key: lower-case letters, digits, hyphens and underscores" };
const PERSON_REF = text(40, "The key of a person in “people”, or “me” for the person setting up.");
const METRIC_REF = text(120, "A Metric: its key in the Starter Kit or in “metrics”, or the slug of one that exists.");
const PERIOD_DAY: Schema = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "a day written YYYY-MM-DD: the period's first day (a week starts on Monday; quarters and years follow the business year)" };
const PERIODS = ["day", "week", "month", "quarter", "year"];
const ROLES = ["viewer", "editor"];
/** A place in the file as a coverage line names it, such as kit.contents.metrics[0]. */
const PLACE = "^[A-Za-z][A-Za-z_]*(\\[\\d{1,4}\\])?(\\.[A-Za-z][A-Za-z_0-9]*(\\[\\d{1,4}\\])?)*$";
const COVERAGE = object({
  ref: { type: "string", pattern: "^S[1-9]\\d{0,2}$", description: "a sentence by its place in “sentences”, from S1" },
  results: { type: "array", items: { type: "string", maxLength: 120, pattern: PLACE }, minItems: 1, maxItems: 20, description: "Where the file sets it up." },
  yours: text(1000, "A step the person takes."),
  gap: text(1000, "Why it cannot be set up."),
}, ["ref"], "One sentence: “results”, “yours” or “gap”.");
const SOURCES = ["web_form", "mail", "slack", "teams", "telegram", "whatsapp", "api"];

const WORKSPACE = object({
  timeZone: text(64, "An IANA time zone, such as Europe/Berlin."),
  weekStart: one(["monday", "sunday"]),
  yearStartMonth: whole(1, 12),
  askingHour: whole(0, 23),
  numberStyle: one(["1,234.5", "1.234,5", "1 234,5", "1'234.5"]),
  answerLanguages: { type: "array", items: text(8), minItems: 1, maxItems: 10, uniqueItems: true },
  quickAdd: { type: "boolean" },
  profile: object({ industry: text(60), segment: text(60), country: text(60), currency: text(8), employeeBand: text(30), revenueBand: text(30) }, [], "About your business."),
}, [], "Workspace settings.");

const KIT = object({
  file: { type: "object", description: "A Starter Kit of your own (ziffr.pack), unchanged." },
  ref: object({ included: text(100), marketplace: text(100), version: text(20), install: whole(1, 1e15) }, [], "One Ziffr includes, the Marketplace offers or the Workspace has installed."),
}, [], "One Starter Kit: either “file” or “ref”.");

const METRIC = object({
  key: PERSON_KEY,
  name: text(120),
  description: prose(2000), calculation_note: prose(2000),
  other_names: list(text(60), 10),
  unit: prose(20), unit_position: one(["before", "after"]),
  format: one(["number", "currency", "percent"]),
  decimals: whole(0, 6),
  period: one(PERIODS),
  submission_rule: one(["reject", "overwrite", "add", "keep_both"]),
  polarity: one(["higher", "lower", "target"]),
  aggregation: one(["sum", "average", "last", "none"]),
  kind: one(["number", "rating"]),
  scale: { oneOf: [one(["1-10", "1-5", "1-4", "1-4-status", "yes-maybe-no", "yes-no"]), list(object({ label: text(40), value: { oneOf: [{ type: "number", minimum: 0, maximum: 1000 }, { type: "null" }] } }, ["label", "value"]), 12)] },
  target_min: number, target_max: number, allowed_min: number, allowed_max: number,
  ask_for_note: one(["always", "off_target_or_unusual", "never"]),
  accepts_future_periods: { type: "boolean" },
  sources: { type: "array", items: one(SOURCES), minItems: 1, maxItems: SOURCES.length, uniqueItems: true },
  tags: list(text(32), 10),
  formula: text(500),
}, ["key", "name"], "A Metric beside the Starter Kit's, with the fields of create_metric.");

const CHOICES = object({
  lines: list(object({ repeat: KIT_KEY, name: text(240), person: PERSON_REF, others: list(object({ position: KIT_KEY, person: PERSON_REF }, ["position", "person"]), 20) }, ["repeat"]), 250),
  who: list(object({ position: KIT_KEY, person: PERSON_REF }, ["position", "person"]), 20, "Who holds each Position."),
  providers: list(PERSON_REF, 20, "Who provides the numbers no Position submits."),
  numbers: list(object({ metric: KIT_KEY, line: whole(0, 249, "Counts the lines of the Metric's Repeat from 0."), value: number }, ["metric", "value"]), 600, "Numbers asked at set-up."),
  source: one(["typed", "system"]),
}, [], "The answers of the guided Starter Kit set-up.");

const POINT = object({ metric: METRIC_REF, line: text(80), period: PERIOD_DAY, value: number }, ["metric", "period", "value"]);
const BREAKDOWN = list(object({ label: text(200), value: number, parent: text(200) }, ["label", "value"]), 200);

/** The JSON Schema of ziffr.setup/1, published as docs/reference/setup.schema.json. */
export const SETUP_SCHEMA: Schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://ziffr.net/schemas/ziffr.setup-1.json",
  title: "Ziffr Set-up File (ziffr.setup/1)",
  description: "Everything about setting up a Workspace in one file of at most 1 MiB. Every section is optional; an unknown field is refused.",
  ...object({
    format: { const: SETUP_FORMAT, description: "The format and its version." },
    brief: object({ sentences: list(text(1000), SETUP_LIMITS.requirements, "Requirements, numbered by their place."), openQuestions: list(text(1000), SETUP_LIMITS.requirements), coverage: list(COVERAGE, SETUP_LIMITS.requirements, "Ties each sentence to the file.") }, [], "What was meant, for a later session. Ziffr keeps it and does nothing with it."),
    workspace: WORKSPACE,
    kit: KIT,
    metrics: list(METRIC, SETUP_LIMITS.metrics),
    existing: list(object({ metric: METRIC_REF, use: text(120, "The slug of the Metric to use."), make: { type: "boolean", const: true } }, ["metric"]), SETUP_LIMITS.metrics, "What to do where a Metric with the same name exists: “use” it or “make” a new one."),
    people: list(object({ key: PERSON_KEY, name: text(80), email: { type: "string", minLength: 3, maxLength: 254 }, as: one(["member", "guest", "contact"]) }, ["key", "name", "email", "as"]), SETUP_LIMITS.people),
    choices: CHOICES,
    workflows: list(object({ workflow: KIT_KEY, metrics: { type: "array", items: KIT_KEY, minItems: 1, maxItems: SETUP_LIMITS.metrics } }, ["workflow", "metrics"]), 50, "Which Workflow of the Starter Kit takes which of its Metrics; a Metric of a Repeat means all its lines."),
    dashboards: list(object({
      template: text(120, "A Dashboard Template you may use: its id or name."),
      fills: { type: "array", items: { type: "array", items: METRIC_REF, minItems: 1, maxItems: 50 }, minItems: 1, maxItems: 20, description: "One entry per Slot, in order." },
      name: text(120),
      theme: text(120, "A Theme of the Workspace or one the Starter Kit brings, by name."),
    }, ["template", "fills"]), 20, "Dashboards made from a Dashboard Template."),
    groups: list(object({ name: text(40), people: list(PERSON_REF, SETUP_LIMITS.people) }, ["name"]), SETUP_LIMITS.groups),
    submitters: list(object({ metric: METRIC_REF, line: text(80), people: list(PERSON_REF, 20) }, ["metric", "people"]), SETUP_LIMITS.list),
    standIns: list(object({ metric: METRIC_REF, line: text(80), person: PERSON_REF, standIn: PERSON_REF }, ["metric", "person", "standIn"]), SETUP_LIMITS.list),
    schedules: list(object({
      workflow: text(120, "A Workflow: its key in the Starter Kit, or the id of one of yours."),
      metrics: list(METRIC_REF, SETUP_LIMITS.metrics),
      every: one(["day", "weekday", "week", "month", "quarter", "year"]),
      days: { type: "array", items: whole(0, 6), minItems: 1, maxItems: 7, uniqueItems: true, description: "For “week”: 0 is Sunday." },
      hour: whole(0, 23),
    }, []), 100, "When people are asked."),
    hierarchies: list(object({ name: text(80), items: list(object({ key: PERSON_KEY, name: text(120), parent: PERSON_KEY, owner: PERSON_REF, metrics: list(METRIC_REF, 50) }, ["key", "name"]), SETUP_LIMITS.list) }, ["name", "items"]), 10),
    feeds: list(object({ name: text(80), mode: one(["events", "state"]), metrics: list(METRIC_REF, 50) }, ["name"]), 20),
    history: list(object({ metric: METRIC_REF, line: text(80), period: PERIOD_DAY, value: number, breakdown: BREAKDOWN, note: prose(1000) }, ["metric", "period", "value"]), SETUP_LIMITS.rows, "Past values. Only values the person gave; an empty period is left out."),
    targets: list(POINT, SETUP_LIMITS.rows),
    projections: list(POINT, SETUP_LIMITS.rows),
    shares: list(object({ metric: METRIC_REF, dashboard: text(120, "A dashboard: its key in the Starter Kit, or the id of one that exists."), with: text(40, "A person's key or a Group's name."), as: one(ROLES) }, ["with", "as"]), SETUP_LIMITS.list),
    home: object({ dashboard: text(120), pinned: list(METRIC_REF, 50) }, [], "The home dashboard and pinned Metrics of the person setting up."),
    alerts: list(object({
      metric: METRIC_REF, line: text(80),
      condition: object({ kind: one(["share_of_target", "at_or_above", "below", "changed_more", "missing_after_due"]), share: number, value: number }, ["kind"]),
      delivery: one(["usual", "email", "slack", "teams", "telegram"]),
      includeUnapproved: { type: "boolean" },
    }, ["metric", "condition"]), 20, "Alerts for the person setting up."),
    askNow: { type: "boolean", description: "Send first requests at once. Without it people are asked at the next run." },
  }, ["format"]),
};

/** A person of a Set-up File. */
export type SetupPersonEntry = { key: string; name: string; email: string; as: "member" | "guest" | "contact" };
/** The answers of the guided set-up, people named by their key or "me". */
export type SetupChoices = {
  lines?: { repeat: string; name?: string; person?: string; others?: { position: string; person: string }[] }[];
  who?: { position: string; person: string }[];
  providers?: string[];
  numbers?: { metric: string; line?: number; value: number }[];
  source?: "typed" | "system";
};
/** One value of a period: past value, target or Projection. */
export type SetupPoint = { metric: string; line?: string; period: string; value: number };
/** A Set-up File that passed the checks of this module. */
export type SetupFile = {
  format: typeof SETUP_FORMAT;
  brief?: { sentences?: string[]; openQuestions?: string[]; coverage?: { ref: string; results?: string[]; yours?: string; gap?: string }[] };
  workflows?: { workflow: string; metrics: string[] }[];
  dashboards?: { template: string; fills: string[][]; name?: string; theme?: string }[];
  workspace?: { timeZone?: string; weekStart?: "monday" | "sunday"; yearStartMonth?: number; askingHour?: number; numberStyle?: string; answerLanguages?: string[]; quickAdd?: boolean; profile?: Record<string, string> };
  kit?: { file?: Record<string, unknown>; ref?: { included?: string; marketplace?: string; version?: string; install?: number } };
  metrics?: { key: string; name: string; kind?: "number" | "rating"; scale?: unknown; formula?: string }[];
  existing?: { metric: string; use?: string; make?: true }[];
  people?: SetupPersonEntry[];
  choices?: SetupChoices;
  groups?: { name: string; people?: string[] }[];
  submitters?: { metric: string; line?: string; people: string[] }[];
  standIns?: { metric: string; line?: string; person: string; standIn: string }[];
  schedules?: { workflow?: string; metrics?: string[]; every?: string; days?: number[]; hour?: number }[];
  hierarchies?: { name: string; items: { key: string; name: string; parent?: string; owner?: string; metrics?: string[] }[] }[];
  feeds?: { name: string; mode?: "events" | "state"; metrics?: string[] }[];
  history?: (SetupPoint & { breakdown?: { label: string; value: number; parent?: string }[]; note?: string })[];
  targets?: SetupPoint[];
  projections?: SetupPoint[];
  shares?: { metric?: string; dashboard?: string; with: string; as: "viewer" | "editor" }[];
  home?: { dashboard?: string; pinned?: string[] };
  alerts?: { metric: string; line?: string; condition: { kind: string; share?: number; value?: number } }[];
  askNow?: boolean;
};

/** The result of reading a Set-up File: the file, or every problem found with its path. */
export type SetupParse = { ok: true; file: SetupFile } | { ok: false; problems: Problem[] };

/** An address as the file's people are compared. */
const address = (email: string) => email.trim().toLowerCase();

function isTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return /^[A-Za-z]/.test(zone);
  } catch {
    return false;
  }
}

const realDay = (day: string) => new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) === day;
const isDay = (day: string) => !Number.isNaN(Date.parse(`${day}T00:00:00Z`)) && realDay(day);

/** What the file holds at a place, or undefined. Only own fields and list entries are followed. "kit.contents" means
 * the contents of the Starter Kit in the file. */
function placeAt(f: SetupFile, place: string): unknown {
  let at: unknown = f;
  for (const part of place.replace(/^kit\.contents(?=[.[]|$)/, "kit.file.contents").match(/[^.[\]]+/g) ?? []) {
    if (typeof at !== "object" || at === null || !Object.hasOwn(at, part)) return undefined;
    at = (at as Record<string, unknown>)[part];
  }
  return at;
}

/** Each sentence of the brief has one line, and each line points at something. The contents of a Starter Kit named by
 * reference are not in the file: the check in the Workspace looks there. */
function coverage(f: SetupFile, at: (path: string, message: string) => void) {
  const sentences = f.brief?.sentences ?? [];
  const covered = new Set<string>();
  (f.brief?.coverage ?? []).forEach((c, i) => {
    const here = `brief.coverage[${i}]`;
    if (Number(c.ref.slice(1)) > sentences.length) at(`${here}.ref`, `names ${c.ref}, and the brief has no such sentence.`);
    else if (covered.has(c.ref)) at(`${here}.ref`, `${c.ref} has a line already.`);
    covered.add(c.ref);
    if ([c.results, c.yours, c.gap].filter((x) => x !== undefined).length !== 1) at(here, "says one of “results”, “yours” or “gap”.");
    (c.results ?? []).forEach((place, k) => {
      if (f.kit?.ref && /^kit\.contents[.[]/.test(place)) return;
      if (place === "brief" || place.startsWith("brief.") || placeAt(f, place) === undefined) at(`${here}.results[${k}]`, "points at nothing in the file.");
    });
  });
  sentences.forEach((_, i) => {
    if (!covered.has(`S${i + 1}`)) at(`brief.sentences[${i}]`, `S${i + 1} has no line in “brief.coverage”: say its results, a step of yours or a gap.`);
  });
}

/** What the schema cannot say: keys unique, people named only where listed, exactly-one rules and real days. */
function meaning(f: SetupFile, at: (path: string, message: string) => void) {
  const keys = new Set<string>();
  const addresses = new Set<string>();
  (f.people ?? []).forEach((p, i) => {
    if (p.key === "me") at(`people[${i}].key`, "“me” already stands for the person setting up: use another key.");
    else if (keys.has(p.key)) at(`people[${i}].key`, `“${p.key}” is used already: every person needs a key of their own.`);
    keys.add(p.key);
    const email = address(p.email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) at(`people[${i}].email`, "is not an email address.");
    else if (addresses.has(email)) at(`people[${i}].email`, "is listed for two people.");
    addresses.add(email);
  });
  const person = (path: string, ref: string | undefined) => {
    if (ref !== undefined && ref !== "me" && !keys.has(ref)) at(path, `names “${ref}”, who is not in “people”.`);
  };

  if (f.workspace?.timeZone !== undefined && !isTimeZone(f.workspace.timeZone)) at("workspace.timeZone", "is not a time zone, such as Europe/Berlin.");
  if (f.kit) {
    if ((f.kit.file === undefined) === (f.kit.ref === undefined)) at("kit", "needs either “file” or “ref”.");
    const r = f.kit.ref;
    if (r) {
      const kinds = [r.included, r.marketplace, r.install].filter((x) => x !== undefined).length;
      if (kinds !== 1 || (r.marketplace === undefined) !== (r.version === undefined)) at("kit.ref", "names one Starter Kit: “included”, “marketplace” with “version”, or “install”.");
    }
  }
  if (f.choices && !f.kit) at("choices", "answers the questions of a Starter Kit, and the file has none.");
  (f.choices?.lines ?? []).forEach((l, i) => {
    person(`choices.lines[${i}].person`, l.person);
    (l.others ?? []).forEach((o, j) => person(`choices.lines[${i}].others[${j}].person`, o.person));
  });
  (f.choices?.who ?? []).forEach((w, i) => person(`choices.who[${i}].person`, w.person));
  (f.choices?.providers ?? []).forEach((p, i) => person(`choices.providers[${i}]`, p));

  if (f.workflows?.length && !f.kit) at("workflows", "names Workflows of a Starter Kit, and the file has none.");
  const flows = new Set<string>();
  const taken = new Set<string>();
  (f.workflows ?? []).forEach((w, i) => {
    if (flows.has(w.workflow)) at(`workflows[${i}].workflow`, `“${w.workflow}” is listed twice.`);
    flows.add(w.workflow);
    w.metrics.forEach((m, j) => {
      if (taken.has(m)) at(`workflows[${i}].metrics[${j}]`, `“${m}” is named already: a Metric goes to one Workflow.`);
      taken.add(m);
    });
  });
  coverage(f, at);

  const own = new Set<string>();
  (f.metrics ?? []).forEach((m, i) => {
    if (own.has(m.key)) at(`metrics[${i}].key`, `“${m.key}” is used already.`);
    own.add(m.key);
    if ((m.kind === "rating") !== (m.scale !== undefined)) at(`metrics[${i}].scale`, "A Rating needs a “scale”, and only a Rating has one.");
  });
  const decided = new Set<string>();
  (f.existing ?? []).forEach((e, i) => {
    if (decided.has(e.metric)) at(`existing[${i}].metric`, `“${e.metric}” is listed twice.`);
    decided.add(e.metric);
    if ((e.use === undefined) === (e.make === undefined)) at(`existing[${i}]`, "says either “use” with a slug or “make”: true.");
  });

  const groups = new Set<string>();
  (f.groups ?? []).forEach((g, i) => {
    const name = g.name.trim().toLowerCase();
    if (groups.has(name)) at(`groups[${i}].name`, "is used by another Group of this file.");
    groups.add(name);
    (g.people ?? []).forEach((p, j) => person(`groups[${i}].people[${j}]`, p));
  });
  (f.submitters ?? []).forEach((s, i) => s.people.forEach((p, j) => person(`submitters[${i}].people[${j}]`, p)));
  (f.standIns ?? []).forEach((s, i) => {
    person(`standIns[${i}].person`, s.person);
    person(`standIns[${i}].standIn`, s.standIn);
    if (s.person === s.standIn) at(`standIns[${i}].standIn`, "is the same person they stand in for.");
  });
  (f.schedules ?? []).forEach((s, i) => {
    if ((s.workflow === undefined) === (s.metrics === undefined)) at(`schedules[${i}]`, "names either a “workflow” or “metrics”.");
  });
  (f.hierarchies ?? []).forEach((h, i) => {
    const items = new Set(h.items.map((x) => x.key));
    const seen = new Set<string>();
    h.items.forEach((x, j) => {
      const here = `hierarchies[${i}].items[${j}]`;
      if (seen.has(x.key)) at(`${here}.key`, `“${x.key}” is used already.`);
      seen.add(x.key);
      if (x.parent !== undefined && (x.parent === x.key || !items.has(x.parent))) at(`${here}.parent`, "names no other item of this Hierarchy.");
      person(`${here}.owner`, x.owner);
    });
  });
  for (const section of ["history", "targets", "projections"] as const) {
    const once = new Set<string>();
    (f[section] ?? []).forEach((p, i) => {
      if (!isDay(p.period)) at(`${section}[${i}].period`, "is not a day of the calendar.");
      const one = JSON.stringify([p.metric, p.line ?? "", p.period]);
      if (once.has(one)) at(`${section}[${i}]`, "gives the same Metric and period a second time.");
      once.add(one);
    });
  }
  (f.shares ?? []).forEach((s, i) => {
    if ((s.metric === undefined) === (s.dashboard === undefined)) at(`shares[${i}]`, "shares either a “metric” or a “dashboard”.");
  });
  (f.alerts ?? []).forEach((a, i) => {
    const { kind, share, value } = a.condition;
    const needs = kind === "share_of_target" || kind === "changed_more" ? "share" : kind === "missing_after_due" ? null : "value";
    if (needs === "share" && (share === undefined || share < 1 || share > 1000)) at(`alerts[${i}].condition.share`, "is a share in per cent, 1 to 1,000.");
    if (needs === "value" && value === undefined) at(`alerts[${i}].condition.value`, "is needed for this condition.");
  });
}

/** Holds a value already read from JSON to ziffr.setup/1. */
export function checkSetupValue(value: unknown, lines: Map<string, number> = new Map()): SetupParse {
  const res = checkFormat<SetupFile>({ family: "ziffr.setup", reads: [SETUP_FORMAT], schema: SETUP_SCHEMA, meaning }, value, lines);
  return res.ok ? { ok: true, file: res.value } : res;
}

/** Reads a Set-up File's text: size and depth first, then the schema, then the rules that need no Workspace. */
export function parseSetupFile(textIn: string): SetupParse {
  // The check names paths, not lines, so none is noted.
  const parsed = parseJson(textIn, { maxBytes: SETUP_LIMITS.bytes, maxDepth: SETUP_LIMITS.depth, lines: false });
  return parsed.ok ? checkSetupValue(parsed.value, parsed.lines) : parsed;
}
