// The account a sign-in has only just made (ticket #2938; GLOSSARY: Deleted person), against the real database: only a
// new and empty one may be deleted, everything that ties something to it keeps it, and the database asks again itself.
import { createHash, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it } from "vitest";
import { Refused } from "./actor";
import { db } from "./db";
import { erasePerson } from "./erase-person";
import { mailboxKey } from "./mail";
import { isNewAccount, removeNewAccount } from "./new-account";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }

/** Signs in with a password on a client of its own and answers the `session_id` claim, as the web app reads it. */
async function session(email: string, password: string): Promise<string> {
  const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return JSON.parse(Buffer.from(data.session.access_token.split(".")[1], "base64url").toString()).session_id as string;
}

/** A person as their first sign-in leaves them: an account, a linked profile and the session. */
async function justSignedIn(tag = "") {
  const email = `new-${randomUUID().slice(0, 8)}${tag}@example.test`, password = randomUUID(), personId = `t-${randomUUID()}`;
  const { data, error } = await db().auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  await db().from("profiles").insert({ id: personId, name: "Bea", role: "", color: "#000", email, auth_user_id: data.user.id }).throwOnError();
  cleanups.push(async () => { await db().from("profiles").delete().eq("id", personId); await db().auth.admin.deleteUser(data.user.id); });
  return { personId, email, password, user: data.user.id, session: await session(email, password) };
}

const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const soon = () => new Date(Date.now() + 3600_000).toISOString();

const there = async (personId: string) => Boolean((await db().from("profiles").select("id").eq("id", personId).is("erased_at", null).maybeSingle()).data);

/** Neither offered nor done: the core says no, and so does the erasing transaction when asked directly. */
async function keeps(p: Awaited<ReturnType<typeof justSignedIn>>, sessionId = p.session) {
  expect(await isNewAccount(p, sessionId)).toBe(false);
  await expect(removeNewAccount(p, sessionId)).rejects.toBeInstanceOf(Refused);
  await expect(erasePerson(p, { onlyNewIn: sessionId })).rejects.toBeInstanceOf(Refused);
  expect(await there(p.personId)).toBe(true);
  expect((await db().auth.admin.getUserById(p.user)).data.user).not.toBeNull();
}

describe("a new and empty account", () => {
  it("is deleted with its sign-in, and the welcome mail Ziffr noted does not keep it", async () => {
    const p = await justSignedIn();
    await db().from("welcome_mails").insert({ person_id: p.personId }).throwOnError();
    expect(await isNewAccount(p, p.session)).toBe(true);
    await removeNewAccount(p, p.session);
    expect((await db().from("profiles").select("id").eq("id", p.personId).maybeSingle()).data).toBeNull();
    expect((await db().auth.admin.getUserById(p.user)).data.user).toBeNull();
  });

  it("is only what this sign-in made: never with a second sign-in, another's session or none", async () => {
    const p = await justSignedIn(), other = await justSignedIn();
    expect(await isNewAccount(p, null)).toBe(false);
    expect(await isNewAccount(p, "not-a-session")).toBe(false);
    await keeps(p, other.session);
    await keeps(p, randomUUID());
    await keeps(p, await session(p.email, p.password));
  });

  it("is not empty with a membership", async () => {
    const w = await ws(); const p = await justSignedIn();
    await db().from("memberships").insert({ workspace_id: w.id, user_id: p.personId, role: "guest" }).throwOnError();
    await keeps(p);
  });

  it("is not empty with an Organisation role", async () => {
    const w = await ws(); const p = await justSignedIn();
    const { data } = await db().from("workspaces").select("organisation_id").eq("id", w.id).single().throwOnError();
    await db().from("organisation_admins").insert({ organisation_id: data!.organisation_id, person_id: p.personId }).throwOnError();
    await keeps(p);
  });

  it("is not empty with a key, a choice or a role on the Installation", async () => {
    const w = await ws(); const keyed = await justSignedIn(), chose = await justSignedIn(), admin = await justSignedIn();
    await db().from("access_keys").insert({ workspace_id: w.id, created_by: keyed.personId, name: "k", kind: "program", secret_hash: randomUUID(), prefix: "zk_test", scopes: ["read"], expires_on: "2099-01-01" }).throwOnError();
    await keeps(keyed);
    await db().from("tip_choices").insert({ person_id: chose.personId, wants: false, chosen_where: "settings" }).throwOnError();
    await keeps(chose);
    await db().from("installation_admins").insert({ person_id: admin.personId }).throwOnError();
    cleanups.push(async () => { await db().from("installation_admins").delete().eq("person_id", admin.personId); });
    await keeps(admin);
  });

  it("is not empty while an Invitation waits for its address, or when its address had a trial", async () => {
    const w = await ws(); const owner = await w.person("owner");
    const invited = await justSignedIn(), tried = await justSignedIn();
    await db().from("invitations").insert({ workspace_id: w.id, email: invited.email, role: "member", created_by: owner, token_hash: randomUUID(), expires_at: soon() }).throwOnError();
    await keeps(invited);
    const hash = sha(mailboxKey(tried.email));
    await db().from("trial_spent").insert({ address_hash: hash, trial: randomUUID(), kind: "invitation", spent_at: new Date().toISOString() }).throwOnError();
    cleanups.push(async () => { await db().from("trial_spent").delete().eq("address_hash", hash); });
    await keeps(tried);
  });

  it("is not empty while somebody else may mail a deck to its address", async () => {
    const w = await ws(); const owner = await w.person("owner"); const mailed = await justSignedIn();
    await db().from("deck_mail_approvals").insert({ workspace_id: w.id, person_id: owner, address: mailed.email, address_key: mailboxKey(mailed.email) }).throwOnError();
    await keeps(mailed);
  });

  it("is not empty while an Organisation Request names its address", async () => {
    const w = await ws(); const owner = await w.person("owner"); const asked = await justSignedIn();
    const { data } = await db().from("workspaces").select("organisation_id").eq("id", w.id).single().throwOnError();
    await db().from("organisation_requests").insert({ organisation_id: data!.organisation_id, kind: "add", role: "member", requested_by: owner, emails: [asked.email], address_count: 1 }).throwOnError();
    await keeps(asked);
  });

  it("is not empty when an Invitation to its mailbox is long over, or its mailbox said no to Invitations", async () => {
    const w = await ws(); const owner = await w.person("owner");
    const old = await justSignedIn("+ziffr"), stopped = await justSignedIn("+ziffr");
    await db().from("invitations").insert({ workspace_id: w.id, email: old.email.replace("+ziffr", ""), address_key: mailboxKey(old.email), role: "member", created_by: owner, token_hash: randomUUID(), revoked_at: soon(), expires_at: soon() }).throwOnError();
    await keeps(old);
    await db().from("invitation_stops").insert({ address_key: mailboxKey(stopped.email) }).throwOnError();
    cleanups.push(async () => { await db().from("invitation_stops").delete().eq("address_key", mailboxKey(stopped.email)); });
    await keeps(stopped);
  });

  it("is not empty as a Release List's Recipient, found by its mailbox as erasing finds it", async () => {
    const w = await ws(); const owner = await w.person("owner"); const listed = await justSignedIn("+ziffr");
    const { data: list } = await db().from("release_lists").insert({ workspace_id: w.id, owner_id: owner, name: "sealed" }).select("id").single().throwOnError();
    await db().from("release_list_recipients").insert({ workspace_id: w.id, list_id: list!.id, email: "sealed", address_hash: sha(mailboxKey(listed.email)), exact_hash: sha(listed.email), status: "pending" }).throwOnError();
    await keeps(listed);
  });

  it("is not empty while a Held Reply or a Practice Workspace's own way names its address", async () => {
    const w = await ws(); const owner = await w.person("owner"); const held = await justSignedIn("+ziffr");
    const { data: capture } = await db().from("capture_addresses").insert({ workspace_id: w.id, person_id: owner, secret_hash: sha(randomUUID()) }).select("id").single().throwOnError();
    await db().from("held_replies").insert({ workspace_id: w.id, capture_address_id: capture!.id, token_hash: sha(randomUUID()), address_hash: sha(held.email), kind: "capture", sealed_text: "x", expires_at: soon() }).throwOnError();
    await keeps(held);

    const practice = await workspace("Practice", { practice: true }); cleanups.push(practice.cleanup);
    const way = await justSignedIn("+ziffr");
    await db().from("practice_ways").insert({ workspace_id: practice.id, way: "email", destination: way.email, address_key: mailboxKey(way.email) }).throwOnError();
    await keeps(way);
  });

  it("leaves another Workspace's intake sender as it is", async () => {
    const w = await ws(); const p = await justSignedIn();
    const { data: row } = await db().from("intake_log").insert({ workspace_id: w.id, source: "email", sender: "as it was", raw: "1", outcome: "rejected", detail: "d" }).select("id").single().throwOnError();
    const { data } = await db().rpc("erase_new_account", { p_person: p.personId, p_session: p.session, p_address: p.email, p_mailbox: mailboxKey(p.email), p_sign_in_key: null, p_server_admins: [], p_found: { intake: [{ id: row!.id, sender: "changed" }] } }).throwOnError();
    expect(data).toMatchObject({ outcome: "ok" });
    expect((await db().from("intake_log").select("sender").eq("id", row!.id).single()).data).toEqual({ sender: "as it was" });
  });
});
