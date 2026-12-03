// The Action link in the email about a Question or an Approval (GLOSSARY: Action link, Delivery; spec 0085, #1845 part 2),
// against the real database: the one person it waits for gets a link in the message as it leaves, never in the stored
// Delivery; each case that may have none gets the sign-in link as before; "This wasn't me" stops new links until links
// are allowed again; one live link per person per Action; a reminder makes a fresh link.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { actOnActionLink, allowActionLinksAgain, makeActionLink, openActionLink, peopleWithActionLinksOff, reportLinkNotMe } from "./action-links";
import { db } from "./db";
import { deliver } from "./deliveries";
import { sendDelivery, type OutgoingMail } from "./mail";
import { periodStart, JANUARY } from "./periods";
import { workspace } from "./test/db-fixtures";
import { onValue } from "./workflow-engine";
import { saveWorkflow, setAway, setMetricWorkflow } from "./workflows";
import type { DeliveryKind } from "./connectors/types";
import type { WorkflowStep } from "./types";

const SITE = "https://ziffr.example.test";
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); vi.unstubAllEnvs(); });
beforeEach(() => {
  vi.stubEnv("ZIFFR_SMTP_URL", "smtp://127.0.0.1:1");
  vi.stubEnv("ZIFFR_MAIL_FROM", "Ziffr <ziffr@example.test>");
  vi.stubEnv("ZIFFR_SITE_URL", SITE);
});
const thisMonth = () => periodStart(new Date(), "month", JANUARY);
const ACT = /\/act#([A-Za-z0-9_-]{43})/;

/** Queues one email of `kind` about the Action and sends it through a test transport; returns the message as it left and the stored row. */
async function send(w: { id: string }, actionId: number, from: string, to: string, kind: DeliveryKind) {
  await deliver({ kind, actionId, senderId: from, recipientId: to, queue: true });
  const { data: rows } = await db().from("deliveries").select("id").eq("workspace_id", w.id).eq("action_id", actionId).eq("kind", kind).order("id", { ascending: false }).limit(1);
  const id = (rows![0] as { id: number }).id;
  await db().from("deliveries").update({ mail_state: "queued", connector: "email", attempts: 0 }).eq("id", id);
  const mails: OutgoingMail[] = [];
  expect(await sendDelivery(id, async (m) => { mails.push(m); return { messageId: "<1@test>" }; })).toBe("sent");
  const { data: stored } = await db().from("deliveries").select("*").eq("id", id).single();
  return { mail: mails[0]!, stored, id };
}

async function question(over: Record<string, unknown> = {}) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member", { email: `ben-${Date.now()}@field.test` });
  const m = await w.metric(sara, { name: "Revenue" });
  await w.token(m.id, ben);
  const actionId = await w.action({ metric_id: m.id, period_start: thisMonth(), asker_id: sara, assignee_id: ben, question: "Why did it drop?", ...over });
  return { w, sara, ben, m, actionId };
}

/** Ann's value waits for Ada's approval; the task is Ada's. */
async function approval(flagged = false) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ada = await w.person("admin", { email: `ada-${Date.now()}@field.test` }); const ann = await w.person("member", { email: `ann-${Date.now()}@field.test` });
  const steps: WorkflowStep[] = [{ type: "approve", approvers: [ada], values: "every" }, { type: "publish", lock: false }];
  const workflowId = await saveWorkflow(w.actor(sara), null, "Close", { dueWorkingDays: 2, steps });
  const m = await w.metric(sara, { name: "Revenue", sources: ["web_form", "api"] });
  await setMetricWorkflow(w.actor(sara), m.id, workflowId);
  await w.token(m.id, ann); await w.token(m.id, ada);
  await w.value(m.id, thisMonth(), 100, ann);
  await onValue(m.id, thisMonth(), ann);
  const { data } = await db().from("actions").select("id").eq("metric_id", m.id).eq("purpose", "approval").eq("status", "open").single();
  const actionId = (data as { id: number }).id;
  if (flagged) await db().from("period_states").update({ note: "up 300% on last month" }).eq("metric_id", m.id).eq("period_start", thisMonth());
  return { w, sara, ada, ann, m, actionId };
}

describe("the email about a Question or an Approval", () => {
  it("carries a link for the one person it waits for, made as it leaves and never kept with the Delivery", async () => {
    const { w, sara, ben, actionId } = await question();
    const { mail, stored } = await send(w, actionId, sara, ben, "question");
    const code = ACT.exec(mail.text)?.[1];
    expect(code).toBeTruthy();
    // The button is the link; the sign-in link is still in the message.
    expect(mail.action).toEqual({ label: "Open without signing in", url: `${SITE}/act#${code}` });
    expect(mail.text).toContain(`${SITE}/actions/${actionId}`);
    // The stored Delivery (the Outbox) and the rows and the Audit Log hold no code: only its hash is kept.
    expect(JSON.stringify(stored)).not.toContain(code);
    expect(JSON.stringify(stored)).not.toContain("/act#");
    const { data: links } = await db().from("action_links").select("*").eq("workspace_id", w.id);
    expect(JSON.stringify(links)).not.toContain(code);
    const { data: events } = await db().from("audit_events").select("*").eq("workspace_id", w.id);
    expect(JSON.stringify(events)).not.toContain(code);
    // It works, for Ben.
    expect(await openActionLink(code, `203.0.113.${Date.now() % 250}`)).toMatchObject({ status: "ok", view: { kind: "question", person: expect.any(String) } });
  });

  it("carries one for an Approval, to the Approver only", async () => {
    const { w, ada, ann, actionId } = await approval();
    const { mail } = await send(w, actionId, ann, ada, "task");
    expect(ACT.test(mail.text)).toBe(true);
    expect(mail.text).toContain("Decide without signing in");
    // Somebody else (the asker getting a message about it) gets none.
    const { mail: other } = await send(w, actionId, ada, ann, "reminder");
    expect(ACT.test(other.text)).toBe(false);
  });

  it("carries none, only the sign-in link, for an Unusual Value", async () => {
    const { w, ada, ann, actionId } = await approval(true);
    const { mail } = await send(w, actionId, ann, ada, "task");
    expect(ACT.test(mail.text)).toBe(false);
    expect(mail.text).toContain(`${SITE}/actions/${actionId}`);
    expect(mail.action?.label).not.toBe("Open without signing in");
  });

  it("carries none for a Self-check or an escalation (a Checklist Item has no Metric: the core refuses it as well)", async () => {
    for (const purpose of ["self_check", "escalation"]) {
      const { w, sara, ben, actionId } = await question({ purpose, kind: purpose === "escalation" ? "question" : "task" });
      const { mail } = await send(w, actionId, sara, ben, "reminder");
      expect(ACT.test(mail.text), purpose).toBe(false);
      expect(await makeActionLink(w.id, actionId, sara), purpose).toBeNull();
    }
  });

  it("carries none for a Guest, someone Away, a Blocked User, a Practice Workspace, or a Workspace that may not have links", async () => {
    const guest = await question();
    await guest.w.setRole(guest.ben, "guest");
    expect(ACT.test((await send(guest.w, guest.actionId, guest.sara, guest.ben, "question")).mail.text)).toBe(false);

    const away = await question();
    const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    await setAway(away.w.actor(away.ben), away.ben, day(-1), day(2));
    expect(ACT.test((await send(away.w, away.actionId, away.sara, away.ben, "question")).mail.text)).toBe(false);

    const blocked = await question();
    const { data: made } = await db().auth.admin.createUser({ email: `blocked-${Date.now()}@example.test`, email_confirm: true });
    await db().from("profiles").update({ auth_user_id: made.user!.id }).eq("id", blocked.ben);
    cleanups.push(async () => { await db().from("profiles").update({ auth_user_id: null }).eq("id", blocked.ben); await db().auth.admin.deleteUser(made.user!.id); });
    await db().auth.admin.updateUserById(made.user!.id, { ban_duration: "1h" });
    expect(await makeActionLink(blocked.w.id, blocked.actionId, blocked.sara)).toBeNull();

    // Practice: nothing is sent; the core refuses the link as well. The demo's Workspace is refused by `actionLinksAllowed`.
    const p = await workspace("Practice", { practice: true }); cleanups.push(p.cleanup);
    const owner = await p.person("owner", { id: p.practiceFor! });
    const pm = await p.metric(owner); const madeUp = await p.madeUp("member");
    const act = await p.action({ metric_id: pm.id, period_start: thisMonth(), asker_id: owner, assignee_id: madeUp });
    expect(await makeActionLink(p.id, act, owner)).toBeNull();
    const { DEMO_WORKSPACE_ID } = await import("./team");
    const { actionLinksAllowed } = await import("./action-links");
    expect(await actionLinksAllowed(DEMO_WORKSPACE_ID)).toBe(false);
  });
});

describe("\"This wasn't me\" stops new links", () => {
  it("blocks new links until the person, or an Owner, allows them again; others may not", async () => {
    const a = await question();
    const first = (await makeActionLink(a.w.id, a.actionId, a.sara))!;
    const page = await openActionLink(first.code, `203.0.113.${Date.now() % 250}`);
    if (page.status !== "ok") throw new Error("did not open");
    expect(await actOnActionLink(first.code, page.token, { kind: "answer", text: "Mine" }, `203.0.113.${Date.now() % 250}`)).toMatchObject({ status: "done" });
    await reportLinkNotMe(a.w.actor(a.ben, "member"), a.actionId);
    const { data: flag } = await db().from("memberships").select("action_links_off_at").eq("workspace_id", a.w.id).eq("user_id", a.ben).single();
    expect(flag!.action_links_off_at).not.toBeNull();
    // A new Question for Ben: no link, by the core and in the email.
    const next = await a.w.action({ metric_id: a.m.id, period_start: thisMonth(), asker_id: a.sara, assignee_id: a.ben, question: "And last month?" });
    expect(await makeActionLink(a.w.id, next, a.sara)).toBeNull();
    expect(ACT.test((await send(a.w, next, a.sara, a.ben, "question")).mail.text)).toBe(false);
    // Another member cannot clear it for them.
    const other = await a.w.person("member");
    await expect(allowActionLinksAgain(a.w.actor(other, "member"), a.ben)).rejects.toThrow(Forbidden);
    // The person can.
    expect(await allowActionLinksAgain(a.w.actor(a.ben, "member"), a.ben)).toBe(true);
    expect(await allowActionLinksAgain(a.w.actor(a.ben, "member"), a.ben)).toBe(false);
    expect(await makeActionLink(a.w.id, next, a.sara)).not.toBeNull();
  });

  it("can be cleared by an Owner", async () => {
    const a = await question();
    await db().from("memberships").update({ action_links_off_at: new Date().toISOString() }).eq("workspace_id", a.w.id).eq("user_id", a.ben);
    expect(await makeActionLink(a.w.id, a.actionId, a.sara)).toBeNull();
    expect(await allowActionLinksAgain(a.w.actor(a.sara), a.ben)).toBe(true);
    expect(await makeActionLink(a.w.id, a.actionId, a.sara)).not.toBeNull();
  });

  it("is listed for an Owner only, and a Member can neither read nor clear it", async () => {
    const a = await question();
    await db().from("memberships").update({ action_links_off_at: new Date().toISOString() }).eq("workspace_id", a.w.id).eq("user_id", a.ben);
    expect(await peopleWithActionLinksOff(a.w.actor(a.sara))).toEqual([a.ben]);
    await expect(peopleWithActionLinksOff(a.w.actor(a.ben, "member"))).rejects.toThrow(Forbidden);
    const other = await a.w.person("member");
    await expect(allowActionLinksAgain(a.w.actor(other, "member"), a.ben)).rejects.toThrow(Forbidden);
    expect(await peopleWithActionLinksOff(a.w.actor(a.sara))).toEqual([a.ben]);
    expect(await allowActionLinksAgain(a.w.actor(a.sara), a.ben)).toBe(true);
    expect(await peopleWithActionLinksOff(a.w.actor(a.sara))).toEqual([]);
  });
});

describe("one live link per person per Action", () => {
  it("a new link ends the earlier unused one; a reminder sends a fresh one; a used link is never reused", async () => {
    const a = await question();
    const addr = () => `203.0.113.${(Date.now() + Math.floor(Math.random() * 1000)) % 250}-${Math.random()}`;
    const first = (await makeActionLink(a.w.id, a.actionId, a.sara))!;
    const { mail } = await send(a.w, a.actionId, a.sara, a.ben, "reminder");
    const fresh = ACT.exec(mail.text)![1]!;
    expect(fresh).not.toBe(first.code);
    expect(await openActionLink(first.code, addr())).toEqual({ status: "gone" });
    expect(await openActionLink(fresh, addr())).toMatchObject({ status: "ok" });
    const { data: live } = await db().from("action_links").select("id").eq("action_id", a.actionId).is("revoked_at", null).is("used_at", null);
    expect(live).toHaveLength(1);
    // Used: it stays the record of its use, and the Action is answered, so no further link is made for it.
    const page = await openActionLink(fresh, addr());
    if (page.status !== "ok") throw new Error("did not open");
    expect(await actOnActionLink(fresh, page.token, { kind: "answer", text: "Done" }, addr())).toMatchObject({ status: "done" });
    expect(await makeActionLink(a.w.id, a.actionId, a.sara)).toBeNull();
    const again = await send(a.w, a.actionId, a.sara, a.ben, "reminder");
    expect(ACT.test(again.mail.text)).toBe(false);
  });

  it("is made for no old Approval after it was sent back", async () => {
    const a = await approval();
    const link = (await makeActionLink(a.w.id, a.actionId, a.sara))!;
    const page = await openActionLink(link.code, `203.0.113.${Date.now() % 250}-sb`);
    if (page.status !== "ok") throw new Error("did not open");
    expect(await actOnActionLink(link.code, page.token, { kind: "send_back", comment: "Check the March figure" }, `203.0.113.${Date.now() % 250}-sb`)).toMatchObject({ status: "done" });
    expect(await makeActionLink(a.w.id, a.actionId, a.sara)).toBeNull();
    const { mail } = await send(a.w, a.actionId, a.ann, a.ada, "reminder");
    expect(ACT.test(mail.text)).toBe(false);
  });
});

describe("what the Outbox shows", () => {
  it("holds the sign-in link only, for every reader, before and after the send", async () => {
    const { w, sara, ben, actionId } = await question();
    await deliver({ kind: "question", actionId, senderId: sara, recipientId: ben, queue: true });
    const before = await db().from("deliveries").select("*").eq("workspace_id", w.id);
    expect(JSON.stringify(before.data)).not.toContain("/act#");
    const sent = await send(w, actionId, sara, ben, "question");
    expect(ACT.test(sent.mail.text)).toBe(true);
    const after = await db().from("deliveries").select("*").eq("workspace_id", w.id);
    expect(JSON.stringify(after.data)).not.toContain("/act#");
    expect(JSON.stringify(after.data)).not.toContain(ACT.exec(sent.mail.text)![1]);
  });
});
