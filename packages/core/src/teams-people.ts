// Who people are in Microsoft Teams (spec 0076, ticket #1509; GLOSSARY: Connection, Contact, Workspace). A person is
// reached only as an account of the organisation their Workspace is connected to. A link they made with a code counts
// first; otherwise a member is found by their proven sign-in address and a Contact by the address the Workspace keeps,
// compared with the sign-in name Teams gives for the people who have the app, and the email address on that name's
// domain (teamsAddresses).
// Nobody maps another person: every function a page calls links the actor, or the Contact whose own form it is, and an
// account is linked only from a message it sent, or by the person's own address.
// Security: the Bot Connector token does not sign a request's body, so neither an activity's ids nor a kept install is
// proof of who a person is. Microsoft is asked about every account before anything is made of it, only at the fixed
// Bot Connector host, and its answer must name the same account and the connected organisation. No page is told an
// organisation's id or a Teams id; only the Connections page names a Teams account, and only the viewer's own.
import { assertNotMadeUp } from "./made-up-person";
import { createHash, randomBytes } from "node:crypto";
import { Forbidden, type Actor } from "./actor";
import { teamsAccountName } from "./connection-notice-words";
import { tellConnected, tellDisconnected } from "./connection-notices";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { addressIn } from "./mail";
import { accountIsPersons, isPracticeWorkspace, PRACTICE_HELD, PRACTICE_NOT_YOURS, PracticeRefused, verifiedSignInAddress, wayClosed } from "./practice";
import { openNames } from "./sealed-columns";
import { submissionForm } from "./page-data";
import { DEMO_WORKSPACE_ID } from "./team";
import { teamsAppNow, teamsChatLink, teamsId, teamsMember, type TeamsApp, type TeamsMember } from "./teams-api";
import { askTeamsContactToConfirm, TEAMS_CONFIRM_MINUTES, teamsAddressMarks, teamsConfirmationAddress, teamsTenantOf, type TeamsAccount, type TeamsConfirmRequest } from "./teams-confirm";
import { trialEnded } from "./trials";
import { personBlockedIn } from "./user-block";
import { quickAddOf } from "./workspace-settings";

/** How long a code to link an account works. */
export const TEAMS_LINK_MINUTES = 10;

/** Whether the actor stopped requests for numbers and reminders in Teams in their Workspace. */
export async function teamsOptedOut(actor: Actor): Promise<boolean> {
  const { data } = await db().from("teams_opt_outs").select("person_id").eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).maybeSingle();
  return Boolean(data);
}

/** The actor gets requests for numbers and reminders in Teams again in their Workspace. Only they can: it was their
 * choice. */
export async function teamsOptBackIn(actor: Actor): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  if (actor.key) throw new Forbidden();
  await db().from("teams_opt_outs").delete().eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId);
}

/** The most installs of one organisation Microsoft is asked about for one match, newest first. Kept modest: an
 * install's ids come from a request body the Bot Connector does not sign, so a row proves nothing about who a person is
 * and only Microsoft's answer counts; each row costs a call, and Microsoft allows 50 a second per app and
 * organisation. Somebody further back is linked with a code. */
const INSTALLS_ASKED = 100;
/** How long Microsoft's answer about an account is used for matching before it is asked again. */
const ANSWER_MS = 600_000;
const ANSWERS_KEPT = 5000;

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const hashOf = (code: string) => createHash("sha256").update(code).digest("hex");

/** Why someone is not found; the Outbox shows it. */
export const TEAMS_NOT_FOUND = "The Ziffr app is not installed for them in Teams, or their address differs";
const TAKEN = "Someone else here is that Teams user.";

/** Who a person is in Teams, with where to send to them, or why nobody. */
export type TeamsMatch = (TeamsAccount & { by: "email" | "code" }) | { userId: null; why: string };

const answers = new Map<string, { at: number; member: TeamsMember | null }>();

/** Forgets what Microsoft answered about accounts (tests). */
export function forgetTeamsPeople(): void {
  answers.clear();
}

async function askedAbout(app: TeamsApp, install: TeamsAccount, now = Date.now()): Promise<TeamsMember | null> {
  const key = createHash("sha256").update(JSON.stringify([app.appId, install.tenantId, install.conversationId, install.userId, install.serviceUrl])).digest("hex");
  const kept = answers.get(key);
  if (kept && now - kept.at < ANSWER_MS) return kept.member;
  const answer = await teamsMember(app, install);
  // Only the account asked about, of the organisation asked about, counts.
  const member = answer && answer.userId === install.userId && answer.tenantId === install.tenantId ? answer : null;
  if (answers.size >= ANSWERS_KEPT) answers.clear();
  answers.set(key, { at: now, member });
  return member;
}

async function isMember(workspaceId: string, personId: string): Promise<boolean> {
  const { data, error } = await db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("user_id", personId).maybeSingle();
  if (error) throw new Error("The membership could not be read.");
  return Boolean(data);
}

async function isContact(workspaceId: string, personId: string): Promise<boolean> {
  const { data, error } = await db().from("contacts").select("person_id").eq("workspace_id", workspaceId).eq("person_id", personId).maybeSingle();
  if (error) throw new Error("The Contact could not be read.");
  return Boolean(data);
}

/** The person of the organisation who has the app and has this address: exactly one account, or nobody. */
async function accountWith(app: TeamsApp, tenantId: string, address: string): Promise<(TeamsAccount & { name: string }) | null> {
  const { data, error } = await db().from("teams_installs").select("conversation_id, teams_user_id, service_url")
    .eq("tenant_id", tenantId).order("kept_from", { ascending: false }).limit(INSTALLS_ASKED);
  if (error) throw new Error("The Teams installs could not be read.");
  const found = new Map<string, TeamsAccount & { name: string }>();
  for (let i = 0; i < data.length; i += 5) {
    await Promise.all(data.slice(i, i + 5).map(async (row) => {
      const install = { tenantId, userId: row.teams_user_id as string, conversationId: row.conversation_id as string, serviceUrl: row.service_url as string };
      const member = await askedAbout(app, install);
      if (member?.addresses.includes(address) && !found.has(install.userId)) found.set(install.userId, { ...install, name: member.name });
    }));
  }
  return found.size === 1 ? [...found.values()][0] : null;
}

/** Finds the Teams account a message to this person goes to: a link they made with a code, or a match by address that
 * holds while their address is the one it was found by; otherwise Microsoft is asked about the organisation's installs.
 * For the core's sending only, and never with a person or Workspace taken from Teams. Throws a TeamsError when
 * Microsoft could not be asked. */
export async function teamsAccountFor(workspaceId: string, personId: string): Promise<TeamsMatch> {
  const nobody = (why: string): TeamsMatch => ({ userId: null, why });
  if (workspaceId === DEMO_WORKSPACE_ID) return nobody("The demo sends nothing.");
  const [member, contact] = await Promise.all([isMember(workspaceId, personId), isContact(workspaceId, personId)]);
  if (!member && !contact) return nobody("They are not in this workspace.");
  // A Practice Workspace (spec 0063) looks nobody up: only the person it was made for, by their own code link, and only
  // while the way is switched on.
  const practice = await isPracticeWorkspace(workspaceId);
  if (await wayClosed(workspaceId, "teams", personId)) return nobody(PRACTICE_HELD);
  const [app, tenantId] = [await teamsAppNow(), await teamsTenantOf(workspaceId)];
  if (!app || !tenantId) return nobody("Teams is not connected here.");
  // A member's address is the one they proved by signing in; a Contact's the one the Workspace keeps.
  const address = (member ? await verifiedSignInAddress(personId) : await addressIn(workspaceId, personId))?.trim().toLowerCase() ?? null;
  const marks = address && !practice ? await teamsAddressMarks(workspaceId, address) : [];
  const { data: link, error: unread } = await db().from("teams_links").select("tenant_id, teams_user_id, conversation_id, service_url, matched_by, address_mark")
    .eq("workspace_id", workspaceId).eq("person_id", personId).maybeSingle();
  if (unread) throw new Error("The Teams link could not be read.");
  if (link && link.tenant_id === tenantId) {
    const sameAddress = link.address_mark !== null && marks.includes(link.address_mark as string);
    // A member's own code counts as it is. One a Contact confirmed carries the address that confirmed it, and counts
    // for a member only while that is their proven address.
    const holds = practice ? link.matched_by === "code" : link.matched_by === "code" ? link.address_mark === null || !member || sameAddress : sameAddress;
    if (holds) return { tenantId, userId: link.teams_user_id as string, conversationId: link.conversation_id as string, serviceUrl: link.service_url as string, by: link.matched_by as "email" | "code" };
  }
  if (practice) return nobody(TEAMS_NOT_FOUND); // never looked up by address there
  const forget = () => db().from("teams_links").delete().eq("workspace_id", workspaceId).eq("person_id", personId);
  if (!address) {
    if (link) await forget();
    return nobody(TEAMS_NOT_FOUND);
  }
  const account = await accountWith(app, tenantId, address);
  if (!account) {
    if (link) await forget();
    return nobody(TEAMS_NOT_FOUND);
  }
  const linkedAt = new Date();
  const row = {
    workspace_id: workspaceId, person_id: personId, tenant_id: tenantId, teams_user_id: account.userId, conversation_id: account.conversationId,
    service_url: account.serviceUrl, matched_by: "email", address_mark: marks[0], linked_at: linkedAt.toISOString(),
  };
  let { error, changed } = await keepMatch(row);
  if (error?.code === "23505" && member) {
    // A member's own proven address outweighs a Contact's, which a member typed. A member or a code link holding the
    // account stays.
    const { data: holder } = await db().from("teams_links").select("person_id, matched_by").eq("workspace_id", workspaceId).eq("teams_user_id", account.userId).maybeSingle();
    if (holder && holder.matched_by === "email" && !(await isMember(workspaceId, holder.person_id as string))) {
      const gone = await db().from("teams_links").delete().eq("workspace_id", workspaceId).eq("person_id", holder.person_id).eq("teams_user_id", account.userId).eq("matched_by", "email").select("person_id");
      ({ error, changed } = await keepMatch(row));
      // Whoever held the account is told by email that it is not theirs any more.
      if (gone.data?.length && (!error || error.code === "23505")) await tellDisconnected({ workspaceId, personId: holder.person_id as string, service: "teams", accountId: `${tenantId}:${account.userId}`, queue: true });
    }
  }
  // One account is one person here: if someone else already is that account, nobody is guessed, and a link of the
  // person's own that no longer holds goes.
  if (error?.code === "23505") {
    if (link) await forget();
    return nobody(TAKEN);
  }
  if (error) throw new Error("The Teams match could not be kept.");
  // Queued: whoever asked who someone is in Teams does not wait on the mail server.
  if (changed && member) await tellConnected({ workspaceId, personId, service: "teams", accountId: `${tenantId}:${account.userId}`, account: teamsAccountName(account.name), by: "email", linkedAt, queue: true });
  return { tenantId, userId: account.userId, conversationId: account.conversationId, serviceUrl: account.serviceUrl, by: "email" };
}

/** Writes a match found by address and says whether the person's account changed with it. One statement decides that,
 * so matches made at the same moment report it once. */
async function keepMatch(row: { workspace_id: string; person_id: string; teams_user_id: string } & Record<string, unknown>): Promise<{ error: { code?: string } | null; changed: boolean }> {
  const added = await db().from("teams_links").insert(row);
  if (added.error?.code !== "23505") return { error: added.error, changed: !added.error };
  const theirs = () => db().from("teams_links").update(row).eq("workspace_id", row.workspace_id).eq("person_id", row.person_id);
  const moved = await theirs().neq("teams_user_id", row.teams_user_id).select("person_id");
  if (moved.error || moved.data?.length) return { error: moved.error, changed: !moved.error };
  const same = await theirs().eq("teams_user_id", row.teams_user_id).select("person_id");
  // No row of the person's own: the conflict is someone else being that account.
  return { error: same.error ?? (same.data?.length ? null : added.error), changed: false };
}

/** Makes and keeps a code for one person; a new one ends whatever waited for them. Only its hash is kept. */
async function codeFor(workspaceId: string, personId: string, kind: "member" | "form"): Promise<{ code: string; minutes: number }> {
  // 80 random bits: nobody can guess a code that is waiting, in ten minutes or ever.
  let bits = 0, value = 0, code = "";
  for (const b of randomBytes(10)) {
    value = ((value << 8) | b) & 0xffff; bits += 8;
    while (bits >= 5) { code += BASE32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  // An abandoned code or request leaves nothing behind for long.
  await db().from("teams_link_codes").delete().lt("created_at", new Date(Date.now() - TEAMS_CONFIRM_MINUTES * 60_000).toISOString());
  const { error } = await db().from("teams_link_codes").upsert({
    code_hash: hashOf(code), workspace_id: workspaceId, person_id: personId, kind, tenant_id: null, teams_user_id: null,
    conversation_id: null, service_url: null, address_mark: null, number_mark: null, tries: 0, created_at: new Date().toISOString(),
  }, { onConflict: "workspace_id,person_id" });
  if (error) throw new Error("The code could not be made.");
  return { code, minutes: TEAMS_LINK_MINUTES };
}

/** A one-time code the actor sends the bot as `link <code>` to link their own Teams account, valid ten minutes.
 * Members only, and only for themselves. */
export async function startTeamsLink(actor: Actor): Promise<{ code: string; minutes: number; open: string }> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  refuseInDemo(actor);
  // Only the way switched on for oneself: a Practice Workspace links no one by address or form (spec 0063).
  if (await wayClosed(actor.workspaceId, "teams", actor.personId)) throw new PracticeRefused(PRACTICE_HELD);
  if (!(await isMember(actor.workspaceId, actor.personId))) throw new Forbidden("Only members can link their account here.");
  if (!(await teamsTenantOf(actor.workspaceId))) throw new Error("Teams is not connected here.");
  const app = await teamsAppNow();
  if (!app) throw new Error("Teams is not connected here.");
  const made = await codeFor(actor.workspaceId, actor.personId, "member");
  return { ...made, open: teamsChatLink(app, `link ${made.code}`) };
}

/** The viewer's own Teams link: how and when it was made, and the account Microsoft names for it. */
export type MyTeamsLink = { linked: "email" | "code" | null; linkedAt: string | null; account: { name: string; address: string | null } | null };

/** The actor's own Teams link, as the Connections page may show it; null where there is nothing to link (Teams off or
 * not connected, the demo, a Practice Workspace). The account's name and sign-in name are asked of Microsoft, not
 * kept, so that the person can see which account is theirs here. Nobody else's is ever returned. */
export async function myTeamsLink(actor: Actor): Promise<MyTeamsLink | null> {
  const tenantId = actor.workspaceId === DEMO_WORKSPACE_ID ? null : await teamsTenantOf(actor.workspaceId);
  if (!tenantId || (await wayClosed(actor.workspaceId, "teams"))) return null;
  const { data, error } = await db().from("teams_links").select("tenant_id, teams_user_id, conversation_id, service_url, matched_by, linked_at")
    .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).maybeSingle();
  if (error) throw new Error("The Teams link could not be read.");
  if (!data) return { linked: null, linkedAt: null, account: null };
  let account: MyTeamsLink["account"] = null;
  const app = await teamsAppNow();
  if (app && !actor.key && data.tenant_id === tenantId) {
    // The page stands without a name where Microsoft cannot be asked.
    const member = await askedAbout(app, { tenantId, userId: data.teams_user_id as string, conversationId: data.conversation_id as string, serviceUrl: data.service_url as string }).catch(() => null);
    if (member) account = { name: member.name, address: member.addresses.at(-1) ?? null };
  }
  return { linked: data.matched_by as "email" | "code", linkedAt: data.linked_at as string, account };
}

/** The actor forgets their own Teams link and any code waiting for them in this Workspace. */
export async function unlinkTeams(actor: Actor): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  refuseInDemo(actor);
  for (const table of ["teams_link_codes", "teams_links"] as const) {
    const { error } = await db().from(table).delete().eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId);
    if (error) throw new Error("Your Teams link could not be removed.");
  }
}

/** The Contact whose personal form a form code opens; null for anyone else's, and for a form that does not open. */
async function formContact(formCode: string): Promise<{ workspaceId: string; personId: string } | null> {
  if (!(await submissionForm(formCode))) return null;
  const { data } = await db().from("tokens").select("workspace_id, submitter_id").eq("code", formCode).maybeSingle();
  if (!data || !(await isContact(data.workspace_id as string, data.submitter_id as string))) return null;
  return { workspaceId: data.workspace_id as string, personId: data.submitter_id as string };
}

/** A code made on a Contact's personal form page, which they send the bot. The form link travels in emails, so the code
 * connects nothing by itself: the Contact confirms by email. */
export async function startTeamsLinkByForm(formCode: string): Promise<{ code: string; minutes: number }> {
  const owner = await formContact(formCode);
  if (!owner) throw new Forbidden("Link Teams signed in, on the Connections page.");
  refuseInDemo(owner);
  if (!(await teamsTenantOf(owner.workspaceId))) throw new Error("Teams is not connected in this workspace.");
  const { data: linked, error } = await db().from("teams_links").select("person_id").eq("workspace_id", owner.workspaceId).eq("person_id", owner.personId).maybeSingle();
  if (error) throw new Error("Your Teams link could not be read.");
  if (linked) throw new Error("Teams is connected to you already. To use another account, remove the Ziffr app from this one first.");
  const to = await teamsConfirmationAddress(owner.workspaceId, owner.personId);
  if ("help" in to) throw new Error(to.help);
  return codeFor(owner.workspaceId, owner.personId, "form");
}

/** Teams on a Contact's personal form page; null for anyone else's form. Says only whether they are connected, whether
 * the Workspace has Teams, and why nothing can be started. */
export async function formTeamsLink(formCode: string): Promise<{ linked: boolean; teamsOn: boolean; help: string | null } | null> {
  const owner = await formContact(formCode);
  if (!owner || owner.workspaceId === DEMO_WORKSPACE_ID) return null;
  const [tenantId, { data }] = await Promise.all([
    teamsTenantOf(owner.workspaceId),
    db().from("teams_links").select("person_id").eq("workspace_id", owner.workspaceId).eq("person_id", owner.personId).maybeSingle(),
  ]);
  const to = !data && tenantId ? await teamsConfirmationAddress(owner.workspaceId, owner.personId) : null;
  return { linked: Boolean(data), teamsOn: tenantId !== null, help: to && "help" in to ? to.help : null };
}

/** What became of `link <code>`. A refusal names the Workspace and person only so that the caller can ask whether it
 * may be answered; nothing of them goes to Teams. */
export type TeamsLinked =
  | ({ outcome: "linked"; workspaceId: string; personId: string } & TeamsSet)
  | ({ outcome: "contact"; workspaceId: string; personId: string } & TeamsConfirmRequest)
  | { outcome: "refused"; workspaceId: string | null; personId: string | null; reason?: string };

/** Takes `link <code>` sent to the bot, once, within ten minutes: links a member's account, or asks a Contact to confirm
 * by email. For the core's receiving only. `from` is what the body says, so Microsoft is asked about that account at the
 * token's service address, and it must be of the organisation the code's Workspace is connected to. */
export async function linkTeamsByCode(from: TeamsAccount, sent: string): Promise<TeamsLinked> {
  const code = String(sent).toUpperCase();
  const refused = (workspaceId: string | null = null, personId: string | null = null): TeamsLinked => ({ outcome: "refused", workspaceId, personId });
  if (!/^[A-Z2-7]{16}$/.test(code) || !teamsId(from.tenantId)) return refused();
  // Taken and removed in one step: a code works once, even sent twice at the same moment.
  const taken = await db().from("teams_link_codes").delete().eq("code_hash", hashOf(code)).in("kind", ["member", "form"]).select("workspace_id, person_id, kind, created_at");
  if (taken.error) throw new Error("The code could not be read.");
  const c = taken.data?.[0];
  if (!c) return refused();
  const workspaceId = c.workspace_id as string;
  const personId = c.person_id as string;
  const no = () => refused(workspaceId, personId);
  if (Date.now() - new Date(c.created_at as string).getTime() > TEAMS_LINK_MINUTES * 60_000) return no();
  if (workspaceId === DEMO_WORKSPACE_ID || (await wayClosed(workspaceId, "teams", personId)) || (await trialEnded(workspaceId))) return no();
  const tenantId = from.tenantId.toLowerCase();
  const app = await teamsAppNow();
  if (!app || (await teamsTenantOf(workspaceId)) !== tenantId) return no();
  const account: TeamsAccount = { ...from, tenantId };
  const confirmed = await teamsMember(app, account);
  if (!confirmed || confirmed.userId !== account.userId || confirmed.tenantId !== tenantId) return no();
  // A code proves only who typed it: in a Practice Workspace the account must carry the person's own verified address.
  if ((await isPracticeWorkspace(workspaceId)) && !(await accountIsPersons(personId, confirmed.addresses))) return { outcome: "refused", workspaceId, personId, reason: PRACTICE_NOT_YOURS };
  if (c.kind === "form") {
    if (!(await isContact(workspaceId, personId))) return no();
    return { outcome: "contact", workspaceId, personId, ...(await askTeamsContactToConfirm(workspaceId, personId, { ...account, name: confirmed.name })) };
  }
  if (!(await isMember(workspaceId, personId)) || (await personBlockedIn(personId, workspaceId))) return no();
  const linked = await linkMember(workspaceId, personId, account, confirmed.name);
  return linked ? { outcome: "linked", workspaceId, personId, ...linked } : no();
}

/** Who was linked, for the words back to the account. */
export type TeamsSet = { workspaceName: string; personName: string; takes: boolean };

/** Makes a member's link to an account Microsoft confirmed, from a code that was theirs; null where someone else holds
 * the account by a code. The person is told by email, with the link that disconnects it. */
async function linkMember(workspaceId: string, personId: string, account: TeamsAccount, accountName: string): Promise<TeamsSet | null> {
  const { tenantId } = account;
  const { data: before } = await db().from("teams_links").select("teams_user_id").eq("workspace_id", workspaceId).eq("person_id", personId).maybeSingle();
  // A code outweighs a match by address, never a link someone else made with a code: which account sent it is said by
  // an unsigned body, so a second code must not move an account from its holder.
  const others = await db().from("teams_links").delete().eq("workspace_id", workspaceId).eq("teams_user_id", account.userId).neq("person_id", personId).eq("matched_by", "email").select("person_id");
  if (others.error) throw new Error("The Teams link could not be made.");
  const linkedAt = new Date();
  const { error } = await db().from("teams_links").upsert({
    workspace_id: workspaceId, person_id: personId, tenant_id: tenantId, teams_user_id: account.userId, conversation_id: account.conversationId,
    service_url: account.serviceUrl, matched_by: "code", address_mark: null, linked_at: linkedAt.toISOString(),
  }, { onConflict: "workspace_id,person_id" });
  // 23505: one account is one person here, and someone else holds this one by a code.
  if (error && error.code !== "23505") throw new Error("The Teams link could not be made.");
  const accountId = `${tenantId}:${account.userId}`;
  // Whoever lost a match by address is told, also where another code took the account at the same moment.
  for (const o of others.data) await tellDisconnected({ workspaceId, personId: o.person_id as string, service: "teams", accountId, queue: true });
  // Answered like any code that links nothing, so nothing says who holds the account. The code is used up.
  if (error) return null;
  if (before?.teams_user_id !== account.userId && !(await isPracticeWorkspace(workspaceId))) await tellConnected({ workspaceId, personId, service: "teams", accountId, account: teamsAccountName(accountName), by: "code", linkedAt, queue: true });
  return teamsSet(workspaceId, personId);
}

async function teamsSet(workspaceId: string, personId: string): Promise<TeamsSet> {
  const [{ data: workspace }, { data: profile }, takes] = await Promise.all([
    db().from("workspaces").select("name").eq("id", workspaceId).maybeSingle(),
    db().from("profiles").select("id, name").eq("id", personId).maybeSingle(),
    quickAddOf(workspaceId),
  ]);
  const person = profile ? (await openNames(workspaceId, [profile]))[0]?.name : null;
  return { workspaceName: String(workspace?.name ?? "Ziffr"), personName: String(person ?? "you"), takes };
}

/** Links whoever made a `connect` code to the account that sent it, only when that account carries the address they
 * proved by signing in (ticket #2170). For the core's receiving only, after the code was taken and the organisation
 * connected. Security: the code may have been sent by anyone who was shown it, so sending it proves nothing about being
 * its maker. Microsoft is asked about the account at the token's address, it must be of that organisation and carry the
 * maker's address, and the link is kept as a match by address, which ends when the address changes. It touches only the
 * maker's own row: nobody else's link is removed, and a link the maker made by a code is never moved. Null when nothing
 * links the maker to this account. */
export async function linkTeamsConnector(workspaceId: string, personId: string, from: TeamsAccount): Promise<TeamsSet | null> {
  const tenantId = from.tenantId.toLowerCase();
  const app = await teamsAppNow();
  if (!app || (await teamsTenantOf(workspaceId)) !== tenantId) return null;
  if ((await isPracticeWorkspace(workspaceId)) || (await wayClosed(workspaceId, "teams", personId)) || !(await isMember(workspaceId, personId)) || (await personBlockedIn(personId, workspaceId))) return null;
  const address = (await verifiedSignInAddress(personId))?.trim().toLowerCase();
  if (!address) return null;
  const confirmed = await teamsMember(app, from);
  if (!confirmed || confirmed.userId !== from.userId || confirmed.tenantId !== tenantId || !confirmed.addresses.includes(address)) return null;
  const { data: own, error: unread } = await db().from("teams_links").select("teams_user_id, matched_by").eq("workspace_id", workspaceId).eq("person_id", personId).maybeSingle();
  if (unread) throw new Error("The Teams link could not be read.");
  if (own?.matched_by === "code") return own.teams_user_id === from.userId ? teamsSet(workspaceId, personId) : null;
  const linkedAt = new Date();
  const { error, changed } = await keepMatch({
    workspace_id: workspaceId, person_id: personId, tenant_id: tenantId, teams_user_id: from.userId, conversation_id: from.conversationId,
    service_url: from.serviceUrl, matched_by: "email", address_mark: (await teamsAddressMarks(workspaceId, address))[0], linked_at: linkedAt.toISOString(),
  });
  // 23505: one account is one person here, and someone else holds this one.
  if (error?.code === "23505") return null;
  if (error) throw new Error("The Teams link could not be made.");
  if (changed) await tellConnected({ workspaceId, personId, service: "teams", accountId: `${tenantId}:${from.userId}`, account: teamsAccountName(confirmed.name), by: "email", linkedAt, queue: true });
  return teamsSet(workspaceId, personId);
}

/** What the bot answers to a code that links nothing: the same whatever the reason. */
export const TEAMS_LINK_REFUSED = "That code did not work. A code works once, for ten minutes. Make a new one in Ziffr, under Connections or on your personal form.";

/** What the bot answers once an account is linked. The second line names the Workspace and person, so that whoever sent
 * someone else's code sees it. Plain text. */
export function teamsSetWords({ personName, workspaceName, takes }: TeamsSet): string {
  const clean = (v: string) => v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 120);
  const next = takes ? "Try sending a number, like Orders 128." : "I’ll ask you here when a number is due.";
  return `You’re set, ${clean(personName).split(" ")[0]}. ${next}\nWorkspace “${clean(workspaceName)}”. If you are not ${clean(personName)}, tell an Owner or Admin there.`;
}

/** What the bot answers to a code that worked. */
export function teamsLinkWords(result: Exclude<TeamsLinked, { outcome: "refused" }>): string {
  if (result.outcome === "linked") return teamsSetWords(result);
  if (result.why === "confirm") {
    const email = result.sent ? "Ziffr sent a confirmation link" : "Ziffr is sending a confirmation link";
    return `Nothing is connected yet. ${email} for the workspace ${result.workspace} to the email address it has for you. Open it and type ${result.check} there within ${result.minutes} minutes. Never give this number to anyone else.`;
  }
  if (result.why === "limited") return "Nothing is connected. Too many confirmation emails were asked for lately: try again later with a new code.";
  if (result.why === "connected") return "Teams is connected to you in that workspace already. To use this account, remove the Ziffr app from the other one first.";
  return "Nothing is connected: Ziffr could not email you the confirmation. Ask an Owner or Admin of the workspace, or the person who asks you for numbers, for help.";
}
