// Waiting Submitter (GLOSSARY): someone named as a Submitter in a Trial Workspace whom Ziffr has not yet invited or
// asked. Colleagues at the company domain of the Owner's proven address are invited and asked at once; anyone else is
// written down, gets nothing, and is invited once the Owner has recorded a first value (spec 0040, ADR 0015). Whoever is
// named joins as a Member (a colleague) or a Guest (anyone else), in a trial and outside one.
import { assertCan, can, Forbidden, Refused, type Actor } from "./actor";
import { db } from "./db";
import { inDemoVisit } from "./demo-visitor-words";
import { inviteByEmail } from "./invitations";
import type { MailTransport } from "./mail";
import { addContact } from "./team";
import type { NewMetricSettings } from "./new-metric-settings";
import { addSubmitters, assertSubmittersIn, editableMetric, metricEffects, SUBMITTERS_PER_CHANGE, type MetricEffects } from "./metrics";
import { cleanContact } from "./people";
import { openRows } from "./sealed-columns";
import { peopleIn } from "./submissions";
import { trialLimitsInEffect } from "./trial-limits-in-effect";
import { trialPeople } from "./trial-usage";
import { trialEndsAtRead, trialLimitMessage } from "./trials";
import { personBlockedIn } from "./user-block";
import { setStandIn } from "./workflows";

/** One person to make a Submitter: somebody already in the Workspace, or a new name and address. */
export type PersonToAdd = { personId: string } | { name: string; email: string };

/** What happens to a person who was added: asked now; invited and asked now; invited and asked once they accept;
 * waiting for the trial to open; or added with nothing sent (no way to reach them, or they submitted already). */
export type AddedPerson = { personId: string; name: string; outcome: "asked" | "invited_and_asked" | "invited" | "waiting" | "added" };

/** Somebody who has not been asked yet: not yet invited ("waiting"), invited and asked once they accept ("invited"), or
 * the same with an invitation whose email could not be sent ("unsent"). */
export type WaitingPerson = { personId: string; name: string; state: "waiting" | "invited" | "unsent" };

type ContactRow = { person_id: string; email: string | null; slack_handle: string | null; phone: string | null };
type Standing = { companyDomain: string | null; open: boolean };

/** The trial's rules as they are now: the Owner's company domain, and whether the Owner's first value opened it. */
async function standing(workspaceId: string): Promise<Standing> {
  const [domain, valued] = await Promise.all([
    db().rpc("trial_company_domain", { p_workspace: workspaceId }),
    db().rpc("trial_owner_has_a_value", { p_workspace: workspaceId }),
  ]);
  if (domain.error || valued.error) throw new Error("The trial could not be read.");
  return { companyDomain: (domain.data as string | null) ?? null, open: valued.data === true };
}

const domainOf = (email: string) => (/^[^@]+@[^@]+$/.test(email) ? email.split("@")[1].toLowerCase() : "");

/** What somebody named at the create step joins as: a colleague at the Owner's proven company domain (never free mail) as a
 * Member, anyone else as a Guest. In a trial and outside one. */
export type JoinRole = "member" | "guest";
/** The role an open invitation may already carry, which can be higher than what this file gives. */
export type InvitedRole = JoinRole | "admin" | "owner";
const joinRole = (email: string, companyDomain: string | null): JoinRole => (companyDomain !== null && domainOf(email) === companyDomain ? "member" : "guest");

/** The Contacts among these people, with their details opened. */
async function contactsAmong(workspaceId: string, ids: string[]): Promise<Map<string, ContactRow>> {
  if (!ids.length) return new Map();
  const { data, error } = await db().from("contacts").select("person_id, email, slack_handle, phone").eq("workspace_id", workspaceId).in("person_id", ids);
  if (error) throw new Error("The people could not be read.");
  const rows = await openRows("contacts", workspaceId, (data ?? []) as ContactRow[]);
  return new Map(rows.map((r) => [r.person_id, r]));
}

/** This Contact's open invitation: none, made but never emailed, or emailed. */
async function openInvitation(workspaceId: string, personId: string, email: string): Promise<"none" | "unsent" | "emailed"> {
  const { data, error } = await db().from("invitations").select("email, contact_person_id, email_sent_at, email_error").eq("workspace_id", workspaceId)
    .is("accepted_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString());
  if (error) throw new Error("The invitations could not be read.");
  const open = (data ?? []).filter((i) => i.contact_person_id === personId || String(i.email ?? "").toLowerCase() === email.toLowerCase());
  if (!open.length) return "none";
  return open.some((i) => i.email_sent_at && !i.email_error) ? "emailed" : "unsent";
}

/** The id of a person already here, or null for one given by name and address. The one test for both. */
const existingId = (p: unknown): string | null => {
  const id = (p as { personId?: unknown } | null)?.personId;
  return typeof id === "string" && id && id.length <= 64 ? id : null;
};

/** Makes people Submitters of a Metric, for its owner and its Editors, and says for each what happens. A new name and
 * address becomes a Contact (Owner and Admins only). Outside a trial everyone is asked as always. In a trial, a colleague
 * at the Owner's company domain is invited and asked at once; anyone else is written down, sent nothing, and invited
 * once the Owner has recorded a first value. People who accepted are asked at once. */
export async function addPeopleAsSubmitters(actor: Actor, metricId: number, people: PersonToAdd[], effects: MetricEffects = metricEffects, transport?: MailTransport,
  /** Nobody is to be sent a request (the "Ask me every …" box): those who wait are still invited, never asked. */
  noRequest = false): Promise<AddedPerson[]> {
  const metric = await editableMetric(actor, metricId, "who submits");
  if (metric.formula) throw new Refused("A calculated Metric has no Submitters.");
  const ws = actor.workspaceId;
  if (!Array.isArray(people) || !people.length || people.length > SUBMITTERS_PER_CHANGE) throw new Refused(`Name 1 to ${SUBMITTERS_PER_CHANGE} people.`);
  // A new name and address is for Owner and Admins: asked before any address is read, so nobody else learns which are known.
  if ((people as unknown[]).some((p) => existingId(p) === null)) assertCan(actor, "manage-members");
  // Everything is checked before anybody is made.
  const known = await peopleIn(ws, { contactDetails: true });
  const ids = new Set<string>();
  // Those given by name and address: they are invited outside a trial too.
  const named = new Set<string>();
  const fresh = new Map<string, { name: string; email: string }>();
  for (const p of people as Record<string, unknown>[]) {
    const id = existingId(p);
    if (id) { ids.add(id); continue; }
    if (typeof p?.name !== "string" || typeof p?.email !== "string") throw new Refused("Give each person a name and an email address.");
    const c = cleanContact({ name: p.name, email: p.email });
    if (!c.ok) throw new Refused(c.reason);
    if (!c.email) throw new Refused("Give each person a name and an email address.");
    const there = known.find((k) => k.email?.toLowerCase() === c.email);
    if (there) { ids.add(there.id); named.add(there.id); }
    else fresh.set(c.email, { name: c.name, email: c.email });
  }
  if (fresh.size) assertCan(actor, "manage-members");
  await assertSubmittersIn(actor, [...ids]);

  const ends = await trialEndsAtRead(ws, true);
  const running = ends !== null && ends.getTime() > Date.now();
  const rules = running ? await standing(ws) : null;
  const before = await contactsAmong(ws, [...ids]);
  if (running) await assertRoomToWait(ws, [...before.keys()], fresh.size);

  for (const p of fresh.values()) {
    const id = await addContact(actor, p);
    ids.add(id);
    named.add(id);
  }
  const all = [...ids];
  const contacts = await contactsAmong(ws, all);

  // In a trial, what becomes of each Contact: ask now (a colleague, invited first), invite only, or wait.
  const plan = new Map<string, "invited_and_asked" | "invited" | "waiting" | "added">();
  if (rules) {
    for (const c of contacts.values()) {
      if (!c.email || !can(actor, "manage-members")) { plan.set(c.person_id, "added"); continue; }
      const colleague = rules.companyDomain !== null && domainOf(c.email) === rules.companyDomain;
      if (!colleague && !rules.open) { plan.set(c.person_id, "waiting"); continue; }
      try {
        const there = await openInvitation(ws, c.person_id, c.email);
        const emailed = there === "none" ? (await inviteByEmail(actor, { email: c.email, role: joinRole(c.email, rules.companyDomain), contactPersonId: c.person_id }, transport)).emailed : there === "emailed";
        // Asking by email only: a typed Slack handle or number is nothing anyone proved. And only after the invitation
        // really went out: a stopped address or a failed send is asked once they accept.
        plan.set(c.person_id, colleague && emailed && !c.slack_handle && !c.phone ? "invited_and_asked" : "invited");
      } catch (e) {
        // A Trial Limit for the day, say: they wait and are invited by a later run.
        console.error(`Waiting Submitters: an invitation could not be made (${e instanceof Error ? e.message : "error"}).`);
        plan.set(c.person_id, "waiting");
      }
    }
  } else if (ends) {
    for (const id of contacts.keys()) plan.set(id, "added");
  }

  // Who waits is noted before the Tokens are made, so no run finds a Submitter it does not know is waiting.
  const later = all.filter((id) => plan.get(id) === "waiting" || plan.get(id) === "invited");
  if (later.length) {
    const invitedAt = new Date().toISOString();
    const { error } = await db().from("waiting_submitters").upsert(later.map((id) => ({ metric_id: metricId, person_id: id, workspace_id: ws, added_by: actor.personId, invited_at: plan.get(id) === "invited" ? invitedAt : null, do_not_ask: noRequest })), { onConflict: "metric_id,person_id" });
    if (error) throw new Error("The people could not be noted.");
  }
  const asked = new Set<string>();
  await addSubmitters(actor, metricId, all, {
    ...effects,
    // Nothing at all is made for somebody who waits: no Prompt, not even one kept in the Outbox.
    promptSubmitter: async (m, id, by) => {
      const what = plan.get(id);
      if (noRequest || what === "waiting" || what === "invited" || what === "added") return false;
      const r = await effects.promptSubmitter(m, id, by);
      if (r !== false) asked.add(id);
      return r;
    },
  });
  // Outside a trial they are asked as always, and invited as well. A failed invitation does not undo that.
  if (!ends && named.size && can(actor, "manage-members") && !inDemoVisit(actor)) {
    const { companyDomain } = await standing(ws);
    for (const c of (await contactsAmong(ws, [...named])).values()) {
      if (!c.email) continue;
      try {
        if ((await openInvitation(ws, c.person_id, c.email)) === "none") await inviteByEmail(actor, { email: c.email, role: joinRole(c.email, companyDomain), contactPersonId: c.person_id }, transport);
      } catch (e) {
        console.error(`Waiting Submitters: an invitation could not be made (${e instanceof Error ? e.message : "error"}).`);
      }
    }
  }
  const names = new Map((await peopleIn(ws)).map((p) => [p.id, p.name]));
  return all.map((id) => {
    const what = plan.get(id);
    const outcome = what === "invited_and_asked" ? (asked.has(id) ? what : "invited") : what ?? (asked.has(id) ? "asked" : "added");
    return { personId: id, name: names.get(id) ?? "", outcome };
  });
}

/** What New metric says will happen to a person, before saving. `contacts` covers the Contacts only (a Member is asked);
 * `companyDomain` goes only to who may add a new address, who is the only one told apart by it. */
export type PeopleOutlook = { mayAddNew: boolean; companyDomain: string | null; trial: { open: boolean } | null; contacts: Record<string, AddedPerson["outcome"]>; roles: Record<string, InvitedRole> };

/** What adding each Contact would do, and what a new address would meet. Says outcomes only, never an address. */
export async function peopleOutlook(actor: Actor): Promise<PeopleOutlook> {
  assertCan(actor, "create");
  const ws = actor.workspaceId;
  const manages = can(actor, "manage-members") && !inDemoVisit(actor);
  const ends = await trialEndsAtRead(ws, true);
  const now = await standing(ws);
  const rules = ends !== null && ends.getTime() > Date.now() ? now : null;
  const { data, error } = await db().from("contacts").select("person_id").eq("workspace_id", ws);
  if (error) throw new Error("The people could not be read.");
  const contacts: PeopleOutlook["contacts"] = {};
  const roles: PeopleOutlook["roles"] = {};
  // An invitation already open keeps its role, so that is what the person joins as.
  const open = await db().from("invitations").select("contact_person_id, role").eq("workspace_id", ws).not("contact_person_id", "is", null)
    .is("accepted_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString());
  if (open.error) throw new Error("The invitations could not be read.");
  const invitedAs = new Map((open.data ?? []).map((i) => [i.contact_person_id as string, i.role as InvitedRole]));
  for (const c of (await contactsAmong(ws, (data ?? []).map((r) => r.person_id as string))).values()) {
    const reachable = Boolean(c.email || c.slack_handle || c.phone);
    if (!rules) contacts[c.person_id] = !ends && reachable ? "asked" : "added";
    else if (!c.email || !manages) contacts[c.person_id] = "added";
    else {
      const colleague = rules.companyDomain !== null && domainOf(c.email) === rules.companyDomain;
      roles[c.person_id] = invitedAs.get(c.person_id) ?? joinRole(c.email, rules.companyDomain);
      contacts[c.person_id] = !colleague && !rules.open ? "waiting" : colleague && !c.slack_handle && !c.phone ? "invited_and_asked" : "invited";
    }
  }
  return { mayAddNew: manages, companyDomain: manages ? now.companyDomain : null, trial: rules ? { open: rules.open } : null, contacts, roles };
}

/** The new names and addresses a browser sent with New metric, checked before anything is made. */
function newPeopleSent(actor: Actor, input: unknown): { name: string; email: string }[] {
  if (!Array.isArray(input) || !input.length) return [];
  // A new name and address is for Owner and Admins, and never in a visit of the demo.
  assertCan(actor, "manage-members");
  if (inDemoVisit(actor)) throw new Forbidden();
  if (input.length > SUBMITTERS_PER_CHANGE) throw new Refused(`Name 1 to ${SUBMITTERS_PER_CHANGE} new people.`);
  return (input as Record<string, unknown>[]).map((p) => {
    if (typeof p?.name !== "string" || typeof p?.email !== "string") throw new Refused("Give each person a name and an email address.");
    const c = cleanContact({ name: p.name, email: p.email });
    if (!c.ok) throw new Refused(c.reason);
    if (!c.email) throw new Refused("Give each person a name and an email address.");
    return { name: c.name, email: c.email };
  });
}

/** What New metric could not do after the Metric was made. */
export type LeftOut = { peopleLeftOut?: boolean; standInsLeftOut?: boolean };

/** Takes the Stand-ins out of new-Metric settings for the people who are added only afterwards. */
export type HoldStandIns = <S extends Pick<NewMetricSettings, "standIns"> | undefined>(settings: S) => S;

/** Makes a Metric with the people New metric named. `create` makes it with those who may be asked as always; new people,
 * and in a running trial every Contact, are then added by addPeopleAsSubmitters, which says who is asked and who waits.
 * `peopleLeftOut` says the Metric is there but not everyone could be added.
 *
 * A Stand-in chosen for one of those added afterwards would be refused while the Metric is made, as that person is no
 * Submitter yet: `create` passes its settings through `hold`, and the Stand-in is set once they are one.
 * `standInsLeftOut` says it could not be (the Metric was handed to another Metric Owner in the same step, say). */
export async function createWithPeople<T extends object>(actor: Actor, submitters: string[], newPeople: unknown, create: (submitters: string[], hold: HoldStandIns) => Promise<T>, effects: MetricEffects = metricEffects, transport?: MailTransport): Promise<T & LeftOut> {
  const fresh = newPeopleSent(actor, newPeople);
  const ids = [...new Set(submitters.map(String))];
  const ws = actor.workspaceId;
  // With nobody named there is nothing to hold back, so the trial is not looked up.
  const ends = ids.length || fresh.length ? await trialEndsAtRead(ws, true) : null;
  const running = ends !== null && ends.getTime() > Date.now();
  const contacts = running && ids.length ? [...(await contactsAmong(ws, ids.filter((id) => id.length <= 64))).keys()] : [];
  const later: PersonToAdd[] = [...contacts.map((personId) => ({ personId })), ...fresh];
  // Before the Metric is made, so that a full trial leaves nothing half done.
  if (running && later.length) await assertRoomToWait(ws, contacts, fresh.length);
  let held: [string, string][] = [];
  const hold: HoldStandIns = (settings) => {
    if (!settings?.standIns) return settings;
    const chosen = Object.entries(settings.standIns).filter(([, to]) => to);
    held = chosen.filter(([id]) => contacts.includes(id));
    return { ...settings, standIns: Object.fromEntries(chosen.filter(([id]) => !contacts.includes(id))) };
  };
  const made = await create(ids.filter((id) => !contacts.includes(id)), hold);
  const metricId = (made as { id?: unknown } | null)?.id;
  if (typeof metricId !== "number" || !later.length) return made;
  // Where nobody is to be asked (the "Ask me every …" box), those added now get no first request either.
  const quiet = Boolean((made as { quiet?: boolean }).quiet);
  try {
    for (let i = 0; i < later.length; i += SUBMITTERS_PER_CHANGE) await addPeopleAsSubmitters(actor, metricId, later.slice(i, i + SUBMITTERS_PER_CHANGE), effects, transport, quiet);
  } catch (e) {
    console.error(`Waiting Submitters: not everyone could be added to a new Metric (${e instanceof Error ? e.message : "error"}).`);
    // A Stand-in is set on a Submitter's Token, which may not be there.
    return { ...made, peopleLeftOut: true, ...(held.length ? { standInsLeftOut: true } : {}) };
  }
  try {
    for (const [submitter, standIn] of held) await setStandIn(actor, metricId, submitter, standIn);
  } catch (e) {
    console.error(`Waiting Submitters: a Stand-in could not be set on a new Metric (${e instanceof Error ? e.message : "error"}).`);
    return { ...made, standInsLeftOut: true };
  }
  return made;
}

/** Refuses more people than the trial can ever hold: those in it or invited, those who wait already and the new ones. */
async function assertRoomToWait(workspaceId: string, existing: string[], fresh: number) {
  const { data } = await db().from("waiting_submitters").select("person_id").eq("workspace_id", workspaceId).is("invited_at", null);
  if (!fresh && !existing.length) return;
  const coming = new Set([...(data ?? []).map((r) => r.person_id as string), ...existing]);
  const limits = await trialLimitsInEffect();
  if ((await trialPeople(workspaceId)) + coming.size + fresh > limits.people) throw new Refused(trialLimitMessage("ZF435")!);
}

/** Who has not been asked yet on a Metric. Only those who may manage it (its owner and Editors) see this: names only, never an address. */
export async function waitingSubmitters(actor: Actor, metricId: number): Promise<WaitingPerson[]> {
  await editableMetric(actor, metricId, "who submits");
  const [{ data, error }, { data: tokens }] = await Promise.all([
    db().from("waiting_submitters").select("person_id, invited_at").eq("metric_id", metricId).eq("workspace_id", actor.workspaceId).order("created_at"),
    db().from("tokens").select("submitter_id").eq("metric_id", metricId),
  ]);
  if (error) throw new Forbidden("Who is waiting could not be read.");
  if (!data?.length) return [];
  const submits = new Set((tokens ?? []).map((t) => t.submitter_id as string));
  const names = new Map((await peopleIn(actor.workspaceId)).map((p) => [p.id, p.name]));
  const listed = data.filter((r) => submits.has(r.person_id as string));
  // Invited people whose invitation never left: "has an invitation" would not be true of them.
  const invited = await contactsAmong(actor.workspaceId, listed.filter((r) => r.invited_at).map((r) => r.person_id as string));
  return Promise.all(listed.map(async (r) => {
    const personId = r.person_id as string;
    const email = invited.get(personId)?.email;
    const state = !r.invited_at ? "waiting" as const : email && (await openInvitation(actor.workspaceId, personId, email)) !== "emailed" ? "unsent" as const : "invited" as const;
    return { personId, name: names.get(personId) ?? "", state };
  }));
}

/** Who of a Metric's Submitters joins the Workspace, and as what; `emailFailed` for an invitation that never left and is
 * not already told by waitingSubmitters. For those who may invite: names and roles only, never an address. */
export async function joiningSubmitters(actor: Actor, metricId: number): Promise<{ name: string; role: InvitedRole; emailFailed: boolean }[]> {
  await editableMetric(actor, metricId, "who submits");
  if (!can(actor, "manage-members")) return [];
  const ws = actor.workspaceId;
  const [tokens, waiting, invites] = await Promise.all([
    db().from("tokens").select("submitter_id").eq("metric_id", metricId),
    db().from("waiting_submitters").select("person_id").eq("metric_id", metricId).eq("workspace_id", ws),
    db().from("invitations").select("contact_person_id, role, email_sent_at, email_error").eq("workspace_id", ws).not("contact_person_id", "is", null)
      .is("accepted_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString()),
  ]);
  if (tokens.error || waiting.error || invites.error) throw new Error("Who joins could not be read.");
  const ids = [...new Set((tokens.data ?? []).map((t) => t.submitter_id as string))];
  const contacts = await contactsAmong(ws, ids);
  if (!contacts.size) return [];
  const held = new Set((waiting.data ?? []).map((r) => r.person_id as string));
  const names = new Map((await peopleIn(ws)).map((p) => [p.id, p.name]));
  const { companyDomain } = await standing(ws);
  return [...contacts.values()].flatMap((c) => {
    const invite = (invites.data ?? []).find((i) => i.contact_person_id === c.person_id);
    const role = invite ? (invite.role as InvitedRole) : held.has(c.person_id) && c.email ? joinRole(c.email, companyDomain) : null;
    if (!role) return [];
    return [{ name: names.get(c.person_id) ?? "", role, emailFailed: Boolean(invite && !held.has(c.person_id) && (!invite.email_sent_at || invite.email_error)) }];
  }).sort((a, b) => a.name.localeCompare(b.name));
}

type Row = { metric_id: number; person_id: string; added_by: string; do_not_ask?: boolean };

/** "Do not ask" (the unticked "Ask me every …" box) holds only until the Metric follows a Workflow, which asks. */
async function mayAskWaiting(row: Row): Promise<boolean> {
  if (!row.do_not_ask) return true;
  const { data, error } = await db().from("metrics").select("workflow_id").eq("id", row.metric_id).maybeSingle();
  if (error) throw new Error("The Metric could not be read.");
  return Boolean(data?.workflow_id);
}

/** Invites (and asks, for a colleague) whoever waits in a Workspace and may be now. Called when a value is recorded and
 * by the scheduled run. Each row is claimed in one statement, so two calls send once. Never throws. */
export async function releaseWaiting(workspaceId: string, transport?: MailTransport, effects: MetricEffects = metricEffects): Promise<void> {
  try {
    const { data, error } = await db().from("waiting_submitters").select("metric_id, person_id, added_by, do_not_ask").eq("workspace_id", workspaceId).is("invited_at", null).order("created_at").limit(100);
    if (error) throw new Error("Who is waiting could not be read.");
    const rows = (data ?? []) as Row[];
    if (!rows.length) return;
    const ends = await trialEndsAtRead(workspaceId, true);
    if (ends && ends.getTime() <= Date.now()) return;
    // A Workspace that is no trial any more holds nobody back.
    const now = await standing(workspaceId);
    const rules = ends ? now : null;
    const contacts = await contactsAmong(workspaceId, rows.map((r) => r.person_id));
    // Nothing is asked for an archived Metric. The row stays, so restoring the Metric brings the request back.
    const { data: archived, error: unread } = await db().from("metrics").select("id").eq("workspace_id", workspaceId).in("id", [...new Set(rows.map((r) => r.metric_id))]).not("archived_at", "is", null);
    if (unread) throw new Error("The Metrics could not be read.");
    const shelved = new Set((archived ?? []).map((m) => Number(m.id)));
    // Whoever named them must still be able to, trial or not: a Member with that right who is not blocked. Otherwise
    // they stay waiting. A block that cannot be read counts as a block.
    const namers = new Map<string, Actor | null>();
    const namer = async (id: string) => {
      if (!namers.has(id)) {
        const { data: by } = await db().from("memberships").select("role").eq("workspace_id", workspaceId).eq("user_id", id).maybeSingle();
        const actor = by ? ({ personId: id, workspaceId, role: by.role } as Actor) : null;
        namers.set(id, actor && can(actor, "manage-members") && !(await personBlockedIn(id, workspaceId).catch(() => true)) ? actor : null);
      }
      return namers.get(id)!;
    };
    for (const row of rows) {
      if (shelved.has(Number(row.metric_id))) continue;
      const c = contacts.get(row.person_id);
      const colleague = Boolean(c?.email && rules?.companyDomain && domainOf(c.email) === rules.companyDomain);
      if (rules && (!c?.email || (!colleague && !rules.open))) continue;
      const actor = await namer(row.added_by);
      if (!actor) continue;
      const mine = () => db().from("waiting_submitters");
      const { data: claimed } = await mine().update({ invited_at: new Date().toISOString() }).eq("metric_id", row.metric_id).eq("person_id", row.person_id).is("invited_at", null).select("metric_id");
      if (!claimed?.length) continue;
      const gone = () => mine().delete().eq("metric_id", row.metric_id).eq("person_id", row.person_id);
      const back = () => mine().update({ invited_at: null }).eq("metric_id", row.metric_id).eq("person_id", row.person_id);
      try {
        const { data: token } = await db().from("tokens").select("id").eq("metric_id", row.metric_id).eq("submitter_id", row.person_id).limit(1);
        // No longer a Submitter: nothing is owed to them.
        if (!token?.length) { await gone(); continue; }
        let there = rules && c?.email ? await openInvitation(workspaceId, row.person_id, c.email) : "none";
        if (rules && c?.email && there === "none") {
          there = (await inviteByEmail(actor, { email: c.email, role: joinRole(c.email, rules.companyDomain), contactPersonId: row.person_id }, transport)).emailed ? "emailed" : "unsent";
        }
        // No trial any more: they are asked below, and invited as anybody named is.
        if (!rules && c?.email) {
          try {
            if ((await openInvitation(workspaceId, row.person_id, c.email)) === "none") await inviteByEmail(actor, { email: c.email, role: joinRole(c.email, now.companyDomain), contactPersonId: row.person_id }, transport);
          } catch (e) {
            console.error(`Waiting Submitters: an invitation could not be made (${e instanceof Error ? e.message : "error"}).`);
          }
        }
        if (!rules || (colleague && there === "emailed" && !c?.slack_handle && !c?.phone)) {
          if (await mayAskWaiting(row)) await effects.promptSubmitter(row.metric_id, row.person_id, row.added_by);
          await gone();
        }
      } catch (e) {
        await back();
        console.error(`Waiting Submitters: someone could not be invited (${e instanceof Error ? e.message : "error"}).`);
      }
    }
  } catch (e) {
    console.error(`Waiting Submitters: could not be released (${e instanceof Error ? e.message : "error"}).`);
  }
}

/** Takes what waited for a Contact who is joining, before the merge moves their history to their own person. */
export async function takeWaiting(workspaceId: string, contactId: string): Promise<Row[]> {
  const { data } = await db().from("waiting_submitters").delete().eq("workspace_id", workspaceId).eq("person_id", contactId).select("metric_id, person_id, added_by, do_not_ask");
  return (data ?? []) as Row[];
}

/** Asks someone who has just joined for what waited for them. Never throws: the joining stands either way. */
export async function askJoined(rows: Row[], joinerId: string, effects: MetricEffects = metricEffects): Promise<void> {
  for (const row of rows) {
    try {
      if (!(await mayAskWaiting(row))) continue;
      await effects.promptSubmitter(row.metric_id, joinerId, row.added_by);
    } catch (e) {
      console.error(`Waiting Submitters: someone who joined could not be asked (${e instanceof Error ? e.message : "error"}).`);
    }
  }
}
