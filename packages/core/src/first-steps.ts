// First Steps through the core (specs 0067 and 0093; GLOSSARY: First Steps, Workspace, Workspace Profile, Business
// Function): making a Workspace from its name and the day and money defaults, saving them again after Change, the two
// picks that order the suggestions, and where its Owner resumes. First Steps belongs to the Owner: Admins, Members, Guests, Access Keys and the demo are refused. Answers
// come from a browser and are untrusted: every one is checked against its fixed list or size before anything is written.
// What is read back is the Workspace's own answers and the actor's own Business Function, nothing of another person. It no
// longer asks who will use Ziffr (spec 0093): `workspaces.used_by` is neither written nor read here.
import { notePartnerCode } from "./partner-code";
import { Forbidden, type Actor, Refused } from "./actor";
import { isBusinessFunction, myBusinessFunction, setMyBusinessFunction } from "./business-function";
import { db } from "./db";
import { NO_ANSWERS, type FirstStepsAnswers, type FirstStepsResume } from "./first-steps-screens";
import { ownerOrAdminHasOwnValue } from "./invite-gate";
import { createWorkspace } from "./page-data";
import { HIDDEN_CHARACTERS } from "./profile";
import { guidePerson, setGuidePerson } from "./setup-guide";
import { DEMO_WORKSPACE_ID } from "./team";
import { trialEndsAt } from "./trials";
import { knownTimeZone, setWorkspaceClock, workspaceClock } from "./workspace-clock";
import { COUNTRIES, CURRENCIES, INDUSTRIES, type WorkspaceProfile } from "./workspace-profile";
import { MAX_WORKSPACE_NAME, renameWorkspace, setWorkspaceProfile, workspaceName, workspaceProfile } from "./workspace-settings";

/** An answer refused, in words for the person. */
export class AnswerRefused extends Refused {}

const LISTS = { country: COUNTRIES, currency: CURRENCIES } as const;

/** The answers from untrusted input, all of them checked; throws AnswerRefused at the first that is not on its list or
 * too long, and for any field this does not know. The name comes back with its spaces collapsed. */
export function checkFirstStepsAnswers(input: unknown): FirstStepsAnswers {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new AnswerRefused("Answer the questions again.");
  const raw = input as Record<string, unknown>;
  if (Object.keys(raw).some((k) => !Object.hasOwn(NO_ANSWERS, k))) throw new AnswerRefused("Answer the questions again.");
  const out: Record<string, unknown> = {};
  for (const [field, list] of Object.entries(LISTS) as [keyof typeof LISTS, readonly string[]][]) {
    const v = raw[field] ?? null;
    if (!(v === null || (typeof v === "string" && list.includes(v)))) throw new AnswerRefused("Pick one of the choices.");
    out[field] = v;
  }
  // The length is bounded before any work on the text.
  if (typeof raw.name !== "string" || raw.name.length > MAX_WORKSPACE_NAME * 4) throw new AnswerRefused(`Keep the name to ${MAX_WORKSPACE_NAME} characters.`);
  if (HIDDEN_CHARACTERS.test(raw.name)) throw new AnswerRefused("Give the Workspace a name without hidden characters.");
  const name = raw.name.trim().replace(/\s+/g, " ");
  if (!name) throw new AnswerRefused("Give the Workspace a name.");
  if (name.length > MAX_WORKSPACE_NAME) throw new AnswerRefused(`Keep the name to ${MAX_WORKSPACE_NAME} characters.`);
  const timeZone = raw.timeZone ?? null;
  if (timeZone !== null && !(typeof timeZone === "string" && timeZone.length <= 64 && knownTimeZone(timeZone))) throw new AnswerRefused("Pick a time zone from the list.");
  const weekStart = raw.weekStart ?? null;
  if (weekStart !== null && weekStart !== 0 && weekStart !== 1) throw new AnswerRefused("Pick Monday or Sunday as the first day of the week.");
  return { ...(out as Pick<FirstStepsAnswers, "country" | "currency">), name, timeZone, weekStart };
}

// Writes what the answers say about a Workspace that exists, through the same operations the settings pages use, so
// their checks and Audit Log lines apply.
async function save(actor: Actor, a: FirstStepsAnswers): Promise<void> {
  if ((await workspaceName(actor)) !== a.name) await renameWorkspace(actor, a.name);
  // The profile is saved whole: industry, customers, company size and revenue are not asked here and stay as they are.
  const profile = await workspaceProfile(actor);
  await setWorkspaceProfile(actor, { ...profile, country: a.country, currency: a.currency });
  if (a.timeZone !== null) {
    const clock = await workspaceClock(actor);
    await setWorkspaceClock(actor, { timeZone: a.timeZone, runHour: clock.runHour, weekStart: a.weekStart ?? undefined });
  }
}

const UNMARKED_FOR = 60 * 60 * 1000;

// The Workspace an attempt a moment ago made and could not mark as First Steps': made within the hour with this name,
// the person its Owner and the only one in it, with no Metric, dashboard, Contact or invitation and no saved Workspace
// Profile, so that nothing made by hand is overwritten. It is taken up instead of making a second one, which would
// use up one of a trial's three or be refused by the limit of one Workspace per person. A Starter Kit's new Workspace
// (kit-workspace.ts) is taken up the same way; `except` is the Workspace the person is in, which is never "the new one".
/** The still empty Workspace an attempt a moment ago made, so that it is taken up instead of a second one. */
export async function leftUnmarked(personId: string, name: string, organisationId?: string, except?: string): Promise<string | null> {
  const unread = () => new Error("The Workspace could not be created.");
  const { data: mine, error } = await db().from("memberships").select("workspace_id").eq("user_id", personId).eq("role", "owner");
  if (error) throw unread();
  if (!mine.length) return null;
  const since = new Date(Date.now() - UNMARKED_FOR).toISOString();
  const { data: recent, error: unfound } = await db().from("workspaces").select("id").in("id", mine.map((m) => m.workspace_id as string)).eq("name", name).gte("created_at", since).is("practice_for", null).is("importing_at", null)
    .is("industry", null).is("segment", null).is("country", null).is("currency", null).is("employee_band", null).is("revenue_band", null);
  if (unfound) throw unread();
  for (const { id } of recent) {
    if (id === except) continue;
    // A Workspace in another Organisation than the chosen one is not taken up: the choice would be ignored.
    if (organisationId) {
      const { data: w, error: e } = await db().from("workspaces").select("organisation_id").eq("id", id).single();
      if (e) throw unread();
      if (w.organisation_id !== organisationId) continue;
    }
    const count = (table: string) => db().from(table).select("workspace_id", { count: "exact", head: true }).eq("workspace_id", id);
    const [members, guide, ...made] = await Promise.all([
      count("memberships"),
      db().from("setup_guides").select("first_steps_at").eq("workspace_id", id).maybeSingle(),
      ...["metrics", "dashboards", "contacts", "invitations"].map(count),
    ]);
    if (members.error || guide.error || made.some((x) => x.error)) throw unread();
    if (members.count === 1 && !guide.data?.first_steps_at && made.every((x) => x.count === 0)) return id as string;
  }
  return null;
}

/** Makes a Workspace from the answers and returns its id; the person becomes its Owner. Every answer is checked first,
 * so a refused one makes nothing; the rules for trials and for how many Workspaces a person may own are those of
 * `createWorkspace`. Where an earlier attempt made the Workspace and could not start First Steps for it, pressing again
 * takes that one up. `saved` is false when the Workspace was made but an answer could not be written: it is not made
 * again, and Change saves the answers. `organisationId` is the Organisation chosen where the person administers several;
 * the server checks it is one they administer (#2105). `partnerCode` is the untrusted code of the link they signed up through. */
export async function createFirstStepsWorkspace(personId: string, input: unknown, organisationId?: string, partnerCode?: unknown): Promise<{ workspaceId: string; saved: boolean }> {
  const answers = checkFirstStepsAnswers(input);
  // One of the demo's made-up people makes nothing.
  const { data: demo, error: unread } = await db().from("memberships").select("user_id").eq("workspace_id", DEMO_WORKSPACE_ID).eq("user_id", personId).maybeSingle();
  if (unread) throw new Error("The Workspace could not be created.");
  if (demo) throw new Forbidden("The demo's people make no Workspace.");
  const workspaceId = (await leftUnmarked(personId, answers.name, organisationId)) ?? (await createWorkspace(personId, answers.name, organisationId));
  const actor: Actor = { personId, workspaceId, role: "owner" };
  // The Partner Code of the sign-up link, on a new Organisation only. It never keeps the Workspace from being made.
  if (partnerCode !== undefined) await notePartnerCode(actor, partnerCode).catch((e) => console.error("Noting the Partner Code failed:", e));
  // The mark that this flow made it comes first: with it the Owner can come back here whatever happens next.
  const { error } = await db().from("setup_guides").upsert({ workspace_id: workspaceId, first_steps_at: new Date().toISOString() }, { onConflict: "workspace_id" });
  if (error) throw new Refused("Your Workspace was made, but First Steps could not be started for it. Press the button again.");
  try {
    await save(actor, answers);
  } catch (e) {
    console.error("Saving the First Steps answers failed:", e);
    return { workspaceId, saved: false };
  }
  return { workspaceId, saved: true };
}

/** Refuses everyone but the Workspace's Owner themself, checked against the database, in a Workspace that is not the
 * demo; an Access Key too. True when First Steps made the Workspace. */
export async function ownersFirstSteps(actor: Actor): Promise<boolean> {
  if (actor.key || actor.role !== "owner" || actor.workspaceId === DEMO_WORKSPACE_ID) throw new Forbidden("First Steps is for the Workspace's Owner.");
  const [{ data: me }, { data: guide, error }] = await Promise.all([
    db().from("memberships").select("role").eq("workspace_id", actor.workspaceId).eq("user_id", actor.personId).maybeSingle(),
    db().from("setup_guides").select("first_steps_at").eq("workspace_id", actor.workspaceId).maybeSingle(),
  ]);
  if (me?.role !== "owner") throw new Forbidden("First Steps is for the Workspace's Owner.");
  if (error) throw new Error("First Steps could not be read.");
  return Boolean(guide?.first_steps_at);
}

/** Saves the answers again after Change, for the Owner of a Workspace First Steps made. It changes that Workspace
 * only: it never makes a second one and deletes no object. */
export async function saveFirstStepsAnswers(actor: Actor, input: unknown): Promise<void> {
  if (!(await ownersFirstSteps(actor))) throw new Forbidden("First Steps did not make this Workspace: change it in its settings.");
  await save(actor, checkFirstStepsAnswers(input));
}

/** The two optional picks at the top of the second step: the actor's own Business Function ("Your area") and the
 * Workspace Profile's industry. */
export type FirstStepsPicks = { area: Awaited<ReturnType<typeof myBusinessFunction>>; industry: WorkspaceProfile["industry"] };

/** Saves one pick or both, for the Owner of a Workspace First Steps made; null clears one. The input is untrusted: only
 * these two fields, each a key of its fixed list, and a refused one writes nothing. */
export async function saveFirstStepsPicks(actor: Actor, input: unknown): Promise<void> {
  if (!(await ownersFirstSteps(actor))) throw new Forbidden("First Steps did not make this Workspace: change it in its settings.");
  const raw = (input && typeof input === "object" && !Array.isArray(input) ? input : {}) as Record<string, unknown>;
  const keys = Object.keys(raw);
  if (!keys.length || keys.some((k) => k !== "area" && k !== "industry")) throw new AnswerRefused("Pick one of the choices.");
  const area = raw.area === null ? null : isBusinessFunction(raw.area) ? raw.area : undefined;
  const industry = raw.industry === null ? null : INDUSTRIES.find((i) => i === raw.industry);
  if (("area" in raw && area === undefined) || ("industry" in raw && industry === undefined)) throw new AnswerRefused("Pick one of the choices.");
  if ("area" in raw) await setMyBusinessFunction(actor, area ?? null);
  // The profile is saved whole, so the other answers are read and written back.
  if ("industry" in raw) await setWorkspaceProfile(actor, { ...(await workspaceProfile(actor)), industry: industry ?? null });
}

// Whether a value has come in under an Access Key, as every Feed's and system's does.
async function systemHasSentValue(workspaceId: string): Promise<boolean> {
  const { count, error } = await db().from("observations").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).not("access_key_id", "is", null);
  if (error) throw new Error("First Steps could not be read.");
  return (count ?? 0) > 0;
}

// Worked out from facts, never from a stored screen: a Metric, an Owner's or Admin's own value (the rule that opens a
// trial's invitations), and whether it was chosen who sends the values.
async function resumeAt(workspaceId: string): Promise<FirstStepsResume> {
  const [metrics, guide] = await Promise.all([
    db().from("metrics").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).is("archived_at", null).is("hierarchy_item_id", null),
    db().from("setup_guides").select("providers_chosen_at").eq("workspace_id", workspaceId).maybeSingle(),
  ]);
  if (metrics.error || guide.error) throw new Error("First Steps could not be read.");
  if (!metrics.count) return "start";
  const own = await ownerOrAdminHasOwnValue(workspaceId);
  const chosen = Boolean(guide.data?.providers_chosen_at);
  if (own) return chosen ? "finished" : "sender";
  // A value a system sent (a Feed or an Access Key) is a first value too, except in a trial, where invitations wait for
  // one of the Owner's own.
  if (!(await trialEndsAt(workspaceId)) && (await systemHasSentValue(workspaceId))) return chosen ? "finished" : "sender";
  // Without a value of their own the Owner is taken to the form for it, whether or not it was chosen who sends the rest.
  return "value";
}

/** For the Setup Guide's step about an Owner's numbers: whether First Steps are finished in a Workspace they made, or null
 * where First Steps did not make it (then the guide has no such step). Never refuses. */
export async function firstStepsDoneFor(actor: Actor): Promise<boolean | null> {
  const ours = await ownersFirstSteps(actor).catch((e: unknown) => {
    if (e instanceof Forbidden) return false;
    throw e;
  });
  return ours ? (await resumeAt(actor.workspaceId)) === "finished" : null;
}

/** Where the Owner resumes and the answers as the Workspace has them, or null when First Steps did not make this
 * Workspace. Refuses everyone but its Owner. */
export async function firstStepsState(actor: Actor): Promise<{ resume: FirstStepsResume; answers: FirstStepsAnswers } | null> {
  if (!(await ownersFirstSteps(actor))) return null;
  const [{ data: w, error }, profile, clock, resume] = await Promise.all([
    db().from("workspaces").select("name").eq("id", actor.workspaceId).single(),
    workspaceProfile(actor),
    workspaceClock(actor),
    resumeAt(actor.workspaceId),
  ]);
  if (error) throw new Error("First Steps could not be read.");
  return { resume, answers: { ...NO_ANSWERS, name: String(w.name), country: profile.country, currency: profile.currency, timeZone: clock.timeZone, weekStart: clock.weekStart } };
}

/** What the app offers an Owner whose First Steps are unfinished: the next open step, whether they hid the line at the
 * top, and whether a trial still holds invitations back. */
export type OpenFirstSteps = { next: Exclude<FirstStepsResume, "finished">; hidden: boolean; invitesClosed: boolean };

/** The actor's unfinished First Steps, or null: for everyone but the Owner, in a Workspace First Steps did not make,
 * and once they are finished. Never refuses an Owner, as every page asks; it says nothing about anyone else. */
export async function openFirstSteps(actor: Actor): Promise<OpenFirstSteps | null> {
  if (actor.key || actor.role !== "owner" || actor.workspaceId === DEMO_WORKSPACE_ID) return null;
  // An actor the database no longer has as Owner gets nothing, like everyone else.
  const ours = await ownersFirstSteps(actor).catch((e: unknown) => {
    if (e instanceof Forbidden) return false;
    throw e;
  });
  if (!ours) return null;
  const next = await resumeAt(actor.workspaceId);
  if (next === "finished") return null;
  const [person, ends] = await Promise.all([guidePerson(actor), trialEndsAt(actor.workspaceId)]);
  // The same rule that opens a trial's invitations (invite-gate.ts).
  const invitesClosed = ends !== null && !(await ownerOrAdminHasOwnValue(actor.workspaceId));
  return { next, hidden: person.hidden, invitesClosed };
}

/** Whether Home leads this Owner to their unfinished First Steps now. It does so once, which this notes. */
export async function leadToFirstSteps(actor: Actor): Promise<boolean> {
  if (!(await openFirstSteps(actor)) || (await guidePerson(actor)).seen) return false;
  await setGuidePerson(actor, { first_seen_at: new Date().toISOString() });
  return true;
}

/** Notes that the Owner left First Steps on purpose ("Finish later", or a link of its last screen), so that Home does not
 * lead them back. Refuses everyone but the Owner. */
export async function noteFirstStepsLeft(actor: Actor): Promise<void> {
  if (!(await ownersFirstSteps(actor)) || (await guidePerson(actor)).seen) return;
  await setGuidePerson(actor, { first_seen_at: new Date().toISOString() });
}

/** Hides the line about the next open step, for the Owner only. "Continue setting up" stays on the start screen and in
 * Help. */
export async function hideFirstStepsLine(actor: Actor): Promise<void> {
  if (!(await ownersFirstSteps(actor))) throw new Forbidden("First Steps did not make this Workspace.");
  await setGuidePerson(actor, { hidden_at: new Date().toISOString() });
}
