// Matching and linking people in Microsoft Teams (spec 0076, ticket #1509), against the database, a fake Microsoft
// and Mailpit: matching never crosses organisations or Workspaces; a member's code works once and only for them; a
// Contact's code connects nothing before the email confirmation; and nobody can map another person. Neither an email
// address an administrator set, a removal Microsoft does not bear out, nor a second code moves or ends a link.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { noticeRef } from "./connection-notice-rules";
import { db } from "./db";
import { disconnectTeams, startTeamsConnect } from "./teams-connection";
import { confirmTeams, TEAMS_CONFIRM_TRIES, teamsConfirmView } from "./teams-confirm";
import { receiveTeamsActivity } from "./teams-inbound";
import {
  forgetTeamsPeople, formTeamsLink, myTeamsLink, startTeamsLink, startTeamsLinkByForm, TEAMS_LINK_MINUTES, TEAMS_LINK_REFUSED,
  TEAMS_NOT_FOUND, teamsAccountFor, unlinkTeams,
} from "./teams-people";
import { rowsOf, workspace } from "./test/db-fixtures";
import { fakeTeams, TEAMS_SERVICE_URL } from "./test/fake-teams";

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:55424";
const MAIL = { ZIFFR_SMTP_URL: process.env.TEST_SMTP_URL ?? "smtp://127.0.0.1:55425", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>" };
const saved: Record<string, string | undefined> = {};
let teams: Awaited<ReturnType<typeof fakeTeams>>;
beforeAll(async () => {
  teams = await fakeTeams();
  for (const [k, v] of Object.entries(MAIL)) { saved[k] = process.env[k]; process.env[k] = v; }
});
afterAll(async () => {
  await teams.stop();
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
});
const cleanups: (() => Promise<void>)[] = [];
const organisations: string[] = [];
afterEach(async () => {
  forgetTeamsPeople();
  teams.state.membersStatus = null;
  for (const c of cleanups.splice(0)) await c();
  for (const t of organisations.splice(0)) await db().from("teams_installs").delete().eq("tenant_id", t);
});

const REQUEST = { serviceUrl: TEAMS_SERVICE_URL };
const organisation = () => { const t = randomUUID(); organisations.push(t); return t; };
const address = (who: string) => `${who}-${randomUUID().slice(0, 8)}@example.test`;

type Chat = ReturnType<typeof teams.member>;
const send = (c: Chat, change: Record<string, unknown>) => receiveTeamsActivity(REQUEST, teams.activity({
  conversation: { id: c.conversationId, tenantId: c.tenantId, conversationType: "personal" }, from: { id: c.userId }, ...change,
}));
/** A person of an organisation who has the app, with this sign-in name. */
async function installed(tenantId: string, signInName?: string) {
  const c = teams.member({ tenantId, userPrincipalName: signInName });
  await send(c, { type: "installationUpdate", action: "add" });
  return c;
}
/** What the bot answered in a chat, oldest first. */
const said = (c: Chat) => teams.calls
  .filter((call) => call.path === `/emea/v3/conversations/${encodeURIComponent(c.conversationId)}/activities`)
  .map((call) => (JSON.parse(call.body) as { text: string }).text);

/** A Workspace with an Owner, connected to an organisation of its own. */
async function connected() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const tenantId = organisation();
  const admin = teams.member({ tenantId });
  // Sent from an account Microsoft does not name, so the Owner starts unlinked (linking on connect: teams-connection).
  await send(admin, { from: { id: "29:unnamed" }, text: `connect ${(await startTeamsConnect(w.actor(owner))).code}` });
  /** A member who proved an address by signing in. */
  const signedIn = async (email: string) => {
    const person = await w.person("member");
    const { data, error } = await db().auth.admin.createUser({ email, email_confirm: true });
    if (error) throw error;
    cleanups.push(async () => { await db().auth.admin.deleteUser(data.user.id); });
    await db().from("profiles").update({ auth_user_id: data.user.id }).eq("id", person);
    return person;
  };
  return { w, owner, tenantId, signedIn };
}

const linksOf = async (workspaceId: string) => rowsOf("teams_links", { workspace_id: workspaceId });
/** The emails telling a person that this account is not theirs any more. */
const lostNotices = async (workspaceId: string, personId: string, tenantId: string, userId: string) =>
  rowsOf("deliveries", { workspace_id: workspaceId, recipient_id: personId, external_ref: noticeRef("lost", "teams", `${tenantId}:${userId}`) });

describe("matching by address", () => {
  it("finds a member by their proven address, and only in the connected organisation", async () => {
    const { w, tenantId, signedIn } = await connected();
    const email = address("ann");
    const ann = await signedIn(email);
    // The same address in another organisation, which another Workspace is connected to, is nobody here.
    const other = await connected();
    await installed(other.tenantId, email);
    expect(await teamsAccountFor(w.id, ann)).toEqual({ userId: null, why: TEAMS_NOT_FOUND });
    forgetTeamsPeople();
    const chat = await installed(tenantId, email.toUpperCase());
    expect(await teamsAccountFor(w.id, ann)).toMatchObject({ userId: chat.userId, conversationId: chat.conversationId, tenantId, by: "email" });
    // Nobody outside the Workspace is looked up in it.
    expect((await teamsAccountFor(other.w.id, ann)).userId).toBeNull();
    expect(await linksOf(other.w.id)).toEqual([]);
  });

  it("takes no install's word for who a person is: Microsoft must name that account and organisation", async () => {
    const { w, tenantId } = await connected();
    const email = address("cleo");
    const cleo = await w.contact({ email });
    // An account of another organisation, kept under the connected one by a forged body.
    const stranger = teams.member({ tenantId: organisation(), userPrincipalName: email });
    await send({ ...stranger, tenantId }, { type: "installationUpdate", action: "add" });
    expect((await teamsAccountFor(w.id, cleo)).userId).toBeNull();
    forgetTeamsPeople();
    const chat = await installed(tenantId, email);
    expect(await teamsAccountFor(w.id, cleo)).toMatchObject({ userId: chat.userId, by: "email" });
  });

  it("matches a member only by a proven address, and gives a member's the account a Contact was matched to", async () => {
    const { w, tenantId, signedIn } = await connected();
    const email = address("bo");
    const unproven = await w.person("member", { email });
    const contact = await w.contact({ email });
    const chat = await installed(tenantId, email);
    expect((await teamsAccountFor(w.id, unproven)).userId).toBeNull();
    expect(await teamsAccountFor(w.id, contact)).toMatchObject({ userId: chat.userId });
    const member = await signedIn(email);
    expect(await teamsAccountFor(w.id, member)).toMatchObject({ userId: chat.userId });
    expect(await linksOf(w.id)).toEqual([expect.objectContaining({ person_id: member })]);
    expect((await teamsAccountFor(w.id, contact)).userId).toBeNull();
  });

  it("forgets a link when the app is removed, and every link when the organisation is disconnected", async () => {
    const { w, owner, tenantId } = await connected();
    const email = address("dee");
    const dee = await w.contact({ email });
    const chat = await installed(tenantId, email);
    await teamsAccountFor(w.id, dee);
    teams.remove(chat);
    await send(chat, { type: "installationUpdate", action: "remove" });
    expect(await linksOf(w.id)).toEqual([]);
    expect(await rowsOf("teams_installs", { tenant_id: tenantId, conversation_id: chat.conversationId })).toEqual([]);
    forgetTeamsPeople();
    await installed(tenantId, email);
    await teamsAccountFor(w.id, dee);
    await disconnectTeams(w.actor(owner));
    expect(await linksOf(w.id)).toEqual([]);
    expect((await teamsAccountFor(w.id, dee)).userId).toBeNull();
  });

  it("counts Teams' email address only on the sign-in name's domain, for a member and a Contact", async () => {
    const { w, tenantId, signedIn } = await connected();
    const memberEmail = address("mia");
    const contactEmail = address("cal");
    const member = await signedIn(memberEmail);
    const contact = await w.contact({ email: contactEmail });
    // An administrator writes other people's addresses onto accounts of their own domain.
    for (const email of [memberEmail, contactEmail]) {
      await send(teams.member({ tenantId, email, userPrincipalName: `${randomUUID()}@elsewhere.test` }), { type: "installationUpdate", action: "add" });
      // Without a sign-in name nothing says the address is the organisation's.
      await send(teams.member({ tenantId, email }), { type: "installationUpdate", action: "add" });
    }
    expect((await teamsAccountFor(w.id, member)).userId).toBeNull();
    expect((await teamsAccountFor(w.id, contact)).userId).toBeNull();
    expect(await linksOf(w.id)).toEqual([]);
    forgetTeamsPeople();
    const chat = teams.member({ tenantId, email: contactEmail.toUpperCase(), userPrincipalName: `${randomUUID()}@Example.Test` });
    await send(chat, { type: "installationUpdate", action: "add" });
    expect(await teamsAccountFor(w.id, contact)).toMatchObject({ userId: chat.userId, by: "email" });
  });

  it("tells a Contact whose match a member takes", async () => {
    const { w, tenantId, signedIn } = await connected();
    const email = address("bea");
    const contact = await w.contact({ email });
    const chat = await installed(tenantId, email);
    await teamsAccountFor(w.id, contact);
    expect(await lostNotices(w.id, contact, tenantId, chat.userId)).toHaveLength(0);
    const member = await signedIn(email);
    expect(await teamsAccountFor(w.id, member)).toMatchObject({ userId: chat.userId });
    expect(await lostNotices(w.id, contact, tenantId, chat.userId)).toHaveLength(1);
  });
});

describe("removing the app", () => {
  /** A Contact matched to a chat, and a way to send that chat's removal event. */
  async function matched() {
    const c = await connected();
    const email = address("eve");
    const contact = await c.w.contact({ email });
    const chat = await installed(c.tenantId, email);
    await teamsAccountFor(c.w.id, contact);
    const installs = () => rowsOf("teams_installs", { tenant_id: c.tenantId, conversation_id: chat.conversationId });
    const removal = () => teams.activity({
      conversation: { id: chat.conversationId, tenantId: c.tenantId, conversationType: "personal" }, from: { id: chat.userId },
      type: "installationUpdate", action: "remove",
    });
    return { ...c, contact, chat, installs, removal };
  }

  it("deletes nothing while Microsoft still names the person", async () => {
    const { w, contact, installs, removal } = await matched();
    expect(await receiveTeamsActivity(REQUEST, removal())).toEqual({ outcome: "handled" });
    expect(await linksOf(w.id)).toEqual([expect.objectContaining({ person_id: contact })]);
    expect(await installs()).toHaveLength(1);
  });

  it("is not led astray by a forged install before a forged removal", async () => {
    const { w, contact, chat, installs, removal } = await matched();
    // Writes an account nobody has into the install of the Contact's conversation.
    await send({ ...chat, userId: "29:nobody" }, { type: "installationUpdate", action: "add" });
    expect(await installs()).toEqual([expect.objectContaining({ teams_user_id: "29:nobody" })]);
    await receiveTeamsActivity(REQUEST, removal());
    expect(await linksOf(w.id)).toEqual([expect.objectContaining({ person_id: contact, teams_user_id: chat.userId })]);
    expect(await installs()).toHaveLength(1);
  });

  it("deletes when Microsoft says the bot is not in the conversation", async () => {
    const { w, installs, removal } = await matched();
    teams.state.membersStatus = 403;
    await receiveTeamsActivity(REQUEST, removal());
    expect(await linksOf(w.id)).toEqual([]);
    expect(await installs()).toEqual([]);
  });

  it("deletes nothing on an answer that does not say the account is gone", async () => {
    const { w, installs, removal } = await matched();
    teams.state.membersStatus = 400;
    expect(await receiveTeamsActivity(REQUEST, removal())).toEqual({ outcome: "handled" });
    expect(await linksOf(w.id)).toHaveLength(1);
    expect(await installs()).toHaveLength(1);
  });

  it("asks at the service address kept with the link, not the one the removal names", async () => {
    const { removal } = await matched();
    const serviceUrl = REQUEST.serviceUrl.replace("/emea/", "/amer/");
    await receiveTeamsActivity({ serviceUrl }, { ...removal(), serviceUrl });
    const asks = teams.calls.filter((call) => call.path.includes("/members/"));
    expect(asks.at(-1)!.path.startsWith("/emea/")).toBe(true);
  });

  it("takes the event again when Microsoft could not be asked", async () => {
    const { w, chat, installs, removal } = await matched();
    const event = removal();
    teams.remove(chat);
    for (const status of [429, 503]) {
      teams.state.membersStatus = status;
      await expect(receiveTeamsActivity(REQUEST, event)).rejects.toThrow("Teams:");
      expect(await linksOf(w.id)).toHaveLength(1);
      expect(await installs()).toHaveLength(1);
    }
    teams.state.membersStatus = null;
    expect(await receiveTeamsActivity(REQUEST, event)).toEqual({ outcome: "handled" });
    expect(await linksOf(w.id)).toEqual([]);
    expect(await installs()).toEqual([]);
  });

  it("keeps a waiting confirmation until Microsoft no longer names its account", async () => {
    const { w, chat, token } = await asked();
    await send(chat, { type: "installationUpdate", action: "remove" });
    expect(await teamsConfirmView(token)).not.toBeNull();
    teams.remove(chat);
    await send(chat, { type: "installationUpdate", action: "remove" });
    expect(await teamsConfirmView(token)).toBeNull();
    expect(await rowsOf("teams_link_codes", { workspace_id: w.id })).toEqual([]);
  });
});

describe("a member's own code", () => {
  it("links the member who made it, once, and no one else", async () => {
    const { w, owner, tenantId, signedIn } = await connected();
    const ann = await signedIn(address("ann"));
    const { code, minutes } = await startTeamsLink(w.actor(ann));
    expect(minutes).toBe(TEAMS_LINK_MINUTES);
    expect(JSON.stringify(await rowsOf("teams_link_codes", { workspace_id: w.id }))).not.toContain(code);
    const mine = teams.member({ tenantId, email: address("other") });
    await send(mine, { text: `link ${code.toLowerCase()}` });
    expect(said(mine)).toEqual([expect.stringContaining("You’re set")]);
    expect(await linksOf(w.id)).toEqual([expect.objectContaining({ person_id: ann, teams_user_id: mine.userId, matched_by: "code" })]);
    expect(await myTeamsLink(w.actor(ann))).toMatchObject({ linked: "code", linkedAt: expect.any(String), account: { name: expect.any(String) } });
    // The code overrides the address match.
    expect(await teamsAccountFor(w.id, ann)).toMatchObject({ userId: mine.userId, by: "code" });
    // The Owner's page and actions reach only the Owner's own link.
    expect(await myTeamsLink(w.actor(owner))).toEqual({ linked: null, linkedAt: null, account: null });
    await unlinkTeams(w.actor(owner));
    expect(await linksOf(w.id)).toHaveLength(1);
    const second = teams.member({ tenantId });
    await send(second, { text: `link ${code}` });
    expect(said(second)).toEqual([TEAMS_LINK_REFUSED]);
    await unlinkTeams(w.actor(ann));
    expect(await linksOf(w.id)).toEqual([]);
  });

  it("is refused when expired, from another organisation, or from an account Microsoft does not confirm", async () => {
    const { w, owner, tenantId } = await connected();
    const other = await connected();
    const refused = async (chat: Chat, change: () => Promise<unknown> = async () => {}) => {
      const { code } = await startTeamsLink(w.actor(owner));
      await change();
      await send(chat, { text: `link ${code}` });
      expect(said(chat)).toEqual([TEAMS_LINK_REFUSED]);
    };
    await refused(teams.member({ tenantId }), () => Promise.resolve(db().from("teams_link_codes").update({ created_at: new Date(Date.now() - (TEAMS_LINK_MINUTES + 1) * 60_000).toISOString() }).eq("workspace_id", w.id)));
    await refused(teams.member({ tenantId: other.tenantId }));
    // The body names the connected organisation; Microsoft names another.
    await refused({ ...teams.member({ tenantId: other.tenantId }), tenantId });
    expect(await linksOf(w.id)).toEqual([]);
    expect(await linksOf(other.w.id)).toEqual([]);
  });

  it("takes an account matched by address, and tells whoever lost it", async () => {
    const { w, owner, tenantId } = await connected();
    const email = address("gil");
    const contact = await w.contact({ email });
    const chat = await installed(tenantId, email);
    await teamsAccountFor(w.id, contact);
    await send(chat, { text: `link ${(await startTeamsLink(w.actor(owner))).code}` });
    expect(await linksOf(w.id)).toEqual([expect.objectContaining({ person_id: owner, matched_by: "code" })]);
    expect(await lostNotices(w.id, contact, tenantId, chat.userId)).toHaveLength(1);
  });

  it("never takes an account another member linked with a code, and is used up", async () => {
    const { w, owner, tenantId, signedIn } = await connected();
    const other = await signedIn(address("hal"));
    const chat = teams.member({ tenantId });
    await send(chat, { text: `link ${(await startTeamsLink(w.actor(owner))).code}` });
    const own = teams.member({ tenantId });
    await send(own, { text: `link ${(await startTeamsLink(w.actor(other))).code}` });
    const { code } = await startTeamsLink(w.actor(other));
    await send(chat, { text: `link ${code}` });
    expect(said(chat).at(-1)).toBe(TEAMS_LINK_REFUSED);
    // Both links stand as they were, and nothing waits any more.
    const links = await linksOf(w.id);
    expect(links).toHaveLength(2);
    expect(links).toEqual(expect.arrayContaining([
      expect.objectContaining({ person_id: owner, teams_user_id: chat.userId }),
      expect.objectContaining({ person_id: other, teams_user_id: own.userId }),
    ]));
    expect(await rowsOf("teams_link_codes", { workspace_id: w.id })).toEqual([]);
    expect(await lostNotices(w.id, owner, tenantId, chat.userId)).toHaveLength(0);
  });

  it("never takes an account a Contact confirmed", async () => {
    const { w, owner, cleo, chat, token, number } = await asked();
    await confirmTeams(token, number);
    await send(chat, { text: `link ${(await startTeamsLink(w.actor(owner))).code}` });
    expect(said(chat).at(-1)).toBe(TEAMS_LINK_REFUSED);
    expect(await linksOf(w.id)).toEqual([expect.objectContaining({ person_id: cleo })]);
  });

  it("is made for members only", async () => {
    const { w } = await connected();
    const contact = await w.contact({ email: address("c") });
    await expect(startTeamsLink({ ...w.actor(contact), role: "member" })).rejects.toThrow("Only members");
  });
});

/** The texts of the mail to an address with a subject, oldest first. */
async function mails(to: string, subject: string): Promise<string[]> {
  const { messages } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}" subject:"${subject}"`)}`)).json() as { messages: { ID: string }[] };
  const texts = await Promise.all(messages.map(async (m) => ((await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json()) as { Text: string }).Text));
  return texts.reverse();
}

/** A Contact whose form's code has reached the bot from an account: the email's token and the chat's number. */
async function asked() {
  const c = await connected();
  const email = address("cleo");
  const cleo = await c.w.contact({ email });
  const metric = await c.w.metric(c.owner);
  const form = await c.w.token(metric.id, cleo);
  const chat = teams.member({ tenantId: c.tenantId, name: "Cleo" });
  await send(chat, { text: `link ${(await startTeamsLinkByForm(form)).code}` });
  const [mail] = await mails(email, "Confirm Teams for Ziffr");
  const token = /\/api\/confirm-teams\/([A-Za-z0-9_.-]+)/.exec(mail)![1];
  const number = /type (\d{4}) there/.exec(said(chat).at(-1)!)![1];
  return { ...c, cleo, email, form, chat, token, number, mail };
}
const wrong = (digits: string) => String((Number(digits) + 1) % 10_000).padStart(4, "0");

describe("a Contact's code", () => {
  it("connects nothing before the email confirmation, which works once with the chat's number", async () => {
    const { w, cleo, form, chat, token, number, mail } = await asked();
    expect(await linksOf(w.id)).toEqual([]);
    expect(mail).not.toContain(number);
    expect(await teamsConfirmView(token)).toMatchObject({ triesLeft: TEAMS_CONFIRM_TRIES });
    expect(await linksOf(w.id)).toEqual([]);
    expect(await confirmTeams(token, "")).toEqual({ connected: false, triesLeft: TEAMS_CONFIRM_TRIES });
    expect(await confirmTeams(token, number)).toMatchObject({ connected: true });
    expect(await linksOf(w.id)).toEqual([expect.objectContaining({ person_id: cleo, teams_user_id: chat.userId, matched_by: "code" })]);
    expect(await formTeamsLink(form)).toMatchObject({ linked: true });
    expect(await confirmTeams(token, number)).toBeNull();
    await expect(startTeamsLinkByForm(form)).rejects.toThrow("connected to you already");
  });

  it("ends after too many wrong numbers, and when the address on file changes", async () => {
    const first = await asked();
    for (let i = 1; i <= TEAMS_CONFIRM_TRIES; i++) expect(await confirmTeams(first.token, wrong(first.number))).toEqual({ connected: false, triesLeft: TEAMS_CONFIRM_TRIES - i });
    expect(await confirmTeams(first.token, first.number)).toBeNull();
    const second = await asked();
    await db().from("contacts").update({ email: address("new") }).eq("workspace_id", second.w.id).eq("person_id", second.cleo);
    expect(await teamsConfirmView(second.token)).toBeNull();
    expect(await confirmTeams(second.token, second.number)).toBeNull();
    expect([...(await linksOf(first.w.id)), ...(await linksOf(second.w.id))]).toEqual([]);
  });

  it("never takes an account from a member", async () => {
    const { w, owner, chat, token, number } = await asked();
    await send(chat, { text: `link ${(await startTeamsLink(w.actor(owner))).code}` });
    expect(await confirmTeams(token, number)).toBeNull();
    expect(await linksOf(w.id)).toEqual([expect.objectContaining({ person_id: owner })]);
  });
});
