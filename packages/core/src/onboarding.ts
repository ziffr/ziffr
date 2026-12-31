// The About you chapter of First Steps and the invited person's start (spec 0151; GLOSSARY: First Steps, Business Function,
// Organisation, Workspace Profile, Invitation). Everything here is the actor's own: their name, their Business Function, and
// for an Owner their new Workspace's Industry and new Organisation's name, each written through the operation that owns it, so
// its own checks hold. Answers come from a browser and are untrusted. What is read is the actor's own row, their own
// Workspace's name, and two yes-or-no facts about what they may do there.
import { visibleDashboards } from "./access";
import { can, Forbidden, type Actor, Refused } from "./actor";
import { myBusinessFunction, setMyBusinessFunction, type BusinessFunction } from "./business-function";
import { db } from "./db";
import { assertNotMadeUp } from "./made-up-person";
import { saveFirstStepsPicks, ownersFirstSteps } from "./first-steps";
import { usableName } from "./first-steps-screens";
import { organisationToRename, renameOrganisation } from "./organisations";
import { cleanName, updateMyProfile } from "./profile";
import { settingsChanged } from "./workspace-row";
import { guidePerson, setGuidePerson, skipSetupStep } from "./setup-guide";
import { DEMO_WORKSPACE_ID } from "./team";

/** Saves the name a person types when sign-in gave none (First Steps' name screen). Their own profile only, and it
 * needs no Workspace, so it works before the first one is made. Returns the name as kept. */
export async function saveStartingName(person: { personId: string }, input: unknown): Promise<string> {
  await assertNotMadeUp(person, "change a profile");
  const cleaned = cleanName(input);
  if (!cleaned.ok) throw new Refused(cleaned.reason);
  const { error } = await db().from("profiles").update({ name: cleaned.name }).eq("id", person.personId);
  if (error) throw new Error("Your name could not be saved. Try again in a moment.");
  settingsChanged();
  return cleaned.name;
}

/** The name to put in the About you chapter before there is a Workspace: the person's own profile name, or "" where
 * sign-in only had their email address to go by. Reads the person's own row, nothing else. */
export async function startingName(person: { personId: string }): Promise<string> {
  const { data, error } = await db().from("profiles").select("name, email").eq("id", person.personId).maybeSingle();
  if (error) throw new Error("Your profile could not be read.");
  return usableName(data?.name as string | undefined, data?.email as string | null | undefined);
}

const FIELDS = ["name", "company", "area", "industry"] as const;

// What you do may be left out, but it was asked: the Setup Guide's "About you" then counts as skipped, so that neither
// its line nor Home asks again. It stays open to answer there.
const askedAboutYou = (actor: Actor) => skipSetupStep(actor, "about");

// Only the fields named here, each a string or absent; lists and lengths are checked by the operation that saves each.
function answers(input: unknown, fields: readonly string[]): Partial<Record<(typeof FIELDS)[number], string>> {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Refused("Answer the questions again.");
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(input)) {
    if (!fields.includes(k)) throw new Refused("Answer the questions again.");
    if (v === null || v === undefined || v === "") continue;
    if (typeof v !== "string" || v.length > 400) throw new Refused("Answer the questions again.");
    out[k] = v;
  }
  return out;
}

/** Saves what the Owner answered in About you, once their Workspace exists: their name, their Business Function and the
 * Workspace's Industry, and the name of the company as the Organisation's name where they may rename it and it still
 * carries the name it was given by itself (else it keeps the name it has). Only a blank answer is left alone; a blank "what you do" skips the Setup Guide's "About
 * you" step. Refuses everyone but the Owner of a Workspace First
 * Steps made. */
export async function saveFirstStepsAbout(actor: Actor, input: unknown): Promise<void> {
  const a = answers(input, FIELDS);
  // First, as it refuses everyone who is not the Owner before anything else changes.
  const picks = { ...(a.area ? { area: a.area } : {}), ...(a.industry ? { industry: a.industry } : {}) };
  if (Object.keys(picks).length) await saveFirstStepsPicks(actor, picks);
  else if (!(await ownersFirstSteps(actor))) throw new Forbidden("First Steps did not make this Workspace: change it in its settings.");
  if (a.name) await updateMyProfile(actor, { name: a.name });
  // Only while the name is still open: one somebody gave the Organisation is never replaced from here.
  if (a.company && (await companyNameOpen(actor))) {
    const org = await organisationToRename(actor);
    if (org) await renameOrganisation(actor, org.id, a.company);
  }
  if (!a.area) await askedAboutYou(actor);
}

/** Whether About you still asks for the company once the Workspace exists: the person may rename the Organisation and it
 * still carries the name it was given by itself, so a name that could not be saved can be given again. A yes or no only,
 * about the actor's own Workspace. */
export async function companyNameOpen(actor: Actor): Promise<boolean> {
  if (actor.key) return false;
  const org = await organisationToRename({ personId: actor.personId, workspaceId: actor.workspaceId });
  if (!org) return false;
  const { data, error } = await db().from("organisations").select("implicit, named_after, renamed_at").eq("id", org.id).single();
  if (error) throw new Error("The Organisation could not be read.");
  return !data.implicit && data.renamed_at === null && (data.named_after !== null || org.name === "Your Organisation");
}

/** What the invited person's first screens may show, each only where the core would let them do it. */
export type InvitedStart = {
  workspaceName: string;
  name: string;
  /** Null for a Guest, who holds no Business Function, so none is asked. */
  area: { value: BusinessFunction | null } | null;
  /** How many Metrics they are asked for. */
  asked: { id: number; name: string }[];
  mayCreate: boolean;
  /** Whether any Dashboard is theirs to see. */
  hasDashboards: boolean;
};

// Having accepted an Invitation is what makes someone invited: a Workspace's creator has none. Read from the Audit Log,
// which records an accept by email and by link alike (an Invitation row names who accepted only for one by email).
// Whether the person joined this Workspace, by whatever way, and has a short start of their own. A membership made
// from now on has it (the database says so); an Owner has First Steps instead.
async function joinedPerson(actor: Actor): Promise<boolean> {
  if (actor.key || actor.role === "owner" || actor.workspaceId === DEMO_WORKSPACE_ID) return false;
  const { data, error } = await db().from("memberships").select("short_start").eq("workspace_id", actor.workspaceId).eq("user_id", actor.personId).maybeSingle();
  if (error) throw new Error("First Steps could not be read.");
  return Boolean(data?.short_start);
}

/** Whether Home should lead someone who joined to their short start by itself: it is open, and First Steps made the
 * Workspace. An accepted Invitation leads there itself. */
export async function leadToShortStart(actor: Actor): Promise<boolean> {
  if (!(await joinedPerson(actor)) || (await guidePerson(actor)).seen) return false;
  const { data, error } = await db().from("setup_guides").select("first_steps_at").eq("workspace_id", actor.workspaceId).maybeSingle();
  if (error) throw new Error("First Steps could not be read.");
  return Boolean(data?.first_steps_at);
}

/** The invited person's start in this Workspace, or null when there is none for them: they were not invited, or they
 * have been through it (or opened the Setup Guide, which asks the same). */
export async function invitedStart(actor: Actor): Promise<InvitedStart | null> {
  if (!(await joinedPerson(actor)) || (await guidePerson(actor)).seen) return null;
  const guest = actor.role === "guest";
  const [ws, name, area, tokens, dashboards] = await Promise.all([
    db().from("workspaces").select("name").eq("id", actor.workspaceId).single(),
    startingName(actor),
    guest ? Promise.resolve(null) : myBusinessFunction(actor),
    db().from("tokens").select("metric_id, metrics!inner(name, archived_at)").eq("workspace_id", actor.workspaceId).eq("submitter_id", actor.personId).is("stands_in_for", null).is("metrics.archived_at", null),
    visibleDashboards(actor.workspaceId, actor.personId),
  ]);
  if (ws.error || tokens.error) throw new Error("First Steps could not be read.");
  return {
    workspaceName: String(ws.data.name),
    name,
    area: guest ? null : { value: area },
    // Their own Tokens: a Submitter sees the name of what they are asked for.
    asked: [...new Map((tokens.data ?? []).map((t) => [Number(t.metric_id), String((t.metrics as unknown as { name: string }).name)]))].map(([id, name]) => ({ id, name })),
    mayCreate: can(actor, "create"),
    hasDashboards: dashboards.length > 0,
  };
}

/** Saves the invited person's own name and, unless they are a Guest, their Business Function. Refuses anyone who was not
 * invited to this Workspace. */
export async function saveInvitedAbout(actor: Actor, input: unknown): Promise<void> {
  if (!(await joinedPerson(actor))) throw new Forbidden();
  const a = answers(input, ["name", "area"]);
  if (a.area) await setMyBusinessFunction(actor, a.area);
  if (a.name) await updateMyProfile(actor, { name: a.name });
  // A Guest has no Setup Guide and is not asked what they do.
  if (!a.area && actor.role !== "guest") await askedAboutYou(actor);
}

/** Notes that the invited person has been through their first screens or chose Later, so they are not shown again. */
export async function finishInvitedStart(actor: Actor): Promise<void> {
  if (!(await joinedPerson(actor))) throw new Forbidden();
  if (!(await guidePerson(actor)).seen) await setGuidePerson(actor, { first_seen_at: new Date().toISOString() });
}
