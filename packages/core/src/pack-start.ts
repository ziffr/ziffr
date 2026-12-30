// The guided Pack set-up through the core (spec 0068; GLOSSARY: Pack, Position, Repeat, Contact, Submitter, Approver,
// Target Series, Deck Template, Workflow, Trial Workspace, Practice Workspace): what starting a Pack offers, and setting
// it up from the answers in steps: check everything, install, add the Contacts that are missing, set up as any Set up,
// join Metrics without a Pack Workflow to one for their period, write the numbers asked as targets, make the decks.
// A Marketplace Pack not installed yet is started from the file fetched at that moment, its signature checked; "Set it
// up" fetches and checks it again and installs only the file the person looked at.
// Security: only Owners and Admins, never through a key, never in the demo, only in their Workspace. A browser names
// ids, versions, keys, typed names, addresses and numbers: their shape and size are checked here, an address is looked up among
// the people of this Workspace only, and pack-start-plan.ts and the Set up check every id again. Everything is made
// through the operation a person uses by hand (addContact, setUpStep, saveSeriesRows, makeDeckFromTemplate,
// joinPeriodWorkflows), so rights, limits and the Audit Log apply. No invitation is made, no first request is sent
// (askNow is never set) and nothing is shared unless ticked: whoever was named is asked by their Workflow's next run.
// What comes back names only what this Owner or Admin may see: the Pack's words, the people of the Workspace by name,
// and what they just made.
import type { ShownFlow } from "./kit-flow-files";
import type { ShownTerms } from "./kit-lock";
import { makeDeckFromTemplate } from "./deck-write";
import { describeFromTemplate, NoSlide } from "./deck-template-slides";
import { checkDescribedDeckTemplateFileValue } from "@ziffr/pack/described-deck-template";
import { db } from "./db";
import { Forbidden, Refused, type Actor } from "./actor";
import { visibleMetricIds } from "./access";
import { nextAskingRun } from "./asking-schedule";
import { templateSlots } from "./dashboard-template-file";
import { fillsComplete } from "./team-templates";
import { feedTemplates, type FeedTemplateInfo } from "./feed-template-download";
import { yearStartFor } from "./fiscal-year";
import { bundledPacks, installIncludedPack, readIncludedPack } from "./included-packs";
import { ownerOrAdminHasOwnValue } from "./invite-gate";
import { mailOn } from "./mail";
import { marketplaceVersionPath } from "@ziffr/pack/marketplace";
import { FILE_CHANGED, marketplacePackToStart } from "./marketplace";
import { saveSeriesRows } from "./metrics";
import type { Pack } from "./pack";
import { installManifest, itemHash, storedItems, type PackPreview, type LooksReport } from "./packs";
import { listed } from "./pack-places";
import { hierarchyKit, NO_HIERARCHIES } from "./hierarchy-kit-hook";
import { setUpFromPack, setUpStep, wordsForPeople, type GuidedStep, type SetupRun } from "./pack-setup";
import { setupPeople, unsubscribedNote, type Blueprint, type PackSetupInput, type PlannedMetric, type SetupPerson } from "./pack-setup-build";
import { limitHelp } from "./limit-help";
import type { LimitHelp } from "./limit-words";
import { assertSetsUp, installedForSetup, poolShort, roomFor, roomNow, type EntryRow, type TemplateRow } from "./pack-setup-install";
import { claimGuidedRecord, dropIdleGuided, heldKey, setupStates, stillMade, type GuidedRecord, type MadeThing, type SetupState } from "./pack-setup-record";
import { entryTotal, isComputed } from "./pack-setup-totals";
import type { PackSampleEntry } from "./pack-sample";
import { madeUpPackId } from "./practice-relations";
import { declarationsFrom, type DeclaredEntry, type DeclaredTemplate } from "./pack-start-declarations";
import { asAddress, planStart, targetPeriods, type StartContext, type StartPickable, type StartPlan } from "./pack-start-plan";
import { askingOpen } from "./pack-ask-gate";
import { START_METRICS_MAX, startSelection, startSteps, type StartChoices, type StartDeck, type StartDeclarations, type StartPerson, type StartRoom } from "./pack-start-steps";
import { joinPeriodWorkflows } from "./period-workflows";
import { isPracticeWorkspace, verifiedSignInAddress } from "./practice";
import { sendingLimit } from "./sending-limit";
import { addContact, DEMO_WORKSPACE_ID } from "./team";
import { peopleIn } from "./submissions";
import { trialLimitsInEffect } from "./trial-limits-in-effect";
import { trialEndsAt } from "./trials";
import type { DashboardTemplateBody, DeckTemplateBody, Metric, Period, SlideBody, Slot, WorkflowConfig } from "./types";
import { assertWidgetDesigns } from "./widget-designs";
import { openWorkflowRows } from "./workflow-rows";
import { workflowSchedule } from "./workflows";
import { getMetrics } from "./workspace-data";
import { localTime, workspaceClock } from "./workspace-clock";

/** Which Pack to start: one of Ziffr's own by its id, a Marketplace Pack by id and version, or one the Workspace has
 * installed by the install's number. */
export type PackStartRef = { included: string } | { marketplace: string; version: string } | { install: number };

/** What starting a Pack offers. `startSteps(declarations, room)` makes its screens; `checkStart` its check screen. */
export type PackStartOptions = {
  pack: { id: string; name: string; version: string; installId: number | null };
  declarations: StartDeclarations;
  room: StartRoom;
  me: { id: string; name: string };
  /** Everyone else already here who may be picked: names and what they are, no addresses. */
  people: StartPickable[];
  /** The texts aimed at assistants to be confirmed before "Set it up" installs the Pack. */
  assistantTexts: { path: string; text: string }[];
  /** For a Marketplace Pack not installed yet, the mark of the file this was read from; "Set it up" sends it back. */
  fileMark: string | null;
  /** Who the person may agree to send their name and address to at "Set it up". */
  partner?: string;
  /** The automation flows that come with a Marketplace file, to be looked at before it is added. */
  flows?: ShownFlow[];
  /** The price and trial the person confirms at "Set it up". */
  terms?: ShownTerms;
  /** The Workspace's day, and when its daily run asks next. */
  clock: { today: string; hour: number; timeZone: string; runHour: number; todayRan: boolean };
  /** A set-up of this person's that stopped half way: what it made, which is kept. */
  unfinished: { made: string[] } | null;
  /** Why it cannot be set up here, in words, or null. */
  blocked: string | null;
  /** Set where `blocked` is a limit: the way out of it. */
  limitHelp?: LimitHelp;
  /** Whether "Set up and ask" may be offered: false in a Practice Workspace and in a Trial Workspace whose invitations are
   * still locked (spec 0080), where the steps stay as they were. */
  asksAtOnce: boolean;
  /** Where nothing is asked: the Pack's Hierarchies, how many are not made here yet, and why none can be. */
  hierarchies?: { names: string[]; missing: number; refusal: string | null };
};

/** What a finished set-up made, who is asked from when, and what is left to do. */
export type PackStartResult = {
  pack: { installId: number; name: string };
  metrics: { id: number; slug: string; name: string; key: string; line: string | null; takesValues: boolean }[];
  dashboards: { id: number; name: string }[];
  decks: { id: number; name: string }[];
  workflows: { id: number; name: string }[];
  /** Who submits what was made, and the day of the next run that asks them; null where nothing asks by itself. */
  asked: { id: string; name: string; you: boolean; metrics: string[]; from: string | null }[];
  /** The numbers that take values and nobody submits yet. */
  unasked: { id: number; slug: string; name: string }[];
  /** The Positions the person setting up holds until someone has joined. */
  held: { position: string; name: string; line: string | null; for: { id: string; name: string }; approves: boolean }[];
  /** Whom to offer an invitation, by its own button. None was sent. */
  invite: { id: string; name: string; role: "member" | "guest" }[];
  leftOut: { name: string; why: string }[];
  notes: string[];
  /** How many numbers asked at set-up are written as targets. */
  targets: number;
  /** Where the numbers of a system come from for now, and the templates for them when the system was chosen. */
  source: "typed" | "system" | null;
  templates: FeedTemplateInfo[];
  /** A trial whose Owner has no value of their own yet, so nobody can be invited. */
  needsFirstValue: boolean;
  /** Whether email is set up; without it requests wait in the Outbox. */
  mail: boolean;
};

/** What one call of the set-up did: all of it, or how far it is. Send `run` back with the same choices. */
export type PackStartStep = ({ done: false; run: SetupRun; made: number; of: number } | { done: true; result: PackStartResult })
  & { /** App Looks that the install this step made left out, with why. */ looksLeftOut?: { name: string; reason: string }[] };

const AGAIN = "Answer the questions again.";
const SET_UP = "This Starter Kit is set up here already. Open the Starter Kits page to see it or add to it.";
const GONE = "This set-up cannot go on from here. Press Try again.";
const OTHER_SOURCE = "This Workspace has this Starter Kit from another source: open it on the Starter Kits page.";

// ---- The Pack ----

/** A Pack as the set-up reads it, installed or not. */
export type Source = {
  installId: number | null; pack: { id: string; name: string; version: string }; declarations: StartDeclarations; entries: DrawnEntry[]; templates: DeclaredTemplate[]; assistantTexts: { path: string; text: string }[]; blocked: string | null;
  /** The Preview of a Pack not installed yet. */
  view: PackPreview | null;
  /** The partner the person may send their name and address to, when this file is a partner's. */
  partner?: string;
  /** The automation flows that come with a Marketplace file, to be looked at before it is added. */
  flows?: ShownFlow[];
  /** The price and trial of a priced file, to be confirmed at "Set it up". */
  terms?: ShownTerms;
  /** For a Pack not installed yet: installing what was just read, and reading it again as the Workspace then has it. */
  add: { install: (confirmed: StartChoices["confirmed"], report?: LooksReport) => Promise<number>; again: () => Promise<Source> } | null;
  /** The mark of a Marketplace file not installed yet. */
  fileMark: string | null;
  /** Its signature holds, or held when it was installed. */
  signed: boolean;
};
/** What a Source that is installed already has nothing of. */
const INSTALLED = { view: null, add: null, fileMark: null } as const;
/** A Metric Catalog entry with what Sample Data reads of it. */
type DrawnEntry = DeclaredEntry & Pick<EntryRow, "aggregation" | "unit" | "unit_position" | "format" | "decimals" | "polarity" | "target_min" | "target_max"> & Partial<Pick<PackSampleEntry, "kind" | "scale">>;

/** An install of the actor's Workspace as a set-up reads it (Owners and Admins; Forbidden for anyone else's). */
export async function installedSource(actor: Actor, installId: number): Promise<Source> {
  const p = await installedForSetup(actor, installId);
  const ws = actor.workspaceId;
  const [{ data: row, error }, { data: decks, error: unread }] = await Promise.all([
    db().from("pack_installs").select("pack_id, manifest, signed").eq("id", p.install.id).eq("workspace_id", ws).single(),
    db().from("team_templates").select("id, kind, pack_key, name, slots, body").eq("workspace_id", ws).eq("pack_install_id", p.install.id).eq("kind", "deck").order("id"),
  ]);
  if (error || unread) throw new Error("The Starter Kit could not be read.");
  const templates = [...p.dashboards.values(), ...(decks as TemplateRow[] as DeclaredTemplate[]), ...p.workflows.values()] as DeclaredTemplate[];
  const entries = [...p.entries.values()];
  return {
    installId: p.install.id, pack: { id: String(row.pack_id), name: p.install.name, version: p.install.version },
    declarations: declarationsFrom(row.manifest, entries, templates), entries, templates, assistantTexts: [], blocked: null,
    signed: row.signed === true, ...INSTALLED,
  };
}

/** The Workspace's install of a Pack under this id, if it has one, as a set-up reads it; blocked where it came from
 * somewhere else than the set-up was started from. */
async function installedAs(actor: Actor, packId: string, from: "included" | "marketplace" | "upload"): Promise<Source | null> {
  const { data: has, error } = await db().from("pack_installs").select("id, source").eq("workspace_id", actor.workspaceId).eq("pack_id", packId).maybeSingle();
  if (error) throw new Error("The Starter Kit could not be read.");
  if (!has) return null;
  return { ...(await installedSource(actor, Number(has.id))), blocked: has.source !== from ? OTHER_SOURCE : null };
}

/** One of Ziffr's own Packs: its install when the Workspace has it, else what installing it would keep. */
async function includedSource(actor: Actor, packId: string): Promise<Source> {
  // Refuses an id that is none of Ziffr's own, before anything else.
  const read = await readIncludedPack(actor, packId);
  const bundled = bundledPacks().get(packId);
  if (!read.ok || !bundled) throw new Forbidden("Ziffr has no such Starter Kit of its own.");
  const { pack } = bundled;
  return (await installedAs(actor, pack.id, "included")) ?? {
    installId: null, ...startFromPack(pack), assistantTexts: read.preview.assistantTexts, blocked: read.preview.blocked,
    view: read.preview, fileMark: null, signed: true,
    add: { install: (confirmed, report) => installIncludedPack(actor, packId, confirmed, report), again: () => includedSource(actor, packId) },
  };
}

/** A Marketplace Pack by id and version: its install when the Workspace has it (the Marketplace is not asked then), else
 * what installing the file fetched now would keep. */
async function marketplaceSource(actor: Actor, packId: string, version: string): Promise<Source> {
  // Both come from a browser: refused unless they are an id and a version, before anything is read or asked.
  if (!marketplaceVersionPath(packId, version)) throw new Forbidden();
  const has = await installedAs(actor, packId, "marketplace");
  if (has) return has;
  const read = await marketplacePackToStart(actor, packId, version);
  return {
    installId: null, ...startFromPack(read.pack), assistantTexts: read.preview.assistantTexts, blocked: read.preview.blocked,
    view: read.preview, fileMark: read.mark, signed: true, ...(read.partner ? { partner: read.partner } : {}), ...(read.terms ? { terms: read.terms } : {}), ...(read.flows ? { flows: read.flows } : {}),
    add: { install: read.install, again: () => marketplaceSource(actor, packId, version) },
  };
}

/** What the set-up reads of a checked Pack that is not installed: what installing it would keep. Nothing is written. */
export function startFromPack(pack: Pack): Pick<Source, "pack" | "declarations" | "entries" | "templates"> {
  const stored = storedItems(pack);
  const entries = stored.catalog.map((e): DrawnEntry => ({ ...(e as unknown as DrawnEntry), pack_key: e.key, total: "total" in e ? e.total : null }));
  // A Widget Template is nothing a set-up fills or draws: it waits where a widget is added.
  const templates = stored.templates.filter((t) => t.kind !== "widget").map((t) => ({ kind: t.kind, pack_key: t.key, name: t.name, slots: t.slots, body: t.body }) as DeclaredTemplate);
  const widgets = stored.templates.length - templates.length;
  const declarations = { ...declarationsFrom(installManifest(pack, stored), entries, templates), ...(widgets ? { widgets } : {}) };
  return { pack: { id: pack.id, name: pack.name, version: pack.version }, declarations, entries, templates };
}

function sourceOf(actor: Actor, ref: PackStartRef): Promise<Source> {
  const r = (ref ?? {}) as { included?: unknown; marketplace?: unknown; version?: unknown; install?: unknown };
  if (typeof r.included === "string") return includedSource(actor, r.included);
  if (typeof r.marketplace === "string" && typeof r.version === "string") return marketplaceSource(actor, r.marketplace, r.version);
  if (typeof r.install === "number") return installedSource(actor, r.install);
  throw new Forbidden();
}

// ---- The Workspace ----

/** Where an install's Set ups stand: the guided one still open, the finished one, and why no new one may start. */
async function standing(actor: Actor, installId: number | null): Promise<{ open: SetupState | null; done: SetupState | null; blocked: string | null }> {
  if (installId === null) return { open: null, done: null, blocked: null };
  const states = await setupStates(actor, installId);
  const open = states.find((s) => s.guided && !s.finished) ?? null;
  const done = states.find((s) => s.guided && s.finished) ?? null;
  if (states.some((s) => s !== open && (s.finished || s.made > 0))) return { open: null, done, blocked: SET_UP };
  if (open && open.by !== actor.personId) {
    if (open.made > 0) return { open: null, done: null, blocked: "Someone else started setting this Starter Kit up here. They can finish it." };
    // One that made nothing holds nobody up.
    await dropIdleGuided(actor, open.id);
    return { open: null, done: null, blocked: null };
  }
  return { open, done: null, blocked: null };
}

/** The room for a set-up; `made` Metrics of an unfinished one are there already and count as its own. */
export async function roomOf(actor: Actor, made: number): Promise<StartRoom> {
  const ws = actor.workspaceId;
  const [room, ends, practice] = await Promise.all([roomNow(actor, START_METRICS_MAX), trialEndsAt(ws), isPracticeWorkspace(ws)]);
  const metrics = room ? room.allowed + made : null;
  const limit = room ? { limit: { facts: room.facts, help: room.help } } : {};
  if (!ends) return { metrics, trial: null, practice, ...limit };
  const [limits, { data: taken, error }, { count, error: unread }] = await Promise.all([
    trialLimitsInEffect(), db().rpc("trial_people", { p_workspace: ws }), db().from("memberships").select("user_id", { count: "exact", head: true }).eq("workspace_id", ws),
  ]);
  if (error || unread) throw new Error("The trial's places could not be counted.");
  return { metrics, practice, ...limit, trial: { metricCap: limits.metrics, places: Math.max(0, limits.people - Number(taken)), others: Math.max(0, (count ?? 0) - 1) } };
}

/** Why nothing can be added here: a trial that has ended. */
export async function ended(actor: Actor): Promise<string | null> {
  const ends = await trialEndsAt(actor.workspaceId);
  return ends && ends.getTime() <= Date.now() ? "This trial has ended: nothing can be added." : null;
}

const pickable = (p: SetupPerson): StartPickable => ({ id: p.id, name: p.name, kind: p.kind });
const typed = (choices: StartChoices): StartPerson[] => [
  ...(choices.who ?? []).map((w) => w.person), ...(choices.providers ?? []),
  ...(choices.lines ?? []).flatMap((l) => [...(l.person ? [l.person] : []), ...(l.others ?? []).map((o) => o.person)]),
];

/** Who is here, and which of the typed addresses belong to them. The person setting up comes first, then Members and
 * Guests before Contacts. Addresses stay on the server. The caller has checked who asks. */
export async function contextOf(actor: Actor, choices: StartChoices): Promise<StartContext> {
  const people = await setupPeople(actor);
  const me = people.get(actor.personId);
  if (!me) throw new Forbidden();
  const wanted = new Set(typed(choices).flatMap((p) => (p.who === "new" ? [asAddress(p.email)] : [])));
  const byEmail = new Map<string, string>();
  if (wanted.size) {
    const rank = (id: string) => (id === actor.personId ? 0 : people.get(id)?.kind === "contact" ? 2 : 1);
    const detailed = (await peopleIn(actor.workspaceId, { contactDetails: true })).sort((a, b) => rank(a.id) - rank(b.id));
    const own = await verifiedSignInAddress(actor.personId);
    for (const found of [...(own ? [{ id: actor.personId, email: own }] : []), ...detailed]) {
      const email = found.email ? asAddress(found.email) : "";
      if (wanted.has(email) && !byEmail.has(email) && people.has(found.id)) byEmail.set(email, found.id);
    }
  }
  return { me: { id: me.id, name: me.name }, people: [...people.values()].map(pickable), byEmail };
}

const withLine = (name: string, line: string | null) => (line ? `${name}, ${line}` : name);

/** What was made, in words of the Pack and the names this person typed. */
function madeWords(d: StartDeclarations, made: MadeThing[]): string[] {
  const lists = { metric: ["", d.metrics], dashboard: ["the dashboard ", d.dashboards], workflow: ["the Workflow ", d.workflows], deck: ["the deck ", d.decks] } as const;
  return made.map((m) => {
    const [what, list] = lists[m.kind];
    return `${what}${withLine(list?.find((x) => x.key === m.key)?.name ?? m.key, m.line?.name ?? null)}`;
  });
}

/** What starting a Pack offers here (Owners and Admins). Nothing is written, but an idle set-up of someone else that
 * made nothing is taken away. */
export async function startOptions(actor: Actor, ref: PackStartRef): Promise<PackStartOptions> {
  assertSetsUp(actor);
  return optionsOf(actor, await sourceOf(actor, ref));
}

/** The whole first screen from one reading of the Pack, so a Marketplace file is fetched once and what is offered, drawn
 * and previewed is one file: `startOptions`, `startDrawing` and, for a Pack not installed yet, its Preview. */
export async function startScreen(actor: Actor, ref: PackStartRef): Promise<{ options: PackStartOptions; drawing: PackStartDrawing; view: PackPreview | null }> {
  assertSetsUp(actor);
  const source = await sourceOf(actor, ref);
  return { options: await optionsOf(actor, source), drawing: drawingOf(source), view: source.view };
}

/** What a read Pack offers this person here. The caller has checked who asks. */
async function optionsOf(actor: Actor, source: Source): Promise<PackStartOptions> {
  const stands = await standing(actor, source.installId);
  const made = stands.open ? await stillMade(actor, stands.open.id) : [];
  const [room, people, clock, over] = await Promise.all([roomOf(actor, made.filter((m) => m.kind === "metric").length), setupPeople(actor), workflowSchedule(actor), ended(actor)]);
  const [preview] = startSteps(source.declarations, room);
  const hierarchies = preview.step === "preview" ? await hierarchiesOf(actor, source.declarations.hierarchies ?? []) : null;
  // A kit of only Hierarchies has nothing a second run could double (one of the name stays), so an earlier run, whole or
  // half, never blocks it: what is still missing can be made, and a success is no warning.
  const earlier = hierarchies && preview.step === "preview" && !preview.setsUp && stands.blocked === SET_UP ? null : stands.blocked;
  const me = people.get(actor.personId);
  if (!me) throw new Forbidden();
  // Whoever may not count the Metric Pool has none of it in `room`, so the core says here when it is completely full.
  const unmade = source.declarations.metrics.length - made.filter((m) => m.kind === "metric").length;
  const short = !source.blocked && !earlier && !over && preview.step === "preview" && !preview.blocked && preview.setsUp && unmade > 0 ? await poolShort(actor, unmade) : null;
  const tooSmall = preview.step === "preview" && preview.blocked && room.limit ? room.limit.help : short ? await limitHelp(actor) : null;
  return {
    pack: { ...source.pack, installId: source.installId },
    declarations: source.declarations, room,
    ...(hierarchies ? { hierarchies } : {}),
    me: { id: me.id, name: me.name },
    people: [...people.values()].filter((p) => p.id !== actor.personId).map(pickable),
    assistantTexts: source.assistantTexts,
    fileMark: source.fileMark,
    ...(source.flows ? { flows: source.flows } : {}),
    ...(source.partner ? { partner: source.partner } : {}),
    ...(source.terms ? { terms: source.terms } : {}),
    clock: { today: clock.today, hour: clock.hour, timeZone: clock.timeZone, runHour: clock.runHour, todayRan: clock.todayRan },
    unfinished: made.length ? { made: madeWords(source.declarations, made) } : null,
    blocked: source.blocked ?? earlier ?? over ?? (preview.step === "preview" ? preview.blocked ?? short : null),
    ...(!source.blocked && !earlier && !over && tooSmall ? { limitHelp: tooSmall } : {}),
    asksAtOnce: await askingOpen(actor),
  };
}

// Where the Hierarchies of a Pack stand here: how many are still to be made, and why none can be.
async function hierarchiesOf(actor: Actor, names: string[]): Promise<PackStartOptions["hierarchies"] | null> {
  if (!names.length) return null;
  const kit = hierarchyKit();
  const refusal = kit ? await kit.refusal(actor) : NO_HIERARCHIES;
  if (refusal) return { names, missing: names.length, refusal };
  const here = new Set((await kit!.list(actor)).map((h) => h.name.toLowerCase()));
  return { names, missing: names.filter((n) => !here.has(n.toLowerCase())).length, refusal: null };
}

/** Sets up an installed Pack that holds only Hierarchies (Owners and Admins): each is made unless one of its name is
 * there; what was left out comes back in words. */
export async function setUpPackHierarchies(actor: Actor, installId: number): Promise<{ made: string[]; byHand: string[] }> {
  assertSetsUp(actor);
  const over = await ended(actor);
  if (over) throw new Refused(over);
  const p = await installedForSetup(actor, Number(installId));
  const done = await setUpFromPack(actor, p.install.id, { metrics: [], hierarchies: p.hierarchies.map((h) => h.key) });
  return { made: done.hierarchies, byHand: done.byHand };
}

// ---- The answers, from a browser ----

const KEY = /^[a-z][a-z0-9-]{0,39}$/;

function must(ok: unknown): asserts ok {
  if (!ok) throw new Refused(AGAIN);
}
const record = (v: unknown): Record<string, unknown> => { must(v && typeof v === "object" && !Array.isArray(v)); return v as Record<string, unknown>; };
const many = <T>(v: unknown, most: number, one: (x: unknown) => T): T[] | undefined => {
  if (v === undefined || v === null) return undefined;
  must(Array.isArray(v) && v.length <= most);
  return (v as unknown[]).map(one);
};
const word = (v: unknown, most: number): string => { must(typeof v === "string" && v.length <= most); return v as string; };
const key = (v: unknown): string => { must(typeof v === "string" && KEY.test(v)); return v as string; };

/** One person as a browser names them, shape and sizes checked. */
export function cleanPerson(v: unknown): StartPerson {
  const p = record(v);
  if (p.who === "me") return { who: "me" };
  if (p.who === "here") return { who: "here", id: word(p.id, 64) };
  must(p.who === "new");
  return { who: "new", name: word(p.name, 320), email: word(p.email, 320) };
}

/** The answers as a browser sends them, every shape and size checked, and nothing else taken over. */
function cleanChoices(input: unknown): StartChoices {
  const c = record(input);
  const lines = many(c.lines, 250, (v) => {
    const l = record(v);
    return {
      repeat: key(l.repeat),
      ...(l.name === undefined ? {} : { name: word(l.name, 240) }),
      ...(l.person === undefined ? {} : { person: cleanPerson(l.person) }),
      ...(l.others === undefined ? {} : { others: many(l.others, 20, (o) => ({ position: key(record(o).position), person: cleanPerson(record(o).person) })) ?? [] }),
    };
  });
  const who = many(c.who, 20, (v) => ({ position: key(record(v).position), person: cleanPerson(record(v).person) }));
  const providers = many(c.providers, 20, cleanPerson);
  const numbers = many(c.numbers, 600, (v) => {
    const n = record(v);
    must(typeof n.value === "number" && Number.isFinite(n.value) && (n.line === undefined || (Number.isInteger(n.line) && (n.line as number) >= 0 && (n.line as number) < 250)));
    return { metric: key(n.metric), ...(n.line === undefined ? {} : { line: n.line as number }), value: n.value as number };
  });
  const shares = many(c.shares, 1000, (v) => word(v, 400));
  must(c.source === undefined || c.source === "typed" || c.source === "system");
  const confirmed = c.confirmed === undefined ? undefined : record(c.confirmed);
  return {
    ...(lines ? { lines } : {}), ...(who ? { who } : {}), ...(providers ? { providers } : {}), ...(numbers ? { numbers } : {}), ...(shares ? { shares } : {}),
    ...(c.source === undefined ? {} : { source: c.source as "typed" | "system" }),
    ...(confirmed ? { confirmed: { assistantTexts: confirmed.assistantTexts === true, ...(typeof confirmed.shareContact === "string" ? { shareContact: word(confirmed.shareContact, 100) } : {}), ...(typeof confirmed.flows === "string" ? { flows: confirmed.flows.slice(0, 20000) } : {}), ...(confirmed.terms === undefined ? {} : { terms: word(confirmed.terms, 64) }), ...(confirmed.fileMark === undefined ? {} : { fileMark: word(confirmed.fileMark, 64) }) } } : {}),
  };
}

// ---- Setting up ----

/** Adds the Contacts the plan names, and answers each one's id by its reference. Someone added meanwhile is used.
 * `beat` is called before each one. */
export async function addContacts(actor: Actor, plan: Pick<StartPlan, "contacts" | "people">, choices: StartChoices, added: string[], beat?: () => Promise<void>): Promise<Map<string, string>> {
  const ids = new Map<string, string>([["me", actor.personId]]);
  for (const ref of plan.contacts) {
    await beat?.();
    const p = plan.people.find((x) => x.ref === ref)!;
    try {
      ids.set(ref, await addContact(actor, { name: p.name, email: p.email! }));
      added.push(p.name);
    } catch (e) {
      const found = (await contextOf(actor, choices)).byEmail?.get(p.email!);
      if (!found) throw e;
      ids.set(ref, found);
    }
  }
  return ids;
}

/** The plan as a Set up takes it, with the people's ids. */
function setupInput(d: StartDeclarations, plan: StartPlan, choices: StartChoices, id: (ref: string) => string): PackSetupInput {
  const per = <T extends { key: string; per?: string }>(list: T[] | undefined, made: { key: string }[]) => {
    const picked = (list ?? []).filter((t) => made.some((m) => m.key === t.key));
    return { once: picked.find((t) => t.per === undefined), lines: picked.filter((t) => t.per !== undefined) };
  };
  const flows = per(d.workflows, plan.workflows);
  const boards = per(d.dashboards, plan.dashboards);
  // Where Positions name the Approvers the Set up takes them from there.
  const flow = (w: { key: string; approveBy?: string[] }) => ({ key: w.key, ...(w.approveBy?.length ? {} : { approvers: plan.workflows.find((x) => x.key === w.key)!.approvers.map(id) }) });
  const fills = (list: StartPlan["fills"]) => list.map((f) => ({ position: f.position, people: f.people.map(id) }));
  return {
    metrics: d.metrics.map((m) => m.key),
    submitters: plan.providers.map(id),
    fromSystem: d.metrics.filter((m) => m.comesFrom === "system").map((m) => m.key),
    typesThem: choices.source === "typed",
    workflow: flows.once ? flow(flows.once) : null,
    lineWorkflows: flows.lines.map(flow),
    dashboard: boards.once ? { key: boards.once.key } : null,
    lineDashboards: boards.lines.map((t) => ({ key: t.key })),
    people: fills(plan.fills),
    lines: plan.lines.map((l) => ({ repeat: l.repeat, name: l.name, people: fills(l.fills) })),
    shares: choices.shares ?? [],
  };
}

type Made = Parameters<GuidedStep["after"]>[1];
const madeId = (made: Made, m: PlannedMetric) => made.get(m.plan)!.id;

/** Writes each number asked at set-up as the target of every period of its span, unchanged. */
async function writeTargets(actor: Actor, d: StartDeclarations, targets: StartPlan["targets"], b: Blueprint, made: Made, beat: () => Promise<void>) {
  if (!targets.length) return;
  const ws = actor.workspaceId;
  const today = localTime(new Date(), (await workspaceClock(actor)).timeZone).day;
  for (const t of targets) {
    const metric = d.metrics.find((m) => m.key === t.metric)!;
    const planned = b.metrics.find((m) => m.entry.pack_key === t.metric && (m.line?.name ?? null) === t.line);
    if (!planned || !metric.ask) continue;
    await beat();
    const [own, span] = await Promise.all([yearStartFor(ws, metric.period as Period), yearStartFor(ws, metric.ask.every)]);
    const periods = targetPeriods(today, metric.period, metric.ask.every, own, span);
    await saveSeriesRows(actor, madeId(made, planned), "target", periods.map((period) => ({ period, value: t.value })), `From the set-up of ${d.name}`);
  }
}

/** A Pack's Deck Template's Slots filled with the Metrics made from the entries they suggest. */
const deckFills = (t: StartDeck, madeFor: (key: string | null | undefined) => number[]) => t.slots.map((s) => madeFor(s.suggests).slice(0, s.multiple ? 50 : 1));

/** The decks Ziffr was to make of which these Metrics carry not one slide, a template drawn in the old editor that
 * names no Metric among them, as left out of the set-up. Worked out from what is there, so every press says the same.
 * Visibility: names the Pack's own deck, never a Metric. */
async function decksWithoutSlides(actor: Actor, installId: number, d: StartDeclarations, made: MadeThing[], metrics: { id: number; key: string }[], all: Metric[], seen: Set<number>): Promise<{ name: string; why: string }[]> {
  const missing = startSelection(d).decks.filter((t) => !made.some((x) => x.kind === "deck" && x.key === t.key));
  const drawn = missing.filter((t) => !t.made && !t.slots.length).map((t) => ({ name: t.name, why: "It names no number, so there are no slides to make from it." }));
  const wanted = missing.filter((t) => t.made);
  if (!wanted.length) return drawn;
  const { data, error } = await db().from("team_templates").select("pack_key, body").eq("workspace_id", actor.workspaceId).eq("pack_install_id", installId).eq("kind", "deck");
  if (error) throw new Error("The Starter Kit's Deck Templates could not be read.");
  return drawn.concat(wanted.flatMap((t) => {
    const body = data.find((x) => x.pack_key === t.key)?.body as DeckTemplateBody | undefined;
    const file = checkDescribedDeckTemplateFileValue(body?.made);
    const fills = deckFills(t, (key) => metrics.filter((m) => m.key === key).map((m) => m.id));
    // As makeDeckFromTemplate asks: what it would not take is not this reason.
    if (!file.ok || !fillsComplete(templateSlots(file.value.slots), fills)) return [];
    try {
      describeFromTemplate(file.value, fills, all, (m) => seen.has(m));
      return [];
    } catch (e) {
      if (!(e instanceof NoSlide)) throw e;
      return [{ name: t.name, why: "None of its slides can be made from these numbers." }];
    }
  }));
}

/** Makes each Deck whose Slots the Pack's entries fill, once, owned by the person setting up. A deck without a single
 * slide to make is passed over, and the result says so (decksWithoutSlides). */
async function makeDecks(actor: Actor, installId: number, d: StartDeclarations, b: Blueprint, made: Made, kept: GuidedRecord) {
  const wanted = startSelection(d).decks.filter((t) => !kept.madeBefore.some((x) => x.kind === "deck" && x.key === t.key));
  if (!wanted.length) return;
  const { data, error } = await db().from("team_templates").select("id, pack_key, name").eq("workspace_id", actor.workspaceId).eq("pack_install_id", installId).eq("kind", "deck");
  if (error) throw new Error("The Starter Kit's Deck Templates could not be read.");
  for (const t of wanted) {
    const template = data.find((x) => x.pack_key === t.key);
    if (!template) continue;
    await kept.beat();
    const fills = deckFills(t, (key) => b.metrics.filter((m) => m.entry.pack_key === key).map((m) => madeId(made, m)));
    const input = { template: Number(template.id), name: String(template.name), fills };
    let id: number;
    try {
      id = (await makeDeckFromTemplate(actor, input)).id;
    } catch (e) {
      if (e instanceof NoSlide) continue;
      throw e;
    }
    await kept.made({ kind: "deck", key: t.key, line: null, id });
  }
}

/** The day of the next run that asks for a Workflow's Metrics: its own days, else the Workspace's daily run. */
export function nextRun(config: WorkflowConfig | undefined, clock: PackStartOptions["clock"]): string {
  if (config?.asking) return nextAskingRun(config.asking, clock.runHour, { day: clock.today, hour: clock.hour }) ?? clock.today;
  if (!clock.todayRan) return clock.today;
  return new Date(Date.parse(`${clock.today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

/** The names of the things made that are still there and the person sees. */
async function named(actor: Actor, table: "dashboards" | "decks" | "workflows", made: MadeThing[]): Promise<{ id: number; name: string }[]> {
  const ids = made.filter((m) => `${m.kind}s` === table).map((m) => m.id);
  if (!ids.length) return [];
  const { data, error } = await db().from(table).select("id, name").eq("workspace_id", actor.workspaceId).eq("owner_id", actor.personId).in("id", ids).order("id");
  if (error) throw new Error("What was made could not be read.");
  return data.map((r) => ({ id: Number(r.id), name: String(r.name) }));
}

/** What a finished set-up made, read from what is there now, so that a second press answers the same. */
async function resultOf(actor: Actor, source: Source, installId: number, setupId: number, choices: StartChoices): Promise<PackStartResult> {
  const ws = actor.workspaceId;
  const d = source.declarations;
  const [made, all, people, clock, context, room, trial, mail] = await Promise.all([
    stillMade(actor, setupId), getMetrics(ws), setupPeople(actor), workflowSchedule(actor), contextOf(actor, choices), roomOf(actor, 0), trialEndsAt(ws), mailOn(),
  ]);
  const seen = await visibleMetricIds(ws, actor.personId, all);
  const byId = new Map(all.map((m) => [m.id, m]));
  const metrics = made.flatMap((x) => {
    const m = x.kind === "metric" && seen.has(x.id) ? byId.get(x.id) : undefined;
    return m ? [{ id: m.id, slug: m.slug, name: m.name, key: x.key, line: x.line?.name ?? null, takesValues: Boolean(d.metrics.find((e) => e.key === x.key)?.takesValues) }] : [];
  });
  const ids = metrics.map((m) => m.id);
  const [{ data: tokens, error }, { data: follows, error: lost }, { data: series, error: none }] = await Promise.all([
    db().from("tokens").select("metric_id, submitter_id").eq("workspace_id", ws).is("stands_in_for", null).in("metric_id", ids),
    db().from("metrics").select("id, workflow_id").eq("workspace_id", ws).in("id", ids),
    db().from("series_values").select("metric_id").eq("kind", "target").in("metric_id", ids),
  ]);
  if (error || lost || none) throw new Error("What was made could not be read.");
  const flowOf = new Map(follows.flatMap((m): [number, number][] => (m.workflow_id === null ? [] : [[Number(m.id), Number(m.workflow_id)]])));
  const { data: sealed, error: unread } = await db().from("workflows").select("id, config").eq("workspace_id", ws).in("id", [...new Set(flowOf.values())]);
  if (unread) throw new Error("What was made could not be read.");
  const flows = new Map((await openWorkflowRows(ws, sealed)).map((w) => [Number(w.id), w.config as WorkflowConfig]));
  const clockNow = { today: clock.today, hour: clock.hour, timeZone: clock.timeZone, runHour: clock.runHour, todayRan: clock.todayRan };
  const submits = (id: string) => metrics.filter((m) => tokens.some((t) => Number(t.metric_id) === m.id && t.submitter_id === id));
  const asked = [...new Set(tokens.map((t) => String(t.submitter_id)))].flatMap((id) => {
    const who = people.get(id);
    if (!who) return [];
    const mine = submits(id);
    const days = mine.flatMap((m) => { const flow = flowOf.get(m.id); return flow === undefined ? [] : [nextRun(flows.get(flow), clockNow)]; }).sort();
    return [{ id, name: who.name, you: id === actor.personId, metrics: mine.map((m) => m.name), from: days[0] ?? null }];
  });
  // The same plan again, now that everyone typed is here, for whom to invite and what was left out.
  const plan = planStart(d, { ...room, metrics: null, trial: room.trial && { ...room.trial, others: START_METRICS_MAX } }, choices, context);
  const idOf = (ref: string) => (ref === "me" ? actor.personId : ref);
  const known = (ref: string) => { const who = people.get(idOf(ref)); return who ? { id: who.id, name: who.name, kind: who.kind } : null; };
  const targeted = new Set(plan.targets.map((t) => `${t.metric} ${t.line ?? ""}`));
  const system = startSteps(d, room).find((s) => s.step === "source");
  const wanted = new Set(choices.source === "system" && system?.step === "source" ? system.templates : []);
  const stoppedNote = await unsubscribedNote(actor, { metrics: asked.map((a) => ({ submitters: [a.id] })), people });
  return {
    pack: { installId, name: source.pack.name },
    metrics,
    dashboards: await named(actor, "dashboards", made),
    decks: await named(actor, "decks", made),
    workflows: await named(actor, "workflows", made),
    asked,
    unasked: metrics.filter((m) => m.takesValues && d.metrics.find((e) => e.key === m.key)?.comesFrom !== "target" && !tokens.some((t) => Number(t.metric_id) === m.id)).map(({ id, slug, name }) => ({ id, slug, name })),
    held: plan.held.flatMap((h) => {
      const who = known(h.for);
      return who ? [{ position: h.position, name: h.name, line: h.line, for: { id: who.id, name: who.name }, approves: h.places.includes("approve") }] : [];
    }),
    invite: plan.invite.flatMap((i) => { const who = known(i.person); return who?.kind === "contact" ? [{ id: who.id, name: who.name, role: i.role }] : []; }),
    leftOut: [...plan.leftOut, ...(await decksWithoutSlides(actor, installId, d, made, metrics, all, seen))],
    notes: [...plan.notes, ...(stoppedNote ? [stoppedNote] : [])],
    targets: metrics.filter((m) => targeted.has(`${m.key} ${m.line ?? ""}`) && series.some((s) => Number(s.metric_id) === m.id)).length,
    source: system ? choices.source ?? null : null,
    templates: feedTemplates().filter((t) => wanted.has(t.id)),
    needsFirstValue: trial !== null && !(await ownerOrAdminHasOwnValue(ws)),
    mail,
  };
}

/** Why the Workspace cannot take so many more Contacts, or null. */
export async function contactRoom(actor: Actor, adding: number): Promise<string | null> {
  if (!adding) return null;
  const [{ count, error }, most] = await Promise.all([db().from("contacts").select("person_id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId), sendingLimit("contactsPerWorkspace")]);
  if (error) throw new Error("The Contacts could not be counted.");
  return (count ?? 0) + adding > most ? `A workspace keeps at most ${most} contacts.` : null;
}

/** A mark of who the answers name, in whatever order: the lines, who holds what and who provides. */
function peopleMark(packId: string, answers: StartChoices): string {
  const one = (p: StartPerson | undefined) => (p?.who === "new" ? `new ${asAddress(p.email)} ${p.name.trim()}` : p?.who === "here" ? `here ${p.id}` : p?.who ?? "");
  const lines = (answers.lines ?? []).map((l) => [l.repeat, l.name?.trim() ?? "", one(l.person), ...(l.others ?? []).map((o) => `${o.position} ${one(o.person)}`).sort()].join("|")).sort();
  const who = (answers.who ?? []).map((w) => `${w.position} ${one(w.person)}`).sort();
  return itemHash({ packId, lines, who, providers: (answers.providers ?? []).map(one).sort() });
}

/** Why the answers cannot finish a set-up that stopped, or null: what it made already holds the people it started with,
 * so it goes on only with them. Numbers, the source and the ticked Shares may change. */
const otherPeople = (open: SetupState, mark: string): string | null =>
  open.made && open.mark !== mark ? "This set-up stopped half way with other people. Name the same people to finish it; change or add people afterwards." : null;

/** How a check reads typed addresses: `asTyped`, someone matched keeps the typed name and a refusal says no kind;
 * `matchAddresses: false`, no address is looked up and everyone typed reads as new. */
type Reading = { asTyped?: boolean; matchAddresses?: boolean };

/** The plan of the answers as the Workspace is now, with everything that can be checked before anything is written;
 * `open` is this person's set-up that stopped, whose Metrics are there already. */
async function checkedPlan(actor: Actor, source: Source, answers: StartChoices, open: SetupState | null, { asTyped = false, matchAddresses = true }: Reading = {}): Promise<StartPlan> {
  const made = open ? (await stillMade(actor, open.id)).filter((m) => m.kind === "metric").length : 0;
  const plan = planStart(source.declarations, await roomOf(actor, made), answers, { ...(await contextOf(actor, matchAddresses ? answers : {})), asTyped });
  if (plan.problems.length) return plan;
  const more = plan.metrics.length - made;
  const why = (open ? otherPeople(open, peopleMark(source.pack.id, answers)) : null) ?? (more > 0 ? await roomFor(actor, more) : null) ?? (await contactRoom(actor, plan.contacts.length));
  return why ? { ...plan, problems: [why] } : plan;
}

/** What the check screen shows for these answers (Owners and Admins): the plan as `startPackStep` would make it, with
 * typed addresses found among the people here (one's own is “I do”) and the Workspace's real room. `problems` says why
 * it cannot be set up. Writes nothing. */
export async function checkStart(actor: Actor, ref: PackStartRef, choices: StartChoices): Promise<StartPlan> {
  assertSetsUp(actor);
  const answers = cleanChoices(choices);
  return planFor(actor, await sourceOf(actor, ref), answers);
}

/** `checkStart` on a Pack already read, with what the set-up declares, so a caller can name what a problem is about.
 * The caller has checked who asks (`assertSetsUp`). */
export async function checkStartOf(actor: Actor, source: Source, choices: StartChoices, reading: Reading = {}): Promise<StartPlan> {
  return planFor(actor, source, cleanChoices(choices), reading);
}

async function planFor(actor: Actor, source: Source, answers: StartChoices, reading: Reading = {}): Promise<StartPlan> {
  const states = source.installId === null ? [] : await setupStates(actor, source.installId);
  const open = states.find((s) => s.guided && !s.finished && s.by === actor.personId) ?? null;
  const plan = await checkedPlan(actor, source, answers, open, reading);
  const taken = states.some((s) => s !== open && (s.finished || s.made > 0)) ? SET_UP : null;
  const why = source.blocked ?? taken ?? (await ended(actor));
  return why ? { ...plan, problems: [why, ...plan.problems] } : plan;
}

/** A Starter Kit named by reference, as a check of a set-up reads it (Owners and Admins). Nothing is written. */
export async function startSource(actor: Actor, ref: PackStartRef): Promise<Source> {
  assertSetsUp(actor);
  return sourceOf(actor, ref);
}

/** A Starter Kit of the person's own file, already checked: its install when the Workspace has it from an uploaded
 * file, else what installing it would keep. `preview` is what `previewOfChecked` gave. Nothing is written. */
export async function fileSource(actor: Actor, pack: Pack, preview: PackPreview): Promise<Source> {
  assertSetsUp(actor);
  return (await installedAs(actor, pack.id, "upload")) ?? {
    installId: null, ...startFromPack(pack), assistantTexts: preview.assistantTexts, blocked: preview.blocked,
    view: preview, fileMark: null, signed: false, add: null,
  };
}

/** What the preview of a Pack draws: its entries for Sample Data, and its first dashboard, or, for a Pack without one,
 * the first slides of its first deck. */
export type PackStartDrawing = {
  /** `pack` is the id only for a signed `ziffr/` Pack (`madeUpPackId`). */
  sample: { pack: string | null; metrics: PackSampleEntry[] };
  dashboard: { name: string; slots: Slot[]; body: DashboardTemplateBody } | null;
  deck: { name: string; slots: Slot[]; slides: SlideBody[] } | null;
};

/** The most slides a preview draws. */
const PREVIEW_SLIDES = 3;

/** What the preview of a Pack draws (Owners and Admins), read from Ziffr's own file or the Workspace's install: the
 * Pack's own templates and entries, never a Metric or a number of the Workspace. Writes nothing. */
export async function startDrawing(actor: Actor, ref: PackStartRef): Promise<PackStartDrawing> {
  assertSetsUp(actor);
  return drawingOf(await sourceOf(actor, ref));
}

/** What a preview draws of a Pack's own templates and entries. */
export function drawingOf(source: Pick<Source, "pack" | "declarations" | "entries" | "templates"> & { signed?: boolean }): PackStartDrawing {
  const { declarations: d } = source;
  const [preview] = startSteps(d, { metrics: null, trial: null, practice: false });
  const draws = preview.step === "preview" ? preview.draws : null;
  const template = draws ? source.templates.find((t) => t.kind === draws.kind && t.pack_key === draws.key) : undefined;
  // Only what a Slot is: an example Metric a template may keep is not sent.
  const slots = (template?.slots ?? []).map((s) => ({ label: s.label, multiple: s.multiple, ...(s.suggests ? { suggests: s.suggests } : {}) }));
  const repeats = new Map((d.repeats ?? []).map((r) => [r.key, r.name]));
  const per = new Map(d.metrics.map((m) => [m.key, m.per]));
  const metrics = source.entries.map((e) => ({
    key: e.pack_key, name: e.name, period: e.period, aggregation: e.aggregation, unit: e.unit, unit_position: e.unit_position, format: e.format, decimals: e.decimals, polarity: e.polarity,
    target_min: e.target_min, target_max: e.target_max, ...(e.kind === "rating" ? { kind: e.kind, scale: e.scale } : {}), formula: e.formula, total: entryTotal(e), repeat: repeats.get(per.get(e.pack_key) ?? "") ?? null,
  }) as PackSampleEntry);
  let dashboard: PackStartDrawing["dashboard"] = null;
  let deck: PackStartDrawing["deck"] = null;
  if (template?.kind === "dashboard") {
    const body = template.body as DashboardTemplateBody;
    // A template's View Designs are checked again, as when it becomes a dashboard.
    assertWidgetDesigns(body.widgets);
    dashboard = { name: template.name, slots, body };
  } else if (template?.kind === "deck") {
    const slides = (template.body as DeckTemplateBody).slides.slice(0, PREVIEW_SLIDES);
    assertWidgetDesigns(slides);
    deck = { name: template.name, slots, slides };
  }
  return { sample: { pack: madeUpPackId(source.pack.id, source.signed === true), metrics }, dashboard, deck };
}

/** Installs a Pack that is not installed yet and reads it as the Workspace then has it. A second press or tab that
 * installed it meanwhile is used. */
async function install(add: NonNullable<Source["add"]>, choices: StartChoices, report?: LooksReport): Promise<Source> {
  try {
    await add.install(choices.confirmed, report);
  } catch (e) {
    // Reading again can fail itself (the Marketplace is gone): the first reason is the one to give.
    const now = await add.again().catch(() => null);
    if (!now || now.installId === null) throw e;
    return now;
  }
  return add.again();
}

/** What to say when the set-up stops: Ziffr's own words, and what was added before. Anything else goes to the log. */
function stopped(e: unknown, added: string[], installedNow: string | null): Error {
  const why = wordsForPeople(e);
  if (!why) console.error("A guided set-up stopped:", e);
  const also = [...(installedNow ? [`${installedNow} is installed.`] : []), ...(added.length ? [`Added as Contacts: ${listed(added)}.`] : [])];
  return new Error([why ?? "Setting up stopped on something unexpected.", ...also].join(" "));
}

// The set-up asked who provides the numbers, so First Steps does not ask it again (spec 0068): the fact is noted once, by
// the Owner, for a Workspace First Steps made. A note that cannot be written never fails the set-up.
async function noteProvidersAsked(actor: Actor): Promise<void> {
  if (actor.key || actor.role !== "owner" || actor.workspaceId === DEMO_WORKSPACE_ID) return;
  const now = new Date().toISOString();
  const { error } = await db().from("setup_guides").update({ providers_chosen_at: now, updated_at: now })
    .eq("workspace_id", actor.workspaceId).not("first_steps_at", "is", null).is("providers_chosen_at", null);
  if (error) console.error("The chosen providers could not be noted for First Steps:", error);
}

/** Takes one step of the guided set-up of a Pack (Owners and Admins). Everything is checked before anything is written.
 * While it answers `done: false`, send the same choices with its `run`. A step that stops leaves what was made, and
 * the same call without `run` (Try again) makes only what is missing; so does a second press. Sends nothing. */
export async function startPackStep(actor: Actor, ref: PackStartRef, choices: StartChoices, run: SetupRun | null = null): Promise<PackStartStep> {
  assertSetsUp(actor);
  const answers = cleanChoices(choices);
  let source = await sourceOf(actor, ref);
  const mark = itemHash({ pack: source.pack.id, answers: { ...answers, confirmed: null } });
  const people = peopleMark(source.pack.id, answers);
  const stands = await standing(actor, source.installId);
  const { done } = stands;
  if (done && done.by === actor.personId && done.mark === mark) return { done: true, result: await resultOf(actor, source, source.installId!, done.id, answers) };
  const refused = source.blocked ?? stands.blocked ?? (await ended(actor));
  if (refused) throw new Refused(refused);
  // What is about to be installed is the file the person looked at and confirmed, or nothing is.
  if (source.fileMark !== null && answers.confirmed?.fileMark !== source.fileMark) throw new Refused(FILE_CHANGED);
  const { open } = stands;
  if (run && (!open || run.id !== open.id || run.step !== open.step)) throw new Refused(GONE);

  // 1. Check everything that can be checked.
  const plan = await checkedPlan(actor, source, answers, open);
  if (plan.problems.length) throw new Refused(plan.problems[0]);

  // 2. Install, if the Workspace does not have the Pack.
  let installedNow: string | null = null;
  let lost: { name: string; reason: string }[] = [];
  if (source.add) {
    source = await install(source.add, answers, (l) => { lost = l; });
    installedNow = source.pack.name;
    if (source.blocked) throw new Refused(source.blocked);
  }
  const p = await installedForSetup(actor, source.installId!);
  const kept = await claimGuidedRecord(actor, p.install, { open: people, done: mark }, open);
  const added: string[] = [];
  const looks = lost.length ? { looksLeftOut: lost } : {};
  try {
    // 3. Add the Contacts that are missing.
    const ids = await addContacts(actor, plan, answers, added, kept.beat);
    const id = (r: string) => ids.get(r) ?? r;
    const installId = p.install.id;
    // 4 to 6. Set up in steps; at the end the Workflows by period, the targets and the decks.
    const step = await setUpStep(actor, installId, setupInput(source.declarations, plan, answers, id), null, undefined, {
      record: kept,
      heldFor: new Map(plan.held.map((h) => [heldKey(h.line, h.position), id(h.for)])),
      after: async (b, metrics) => {
        await kept.beat();
        await joinPeriodWorkflows(actor, b.metrics.filter((m) => !isComputed(m.entry) && !m.workflow && m.submitters.length > 0).map((m) => madeId(metrics, m)));
        await writeTargets(actor, source.declarations, plan.targets, b, metrics, kept.beat);
        await makeDecks(actor, installId, source.declarations, b, metrics, kept);
      },
    });
    if (!step.done) {
      await kept.stop();
      return { done: false, run: { id: kept.id, step: kept.step }, made: step.made, of: step.of, ...looks };
    }
    await noteProvidersAsked(actor);
    const result = await resultOf(actor, source, installId, kept.id, answers);
    const { hierarchies, byHand } = step.result;
    const said = hierarchies.length ? [`Made the ${hierarchies.length === 1 ? "Hierarchy" : "Hierarchies"} ${listed(hierarchies.map((n) => `“${n}”`))}.`] : [];
    return { done: true, result: { ...result, notes: [...result.notes, ...said, ...byHand] }, ...looks };
  } catch (e) {
    await kept.stop().catch((again: unknown) => console.error("A guided set-up's record could not be let go:", again));
    throw stopped(e, added, installedNow);
  }
}
