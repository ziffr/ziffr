// Checking a Set-up File (spec 0135; GLOSSARY: Set-up File, Pack, Contact, Submitter, Share, Access Key): what is wrong
// in it, what a set-up would make and what exists already, which limits it would hit, which permissions the connection
// lacks, how it could be confirmed and what only a person can do. It writes nothing. A Starter Kit in it is checked by
// `checkPack` and by the guided set-up's own check (pack-start.ts `checkStartOf`), never by a copy of their rules.
// Who: Owners and Admins only, never in the demo. A key may ask when it holds "metrics:read", the scope under which it
// already lists the Workspace's Metrics, people and Groups: spec 0068 keeps setting up away from keys, and this sets
// nothing up.
// Security: the file is untrusted input (setup-file.ts bounds and checks it). Every id, slug and name is looked up in
// the actor's Workspace only, among what the actor may see; a Metric they cannot see reads as none. An address is only
// ever matched to say that a person the file names is here already: the answer carries the file's words for them, never
// a name, id or address that the Workspace holds. A key has no address matched at all (`mayCheckPeople`).
import { parseSetupFile, type SetupFile } from "@ziffr/pack/setup-file";
import { getGroups, getShares, visibleDashboards, visibleMetricIds } from "./access";
import { ALERTS_PER_METRIC } from "./alert-limits";
import { validCondition, type AlertCondition } from "./alert-rules";
import { AlertRefused, checkPossible, checkReachable, type AlertDelivery } from "./alerts";
import { assertScope, creatorOf, Forbidden, Refused, type Actor, type KeyActor, type Scope, ASSISTANT_SCOPES, SCOPE_LABEL } from "./actor";
import { issuer } from "./assistant-connections";
import { listDashboardTemplates } from "./dashboard-templates";
import { db } from "./db";
import { featureAccess } from "./feature-access";
import { yearStartOf } from "./fiscal-year";
import { checkFormula, type FormulaInput } from "./formula";
import { countingOrganisation } from "./guest-allowance";
import { ownerOrAdminHasOwnValue } from "./invite-gate";
import { assertOwnSeries, assertSeriesFitsRating, mayEditMetric, notAnEditor } from "./metrics";
import { checkAnswerLanguages } from "./numbers/languages";
import { outsideSeriesDays, periodStart, projectionOver, type Span, type YearStart } from "./periods";
import { checkPackValue } from "./pack";
import { previewOfChecked } from "./packs";
import { assertSetsUp, roomFor } from "./pack-setup-install";
import { checkStartOf, contactRoom, contextOf, fileSource, startSource, type PackStartRef, type Source } from "./pack-start";
import type { StartPlan } from "./pack-start-plan";
import { fills, startSelection, type StartChoices, type StartPerson } from "./pack-start-steps";
import { resolvePeopleAllowance } from "./people-allowance";
import { homeCards, MAX_HOME_CARDS, MAX_PINNED_METRICS } from "./pinned-metrics";
import { isPracticeWorkspace } from "./practice";
import { scaleFromChoice, scaleOf, stepsInWords, takesValue, type Scale } from "./rating-scale";
import { sendingLimit } from "./sending-limit";
import { ownedForSharing } from "./sharing";
import { trialEndsAt } from "./trials";
import type { Metric } from "./types";
import { getMetrics } from "./workspace-data";
import { checkProfile } from "./workspace-profile";
import { workflowSchedule } from "./workflows";

/** A problem or a limit: the place in the file and words that say what to do. */
export type SetupNote = { path: string; message: string };
/** Something the set-up would make, or that is here already. */
export type SetupThing = { path: string; kind: "metric" | "dashboard" | "workflow" | "deck" | "contact" | "invitation" | "person" | "group"; name: string; slug?: string };
/** What `check_setup` answers. */
export type SetupCheck = {
  /** True when there is neither a problem nor a limit in the way. */
  ok: boolean;
  problems: SetupNote[];
  will_make: SetupThing[];
  exists_already: SetupThing[];
  /** How many past values, targets, Projections, Shares and Alerts the file holds. */
  counts: { history: number; targets: number; projections: number; shares: number; alerts: number };
  limits: SetupNote[];
  /** Parts of the file that were not checked, and why. */
  not_checked: SetupNote[];
  /** What a set-up would do differently from what a part says, where the file's author cannot change it. */
  notes: SetupNote[];
  /** What the connection lacks for parts of the file; empty for a signed-in person. */
  permissions: { scope: Scope; label: string; path: string }[];
  rounds: {
    /** Why nothing can be confirmed through Ziffr yet. */
    note: string;
    /** The rounds a confirmation by voice would take, in order. */
    voice: { what: string; paths: string[] }[];
    screen_only: SetupNote[];
  };
  /** Steps only a person can do, with where to do them. */
  left_for_you: { path: string; step: string; link: string }[];
};

/** The most problems one answer names. */
const MOST = 100;
/** The most Metrics a round by voice reads out. */
const ROUND_METRICS = 10;
const NOT_YET = "Ziffr checks a Set-up File but cannot run it yet: nothing is confirmed by voice or on a screen. These are the rounds it will take; until then each part is made by hand or with the single tools.";

/** Whether the file's addresses may be matched against the Workspace: the one place that says so (#3609, the owner's
 * decision). A signed-in Owner or Admin may. A key only with "setup:apply", a scope that does not exist yet (specs
 * 0134 #3598 and 0135 #3615), so no key may: switch it on here. Where it may not, the answer is the same for an
 * address that is known and one that is not. */
const mayCheckPeople = (actor: Actor | KeyActor) => !actor.key;
const PEOPLE_NOT_CHECKED = "People were not checked: a connection needs the permission to run a set-up (“setup:apply”) for that, and it cannot be given yet. This answer says nothing about who is in the Workspace.";

const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
const empty = (): SetupCheck => ({
  ok: false, problems: [], will_make: [], exists_already: [], counts: { history: 0, targets: 0, projections: 0, shares: 0, alerts: 0 },
  limits: [], not_checked: [], notes: [], permissions: [], rounds: { note: NOT_YET, voice: [], screen_only: [] }, left_for_you: [],
});

/** The file as the caller sent it, a text or an object already read from JSON. */
function read(input: unknown): ReturnType<typeof parseSetupFile> {
  if (typeof input === "string") return parseSetupFile(input);
  let text: string;
  try {
    text = JSON.stringify(input) ?? "";
  } catch {
    return { ok: false, problems: [{ path: "", line: null, message: "The file is nested too deeply to be read." }] };
  }
  // Read again as a text, so an object is held to the same size and depth.
  return parseSetupFile(text);
}

type Check = SetupCheck & { problem: (path: string, message: string) => void };

/** The Starter Kit of the file as the guided set-up reads it, or null with its problems named. */
async function sourceOfKit(actor: Actor, kit: NonNullable<SetupFile["kit"]>, out: Check): Promise<Source | null> {
  try {
    if (kit.ref) return await startSource(actor, kit.ref as PackStartRef);
    const res = checkPackValue(kit.file);
    if (!res.ok) {
      for (const p of res.problems) out.problem(p.path ? `kit.file.${p.path}` : "kit.file", p.message);
      return null;
    }
    return await fileSource(actor, res.pack, await previewOfChecked(actor, res, { source: "upload", signed: false }));
  } catch (e) {
    if (!(e instanceof Forbidden) && !(e instanceof Refused)) throw e;
    out.problem(kit.ref ? "kit.ref" : "kit.file", e.message === "Forbidden" ? "There is no such Starter Kit here." : e.message);
    return null;
  }
}

/** The file's answers as the guided set-up takes them: a person is “me” or a name with an address. */
function startChoices(f: SetupFile): StartChoices {
  const people = new Map((f.people ?? []).map((p) => [p.key, p]));
  const person = (ref: string): StartPerson => {
    const p = people.get(ref);
    return p ? { who: "new", name: p.name, email: p.email } : { who: "me" };
  };
  const c = f.choices ?? {};
  return {
    ...(c.lines ? { lines: c.lines.map((l) => ({ repeat: l.repeat, ...(l.name === undefined ? {} : { name: l.name }), ...(l.person === undefined ? {} : { person: person(l.person) }), ...(l.others ? { others: l.others.map((o) => ({ position: o.position, person: person(o.person) })) } : {}) })) } : {}),
    ...(c.who ? { who: c.who.map((w) => ({ position: w.position, person: person(w.person) })) } : {}),
    ...(c.providers ? { providers: c.providers.map(person) } : {}),
    ...(c.numbers ? { numbers: c.numbers } : {}),
    ...(c.source ? { source: c.source } : {}),
  };
}

/** Where in the answers a problem of the guided set-up's plan belongs; its words say which question it is. */
function choicePath(message: string): string {
  if (/provides these numbers/i.test(message)) return "choices.providers";
  if (/ lines?\b|Repeats|Add at least one|room for \d+ of/i.test(message)) return "choices.lines";
  if (/cannot be |Say who it is|Pick someone/i.test(message)) return "choices.who";
  if (/email|Nordwind Workspace/i.test(message)) return "people";
  return "kit";
}

/** Names the answers that point at nothing in the Starter Kit. */
function unknownAnswers(f: SetupFile, source: Source, out: Check) {
  const d = source.declarations;
  const positions = new Set((d.positions ?? []).map((p) => p.key));
  const repeats = new Set((d.repeats ?? []).map((r) => r.key));
  const metrics = new Set(d.metrics.map((m) => m.key));
  (f.choices?.lines ?? []).forEach((l, i) => {
    if (!repeats.has(l.repeat)) out.problem(`choices.lines[${i}].repeat`, `“${l.repeat}” is not a Repeat of this Starter Kit.`);
    (l.others ?? []).forEach((o, j) => { if (!positions.has(o.position)) out.problem(`choices.lines[${i}].others[${j}].position`, `“${o.position}” is not a Position of this Starter Kit.`); });
  });
  (f.choices?.who ?? []).forEach((w, i) => { if (!positions.has(w.position)) out.problem(`choices.who[${i}].position`, `“${w.position}” is not a Position of this Starter Kit.`); });
  (f.choices?.numbers ?? []).forEach((n, i) => { if (!metrics.has(n.metric)) out.problem(`choices.numbers[${i}].metric`, `“${n.metric}” is not a Metric of this Starter Kit.`); });
}

/** Which Workflow of the Starter Kit takes each Metric a person is asked for, as "workflows" says it; a Metric named
 * nowhere goes to the first Workflow of its Repeat (or of those outside) that has no entry there. */
function assigned(f: SetupFile, d: Source["declarations"], out: Check): Map<string, string> {
  const flows = new Map((d.workflows ?? []).map((w) => [w.key, w]));
  const metrics = new Map(d.metrics.map((m) => [m.key, m]));
  const listed = new Set((f.workflows ?? []).map((w) => w.workflow));
  const takes = new Map<string, string>();
  const askedOf = (m: (typeof d.metrics)[number]) => m.takesValues && m.comesFrom !== "target";
  (f.workflows ?? []).forEach((entry, i) => {
    const w = flows.get(entry.workflow);
    if (!w) out.problem(`workflows[${i}].workflow`, `“${entry.workflow}” is not a Workflow of this Starter Kit.`);
    entry.metrics.forEach((key, j) => {
      const path = `workflows[${i}].metrics[${j}]`;
      const m = metrics.get(key);
      if (!m) out.problem(path, `“${key}” is not a Metric of this Starter Kit.`);
      else if (!askedOf(m)) out.problem(path, `Nobody is asked for “${m.name}”, so no Workflow takes it.`);
      else if (w && w.per !== m.per) out.problem(path, `“${m.name}” and the Workflow “${w.name}” are not of the same Repeat.`);
      else if (w) takes.set(key, w.key);
    });
  });
  for (const m of d.metrics) {
    if (!askedOf(m) || takes.has(m.key)) continue;
    const scope = (d.workflows ?? []).filter((w) => w.per === m.per);
    const first = scope.find((w) => !listed.has(w.key));
    if (first) takes.set(m.key, first.key);
    else if (scope.length && !(f.workflows ?? []).some((w) => w.metrics.includes(m.key))) out.problem("workflows", `No Workflow takes “${m.name}”: name it in one of them.`);
  }
  return takes;
}

/** What a set-up makes of the Starter Kit beside its Metrics. */
function madeByKit(f: SetupFile, source: Source | null, plan: StartPlan | null, takes: Map<string, string>, out: Check) {
  const path = f.kit?.ref ? "kit.ref" : "kit.file";
  for (const kind of ["dashboard", "workflow", "deck"] as const) {
    if (kind === "workflow" && f.workflows) continue;
    for (const x of plan?.[`${kind}s`] ?? []) out.will_make.push({ path, kind, name: x.name });
  }
  if (!f.workflows) return;
  const used = new Set(takes.values());
  for (const w of source?.declarations.workflows ?? []) {
    if (!used.has(w.key)) continue;
    // Once, or once for each line of its Repeat.
    const names = w.per === undefined ? [w.name] : (plan?.lines ?? []).filter((l) => l.repeat === w.per).map((l) => `${w.name}, ${l.name}`);
    for (const name of names) out.will_make.push({ path, kind: "workflow", name });
  }
}

/** The guided set-up uses one Workflow and one dashboard of a Starter Kit for the Metrics outside Repeats and one for
 * each Repeat, no dashboard or Deck whose Slots it cannot fill and, where some Deck Templates list Slide Types, only
 * those: names what it leaves. In the author's own Kit that is a problem; in a Kit named by reference it is only said. */
function unusedTemplates(f: SetupFile, source: Source, out: Check, takes: Map<string, string>) {
  const d = source.declarations;
  const selection = startSelection(d);
  const contents = (f.kit?.file as { contents?: Record<"dashboards" | "workflows" | "decks", { key?: unknown }[] | undefined> } | undefined)?.contents;
  const scope = (per: string | undefined) => (per === undefined ? "the Metrics outside Repeats" : `the Repeat “${d.repeats?.find((r) => r.key === per)?.name ?? per}”`);
  const say = (list: "dashboards" | "workflows" | "decks", key: string, message: string) => {
    if (f.kit?.ref) out.notes.push({ path: "kit.ref", message });
    else out.problem(`kit.file.contents.${list}[${(contents?.[list] ?? []).findIndex((x) => x.key === key)}]`, message);
  };
  for (const t of d.dashboards ?? []) {
    if (selection.dashboards.includes(t)) continue;
    const why = fills(t.slots, t.per, selection.entries)
      ? `a set-up makes one dashboard for ${scope(t.per)}, and that is “${selection.dashboards.find((x) => x.per === t.per)!.name}”`
      : "its Slots take Metrics this set-up does not make";
    say("dashboards", t.key, `The dashboard “${t.name}” is not made: ${why}.`);
  }
  for (const t of d.decks ?? []) {
    if (selection.decks.includes(t)) continue;
    const why = !t.slots.length
      ? "it names no number, so there are no slides to make from it"
      : fills(t.slots, undefined, selection.entries)
        ? "where a Starter Kit brings Deck Templates that list Slide Types, a set-up makes only those"
        : "its Slots take Metrics this set-up does not make";
    say("decks", t.key, `The Deck “${t.name}” is not made: ${why}.`);
  }
  for (const w of d.workflows ?? []) {
    if (f.workflows) {
      // Every Workflow that takes a Metric is made; where nobody is asked for anything, the set-up's usual one.
      const scoped = [...takes.values()].some((key) => d.workflows!.find((x) => x.key === key)?.per === w.per);
      if ([...takes.values()].includes(w.key) || (!scoped && selection.workflows.includes(w))) continue;
      say("workflows", w.key, `The Workflow “${w.name}” is not used: it takes no Metric. Name the ones it takes in “workflows”.`);
      continue;
    }
    if (selection.workflows.includes(w)) continue;
    say("workflows", w.key, `The Workflow “${w.name}” is not used: a set-up uses one Workflow for ${scope(w.per)}, and that is “${selection.workflows.find((x) => x.per === w.per)!.name}”.`);
  }
}

type Seen = { id: number; slug: string; name: string; period: FormulaInput["period"]; aggregation: FormulaInput["aggregation"]; formula: string | null; total: FormulaInput["total"]; owner_id: string; total_targets?: string | null; archived_at: string | null; kind?: string | null; scale?: unknown; workflow_id?: number | null };
type Planned = { key: string; name: string; path: string; period: string; derived: boolean; lines: Set<string>; per: boolean; rating: boolean; scale?: Scale; partsTarget: boolean };
/** A Metric a part of the file names: one of the file's own, or one that is here already (`there`). */
type Named = { name: string; period: string; rating: boolean; scale?: Scale; partsTarget: boolean; there?: Seen };

/** The Metrics the file would make: the Starter Kit's (once per line) and its own. */
function plannedMetrics(f: SetupFile, source: Source | null, plan: StartPlan | null): { things: { key: string; name: string; path: string }[]; keys: Map<string, Planned> } {
  const keys = new Map<string, Planned>();
  const things: { key: string; name: string; path: string }[] = [];
  const at = f.kit?.ref ? "kit.ref" : "kit.file";
  (source?.declarations.metrics ?? []).forEach((m) => {
    const made = plan?.metrics.filter((x) => x.key === m.key) ?? [];
    keys.set(m.key, { key: m.key, name: m.name, path: at, period: m.period, derived: !m.takesValues, per: m.per !== undefined, lines: new Set(made.flatMap((x) => (x.line ? [x.line] : []))), rating: false, partsTarget: m.total?.targets === "parts" });
    for (const x of made.length ? made : [{ name: m.name }]) things.push({ key: m.key, name: x.name, path: at });
  });
  (f.metrics ?? []).forEach((m, i) => {
    const extra = m as SetupFile["metrics"] extends (infer T)[] | undefined ? T & { period?: string } : never;
    if (keys.has(m.key)) return;
    keys.set(m.key, { key: m.key, name: m.name, path: `metrics[${i}]`, period: extra.period ?? "month", derived: m.formula !== undefined, per: false, lines: new Set(), rating: m.kind === "rating", partsTarget: false });
    things.push({ key: m.key, name: m.name, path: `metrics[${i}]` });
  });
  return { things, keys };
}

/** Checks a Set-up File against the actor's Workspace and writes nothing (Owners and Admins, never in the demo; a key
 * needs "metrics:read"). `input` is the file's text or the object read from it. */
export async function checkSetup(actorIn: Actor | KeyActor, input: unknown): Promise<SetupCheck> {
  assertScope(actorIn, "metrics:read");
  const actor = actorIn.key ? creatorOf(actorIn) : actorIn;
  assertSetsUp(actor);

  const found = empty();
  const out: Check = Object.assign(found, {
    problem: (path: string, message: string) => {
      if (found.problems.length < MOST && !found.problems.some((p) => p.path === path && p.message === message)) found.problems.push({ path, message });
    },
  });
  const done = (): SetupCheck => {
    const { problem: _problem, ...answer } = out; // eslint-disable-line @typescript-eslint/no-unused-vars
    return { ...answer, ok: !answer.problems.length && !answer.limits.length };
  };
  const parsed = read(input);
  if (!parsed.ok) {
    for (const p of parsed.problems) out.problem(p.path, p.message);
    return done();
  }
  const f = parsed.file;
  const ws = actor.workspaceId;
  out.counts = { history: f.history?.length ?? 0, targets: f.targets?.length ?? 0, projections: f.projections?.length ?? 0, shares: f.shares?.length ?? 0, alerts: f.alerts?.length ?? 0 };

  if (f.workspace?.profile) {
    const r = checkProfile(f.workspace.profile);
    if (!r.ok) out.problem(`workspace.profile.${r.field}`, "Pick this from the list of Workspace → General.");
    for (const k of Object.keys(f.workspace.profile)) if (!(k in (r.ok ? r.profile : {})) && r.ok) out.problem(`workspace.profile.${k}`, "is not part of the Workspace Profile.");
  }
  if (f.workspace?.answerLanguages && checkAnswerLanguages(f.workspace.answerLanguages)?.length !== f.workspace.answerLanguages.length) {
    out.problem("workspace.answerLanguages", "holds a language Ziffr has no words for.");
  }

  const checksPeople = mayCheckPeople(actorIn);
  // ---- The Starter Kit, by checkPack and the guided set-up's own check ----
  const source = f.kit ? await sourceOfKit(actor, f.kit, out) : null;
  let plan: StartPlan | null = null;
  let takes = new Map<string, string>();
  if (source) {
    unknownAnswers(f, source, out);
    if (f.workflows) takes = assigned(f, source.declarations, out);
    unusedTemplates(f, source, out, takes);
    plan = await checkStartOf(actor, source, startChoices(f), { asTyped: true, matchAddresses: checksPeople });
  }
  const planned = plannedMetrics(f, source, plan);

  // ---- What the actor sees ----
  const [all, groups, dashboards, practice, ends, clock] = await Promise.all([
    getMetrics(ws), getGroups(ws), visibleDashboards(ws, actor.personId), isPracticeWorkspace(ws), trialEndsAt(ws), workflowSchedule(actor),
  ]);
  const visible = await visibleMetricIds(ws, actor.personId, all);
  const seen = (all.filter((m) => visible.has(m.id)) as unknown as Seen[]);
  const bySlug = new Map(seen.map((m) => [m.slug, m]));
  const byId = new Map(seen.map((m) => [String(m.id), m]));
  const byName = new Map<string, Seen>();
  for (const m of [...seen].sort((a, b) => Number(Boolean(b.archived_at)) - Number(Boolean(a.archived_at)))) byName.set(norm(m.name), m);
  const existing = (ref: string) => bySlug.get(ref) ?? byId.get(ref);

  // ---- Metrics that exist already: reported, never guessed ----
  const decisions = new Map((f.existing ?? []).map((e) => [e.metric, e]));
  const used = new Set<string>();
  (f.existing ?? []).forEach((e, i) => {
    const mine = planned.keys.get(e.metric);
    if (!mine) return out.problem(`existing[${i}].metric`, `“${e.metric}” is no Metric of this file.`);
    if (e.use === undefined) return;
    if (mine.per) return out.problem(`existing[${i}].use`, "This Metric is made once for each line, so one Metric cannot stand for it: use “make”: true.");
    const other = bySlug.get(e.use);
    if (!other) return out.problem(`existing[${i}].use`, "No Metric you can see has this slug.");
    if (other.period !== mine.period) out.problem(`existing[${i}].use`, `“${other.name}” is counted by ${other.period}, not by ${mine.period}.`);
    used.add(e.metric);
    out.exists_already.push({ path: `existing[${i}]`, kind: "metric", name: other.name, slug: other.slug });
  });
  let newMetrics = 0;
  for (const t of planned.things) {
    if (used.has(t.key)) continue;
    const same = byName.get(norm(t.name));
    const decided = decisions.get(t.key);
    if (same && !decided) {
      out.exists_already.push({ path: t.path, kind: "metric", name: same.name, slug: same.slug });
      out.problem(t.path, `A Metric named “${same.name}” exists already (${same.slug}). Add to “existing”: {"metric":"${t.key}","use":"${same.slug}"} to use it, or {"metric":"${t.key}","make":true} to make another.`);
      continue;
    }
    newMetrics++;
    out.will_make.push({ path: t.path, kind: "metric", name: t.name });
  }
  madeByKit(f, source, plan, takes, out);

  // ---- Metrics the file writes itself ----
  const inputs: FormulaInput[] = [
    ...(seen as unknown as FormulaInput[]),
    ...(f.metrics ?? []).map((m) => {
      const x = m as typeof m & { period?: FormulaInput["period"]; aggregation?: FormulaInput["aggregation"] };
      return { slug: x.key, name: x.name, period: x.period ?? "month", aggregation: x.aggregation ?? "sum", formula: x.formula ?? null } as FormulaInput;
    }),
  ];
  (f.metrics ?? []).forEach((m, i) => {
    const x = m as typeof m & { period?: FormulaInput["period"] };
    if (source?.declarations.metrics.some((k) => k.key === m.key)) out.problem(`metrics[${i}].key`, `“${m.key}” is a key of the Starter Kit already.`);
    if (m.kind === "rating") {
      try {
        const scale = scaleFromChoice(typeof m.scale === "string" ? m.scale : "custom", m.scale);
        const mine = planned.keys.get(m.key);
        if (mine) mine.scale = scale;
      } catch (e) {
        if (!(e instanceof Refused)) throw e;
        out.problem(`metrics[${i}].scale`, e.message);
      }
    }
    if (x.formula === undefined) return;
    const why = checkFormula(x.formula, inputs, { slug: x.key, period: x.period ?? "month" });
    if (why) out.problem(`metrics[${i}].formula`, why);
  });
  if ((f.metrics ?? []).some((m) => m.kind === "rating") && !(await featureAccess(actor, "goals_ratings")).value) {
    out.limits.push({ path: "metrics", message: "Ratings are not part of this Workspace's plan." });
  }
  if (f.hierarchies?.length && !(await featureAccess(actor, "hierarchies")).value) out.limits.push({ path: "hierarchies", message: "Hierarchies are not part of this Workspace's plan." });

  // ---- People and Groups ----
  const people = f.people ?? [];
  // Matched on the server only: the answer repeats the file's own words for a person who is here.
  if (!checksPeople && people.length) out.not_checked.push({ path: "people", message: PEOPLE_NOT_CHECKED });
  const context = checksPeople && people.length ? await contextOf(actor, { providers: people.map((p) => ({ who: "new", name: p.name, email: p.email })) }) : null;
  const here = new Map((context?.people ?? []).map((p) => [p.id, p.kind]));
  let contacts = 0, invitations = 0, members = 0;
  (checksPeople ? people : []).forEach((p, i) => {
    const id = context?.byEmail?.get(p.email.trim().toLowerCase());
    const path = `people[${i}]`;
    if (id !== undefined) {
      out.exists_already.push({ path, kind: "person", name: p.name });
      if (p.as !== "contact" && here.get(id) === "contact") { invitations++; if (p.as === "member") members++; out.will_make.push({ path, kind: "invitation", name: p.name }); }
      return;
    }
    if (practice) return out.problem(path, "A Nordwind Workspace takes no new people.");
    if (p.as === "contact") { contacts++; out.will_make.push({ path, kind: "contact", name: p.name }); }
    else { invitations++; if (p.as === "member") members++; out.will_make.push({ path, kind: "invitation", name: p.name }); }
  });
  const byKey = new Map(people.map((p) => [p.key, p]));
  const groupNames = new Set(groups.map((g) => norm(g.name)));
  (f.groups ?? []).forEach((g, i) => {
    const there = groupNames.has(norm(g.name));
    (there ? out.exists_already : out.will_make).push({ path: `groups[${i}]`, kind: "group", name: g.name });
  });
  const fileGroups = new Set((f.groups ?? []).map((g) => norm(g.name)));

  // ---- Every other part names Metrics, lines and dashboards that exist ----
  const lineNames = new Set((plan?.lines ?? []).map((l) => l.name));
  // A Starter Kit that could not be read: a key that is not found may be one of its own, so it is not called wrong.
  const unread = Boolean(f.kit) && !source;
  /** Whether a part may name this Metric; `values`: it takes a value there, so a line is said and it is not
   * calculated. Answers the Metric it names, when there is one. */
  const metric = (ref: string, path: string, line?: string, values = false): Named | undefined => {
    const mine = planned.keys.get(ref);
    if (mine) {
      if (values && mine.derived) out.problem(path, `“${mine.name}” is calculated and takes no values.`);
      if (line !== undefined && !mine.lines.has(line)) out.problem(path.replace(/metric$/, "line"), lineNames.has(line) ? `“${mine.name}” is not made once for each “${line}”.` : "No line of “choices.lines” has this name.");
      else if (line === undefined && mine.per && values) out.problem(path.replace(/metric$/, "line"), `Say for which line: “${mine.name}” is made once for each.`);
      return mine;
    }
    const other = existing(ref);
    if (!other) {
      if (!unread) out.problem(path, "Names no Metric of this file and none that you can see.");
      return;
    }
    if (line !== undefined) out.problem(path.replace(/metric$/, "line"), "A Metric that exists has no lines.");
    if (values && other.formula) out.problem(path, `“${other.name}” is calculated and takes no values.`);
    const rating = other.kind === "rating";
    return { name: other.name, period: other.period, rating, scale: rating ? scaleOf(other.scale) ?? undefined : undefined, partsTarget: other.total_targets === "parts", there: other };
  };
  /** Refuses an archived Metric, as entry, Alerts and Home do. */
  const inUse = (m: Named | undefined, path: string) => {
    if (m?.there?.archived_at) out.problem(path, `“${m.name}” is archived: bring it back first.`);
  };
  /** The operations that run a part are asked who may; asked once all paths are read, so their answers come last.
   * `question` says what is asked and of what: rows that ask the same get the one answer, so a long file costs no more
   * reads than the different things it names. */
  const asks: { question: string; path: string; words: string; ask: () => unknown }[] = [];
  const may = (question: unknown[], path: string, words: string, ask: () => unknown) => asks.push({ question: JSON.stringify(question), path, words, ask });
  // The actor's own Shares, read once and only if a Metric of someone else's is named.
  let shares: ReturnType<typeof getShares> | undefined;
  const assertEditor = async (there: Seen, what: string) => {
    const own = there.owner_id === actor.personId ? [] : await (shares ??= getShares(ws, false, actor.personId));
    if (!mayEditMetric(actor, there, own)) throw new Forbidden(notAnEditor(what));
  };
  const onlyOwner = (m: Named | undefined, path: string, words: string) => {
    if (m?.there && m.there.owner_id !== actor.personId) out.problem(path, `${words} Only the owner of “${m.name}” does that.`);
  };
  const editor = (m: Named | undefined, path: string, what: string) => {
    const there = m?.there;
    if (there) may(["edit", what, there.id], path, notAnEditor(what), () => assertEditor(there, what));
  };
  // The period rule of entry (periods.ts): weeks are ISO weeks, and quarters and years follow the business year, the
  // file's own where it sets one.
  const yearStart = (f.workspace?.yearStartMonth as YearStart | undefined) ?? await yearStartOf(ws);
  const firstDay = (day: string, period: string | undefined, path: string) => {
    if (period === undefined) return;
    const first = periodStart(day, period as Span, yearStart);
    if (first !== day) out.problem(path, `${day} is not the first day of its ${period}: write ${first}.`);
  };
  let existingRating: string | undefined; // the first part that needs the plan for a Rating that is here
  (f.submitters ?? []).forEach((s, i) => {
    const path = `submitters[${i}].metric`;
    const m = metric(s.metric, path, s.line);
    if (m && (planned.keys.get(s.metric)?.derived || m.there?.formula)) out.problem(path, `“${m.name}” is calculated and takes no values.`);
    editor(m, path, "who submits");
  });
  (f.standIns ?? []).forEach((s, i) => {
    onlyOwner(metric(s.metric, `standIns[${i}].metric`, s.line), `standIns[${i}].metric`, "A Stand-in cannot be set here.");
    if (byKey.get(s.standIn)?.as === "guest") out.problem(`standIns[${i}].standIn`, "A Guest cannot stand in for someone.");
  });
  (f.history ?? []).forEach((p, i) => {
    const at = `history[${i}]`;
    const m = metric(p.metric, `${at}.metric`, p.line, true);
    firstDay(p.period, m?.period, `${at}.period`);
    if (p.period > clock.today) out.problem(`${at}.period`, "Past values only: this day has not come yet.");
    inUse(m, `${at}.metric`);
    if (!m?.rating) return;
    if (m.there) existingRating ??= at;
    if (p.breakdown?.length) out.problem(`${at}.breakdown`, "A Rating takes a Step, with no breakdown.");
    if (m.scale && !takesValue(m.scale, p.value)) out.problem(`${at}.value`, `“${m.name}” is a Rating: a value is one of its Steps: ${stepsInWords(m.scale)}.`);
  });
  // Targets and Projections: the days entry takes (periods.ts) and who and what `saveSeriesRows` refuses.
  const series = (list: "targets" | "projections") => (f[list] ?? []).forEach((p, i) => {
    const kind = list === "targets" ? "target" : "projection";
    const path = `${list}[${i}].period`;
    const named = `${list}[${i}].metric`;
    const m = metric(p.metric, named, p.line);
    firstDay(p.period, m?.period, path);
    if (outsideSeriesDays(p.period)) out.problem(path, `${p.period} is not between 1900 and 2199.`);
    else if (list === "projections" && m && projectionOver(p.period, clock.today, m.period as Span, yearStart)) {
      out.problem(path, `${p.period} is over: a Projection is for the current period or a later one.`);
    }
    if (!m) return;
    try {
      assertSeriesFitsRating({ kind: m.rating ? "rating" : "number" }, kind);
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      return out.problem(named, e.message);
    }
    const there = m.there;
    const what = "targets and projections";
    if (there) may(["series", kind, there.id], named, notAnEditor(what), async () => { await assertEditor(there, what); assertOwnSeries(there, kind); });
    else if (kind === "target" && m.partsTarget) out.problem(named, "Its target is the targets of the Metrics it adds up.");
  });
  series("targets");
  series("projections");
  const alertsOn = new Map<string, number>();
  (f.alerts ?? []).forEach((a, i) => {
    const path = `alerts[${i}].metric`;
    const m = metric(a.metric, path, a.line);
    const delivery = (a as { delivery?: AlertDelivery }).delivery;
    if (delivery && !actorIn.key) may(["reach", delivery], `alerts[${i}].delivery`, "You cannot be reached that way here.", () => checkReachable(actor, delivery));
    if (!m) return;
    const one = JSON.stringify([a.metric, a.line ?? ""]);
    alertsOn.set(one, (alertsOn.get(one) ?? 0) + 1);
    if (alertsOn.get(one)! > ALERTS_PER_METRIC) out.problem(`alerts[${i}]`, `A person holds at most ${ALERTS_PER_METRIC} Alerts on one Metric.`);
    if (m.rating) return out.problem(path, "A Rating takes no Alert: its values are Steps, not figures to cross a level.");
    inUse(m, path);
    const there = m.there;
    if (!there) return;
    if ((there as { uses_offered_inputs?: boolean }).uses_offered_inputs) out.problem(path, "This number is calculated from numbers offered by another Workspace, so it cannot have an Alert yet.");
    // A target of this file is there by the time the Alert is made.
    if (a.condition.kind === "share_of_target" && (f.targets ?? []).some((t) => existing(t.metric) === there)) return;
    // What `checkPossible` answers hangs on the kind of the condition and on its being one, not on its level.
    may(["alert", there.id, a.condition.kind, validCondition(a.condition)], `alerts[${i}].condition`, "This Alert cannot be made on this Metric.", () => checkPossible(actor, there as unknown as Metric, a.condition as AlertCondition));
  });
  (f.hierarchies ?? []).forEach((h, i) => h.items.forEach((x, j) => (x.metrics ?? []).forEach((r, k) => metric(r, `hierarchies[${i}].items[${j}].metrics[${k}]`))));
  (f.feeds ?? []).forEach((x, i) => (x.metrics ?? []).forEach((r, k) => metric(r, `feeds[${i}].metrics[${k}]`)));
  const pins: Pick<Metric, "kind" | "period">[] = [];
  (f.home?.pinned ?? []).forEach((r, i) => {
    const m = metric(r, `home.pinned[${i}]`);
    if (!m) return;
    inUse(m, `home.pinned[${i}]`);
    if (m.rating && m.there) existingRating ??= `home.pinned[${i}]`;
    pins.push({ kind: m.rating ? "rating" : "number", period: m.period as Metric["period"] });
    if (pins.length > MAX_PINNED_METRICS || homeCards(pins) > MAX_HOME_CARDS) out.problem(`home.pinned[${i}]`, `Home holds up to ${MAX_HOME_CARDS} cards (two Ratings share one).`);
  });
  if (existingRating && !(await featureAccess(actor, "goals_ratings")).value) out.limits.push({ path: existingRating, message: "Ratings are not part of this Workspace's plan." });

  const kitDashboards = new Set((source?.declarations.dashboards ?? []).map((d) => d.key));
  const seeDashboards = !actorIn.key || actorIn.key.scopes.includes("dashboards:read");
  const ids = new Set(seeDashboards ? dashboards.map((d) => String(d.id)) : []);
  const dashboard = (ref: string, path: string) => {
    if (kitDashboards.has(ref) || ids.has(ref) || unread) return;
    if (!seeDashboards) out.permissions.push({ scope: "dashboards:read", label: SCOPE_LABEL["dashboards:read"], path });
    out.problem(path, seeDashboards ? "Names no dashboard of the Starter Kit and none that you can see." : "Names no dashboard of the Starter Kit, and this connection may not read dashboards.");
  };
  await templateDashboards(actor, f, out, { source, visible, dashboards, seeDashboards, unread, lines: (ref) => (planned.keys.get(ref)?.per ? Math.max(1, planned.keys.get(ref)!.lines.size) : 1), metric, inUse });
  coverageInKit(f, source, out);
  if (f.home?.dashboard !== undefined) dashboard(f.home.dashboard, "home.dashboard");
  (f.shares ?? []).forEach((s, i) => {
    const share = (type: "metric" | "dashboard", id: number, path: string) => may(["share", type, id, s.as], path, `Only the owner shares this ${type === "metric" ? "Metric" : "dashboard"}.`, () => ownedForSharing(actor, type, id, s.as));
    if (s.metric !== undefined) {
      const there = metric(s.metric, `shares[${i}].metric`)?.there;
      if (there) share("metric", there.id, `shares[${i}].metric`);
    }
    if (s.dashboard !== undefined) {
      dashboard(s.dashboard, `shares[${i}].dashboard`);
      if (!kitDashboards.has(s.dashboard) && ids.has(s.dashboard)) share("dashboard", Number(s.dashboard), `shares[${i}].dashboard`);
    }
    if (byKey.get(s.with)?.as === "guest" && s.as === "editor") out.problem(`shares[${i}].as`, "A Guest can only be given a view.");
    const person = byKey.get(s.with);
    if (person?.as === "contact") out.problem(`shares[${i}].with`, "A Contact has no sign-in, so nothing can be shared with them.");
    else if (!person && !fileGroups.has(norm(s.with)) && !groupNames.has(norm(s.with))) out.problem(`shares[${i}].with`, "Names no person of “people” and no Group.");
  });
  const kitWorkflows = new Set((source?.declarations.workflows ?? []).map((w) => w.key));
  const asked = (f.schedules ?? []).flatMap((s, i) => (s.workflow !== undefined && !kitWorkflows.has(s.workflow) && !unread ? [{ ref: s.workflow, i }] : []));
  if (asked.length) {
    // Only one's own: a set-up changes no one else's Workflow.
    const { data, error } = await db().from("workflows").select("id").eq("workspace_id", ws).eq("owner_id", actor.personId);
    if (error) throw new Error("The Workflows could not be read.");
    const own = new Set((data ?? []).map((w) => String(w.id)));
    for (const a of asked) if (!own.has(a.ref)) out.problem(`schedules[${a.i}].workflow`, "Names no Workflow of the Starter Kit and none of yours.");
  }
  (f.schedules ?? []).forEach((s, i) => (s.metrics ?? []).forEach((r, k) => {
    const path = `schedules[${i}].metrics[${k}]`;
    const m = metric(r, path);
    if (m && (planned.keys.get(r)?.derived || m.there?.formula)) out.problem(path, `“${m.name}” is calculated, so nobody is asked for it.`);
    inUse(m, path);
    onlyOwner(m, path, "Nobody can be asked for it from here.");
  }));
  const answers = new Map<string, string | null>(); // by question: the refusal's words, or null
  for (const a of asks) {
    if (found.problems.length >= MOST) break;
    let refusal = answers.get(a.question);
    if (refusal === undefined) {
      try {
        await a.ask();
        refusal = null;
      } catch (e) {
        if (!(e instanceof Forbidden) && !(e instanceof Refused) && !(e instanceof AlertRefused)) throw e;
        refusal = e.message;
      }
      answers.set(a.question, refusal);
    }
    if (refusal !== null) out.problem(a.path, refusal === "Forbidden" ? a.words : refusal);
  }

  await limitsOf(actor, f, out, plan, { forKey: Boolean(actorIn.key), newMetrics, contacts, invitations, members, ends });

  permissions(actorIn, f, out);
  rounds(f, source, out);
  leftForYou(f, source, out);
  return done();
}

/** Dashboards from a Dashboard Template, with a Theme. A template or Theme the person may not see answers like a
 * missing one. */
async function templateDashboards(actor: Actor, f: SetupFile, out: Check, at_: {
  source: Source | null; visible: ReadonlySet<number>; dashboards: { name: string }[]; seeDashboards: boolean; unread: boolean;
  /** How many Metrics one name of the file stands for: a Metric of a Repeat is one per line. */
  lines: (ref: string) => number;
  metric: (ref: string, path: string) => Named | undefined; inUse: (m: Named | undefined, path: string) => void;
}): Promise<void> {
  const { source, visible, dashboards, seeDashboards, unread, lines, metric, inUse } = at_;
  const ws = actor.workspaceId;
  if (!f.dashboards?.length) return;
  // Both lists are what the person picks from by hand; a key without "dashboards:read" is told neither.
  const templates = seeDashboards ? await listDashboardTemplates(actor, visible) : [];
  const themes = new Set((source?.view?.items ?? []).flatMap((i) => (i.kind === "theme" ? [norm(i.name)] : [])));
  if (seeDashboards && f.dashboards.some((d) => d.theme !== undefined)) {
    const { data, error } = await db().from("themes").select("name").eq("workspace_id", ws);
    if (error) throw new Error("The Themes could not be read.");
    for (const t of data ?? []) themes.add(norm(String(t.name)));
  }
  const names = new Set(seeDashboards ? dashboards.map((d) => norm(d.name)) : []);
  f.dashboards.forEach((d, i) => {
    const at = `dashboards[${i}]`;
    if (!seeDashboards) {
      out.permissions.push({ scope: "dashboards:read", label: SCOPE_LABEL["dashboards:read"], path: at });
      out.problem(`${at}.template`, "This connection may not read dashboards, so the Dashboard Template and Theme were not checked.");
    }
    const byTemplateId = templates.find((t) => String(t.id) === d.template);
    const named = byTemplateId ? [byTemplateId] : templates.filter((t) => norm(t.name) === norm(d.template));
    const t = named.length === 1 ? named[0]! : null;
    if (!t && seeDashboards) out.problem(`${at}.template`, named.length ? "Several Dashboard Templates have this name: use the id." : "Names no Dashboard Template that you can use.");
    if (d.theme !== undefined && seeDashboards && !unread && !themes.has(norm(d.theme))) out.problem(`${at}.theme`, "Names no Theme of this Workspace or of the Starter Kit.");
    if (t && t.slots.length !== d.fills.length) out.problem(`${at}.fills`, `Fill each of the template's ${t.slots.length} Slots in order.`);
    d.fills.forEach((fill, s) => {
      let shown = 0;
      fill.forEach((ref, k) => {
        const path = `${at}.fills[${s}][${k}]`;
        const m = metric(ref, path);
        shown += lines(ref);
        if (m?.rating) out.problem(path, "A Rating fills no Slot.");
        inUse(m, path);
      });
      const slot = t?.slots[s];
      if (slot && !slot.multiple && shown !== 1) out.problem(`${at}.fills[${s}]`, `The Slot “${slot.label}” takes one Metric.`);
    });
    if (!t) return;
    const name = d.name ?? t.name;
    const there = names.has(norm(name));
    (there ? out.exists_already : out.will_make).push({ path: at, kind: "dashboard", name });
  });
}

/** The brief's lines that point into a Starter Kit named by reference, whose contents are not in the file. */
function coverageInKit(f: SetupFile, source: Source | null, out: Check) {
  if (!f.kit?.ref) return;
  // One note for all the places not looked up: a small file can name thousands, and the answer must stay small.
  let skipped = 0;
  (f.brief?.coverage ?? []).forEach((c, i) => (c.results ?? []).forEach((place, k) => {
    if (!/^kit\.contents[.[]/.test(place)) return;
    const found = /^kit\.contents\.(metrics|dashboards|workflows|decks)\[(\d+)\]/.exec(place);
    if (!found || !source) skipped++;
    else if (Number(found[2]) >= (source.declarations[found[1] as "metrics"]?.length ?? 0)) out.problem(`brief.coverage[${i}].results[${k}]`, "points at nothing in the Starter Kit.");
  }));
  if (skipped) out.not_checked.push({ path: "brief.coverage", message: `${skipped} places in a Starter Kit named by reference were not looked up.` });
}

/** The limits a set-up would hit, and the guided set-up's own problems once the room is counted for what is really new. */
async function limitsOf(
  actor: Actor, f: SetupFile, out: Check, plan: StartPlan | null,
  { forKey, newMetrics, contacts, invitations, members, ends }: { forKey: boolean; newMetrics: number; contacts: number; invitations: number; members: number; ends: Awaited<ReturnType<typeof trialEndsAt>> },
): Promise<void> {
  const ws = actor.workspaceId;
  // ---- The guided set-up's problems, once the room is counted for what is really new ----
  const room = newMetrics ? await roomFor(actor, newMetrics) : null;
  const kitRoom = plan?.metrics.length ? await roomFor(actor, plan.metrics.length) : null;
  const contactsFull = contacts ? await contactRoom(actor, contacts) : null;
  const planRoom = plan?.contacts.length ? await contactRoom(actor, plan.contacts.length) : null;
  for (const why of plan?.problems ?? []) if (why !== kitRoom && why !== planRoom) out.problem(choicePath(why), why);

  // ---- Limits ----
  if (room) out.limits.push({ path: f.metrics?.length ? "metrics" : "kit", message: room });
  if (contactsFull) out.limits.push({ path: "people", message: contactsFull });
  if (invitations) {
    const perDay = await sendingLimit("invitationsPerWorkspace");
    if (invitations > perDay) out.limits.push({ path: "people", message: `A Workspace sends at most ${perDay} invitations a day; this file has ${invitations}.` });
    const organisation = members ? await countingOrganisation(ws) : null;
    const allowance = organisation ? await resolvePeopleAllowance(organisation) : null;
    if (organisation && allowance !== null) {
      const { data, error } = await db().rpc("organisation_people_count", { p_org: organisation });
      if (error || typeof data !== "number") throw new Error("The people could not be counted.");
      if (data + members > allowance) {
        // A key is not told how many people there are.
        out.limits.push({ path: "people", message: forKey ? "Your plan has no room for that many Members." : `Your plan holds ${allowance} people and has ${data}; this file invites ${members} Members.` });
      }
    }
    if (ends && !(await ownerOrAdminHasOwnValue(ws))) out.limits.push({ path: "people", message: "In a trial nobody is invited before an Owner or Admin has recorded a value of their own." });
  }
  const perPerson = await sendingLimit("valuesPerPerson");
  if (out.counts.history > perPerson) out.limits.push({ path: "history", message: `A person records at most ${perPerson} values a day; this file has ${out.counts.history}.` });
}

/** The scopes an assistant could be given that parts of the file need and this key lacks. */
function permissions(actor: Actor | KeyActor, f: SetupFile, out: SetupCheck) {
  if (!actor.key) return;
  const contents = (f.kit?.file as { contents?: Record<string, unknown[]> } | undefined)?.contents;
  const needs: [boolean, Scope, string][] = [
    [Boolean(f.metrics?.length || f.kit), "metrics:write", f.metrics?.length ? "metrics" : "kit"],
    [Boolean(f.submitters?.length), "metrics:edit", "submitters"],
    [Boolean(f.standIns?.length), "metrics:edit", "standIns"],
    [Boolean(f.targets?.length), "metrics:edit", "targets"],
    [Boolean(f.projections?.length), "metrics:edit", "projections"],
    [Boolean(f.schedules?.length), "workflows:write", "schedules"],
    [Boolean(contents?.workflows?.length), "workflows:write", "kit"],
    [Boolean(f.dashboards?.length), "dashboards:write", "dashboards"],
    [Boolean(f.history?.length), "values:submit", "history"],
    [Boolean(contents?.dashboards?.length), "dashboards:write", "kit"],
    [Boolean(f.alerts?.length), "alerts:write", "alerts"],
  ];
  const given = new Set<Scope>(actor.key.scopes as Scope[]);
  for (const [wanted, scope, path] of needs) {
    if (!wanted || given.has(scope) || !ASSISTANT_SCOPES.includes(scope) || out.permissions.some((p) => p.scope === scope)) continue;
    out.permissions.push({ scope, label: SCOPE_LABEL[scope], path });
  }
}

/** The rounds a confirmation by voice takes (spec 0135, "Confirming"), and what only a screen confirms. */
function rounds(f: SetupFile, source: Source | null, out: SetupCheck) {
  const voice = out.rounds.voice;
  const screen = out.rounds.screen_only;
  const add = (what: string, paths: string[]) => { if (paths.length) voice.push({ what, paths }); };
  if (f.workspace) add("Settings", ["workspace"]);
  const metrics = out.will_make.filter((t) => t.kind === "metric");
  for (let i = 0; i < metrics.length; i += ROUND_METRICS) {
    add(`Metrics ${i + 1} to ${Math.min(i + ROUND_METRICS, metrics.length)}, with their dashboard and Workflow`, [...new Set(metrics.slice(i, i + ROUND_METRICS).map((t) => t.path))]);
  }
  add("Dashboards from a Dashboard Template", (f.dashboards ?? []).map((_, i) => `dashboards[${i}]`));
  const people = f.people ?? [];
  const made = new Set(out.will_make.map((t) => `${t.kind} ${t.path}`));
  const at = (kind: string) => people.flatMap((p, i) => (made.has(`${kind} people[${i}]`) && /^[\x21-\x7e]+$/.test(p.email.trim()) ? [`people[${i}]`] : []));
  add("Contacts", at("contact"));
  add("Past values, targets and Projections", (["history", "targets", "projections"] as const).filter((k) => f[k]?.length));
  const inFile = new Set((f.groups ?? []).map((g) => norm(g.name)));
  add("Shares as Viewer", (f.shares ?? []).flatMap((s, i) => (s.as === "viewer" && !inFile.has(norm(s.with)) ? [`shares[${i}]`] : [])));
  add("Invitations", at("invitation"));

  people.forEach((p, i) => { if (!/^[\x21-\x7e]+$/.test(p.email.trim())) screen.push({ path: `people[${i}]`, message: "An address with other than ASCII characters is not read out." }); });
  if (f.groups?.length) screen.push({ path: "groups", message: "Making Groups and adding members is confirmed on a screen." });
  (f.shares ?? []).forEach((s, i) => {
    if (s.as === "editor") screen.push({ path: `shares[${i}]`, message: "A Share as Editor is confirmed on a screen." });
    else if (inFile.has(norm(s.with))) screen.push({ path: `shares[${i}]`, message: "A Share with a Group this file makes is confirmed on a screen." });
  });
  const approves = source?.declarations.workflows?.some((w) => w.approvers > 0 || (w.uses ?? []).some((u) => ["approve", "told", "snapshot", "tick", "tickStandIn"].includes(u.place)));
  if (approves) screen.push({ path: "kit", message: "Approvers, Tell steps, Send Snapshot steps and Checklist Tasks for others are confirmed on a screen." });
  const contents = (f.kit?.file as { contents?: { themes?: unknown[] } } | undefined)?.contents;
  if (contents?.themes?.length || source?.view?.items.some((i) => i.kind === "theme")) screen.push({ path: "kit", message: "A Starter Kit with a Theme is confirmed on a screen, by an Owner." });
  if (source?.assistantTexts.length) screen.push({ path: "kit", message: "The Starter Kit holds words that read like instructions to an assistant: a person reads them on a screen." });
  if (f.feeds?.length) screen.push({ path: "feeds", message: "Feeds are confirmed on a screen." });
  if (f.hierarchies?.length) screen.push({ path: "hierarchies", message: "Hierarchies are confirmed on a screen." });
}

/** What only a person can do, with the page where. */
function leftForYou(f: SetupFile, source: Source | null, out: SetupCheck) {
  const add = (path: string, step: string, page: string) => out.left_for_you.push({ path, step, link: `${issuer()}${page}` });
  if (f.kit) add("kit", "Set the Starter Kit up yourself in Ziffr: a Set-up File cannot be run yet.", "/settings/starter-kits");
  if (source?.declarations.workflows?.some((w) => w.approvers > 0)) add("kit", "Check who approves: no assistant chooses that.", "/workflows");
  if (out.will_make.some((t) => t.kind === "invitation")) add("people", "Send the invitations.", "/team");
  if (f.feeds?.length) add("feeds", "Make each Feed's key: a key is shown to you alone.", "/connectors/coming-in/feeds");
  if (f.people?.length) add("people", "Each person picks their own channels and Delivery Preference, and signs in to Slack, Teams, Telegram or WhatsApp at the provider.", "/settings/profile");
}
