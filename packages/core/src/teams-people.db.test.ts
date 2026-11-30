// Matching and linking people in Microsoft Teams (spec 0076, ticket #1509), against the database, a fake Microsoft
// and Mailpit: matching never crosses organisations or Workspaces; a member's code works once and only for them; a
// Contact's code connects nothing before the email confirmation; and nobody can map another person.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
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
/** A person of an organisation who has the app. */
async function installed(tenantId: string, email?: string) {
  const c = teams.member({ tenantId, email });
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
  await send(admin, { text: `connect ${(await startTeamsConnect(w.actor(owner))).code}` });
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
    const stranger = teams.member({ tenantId: organisation(), email });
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
    await send(chat, { type: "installationUpdate", action: "remove" });
    expect(await linksOf(w.id)).toEqual([]);
    forgetTeamsPeople();
    await installed(tenantId, email);
    await teamsAccountFor(w.id, dee);
    await disconnectTeams(w.actor(owner));
    expect(await linksOf(w.id)).toEqual([]);
    expect((await teamsAccountFor(w.id, dee)).userId).toBeNull();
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
    expect(said(mine)).toEqual([expect.stringContaining("Linked: you are")]);
    expect(await linksOf(w.id)).toEqual([expect.objectContaining({ person_id: ann, teams_user_id: mine.userId, matched_by: "code" })]);
    expect(await myTeamsLink(w.actor(ann))).toEqual({ linked: "code" });
    // The code overrides the address match.
    expect(await teamsAccountFor(w.id, ann)).toMatchObject({ userId: mine.userId, by: "code" });
    // The Owner's page and actions reach only the Owner's own link.
    expect(await myTeamsLink(w.actor(owner))).toEqual({ linked: null });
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
