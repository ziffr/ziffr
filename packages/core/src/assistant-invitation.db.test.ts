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

// Passed through; a test makes one call fail.
vi.mock("./questions", async (original) => {
  const m = await original<typeof import("./questions")>();
  return { ...m, assertWithinAskLimits: vi.fn(m.assertWithinAskLimits) };
});
vi.mock("./api-actions", async (original) => {
  const m = await original<typeof import("./api-actions")>();
  return { ...m, askWithKey: vi.fn(m.askWithKey) };
});

import { Refused, type Actor, type KeyActor, type Scope } from "./actor";
import { sendWhatStillWaits } from "./assistant-after-joining";
import { AskedNotTold, askWithKey } from "./api-actions";
import { assertWithinAskLimits } from "./questions";
import { actorOfKey, createAccessKey, KEY_ROW } from "./access-keys";
import { releaseHeldProposals, assistantActions, thisWasNotMe, undoConfirmed, undoAssistantAction } from "./assistant-held";
import { ASSISTANT_PROPOSAL_HANDLERS } from "./assistant-handlers";
import { assistantInvitations, invitationHandler, proposeInvitation } from "./assistant-invitation";
import { confirmAssistantProposal, fingerprintOf } from "./assistant-proposals";
import { db } from "./db";
import { workspace, opened } from "./test/db-fixtures";
import { acceptInvitation } from "./invitations";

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

  it("emails that a held one was not sent, and a notice that fails keeps the next from being handled", async () => {
    const { w, me, key } = await setup();
    await confirmed(key, me, address(40));
    await confirmed(key, me, address(41));
    await db().from("workspaces").update({ assistants_act_after_yes: false }).eq("id", w.id);
    const states = async () => (await db().from("assistant_proposals").select("state").eq("person_id", me)).data!.map((r) => r.state);
    await due(me);
    mails.broken = true;
    await releaseHeldProposals(ASSISTANT_PROPOSAL_HANDLERS);
    expect(await states()).toEqual(["failed", "failed"]);
    mails.broken = false;
    await db().from("workspaces").update({ assistants_act_after_yes: true }).eq("id", w.id);
    await confirmed(key, me, address(42));
    await db().from("workspaces").update({ assistants_act_after_yes: false }).eq("id", w.id);
    mails.sent.length = 0;
    await due(me);
    await releaseHeldProposals(ASSISTANT_PROPOSAL_HANDLERS);
    expect(mails.sent.filter((m) => m.to === `owner-${me}@example.test` && m.text.includes("This was not done"))).toHaveLength(1);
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

  it("says who is still in when they joined before it was taken back", async () => {
    const { w, me, key } = await setup();
    const email = address(40);
    const { p } = await confirmed(key, me, email);
    await due(me);
    await releaseHeldProposals(ASSISTANT_PROPOSAL_HANDLERS);
    await db().from("invitations").update({ accepted_at: new Date().toISOString() }).eq("workspace_id", w.id);
    expect(await undoConfirmed(key, p.id)).toMatchObject({ outcome: "stays", who: email });
    const [row] = await assistantActions(w.actor(me, "owner"));
    expect(row).toMatchObject({ state: "done", canUndo: true });
    expect(await thisWasNotMe(w.actor(me, "owner"), row.id)).toMatchObject({ undone: 0, stays: 1, stillIn: [email] });
  });

  it("does not go on when a dashboard holds other Metrics than at the yes, and never sends their ids", async () => {
    const { w, me, key } = await setup();
    const [a, b] = [await w.metric(me), await w.metric(me)];
    const { data: d, error } = await db().from("dashboards").insert({ workspace_id: w.id, owner_id: me, name: "Board" }).select("id").single();
    expect(error).toBeNull();
    const { data: widget } = await db().from("widgets").insert({ workspace_id: w.id, owner_id: me, dashboard_id: d!.id, template: "number", metric_ids: [a.id], settings: {}, x: 0, y: 0, w: 4, h: 3 }).select("id").single();
    const p = await proposeInvitation(key, { email: address(41), shares: [{ type: "dashboard", id: d!.id }] });
    expect(JSON.stringify(p)).not.toContain("unsaid");
    await age(me);
    expect((await confirmAssistantProposal(key, p.id)).state).toBe("held");
    await db().from("widgets").update({ metric_ids: [b.id] }).eq("id", widget!.id);
    await due(me);
    expect(await releaseHeldProposals(ASSISTANT_PROPOSAL_HANDLERS)).toMatchObject({ sent: 0, refused: 1 });
    expect(await invitations(w.id)).toHaveLength(0);
  });

  it("fingerprints what is held with a key that is not in the row", async () => {
    const { w, me, key } = await setup();
    await confirmed(key, me, address(42));
    const { data } = await db().from("assistant_proposals").select("id, fingerprint").eq("person_id", me).eq("state", "held").single();
    const { facts, unsaid } = await invitationHandler.check(key, { email: (mails.sent[0].text.match(/invitee-\S+@example\.test/) ?? [""])[0], role: "guest", shares: [] });
    expect(data!.fingerprint).not.toBe(fingerprintOf(data!.id, { facts, unsaid }));
    await due(me);
    expect(await releaseHeldProposals(ASSISTANT_PROPOSAL_HANDLERS)).toMatchObject({ sent: 1, refused: 0 });
    expect(await invitations(w.id)).toHaveLength(1);
  });

  it("goes on with 'This was not me' past one that cannot be taken back", async () => {
    const { w, me, key } = await setup();
    await confirmed(key, me, address(43));
    await confirmed(key, me, address(44));
    await due(me);
    await releaseHeldProposals(ASSISTANT_PROPOSAL_HANDLERS);
    const [row] = await assistantActions(w.actor(me, "owner"));
    let calls = 0;
    const flaky = { invitation: { ...invitationHandler, undo: async (...a: Parameters<NonNullable<typeof invitationHandler.undo>>) => {
      if (!calls++) throw new Error("down");
      return invitationHandler.undo!(...a);
    } } };
    expect(await thisWasNotMe(w.actor(me, "owner"), row.id, flaky)).toMatchObject({ undone: 1, failed: 1 });
  });

  it("reaches what a key did before it was upgraded to a connection", async () => {
    const { w, me, key, keyFor } = await setup();
    await confirmed(key, me, address(45));
    const [row] = await assistantActions(w.actor(me, "owner"));
    const { data: old } = await db().from("assistant_proposals").select("access_key_id").eq("id", row.id).single();
    const { data: had } = await db().from("access_keys").select("oauth_client_id, expires_on").eq("id", old!.access_key_id).single();
    const { data: conn, error } = await db().from("assistant_connections").insert({ person_id: me, oauth_client_id: had!.oauth_client_id, expires_on: had!.expires_on }).select("id").single();
    expect(error).toBeNull();
    cleanups.push(async () => { await db().from("access_keys").delete().eq("connection_id", conn!.id); await db().from("assistant_connections").delete().eq("id", conn!.id); });
    await keyFor();
    const { data: mine } = await db().from("access_keys").select("id").eq("workspace_id", w.id);
    for (const k of mine!) expect((await db().from("access_keys").update({ connection_id: conn!.id }).eq("id", k.id)).error).toBeNull();
    // The press is on the old row, which names no connection.
    expect(await thisWasNotMe(w.actor(me, "owner"), row.id)).toMatchObject({ stopped: 1 });
    const { data: after } = await db().from("access_keys").select("scopes").eq("connection_id", conn!.id);
    expect(after!.flatMap((k) => k.scopes)).not.toContain("people:invite");
  });

  it("stops, or asks the run to take back, in one step", async () => {
    const { me, key } = await setup();
    await confirmed(key, me, address(46));
    const { data } = await db().from("assistant_proposals").select("id").eq("person_id", me).eq("state", "held").single();
    await db().from("assistant_proposals").update({ state: "confirmed" }).eq("id", data!.id);
    expect((await db().rpc("assistant_proposal_stop", { p_id: data!.id })).data).toBe("confirmed");
    const { data: asked } = await db().from("assistant_proposals").select("cancel_requested_at").eq("id", data!.id).single();
    expect(asked!.cancel_requested_at).not.toBeNull();
    await db().from("assistant_proposals").update({ state: "held" }).eq("id", data!.id);
    expect((await db().rpc("assistant_proposal_stop", { p_id: data!.id })).data).toBe("stopped");
  });

  it("is not sent more than an hour past its time, and says so", async () => {
    const { w, me, key } = await setup();
    await confirmed(key, me, address(47));
    await db().from("assistant_proposals").update({ hold_until: new Date(Date.now() - 3_700_000).toISOString() }).eq("person_id", me).eq("state", "held");
    mails.sent.length = 0;
    expect(await releaseHeldProposals(ASSISTANT_PROPOSAL_HANDLERS)).toMatchObject({ sent: 0, refused: 1 });
    expect(await invitations(w.id)).toHaveLength(0);
    expect(mails.sent.some((m) => m.text.includes("more than an hour"))).toBe(true);
  });
});

describe("figures and a Task that wait for the invitation (ticket #3603)", () => {
  const ALL: Scope[] = ["metrics:read", "people:invite", "shares:confirm", "figures:send", "actions:ask"];

  /** An invitation by yes that has left, with the figures and a Task of one Metric waiting. */
  async function waiting(role: "guest" | "member" = "member") {
    const s = await setup(ALL);
    const m = await s.w.metric(s.me);
    await db().from("observations").insert({ workspace_id: s.w.id, metric_id: m.id, period_start: "2026-01-01", value: 4200, submitter_id: s.me, source: "api" });
    const email = address(60);
    const p = await proposeInvitation(s.key, { email, role, shares: [{ type: "metric", id: m.id }], figures: true, task: { metric: m.id, text: "Look at this", period: "2026-01-01" } });
    expect(p.readBack).toContain("Once they have joined, they also get the latest figures of");
    expect(p.readBack).toContain("Look at this");
    await age(s.me);
    await confirmAssistantProposal(s.key, p.id);
    mails.sent.length = 0;
    return { ...s, m, email, p };
  }
  /** The invited person signs in with the address and accepts. */
  async function join(s: { w: { id: string; person: (role: "member") => Promise<string> }; email: string }) {
    await due((s as unknown as { me: string }).me);
    await releaseHeldProposals(ASSISTANT_PROPOSAL_HANDLERS);
    const token = mails.sent.map((m) => /\/invite\/([A-Za-z0-9_-]+)/.exec(m.text)?.[1]).find(Boolean)!;
    const personId = await s.w.person("member");
    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("person_id", personId);
    mails.sent.length = 0;
    await acceptInvitation({ personId, verifiedEmail: s.email }, token);
    return { personId, token };
  }
  const figuresFor = async (w: string, to: string) => (await opened("deliveries", w, (await db().from("deliveries").select("id, body, subject, workspace_id").eq("recipient_id", to)).data)).filter((d) => String(d.subject).startsWith("Figures from"));
  const tasks = async (w: string) => (await db().from("actions").select("id").eq("workspace_id", w)).data!;
  const followed = async (person: string) => (await db().from("assistant_proposals").select("followed_at").eq("person_id", person).eq("kind", "invitation").single()).data!.followed_at;

  for (const role of ["member", "guest"] as const) {
    it(`sends both once when a ${role} accepts`, async () => {
      const s = await waiting(role);
      expect(mails.sent).toEqual([]);
      const { personId, token } = await join(s);
      expect(await tasks(s.w.id)).toHaveLength(1);
      expect((await figuresFor(s.w.id, personId)).map((d) => d.body)).toEqual([expect.stringContaining("4,200")]);
      expect(await followed(s.me)).not.toBeNull();
      const count = mails.sent.length;
      await acceptInvitation({ personId, verifiedEmail: s.email }, token).catch(() => undefined);
      expect(await tasks(s.w.id)).toHaveLength(1);
      expect(mails.sent.length).toBe(count);
    });
  }

  /** As after an acceptance that was broken off ten minutes ago, before anything waiting was dealt with. */
  async function brokenOff(s: Awaited<ReturnType<typeof waiting>>, proposal: { followed_at: string | null; follow_sending_at: string | null }) {
    await join(s);
    await db().from("actions").delete().eq("workspace_id", s.w.id);
    await db().from("invitations").update({ accepted_at: new Date(Date.now() - 600_000).toISOString() }).eq("workspace_id", s.w.id);
    await db().from("assistant_proposals").update({ ...proposal, followed_done_at: null }).eq("person_id", s.me).eq("kind", "invitation");
    mails.sent.length = 0;
  }
  const toInviter = (me: string) => mails.sent.filter((m) => m.to === `owner-${me}@example.test`).map((m) => m.text).join("\n");
  const longAgo = () => new Date(Date.now() - 3600_000).toISOString();

  for (const [name, followedAt] of [["before it was picked up", null], ["after it was picked up, before sending", "old"]] as const) {
    it(`sends what waited once when the acceptance broke off ${name}`, async () => {
      const s = await waiting();
      await brokenOff(s, { followed_at: followedAt && longAgo(), follow_sending_at: null });
      await sendWhatStillWaits();
      await sendWhatStillWaits();
      expect(await tasks(s.w.id)).toHaveLength(1);
    });
  }

  it("never sends twice what broke off while sending, and says to check", async () => {
    const s = await waiting();
    await brokenOff(s, { followed_at: longAgo(), follow_sending_at: longAgo() });
    await sendWhatStillWaits();
    await sendWhatStillWaits();
    expect(await tasks(s.w.id)).toHaveLength(0);
    expect(toInviter(s.me).match(/it is not certain whether it left/g)).toHaveLength(1);
    const [listed] = await assistantActions(s.w.actor(s.me, "owner"));
    expect(listed).toMatchObject({ uncertain: true });
    expect(listed.why).toContain("broken off");
  });

  it("leaves it to the run that noted first that it is sending", async () => {
    const s = await waiting();
    // Another run gets there while this one is still checking.
    vi.mocked(assertWithinAskLimits).mockImplementationOnce(async () => {
      await db().from("assistant_proposals").update({ follow_sending_at: new Date().toISOString() }).eq("person_id", s.me).eq("kind", "invitation");
    });
    const { personId } = await join(s);
    expect(await tasks(s.w.id)).toHaveLength(0);
    expect(await figuresFor(s.w.id, personId)).toHaveLength(0);
  });

  it("waits for a Share of the invitation still to be applied, for at most a day", async () => {
    const s = await waiting();
    await brokenOff(s, { followed_at: null, follow_sending_at: null });
    await db().from("invitation_shares").update({ applied_at: null }).eq("workspace_id", s.w.id);
    await sendWhatStillWaits();
    expect(await followed(s.me)).toBeNull();
    expect(await tasks(s.w.id)).toHaveLength(0);
    await db().from("invitations").update({ accepted_at: new Date(Date.now() - 25 * 3600_000).toISOString() }).eq("workspace_id", s.w.id);
    await sendWhatStillWaits();
    expect(await followed(s.me)).not.toBeNull();
    expect(await tasks(s.w.id)).toHaveLength(0);
    expect(toInviter(s.me)).toContain("more than a day");
  });

  it("sends neither when the day's asks are used up", async () => {
    const s = await waiting();
    vi.mocked(assertWithinAskLimits).mockRejectedValueOnce(new Refused("You have asked 20 questions and tasks today; try again tomorrow."));
    const { personId } = await join(s);
    expect(await tasks(s.w.id)).toHaveLength(0);
    expect(await figuresFor(s.w.id, personId)).toHaveLength(0);
    expect(toInviter(s.me)).toContain("try again tomorrow");
  });

  it("says a saved Task was saved when the person could not be told", async () => {
    const s = await waiting();
    vi.mocked(askWithKey).mockRejectedValueOnce(new AskedNotTold(1));
    await join(s);
    expect(toInviter(s.me)).toContain("is saved in Ziffr");
    expect(toInviter(s.me)).not.toContain("This was not done");
  });

  it("sends nothing after This was not me", async () => {
    const s = await waiting();
    const [row] = await assistantActions(s.w.actor(s.me, "owner"));
    await thisWasNotMe(s.w.actor(s.me, "owner"), row.id);
    expect(await followed(s.me)).not.toBeNull();
    expect(await tasks(s.w.id)).toHaveLength(0);
  });

  it("sends nothing after an undo, and forgets what waited", async () => {
    const s = await waiting();
    await undoConfirmed(s.key, s.p.id);
    expect(await followed(s.me)).not.toBeNull();
    expect(await tasks(s.w.id)).toHaveLength(0);
  });

  it("sends nothing and tells the inviter when the permission is gone at joining", async () => {
    const s = await waiting();
    await due(s.me);
    await releaseHeldProposals(ASSISTANT_PROPOSAL_HANDLERS);
    await db().from("workspaces").update({ assistants_act_after_yes: false }).eq("id", s.w.id);
    const token = mails.sent.map((m) => /\/invite\/([A-Za-z0-9_-]+)/.exec(m.text)?.[1]).find(Boolean)!;
    const personId = await s.w.person("member");
    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("person_id", personId);
    mails.sent.length = 0;
    await acceptInvitation({ personId, verifiedEmail: s.email }, token);
    expect(await tasks(s.w.id)).toHaveLength(0);
    expect(mails.sent.some((m) => m.to === `owner-${s.me}@example.test` && m.text.includes("This was not done"))).toBe(true);
    expect(await figuresFor(s.w.id, personId)).toHaveLength(0);
  });

  it("refuses figures or a Task without their permission, or without a shared Metric", async () => {
    const { w, me, key } = await setup();
    const m = await w.metric(me);
    const shares = [{ type: "metric", id: m.id }];
    await expect(proposeInvitation(key, { email: address(61), shares, figures: true })).rejects.toThrow();
    await expect(proposeInvitation(key, { email: address(62), shares, task: { metric: m.id, text: "x" } })).rejects.toThrow();
    const full = await setup(ALL);
    await expect(proposeInvitation(full.key, { email: address(63), figures: true })).rejects.toThrow(/Name those Metrics/);
  });
});
