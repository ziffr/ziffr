// Changing who owns, submits and sees many Metrics at once (GLOSSARY: Metric Owner, Submitter, Share, Viewer, Editor,
// Group, Combined Prompt; spec 0138). Entries of CHANGE_KINDS. Every write is the single Metric's core operation
// (handOverMetric, addSubmitters, removeSubmitters, share, shareWithGroup), which decides again who may. `plan` only
// decides from rows loaded for the Metrics the actor sees, and `describe` names only people the actor may see.
// Messages: never one per Metric; "Ask them now" and a hand-over go out once per person, from `finish`.
import { getGroups, getShares, peopleFor, visibilityOfMany } from "./access";
import { Refused, type Actor } from "./actor";
import { startAsking, type AskingRun } from "./asking-run";
import { db } from "./db";
import { combinedChunks } from "./combined-words";
import { deliverNotice, deliverPrompt, type Asking } from "./deliveries";
import { withheldDerived } from "./derived-owner";
import { closedForOutsiders } from "./derived-offered";
import { cellsAmong } from "./hierarchy-access";
import type { ChangeKind, ChangePlan } from "./metric-bulk-kinds";
import { ChangedHands, handOverMetric } from "./metric-owner";
import { FIRST_PROMPTS_PER_PERSON_PER_DAY } from "./api-metrics";
import { addSubmitters, claimFirstPrompt, mayEditMetric, metricEffects, notAnEditor, ONLY_OWNER_ADDS_UNSEEN, removeSubmitters, type MetricEffects } from "./metrics";
import { share, shareRoleOf, shareWithGroup } from "./sharing";
import type { Metric, ShareRole } from "./types";
import { workspaceToday } from "./workspace-clock";
import { getMetrics } from "./workspace-data";

/** A person or Group the sheet offers. `member` is false for a Contact; `guest` marks a Guest. */
export type BulkPerson = { id: string; name: string; member: boolean; guest: boolean; /** On how many of the chosen Metrics they submit, or have a Share. */ count?: number };
/** What the sheet shows before anything is picked, for the people kinds. */
export type PeopleChoices = { people: BulkPerson[]; groups: { id: number; name: string; count?: number }[]; /** The actor's own chosen Metrics that are open Totals: whoever they are shared with learns their sums. */ openTotals?: number[] };

const cannot = (reason: string): ChangePlan => ({ outcome: "cannot", reason });
const CHANGE: ChangePlan = { outcome: "change" };
const ALREADY: ChangePlan = { outcome: "already" };

/** The people of the Workspace the actor may know of, with what each is. */
async function people(actor: Actor): Promise<Map<string, BulkPerson>> {
  const [shown, roles] = await Promise.all([
    peopleFor(actor),
    db().from("memberships").select("user_id, role").eq("workspace_id", actor.workspaceId),
  ]);
  if (roles.error) throw new Error("The people could not be read.");
  const role = new Map((roles.data ?? []).map((r) => [r.user_id as string, r.role as string]));
  return new Map(shown.map((p) => [p.id, { id: p.id, name: p.name, member: role.has(p.id), guest: role.get(p.id) === "guest" }]));
}

const choices = (found: Map<string, BulkPerson>, keep: (p: BulkPerson) => boolean) =>
  [...found.values()].filter(keep).sort((a, b) => a.name.localeCompare(b.name));

const idOf = (value: unknown): string => {
  if (typeof value !== "string" || !value || value.length > 64) throw new Refused("Pick a person.");
  return value;
};
const modeOf = (value: unknown): "add" | "remove" => {
  if (value !== "add" && value !== "remove") throw new Refused("Say whether to add or remove.");
  return value;
};

// Owner

type OwnerInput = { to: string };
type OwnerContext = {
  people: Map<string, BulkPerson>;
  all: Metric[];
  sees: (personId: string, metricId: number) => boolean;
  /** Notices held back by `apply`, sent once per person by `finish`. */
  notices: Parameters<typeof deliverNotice>[1][];
};
/** `toShare` is the new owner's Share before, so that Undo leaves them no more than they had. */
type OwnerRecord = { from: string; to: string; toShare: ShareRole | null };

const mayAny = (actor: Actor) => actor.role === "owner" || actor.role === "admin";

async function ownerContext(actor: Actor): Promise<OwnerContext> {
  const [found, all] = await Promise.all([people(actor), getMetrics(actor.workspaceId)]);
  const sees = await visibilityOfMany(actor.workspaceId, all);
  return { people: found, all, sees: (p, m) => sees(p).metrics.has(m), notices: [] };
}

async function handOver(actor: Actor, context: OwnerContext, m: Metric, to: string): Promise<OwnerRecord> {
  const record = { from: m.owner_id, to, toShare: await shareRoleOf(actor.workspaceId, "metric", m.id, { person: to, group: null }) };
  await handOverMetric(actor, m.id, to, { tell: (n) => context.notices.push(n), expectFrom: m.owner_id });
  return record;
}

const owner: ChangeKind<OwnerInput, OwnerContext, OwnerRecord> = {
  parse: (input) => ({ to: idOf((input as { to?: unknown } | null)?.to) }),
  load: ownerContext,
  async plan(actor, context, m, { to }) {
    if (m.owner_id !== actor.personId && !mayAny(actor)) return cannot("Only the Metric's owner, an Owner or an Admin hands it over.");
    if (m.hierarchy_item_id) return cannot("A number of a Hierarchy is not handed over on its own.");
    if (m.owner_id === to) return ALREADY;
    const p = context.people.get(to);
    if (!p?.member || p.guest) return cannot("Pick another Member, not a Guest, to take it over.");
    if (!mayAny(actor) && !context.sees(to, m.id)) return cannot("Pick someone who already sees this Metric, or share it with them first.");
    if (m.formula && m.inputs_checked && (await withheldDerived(actor.workspaceId, context.all.map((x) => (x.id === m.id ? { ...x, owner_id: to } : x)))).has(m.id)) {
      return cannot("Pick someone who owns or edits the Metrics this one is calculated from.");
    }
    return context.sees(to, m.id) ? CHANGE : { outcome: "change", unseen: true };
  },
  apply: (actor, context, m, { to }) => handOver(actor, context, m, to),
  async found(_actor, _context, before, now, { to }) {
    // What the new owner's Share was is not known any more: null, so an Undo leaves them none.
    return before.owner_id !== to && now.owner_id === to ? { from: before.owner_id, to, toShare: null } : null;
  },
  async undo(actor, _context, m, { from, to, toShare }) {
    if (m.owner_id !== to) return false;
    try {
      await handOverMetric(actor, m.id, from, { tell: () => {}, keepOld: toShare === "editor", expectFrom: to });
    } catch (e) {
      if (e instanceof ChangedHands) return false;
      throw e;
    }
    // A Viewer Share can only be given back by the owner; anyone else leaves the person without it, never with more.
    if (toShare === "viewer" && from === actor.personId) await share(actor, "metric", m.id, to, "viewer");
    return true;
  },
  async redo(actor, context, m, record) {
    if (m.owner_id !== record.from) return null;
    let again: OwnerRecord;
    try {
      again = await handOver(actor, context, m, record.to);
    } catch (e) {
      if (e instanceof ChangedHands) return null;
      throw e;
    }
    context.notices.length = 0;
    return again;
  },
  describe: (_actor, context) => ({ people: choices(context.people, (p) => p.member && !p.guest), groups: [] }) satisfies PeopleChoices,
  async finish(actor, context) {
    for (const [recipientId, theirs] of perRecipient(context.notices.splice(0))) {
      if (theirs.length === 1) { await deliverNotice(actor.workspaceId, theirs[0]); continue; }
      // One message naming them all: each line is the single notice's subject, which this recipient would have got.
      // An "Offers ended" notice is about a Metric already counted.
      const n = new Set(theirs.map((t) => t.link?.split("?")[0])).size;
      const offers = theirs.some((t) => t.link?.endsWith("?tab=settings"));
      await deliverNotice(actor.workspaceId, {
        recipientId, senderId: actor.personId, quiet: true, link: "/metrics",
        subject: n === 1 ? "1 Metric was handed over" : `${n} Metrics were handed over`,
        text: `${theirs.map((t) => t.subject).join("\n")}\nThe owner of a Metric decides who sees it and who sends its values. A previous owner stays on as Editor.${offers ? " The other Workspaces lost the Offers that ended; you can offer those Metrics again from their pages." : ""}`,
      });
    }
  },
};

type Notice = Parameters<typeof deliverNotice>[1];
function perRecipient(notices: Notice[]): Map<string, Notice[]> {
  const byPerson = new Map<string, Notice[]>();
  for (const n of notices) byPerson.set(n.recipientId, [...(byPerson.get(n.recipientId) ?? []), n]);
  return byPerson;
}

// Submitters

type SubmitterInput = { mode: "add" | "remove"; person: string; askNow: boolean; /** A key's call: its first asks keep the programs' daily limit. */ program?: boolean };
type SubmitterContext = {
  people: Map<string, BulkPerson>;
  /** Who submits each chosen Metric, stand-ins not counted, each with the id of their Token. */
  has: Map<number, Map<string, number>>;
  /** The Token this batch inserted on each Metric. */
  added: Map<number, number>;
  /** "Was not asked" notices for the owners, sent once each by `finish`. */
  notSent: Notice[];
  /** Added up numbers of a Hierarchy that "Ask them now" left to the next scheduled ask. */
  below: number;
  editable: (m: Metric) => boolean;
  sees: (personId: string, metricId: number) => boolean;
  run?: AskingRun | null;
  /** "Ask them now" was wanted where Ziffr sends no combined Prompts, so nobody was asked. */
  noCombined?: boolean;
  /** A program's batch only: the figures collected for each person, to count the messages they make. */
  collected: Map<string, Asking[]>;
  /** Metrics a program's ask left out because of the daily limit. */
  held: number;
};
/** `token` is the Token an add inserted: Undo takes away only that one. */
type SubmitterRecord = { mode: "add" | "remove"; person: string; token?: number };

async function submitterContext(actor: Actor, metrics: Metric[]): Promise<SubmitterContext> {
  const ws = actor.workspaceId;
  const ids = metrics.map((m) => m.id);
  const [found, shares, tokens, all] = await Promise.all([
    people(actor),
    getShares(ws, false, actor.personId),
    ids.length ? db().from("tokens").select("id, metric_id, submitter_id").eq("workspace_id", ws).in("metric_id", ids).is("stands_in_for", null) : null,
    getMetrics(ws),
  ]);
  if (tokens?.error) throw new Error("Who submits could not be read.");
  const has = new Map<number, Map<string, number>>();
  for (const t of tokens?.data ?? []) has.set(t.metric_id as number, (has.get(t.metric_id as number) ?? new Map<string, number>()).set(t.submitter_id as string, t.id as number));
  const sees = await visibilityOfMany(ws, all, undefined, { standIns: true });
  return { people: found, has, added: new Map(), notSent: [], below: 0, held: 0, collected: new Map(), editable: (m) => mayEditMetric(actor, m, shares), sees: (p, m) => sees(p).metrics.has(m) };
}

/** Adds through the single operation. With "Ask them now" the Prompt is only collected, and sent by `finish`. */
async function add(actor: Actor, context: SubmitterContext, m: Metric, person: string, askNow: boolean, program = false): Promise<boolean> {
  const effects: MetricEffects = {
    ...metricEffects,
    inserted: (tokens) => { for (const t of tokens) context.added.set(m.id, t.id); },
    promptSubmitter: async (metricId, submitterId, by) => {
      if (!askNow) return false;
      // As for one Metric by key: the creator adding themself without a Workflow is sent nothing.
      if (program && submitterId === actor.personId && (m as Metric & { workflow_id?: number | null }).workflow_id == null) return false;
      try {
        context.run ??= startAsking(actor.workspaceId, await workspaceToday(actor.workspaceId));
        if (!context.run) {
          context.noCombined = true;
          return false;
        }
        if (!program && !(await claimFirstPrompt(actor.workspaceId, metricId, submitterId, 1_000_000))) return false;
        const step = context.run.step();
        const asked: Asking[] = [];
        const into = program ? (a: Asking) => { asked.push(a); } : step.into;
        const outcome = await deliverPrompt({ metricId, submitterId, senderId: by, into, onlyCombined: () => { context.below += 1; }, tellNotSent: (n) => context.notSent.push(n) });
        let heldBack = false;
        for (const a of asked) {
          if (await claimMessage(context, a)) step.into?.(a);
          else heldBack = true;
        }
        await step.done(async () => {});
        if (heldBack) context.held += 1;
        return heldBack ? false : outcome;
      } catch (e) {
        // The person is added; the next scheduled ask includes the Metric.
        console.error(`Bulk change: could not ask now (${(e as Error)?.name ?? "error"})`);
        return false;
      }
    },
  };
  return (await addSubmitters(actor, m.id, [person], effects)).length > 0;
}

/** How many messages these figures of one person make, by the way that needs the most: a first ask sent by several ways
 * counts once, as for one Metric. */
function messagesFor(asked: Asking[]): number {
  const vias = new Set(asked.flatMap((a) => a.routes.map((r) => r.via)));
  return Math.max(0, ...[...vias].map((via) => combinedChunks(via, asked.filter((a) => a.routes.some((r) => r.via === via)).map((a) => ({ form: a.metric.sources.includes("web_form") }))).length));
}

/** A program's first asks keep the daily limit per message, not per call: a figure that starts another message (Teams
 * lists one each) needs a claim of its own, and without one it waits for the next scheduled ask. */
async function claimMessage(context: SubmitterContext, a: Asking): Promise<boolean> {
  const have = context.collected.get(a.person.id) ?? [];
  const next = [...have, a];
  if (messagesFor(next) > messagesFor(have) && !(await claimFirstPrompt(a.workspaceId, a.metric.id, a.person.id, FIRST_PROMPTS_PER_PERSON_PER_DAY))) return false;
  context.collected.set(a.person.id, next);
  return true;
}

const remove = async (actor: Actor, m: Metric, person: string) => (await removeSubmitters(actor, m.id, [person])).length > 0;

const submitters: ChangeKind<SubmitterInput, SubmitterContext, SubmitterRecord> = {
  parse(input) {
    const i = input as { mode?: unknown; person?: unknown; askNow?: unknown } | null;
    return { mode: modeOf(i?.mode), person: idOf(i?.person), askNow: i?.askNow === true, program: (i as { program?: unknown } | null)?.program === true };
  },
  load: submitterContext,
  async plan(actor, context, m, { mode, person }) {
    if (!context.editable(m)) return cannot(notAnEditor("who submits"));
    const is = context.has.get(m.id)?.has(person) ?? false;
    if (mode === "remove") return is ? CHANGE : ALREADY;
    if (is) return ALREADY;
    if (m.formula) return cannot("A Derived Metric is computed; it takes no values.");
    if (!context.people.has(person)) return cannot("That person is not in this Workspace.");
    if (m.owner_id !== actor.personId && !context.sees(person, m.id)) return cannot(ONLY_OWNER_ADDS_UNSEEN);
    return CHANGE;
  },
  async apply(actor, context, m, { mode, person, askNow, program }) {
    const done = mode === "add" ? await add(actor, context, m, person, askNow, program) : await remove(actor, m, person);
    return done ? { mode, person, token: mode === "add" ? context.added.get(m.id) : undefined } : null;
  },
  async found(actor, context, before, _now, { mode, person }) {
    // An add counts only with the Token this batch inserted, never one another person added meanwhile.
    if (mode === "add") return context.added.has(before.id) ? { mode, person, token: context.added.get(before.id) } : null;
    const [then, now] = await Promise.all([context.has.get(before.id)?.has(person) ?? false, submitterContext(actor, [before])]);
    return then !== (now.has.get(before.id)?.has(person) ?? false) ? { mode, person } : null;
  },
  async undo(actor, context, m, { mode, person, token }) {
    const now = context.has.get(m.id)?.get(person);
    if (mode === "add" ? now === undefined || now !== token : now !== undefined) return false;
    return mode === "add" ? remove(actor, m, person) : add(actor, context, m, person, false);
  },
  async redo(actor, context, m, record) {
    const is = context.has.get(m.id)?.has(record.person) ?? false;
    if (is !== (record.mode === "remove")) return null;
    const done = record.mode === "add" ? await add(actor, context, m, record.person, false) : await remove(actor, m, record.person);
    return done ? { ...record, token: record.mode === "add" ? context.added.get(m.id) : undefined } : null;
  },
  describe(_actor, context) {
    const on = [...context.has.values()];
    return { people: choices(context.people, () => true).map((p) => ({ ...p, count: on.filter((s) => s.has(p.id)).length })), groups: [] } satisfies PeopleChoices;
  },
  async finish(actor, context) {
    await context.run?.flush();
    for (const [recipientId, theirs] of perRecipient(context.notSent.splice(0))) {
      await deliverNotice(actor.workspaceId, theirs.length === 1 ? theirs[0] : {
        recipientId, senderId: null, link: "/metrics",
        subject: `${theirs.length} requests for your Metrics were not sent`,
        text: theirs.map((t) => t.text).join("\n"),
      });
    }
    if (context.noCombined) return "Nobody was asked now: this Installation does not send one message for several numbers. The next scheduled ask includes them.";
    if (context.held) return `Not asked now for ${context.held}: asked already today, or ${FIRST_PROMPTS_PER_PERSON_PER_DAY} first asks to this person are used up. The next scheduled ask includes ${context.held === 1 ? "it" : "them"}.`;
    const n = context.below;
    if (n) return `${n} added up ${n === 1 ? "number of a Hierarchy is" : "numbers of a Hierarchy are"} not asked now; the next scheduled ask includes ${n === 1 ? "it" : "them"}.`;
  },
};

// Access

type Target = { person: string } | { group: number };
type AccessInput = { mode: "add" | "remove"; to: Target; role: ShareRole };
type AccessContext = {
  people: Map<string, BulkPerson>;
  groups: { id: number; name: string }[];
  /** The Share of each person (`p<id>`) and Group (`g<id>`) on each chosen Metric. */
  roles: Map<string, ShareRole>;
  cells: Set<number>;
  closed: Set<number>;
};
type AccessRecord = { to: Target; was: ShareRole | null; now: ShareRole | null };

const keyOf = (metricId: number, to: Target) => `${metricId}:${"person" in to ? `p${to.person}` : `g${to.group}`}`;

async function accessContext(actor: Actor, metrics: Metric[]): Promise<AccessContext> {
  const ws = actor.workspaceId;
  // Only the owner's own Metrics: whom another person shared theirs with is not read here.
  const mine = metrics.filter((m) => m.owner_id === actor.personId).map((m) => m.id);
  const [found, groups, shares, cells, closed] = await Promise.all([
    people(actor),
    getGroups(ws),
    mine.length ? db().from("shares").select("object_id, user_id, group_id, role").eq("workspace_id", ws).eq("object_type", "metric").in("object_id", mine) : null,
    cellsAmong(ws, mine),
    closedForOutsiders(ws, mine),
  ]);
  if (shares?.error) throw new Error("The Shares could not be read.");
  const roles = new Map((shares?.data ?? []).map((s) => [keyOf(s.object_id as number, s.user_id ? { person: s.user_id as string } : { group: s.group_id as number }), s.role as ShareRole]));
  return { people: found, groups: groups.map((g) => ({ id: g.id, name: g.name })), roles, cells, closed };
}

async function setShare(actor: Actor, metricId: number, to: Target, role: ShareRole | null): Promise<void> {
  if ("person" in to) await share(actor, "metric", metricId, to.person, role);
  else await shareWithGroup(actor, "metric", metricId, to.group, role);
}
const shareNow = (actor: Actor, metricId: number, to: Target) =>
  shareRoleOf(actor.workspaceId, "metric", metricId, "person" in to ? { person: to.person, group: null } : { person: null, group: to.group });

const access: ChangeKind<AccessInput, AccessContext, AccessRecord> = {
  parse(input) {
    const i = input as { mode?: unknown; person?: unknown; group?: unknown; role?: unknown } | null;
    const mode = modeOf(i?.mode);
    const role = i?.role ?? "viewer";
    if (role !== "viewer" && role !== "editor") throw new Refused("Pick Viewer or Editor.");
    if (i?.group !== undefined && i.group !== null) {
      if (!Number.isSafeInteger(i.group) || i.person) throw new Refused("Pick a person or a Group.");
      return { mode, role, to: { group: i.group as number } };
    }
    return { mode, role, to: { person: idOf(i?.person) } };
  },
  load: accessContext,
  async plan(actor, context, m, { mode, to, role }) {
    if (m.owner_id !== actor.personId) return cannot("Only the Metric's owner shares it.");
    const have = context.roles.get(keyOf(m.id, to)) ?? null;
    if (mode === "remove") return have ? CHANGE : ALREADY;
    if (context.cells.has(m.id)) return cannot("A number of a Hierarchy is shared only through the Hierarchy.");
    if ("person" in to) {
      const p = context.people.get(to.person);
      if (!p?.member || to.person === actor.personId) return cannot("Pick someone else in this Workspace.");
      if (p.guest && context.closed.has(m.id)) return cannot("This holds numbers that are for the members of this Workspace only, so it cannot be shared with a Guest.");
    } else if (!context.groups.some((g) => g.id === to.group)) return cannot("That Group is not in this Workspace.");
    // Adding never takes away: an Editor stays one.
    return have === "editor" || have === role ? ALREADY : CHANGE;
  },
  async apply(actor, _context, m, { mode, to, role }) {
    const was = await shareNow(actor, m.id, to);
    const want = mode === "add" ? role : null;
    if (was === want || (want === "viewer" && was === "editor")) return null;
    await setShare(actor, m.id, to, want);
    // Read back: the record says what really changed.
    const now = await shareNow(actor, m.id, to);
    if (now === was) throw new Refused("The Share could not be saved.");
    return { to, was, now };
  },
  async found(actor, context, before, _now, { to }) {
    const was = context.roles.get(keyOf(before.id, to)) ?? null;
    const now = await shareNow(actor, before.id, to);
    return now === was ? null : { to, was, now };
  },
  async undo(actor, _context, m, { to, was, now }) {
    if ((await shareNow(actor, m.id, to)) !== now) return false;
    await setShare(actor, m.id, to, was);
    return true;
  },
  async redo(actor, _context, m, record) {
    if ((await shareNow(actor, m.id, record.to)) !== record.was) return null;
    await setShare(actor, m.id, record.to, record.now);
    return record;
  },
  describe(actor, context, metrics) {
    const keys = [...context.roles.keys()];
    const count = (who: string) => keys.filter((k) => k.endsWith(`:${who}`)).length;
    return {
      people: choices(context.people, (p) => p.member && p.id !== actor.personId).map((p) => ({ ...p, count: count(`p${p.id}`) })),
      groups: context.groups.map((g) => ({ ...g, count: count(`g${g.id}`) })),
      openTotals: metrics.filter((m) => m.owner_id === actor.personId && m.total?.open).map((m) => m.id),
    } satisfies PeopleChoices;
  },
};

/** The registry's entries for people. */
export const PEOPLE_KINDS = { owner, submitters, access } as const;
