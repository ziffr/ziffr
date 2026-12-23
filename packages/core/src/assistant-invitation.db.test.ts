// Invite by spoken yes against the database (spec 0134, sections 4, 8 and 9, ticket #3601; GLOSSARY: Assistant Proposal): what may be
// proposed, the five minutes of hold, stop and undo, "This was not me", the day's limit and the list of one's own invitations.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./after-a-yes-switch", () => ({ AFTER_A_YES_OFFERED: true }));
const mails = vi.hoisted(() => ({ sent: [] as { to: string; text: string }[], broken: false }));
vi.mock("./mail", async (original) => ({
  ...(await original<typeof import("./mail")>()),
  mailOn: async () => { if (mails.broken) throw new Error("no mail"); return true; },
  sendMail: vi.fn(async (m: { to: string; text?: string }) => { mails.sent.push({ to: m.to, text: String(m.text ?? "") }); }),
}));

import type { Actor, KeyActor, Scope } from "./actor";
import { actorOfKey, createAccessKey, KEY_ROW } from "./access-keys";
import { releaseHeldProposals, assistantActions, thisWasNotMe, undoConfirmed, undoAssistantAction } from "./assistant-held";
import { ASSISTANT_PROPOSAL_HANDLERS } from "./assistant-handlers";
import { assistantInvitations, invitationHandler, proposeInvitation } from "./assistant-invitation";
import { confirmAssistantProposal } from "./assistant-proposals";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  mails.sent.length = 0;
  mails.broken = false;
  for (const c of cleanups.splice(0).reverse()) await c();
});

async function setup(scopes: Scope[] = ["metrics:read", "people:invite", "shares:confirm"]) {
  const w = await workspace("Invite by yes"); cleanups.push(w.cleanup);
  await db().from("workspaces").update({ assistants_act_after_yes: true }).eq("id", w.id);
  const me = await w.person("owner");
  await db().from("profiles").update({ email: `owner-${me}@example.test` }).eq("id", me);
  const keyFor = async (): Promise<KeyActor> => {
    // As signing an assistant in does: only an assistant's key may hold a permission for acting after a yes.
    const { id } = await createAccessKey(w.actor(me, "owner"), { name: "Assistant", scopes: ["metrics:read"], expiresOn: new Date(Date.now() + 86_400_000 * 30).toISOString().slice(0, 10) });
    const client = `zc_${Math.random().toString(36).slice(2).padEnd(22, "A").slice(0, 22)}`;
    await db().from("oauth_clients").insert({ id: client, name: "Assistant", redirect_uris: ["https://assistant.example.test/cb"] });
    cleanups.push(async () => { await db().from("access_keys").delete().eq("id", id); await db().from("oauth_clients").delete().eq("id", client); });
    const { error } = await db().from("access_keys").update({ kind: "assistant", oauth_client_id: client, scopes }).eq("id", id);
    if (error) throw new Error(error.message);
    // An assistant's key works only through its sign-in tokens; this is the step behind them.
    const { data: row } = await db().from("access_keys").select(KEY_ROW).eq("id", id).single();
    return (await actorOfKey(row!)) as KeyActor;
  };
  return { w, me, keyFor, key: await keyFor() };
}

/** As if the person had had time to hear it. */
const age = async (person: string) => {
  const { data } = await db().from("assistant_proposals").select("id, created_at, expires_at").eq("person_id", person).eq("state", "open");
  for (const r of data ?? []) {
    const back = (t: string) => new Date(Date.parse(t) - 6000).toISOString();
    await db().from("assistant_proposals").update({ created_at: back(r.created_at), expires_at: back(r.expires_at) }).eq("id", r.id);
  }
};
const due = async (person: string) => { await db().from("assistant_proposals").update({ hold_until: new Date(Date.now() - 1000).toISOString() }).eq("person_id", person).eq("state", "held"); };
const invitations = async (w: string) => (await db().from("invitations").select("id, email, revoked_at").eq("workspace_id", w)).data!;
const address = (n = 0) => `invitee-${Date.now()}-${n}-${Math.random().toString(36).slice(2, 8)}@example.test`;

async function confirmed(key: KeyActor, me: string, email: string) {
  const p = await proposeInvitation(key, { email });
  await age(me);
  return { p, done: await confirmAssistantProposal(key, p.id) };
}

describe("an invitation by spoken yes", () => {
  it("reads back, waits five minutes, then invites, and says it by email at once", async () => {
    const { w, me, key } = await setup();
    const email = address();
    const p = await proposeInvitation(key, { email });
    expect(p.readBack).toContain(`Invite ${email} as a Guest.`);
    await age(me);
    const done = await confirmAssistantProposal(key, p.id);
    expect(done.state).toBe("held");
    expect(await invitations(w.id)).toHaveLength(0);
    expect(mails.sent.some((m) => m.text.includes(email))).toBe(true);
    await releaseHeldProposals(ASSISTANT_PROPOSAL_HANDLERS);
    expect(await invitations(w.id)).toHaveLength(0);
    await due(me);
    await releaseHeldProposals(ASSISTANT_PROPOSAL_HANDLERS);
    expect((await invitations(w.id)).map((i) => i.email)).toEqual([email]);
    expect((await assistantInvitations(key)).map((i) => [i.email, i.state])).toEqual([[email, "waiting"]]);
    expect((await undoConfirmed(key, p.id)).outcome).toBe("undone");
    expect((await invitations(w.id))[0].revoked_at).not.toBeNull();
  });

  it("can be stopped while held, only by the connection that made it or by the person", async () => {
    const { w, me, key, keyFor } = await setup();
    const { p } = await confirmed(key, me, address(1));
    await expect(undoConfirmed(await keyFor(), p.id)).rejects.toThrow();
    expect((await undoConfirmed(key, p.id)).outcome).toBe("stopped");
    await due(me);
    await releaseHeldProposals(ASSISTANT_PROPOSAL_HANDLERS);
    expect(await invitations(w.id)).toHaveLength(0);

    const second = await confirmed(key, me, address(2));
    await expect(assistantActions(key as unknown as Actor)).rejects.toThrow();
    const [first] = await assistantActions(w.actor(me, "owner"));
    expect(first).toMatchObject({ state: "held", canUndo: true });
    expect((await undoAssistantAction(w.actor(me, "owner"), first.id)).outcome).toBe("stopped");
    expect(second.done.state).toBe("held");
  });

  it("'This was not me' stops what is held and takes the permission away", async () => {
    const { w, me, key } = await setup();
    await confirmed(key, me, address(3));
    const [row] = await assistantActions(w.actor(me, "owner"));
    expect(await thisWasNotMe(w.actor(me, "owner"), row.id)).toMatchObject({ stopped: 1 });
    const { data } = await db().from("access_keys").select("scopes").eq("workspace_id", w.id);
    expect(data?.flatMap((k) => k.scopes)).not.toContain("people:invite");
  });

  it("is not sent when the permission or the setting is gone before it leaves", async () => {
    const { w, me, key } = await setup();
    await confirmed(key, me, address(4));
    await db().from("workspaces").update({ assistants_act_after_yes: false }).eq("id", w.id);
    await due(me);
    await releaseHeldProposals(ASSISTANT_PROPOSAL_HANDLERS);
    expect(await invitations(w.id)).toHaveLength(0);
  });

  it("refuses bad input, a member's address and a sixth invitation in a day", async () => {
    const { w, me, key } = await setup();
    await expect(proposeInvitation(key, { email: "no" })).rejects.toThrow();
    await expect(proposeInvitation(key, { email: address(), role: "admin" })).rejects.toThrow();
    await expect(proposeInvitation(key, { email: "аda@example.test" })).rejects.toThrow("checked by ear");
    const known = await w.person("member");
    const theirs = address(9);
    await db().from("profiles").update({ email: theirs }).eq("id", known);
    await expect(proposeInvitation(key, { email: theirs })).rejects.toThrow("already");
    for (let n = 0; n < 5; n++) await confirmed(key, me, address(10 + n));
    await expect(confirmed(key, me, address(20))).rejects.toThrow();
  });

  it("needs the permission", async () => {
    const { key } = await setup(["metrics:read"]);
    await expect(proposeInvitation(key, { email: address() })).rejects.toThrow();
  });

  it("refuses to read back a name that cannot be opened", async () => {
    const { w, me, key } = await setup();
    const { id: metric } = await w.metric(me);
    await db().from("metrics").update({ name: "w1.1.AAAAAAAAAAAAAAAA.AAAA.AAAAAAAAAAAAAAAAAAAAAA" }).eq("id", metric);
    await expect(proposeInvitation(key, { email: address(), shares: [{ type: "metric", id: metric }] })).rejects.toThrow("could not be read");
  });

  it("sends nothing whose notice failed or was never written down", async () => {
    const { w, me, key } = await setup();
    const p = await proposeInvitation(key, { email: address(30) });
    await age(me);
    mails.broken = true;
    expect((await confirmAssistantProposal(key, p.id)).state).toBe("stopped");
    mails.broken = false;
    await confirmed(key, me, address(31));
    await db().from("assistant_proposals").update({ notified_at: null }).eq("person_id", me).eq("state", "held");
    await due(me);
    expect(await releaseHeldProposals(ASSISTANT_PROPOSAL_HANDLERS)).toMatchObject({ sent: 0, refused: 1 });
    expect(await invitations(w.id)).toHaveLength(0);
  });

  it("takes back after the run what was stopped while it ran", async () => {
    const { w, me, key } = await setup();
    const { p } = await confirmed(key, me, address(32));
    await due(me);
    let answer = "";
    await releaseHeldProposals({ invitation: { ...invitationHandler, run: async (a, args: never, made) => {
      const result = await invitationHandler.run(a, args, made);
      answer = (await undoConfirmed(key, p.id)).outcome;
      return result;
    } } });
    expect(answer).toBe("pending");
    expect((await invitations(w.id))[0].revoked_at).not.toBeNull();
  });

  it("can undo a run that made the invitation and then failed", async () => {
    const { w, me, key } = await setup();
    const { p } = await confirmed(key, me, address(33));
    await due(me);
    await releaseHeldProposals({ invitation: { ...invitationHandler, run: async (a, args: never, made) => {
      await invitationHandler.run(a, args, made);
      throw new Error("broke afterwards");
    } } });
    expect((await invitations(w.id))[0].revoked_at).toBeNull();
    const [row] = await assistantActions(w.actor(me, "owner"));
    expect(row).toMatchObject({ state: "failed", canUndo: true });
    expect((await undoConfirmed(key, p.id)).outcome).toBe("undone");
    expect((await invitations(w.id))[0].revoked_at).not.toBeNull();
  });
});
