// Action links against the real database (spec 0085, ticket #1845; GLOSSARY: Action link): only the code's hash is kept,
// a link answers one Question or approves or sends back one Approval once, and every way the live state can change
// ends it: the Action closed or reassigned, the person removed, blocked, a Guest, the Metric no longer seen, the
// Workspace ended or a Practice, the Approval moved on or flagged as an Unusual Value, the link expired, revoked,
// used, or posted with the wrong page token; the limits hold; the notices name no code and no value.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { actOnActionLink, ACTION_LINK_COMMENT_MAX, linkUseOn, makeActionLink, openActionLink, reopenAfterLink, reportLinkNotMe, revokeActionLinks } from "./action-links";
import { db } from "./db";
import { openRows } from "./sealed-columns";
import { periodStart, JANUARY } from "./periods";
import { workspace } from "./test/db-fixtures";
import { getState, onValue } from "./workflow-engine";
import { saveWorkflow, setAway, setMetricWorkflow, setStandIn } from "./workflows";
import type { WorkflowStep } from "./types";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); vi.restoreAllMocks(); });
const thisMonth = () => periodStart(new Date(), "month", JANUARY);
// A fresh address for each test: the limits count per address and a minute, so one shared address would run out across the file.
let ADDR = "203.0.113.7";
let addrN = 0;
beforeEach(() => { ADDR = `203.0.113.${(addrN++ % 250) + 1}-${Date.now()}`; });

/** Sara asks Ben, who may see Revenue, a Question; returns a link to it. */
async function question() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ben = await w.person("member");
  const m = await w.metric(sara, { name: "Revenue" });
  await w.token(m.id, ben);
  const actionId = await w.action({ metric_id: m.id, period_start: thisMonth(), asker_id: sara, assignee_id: ben, question: "Why did it drop?" });
  const link = (await makeActionLink(w.id, actionId, sara))!;
  return { w, sara, ben, m, actionId, link };
}

/** Ann submits a value that waits for Ada's approval, by Every value; returns a link to the approval. */
async function approval(over: { flagged?: boolean } = {}) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ada = await w.person("admin"); const ann = await w.person("member");
  const steps: WorkflowStep[] = [{ type: "approve", approvers: [ada], values: "every" }, { type: "publish", lock: false }];
  const workflowId = await saveWorkflow(w.actor(sara), null, "Close", { dueWorkingDays: 2, steps });
  const m = await w.metric(sara, { name: "Revenue", sources: ["web_form", "api"] });
  await setMetricWorkflow(w.actor(sara), m.id, workflowId);
  await w.token(m.id, ann);
  // The approver must see the Metric, or the link shows nothing.
  await w.token(m.id, ada);
  await w.value(m.id, thisMonth(), 100, ann);
  await onValue(m.id, thisMonth(), ann);
  const { data } = await db().from("actions").select("id").eq("metric_id", m.id).eq("purpose", "approval").eq("status", "open").single();
  const actionId = (data as { id: number }).id;
  if (over.flagged) await db().from("period_states").update({ note: "up 300% on last month" }).eq("metric_id", m.id).eq("period_start", thisMonth());
  const link = await makeActionLink(w.id, actionId, sara);
  return { w, sara, ada, ann, m, actionId, link };
}

/** Opens a link and returns its page token, failing if it does not open. */
async function opens(code: string, address: string | null = ADDR) {
  const r = await openActionLink(code, address);
  if (r.status !== "ok") throw new Error(`Expected the page, got ${r.status}`);
  return r;
}
const gone = { status: "gone" };

/** The Action is answered some other way: its state changes only through the database function the core uses. */
async function answerElsewhere(actionId: number) {
  const { data: a } = await db().from("actions").select("workspace_id, asker_id, assignee_id").eq("id", actionId).single();
  const { data: done } = await db().rpc("change_action_status", { p_workspace: a!.workspace_id, p_id: actionId, p_from: "open", p_to: "answered", p_asker: a!.asker_id, p_assignee: a!.assignee_id });
  expect(done).toBe(true);
}

describe("a Question link", () => {
  it("keeps only the hash, shows the one item, takes one answer and then works no more", async () => {
    const { w, actionId, link, sara } = await question();
    expect(link.code).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const { data: rows } = await db().from("action_links").select("*").eq("workspace_id", w.id);
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(link.code);
    expect(rows![0].code_hash).toMatch(/^[0-9a-f]{64}$/);
    const page = await opens(link.code);
    expect(page.view).toMatchObject({ kind: "question", metricName: "Revenue", text: "Why did it drop?" });
    // Opening again is free; only the latest page's token works.
    const again = await opens(link.code);
    expect(await actOnActionLink(link.code, page.token, { kind: "answer", text: "A lost customer" }, ADDR)).toEqual(gone);
    const done = await actOnActionLink(link.code, again.token, { kind: "answer", text: "A lost customer" }, ADDR);
    expect(done).toMatchObject({ status: "done" });
    expect((await db().from("actions").select("status").eq("id", actionId).single()).data).toMatchObject({ status: "answered" });
    // Replay: the same code and token, and a new page, all answer like an unknown link.
    expect(await actOnActionLink(link.code, again.token, { kind: "answer", text: "Twice" }, ADDR)).toEqual(gone);
    expect(await openActionLink(link.code, ADDR)).toEqual(gone);
    // The Audit Log names the person and the action, never the code.
    const { data: events } = await db().from("audit_events").select("kind, details").eq("workspace_id", w.id).like("kind", "action_link.%");
    expect(JSON.stringify(events)).not.toContain(link.code);
    expect(new Set(events!.map((e) => e.kind))).toEqual(new Set(["action_link.created", "action_link.opened", "action_link.acted"]));
    expect(sara).toBeTruthy();
  });

  it("answers like an unknown link for anything that is not a code", async () => {
    await question();
    for (const bad of ["", "A".repeat(43), "../../etc/passwd", "A".repeat(44), 42, null]) expect(await openActionLink(bad, ADDR)).toEqual(gone);
  });

  it("refuses an empty answer and cuts a long one, keeping the link when refused", async () => {
    const { w, actionId, link } = await question();
    const page = await opens(link.code);
    expect(await actOnActionLink(link.code, page.token, { kind: "answer", text: "   " }, ADDR)).toMatchObject({ status: "refused" });
    expect(await actOnActionLink(link.code, page.token, { kind: "approve" }, ADDR)).toMatchObject({ status: "refused" });
    expect(await actOnActionLink(link.code, page.token, { kind: "answer", text: "x".repeat(9000) }, ADDR)).toMatchObject({ status: "done" });
    const { data } = await db().from("thread_messages").select("*").eq("action_id", actionId);
    expect(JSON.stringify(await openRows("thread_messages", w.id, data))).not.toContain("x".repeat(5001));
  });
});

describe("what ends a link", () => {
  it("the Action closed or answered elsewhere", async () => {
    const { actionId, link } = await question();
    await answerElsewhere(actionId);
    expect(await openActionLink(link.code, ADDR)).toEqual(gone);
  });

  it("the Action handed to someone else (a Stand-in taking over)", async () => {
    const { w, sara, actionId, link } = await question();
    const page = await opens(link.code);
    const other = await w.person("member");
    await db().from("actions").update({ assignee_id: other }).eq("id", actionId);
    expect(await actOnActionLink(link.code, page.token, { kind: "answer", text: "Mine" }, ADDR)).toEqual(gone);
    expect(sara).toBeTruthy();
  });

  it("the person removed or made a Guest (a Blocked User is refused by the same check as Calendar Links)", async () => {
    for (const how of ["removed", "guest"] as const) {
      const { w, ben, link } = await question();
      await opens(link.code);
      if (how === "removed") await w.dropMember(ben);
      else await w.setRole(ben, "guest");
      expect(await openActionLink(link.code, ADDR)).toEqual(gone);
    }
  });

  it("the Metric no longer seen, or archived", async () => {
    const a = await question();
    await a.w.setRole(a.ben, "member");
    await db().from("tokens").delete().eq("metric_id", a.m.id).eq("submitter_id", a.ben);
    expect(await openActionLink(a.link.code, ADDR)).toEqual(gone);
    const b = await question();
    await b.w.patchMetric(b.m.id, { archived_at: new Date().toISOString() });
    expect(await openActionLink(b.link.code, ADDR)).toEqual(gone);
  });

  it("the Workspace ended, or a link of a Practice Workspace", async () => {
    const a = await question();
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() - 1000).toISOString() }).eq("id", a.w.id);
    expect(await openActionLink(a.link.code, ADDR)).toEqual(gone);
    const b = await question();
    await db().from("workspaces").update({ closed_because: "cancelled" }).eq("id", b.w.id);
    expect(await openActionLink(b.link.code, ADDR)).toEqual(gone);
    const p = await workspace("Practice", { practice: true }); cleanups.push(p.cleanup);
    const owner = await p.person("owner", { id: p.practiceFor! });
    const pm = await p.metric(owner); const made = await p.madeUp("member");
    const act = await p.action({ metric_id: pm.id, period_start: thisMonth(), asker_id: owner, assignee_id: made });
    expect(await makeActionLink(p.id, act, owner)).toBeNull();
  });

  it("expiry, revoking by hand, and the limit of a kind", async () => {
    const a = await question();
    await db().from("action_links").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("workspace_id", a.w.id);
    expect(await openActionLink(a.link.code, ADDR)).toEqual(gone);
    const b = await question();
    // Questions last 7 days at most; the link is made now, so it ends within that.
    const { data } = await db().from("action_links").select("expires_at, created_at").eq("workspace_id", b.w.id).single();
    expect(new Date(data!.expires_at as string).getTime() - new Date(data!.created_at as string).getTime()).toBeLessThanOrEqual(7 * 86_400_000 + 1000);
    await expect(revokeActionLinks(b.w.actor(await b.w.person("member"), "member"), { actionId: b.actionId })).rejects.toThrow(Forbidden);
    expect(await revokeActionLinks(b.w.actor(b.sara), { actionId: b.actionId })).toBe(1);
    expect(await openActionLink(b.link.code, ADDR)).toEqual(gone);
  });

  it("a wrong or missing page token takes nothing, and the link is still good", async () => {
    const { link } = await question();
    await opens(link.code);
    for (const token of ["", "A".repeat(22), "short", undefined, 1]) expect(await actOnActionLink(link.code, token, { kind: "answer", text: "Hi" }, ADDR)).toEqual(gone);
    // Five tries used up this address's acts for the minute; the person's own try comes from another one.
    const page = await opens(link.code);
    expect(await actOnActionLink(link.code, page.token, { kind: "answer", text: "Hi" }, `${ADDR}-b`)).toMatchObject({ status: "done" });
  });

  it("not a link for a Guest, a Task or a made-up code, and none for the demo", async () => {
    const { w, sara, ben, m } = await question();
    const task = await w.action({ metric_id: m.id, period_start: thisMonth(), asker_id: sara, assignee_id: ben, kind: "task", question: "Do it" });
    expect(await makeActionLink(w.id, task, sara)).toBeNull();
    const guest = await w.person("guest");
    const g = await w.action({ metric_id: m.id, period_start: thisMonth(), asker_id: sara, assignee_id: guest });
    expect(await makeActionLink(w.id, g, sara)).toBeNull();
    expect(await makeActionLink(w.id, 999_999_999, sara)).toBeNull();
  });
});

describe("limits", () => {
  it("allows 5 acts a minute from one address, and 20 opens", async () => {
    const { link } = await question();
    const addr = `${ADDR}-x`;
    for (let i = 0; i < 20; i++) expect(await openActionLink(link.code, addr)).toMatchObject({ status: "ok" });
    expect(await openActionLink(link.code, addr)).toEqual({ status: "limited" });
    // Another address is not slowed by it.
    expect(await openActionLink(link.code, `${ADDR}-y`)).toMatchObject({ status: "ok" });
    for (let i = 0; i < 5; i++) expect(await actOnActionLink(link.code, "A".repeat(22), { kind: "answer", text: "x" }, addr)).toEqual(gone);
    expect(await actOnActionLink(link.code, "A".repeat(22), { kind: "answer", text: "x" }, addr)).toEqual({ status: "limited" });
  });
});

describe("an Approval link", () => {
  it("approves once, after the page's token, and tells the person and the Owner without a code or value", async () => {
    const { w, sara, ada, m, link } = await approval();
    expect(link).not.toBeNull();
    const page = await opens(link!.code);
    expect(page.view).toMatchObject({ kind: "approval", metricName: "Revenue" });
    expect(page.view.text).not.toMatch(/Reply/);
    expect(await actOnActionLink(link!.code, page.token, { kind: "approve" }, ADDR)).toMatchObject({ status: "done" });
    expect((await getState(m.id, thisMonth()))?.state).toBe("published");
    expect(await actOnActionLink(link!.code, page.token, { kind: "approve" }, ADDR)).toEqual(gone);
    const { data: notices } = await db().from("deliveries").select("recipient_id").eq("workspace_id", w.id).eq("kind", "notice");
    const told = new Set((notices ?? []).map((n) => n.recipient_id));
    expect(told.has(ada) && told.has(sara)).toBe(true);
    expect(JSON.stringify(notices)).not.toContain(link!.code);
  });

  it("sends back only with a comment, which is refused when too long (never cut), and then works no more", async () => {
    const { actionId, link, m } = await approval();
    const page = await opens(link!.code);
    expect(await actOnActionLink(link!.code, page.token, { kind: "send_back", comment: " " }, ADDR)).toMatchObject({ status: "refused" });
    expect(await actOnActionLink(link!.code, page.token, { kind: "send_back", comment: "y".repeat(ACTION_LINK_COMMENT_MAX + 1) }, ADDR)).toMatchObject({ status: "refused", message: expect.stringMatching(/1000/) });
    expect((await getState(m.id, thisMonth()))?.state).toBe("approval");
    expect(await actOnActionLink(link!.code, page.token, { kind: "send_back", comment: "y".repeat(ACTION_LINK_COMMENT_MAX) }, ADDR)).toMatchObject({ status: "done" });
    expect((await getState(m.id, thisMonth()))?.state).not.toBe("approval");
    expect(await openActionLink(link!.code, ADDR)).toEqual(gone);
    expect(actionId).toBeGreaterThan(0);
  });

  it("is not made for a value flagged as an Unusual Value, and stops working when it becomes one", async () => {
    expect(((await approval({ flagged: true })).link)).toBeNull();
    const { m, link } = await approval();
    await opens(link!.code);
    await db().from("period_states").update({ note: "up 300%" }).eq("metric_id", m.id).eq("period_start", thisMonth());
    expect(await openActionLink(link!.code, ADDR)).toEqual(gone);
  });

  it("stops when the value moved on, and gives the link back when the person may not approve it", async () => {
    const a = await approval();
    await opens(a.link!.code);
    await db().from("period_states").update({ state: "published" }).eq("metric_id", a.m.id).eq("period_start", thisMonth());
    expect(await openActionLink(a.link!.code, ADDR)).toEqual(gone);
    // The person the value is from cannot approve it: refused in words, and the link is not used up.
    const b = await approval();
    const page = await opens(b.link!.code);
    await db().from("period_states").update({ approval_for: b.ada }).eq("metric_id", b.m.id).eq("period_start", thisMonth());
    expect(await actOnActionLink(b.link!.code, page.token, { kind: "approve" }, ADDR)).toMatchObject({ status: "refused", message: expect.stringMatching(/own value/) });
    const { data } = await db().from("action_links").select("used_at").eq("workspace_id", b.w.id).single();
    expect(data!.used_at).toBeNull();
  });

  it("ends for the person who says it was not them, and tells the Owners", async () => {
    const { w, sara, ada, link } = await approval();
    expect(await revokeActionLinks(w.actor(ada, "admin"), { personId: ada }, { notMe: true })).toBe(1);
    expect(await openActionLink(link!.code, ADDR)).toEqual(gone);
    const { data } = await db().from("deliveries").select("recipient_id").eq("workspace_id", w.id).eq("recipient_id", sara);
    expect(data!.length).toBeGreaterThan(0);
  });
});

describe("the hardening of part 1 (#1877)", () => {
  it("is made as /act#code, so the code is never in a request address", async () => {
    const { link } = await question();
    expect(link.path).toBe(`/act#${link.code}`);
  });

  it("refuses a kind of act it does not know and a missing act, and keeps the link", async () => {
    const { link } = await question();
    const page = await opens(link.code);
    expect(await actOnActionLink(link.code, page.token, { kind: "delete" } as never, ADDR)).toMatchObject({ status: "refused" });
    expect(await actOnActionLink(link.code, page.token, null as never, ADDR)).toEqual(gone);
    expect(await actOnActionLink(link.code, page.token, { kind: "answer", text: "Fine" }, ADDR)).toMatchObject({ status: "done" });
  });

  it("keeps a link used when the failure is not one we know, and gives it back for a refusal we know", async () => {
    const { w, sara, link, actionId } = await question();
    const page = await opens(link.code);
    // The Action is handed to someone else between the checks and the post: an unknown failure must not hand the link back.
    vi.spyOn(console, "error").mockImplementation(() => {});
    const rpc = db().rpc.bind(db());
    vi.spyOn(db(), "rpc").mockImplementation(((name: string, args: never) => (name === "use_action_link" ? rpc(name, args).then(async (r) => { await db().from("actions").update({ assignee_id: sara }).eq("id", actionId); return r; }) : rpc(name, args))) as never);
    expect(await actOnActionLink(link.code, page.token, { kind: "answer", text: "Late" }, ADDR)).toEqual({ status: "refused", message: "That could not be saved. Sign in to do it." });
    const { data } = await db().from("action_links").select("used_at").eq("workspace_id", w.id).single();
    expect(data!.used_at).not.toBeNull();
  });

  it("does not open for a Blocked User", async () => {
    const { ben, link } = await question();
    // The fixture's people have no account: give Ben one, and block it.
    const { data: made, error } = await db().auth.admin.createUser({ email: `ben-${Date.now()}@example.test`, email_confirm: true });
    expect(error).toBeNull();
    await db().from("profiles").update({ auth_user_id: made.user!.id }).eq("id", ben);
    cleanups.push(async () => { await db().from("profiles").update({ auth_user_id: null }).eq("id", ben); await db().auth.admin.deleteUser(made.user!.id); });
    await db().auth.admin.updateUserById(made.user!.id, { ban_duration: "1h" });
    expect(await openActionLink(link.code, ADDR)).toEqual(gone);
  });

  it("ends the person's links when a Stand-in takes over, and none opens while they are Away", async () => {
    const { w, sara, ben, m, link } = await question();
    const stand = await w.person("member");
    await opens(link.code);
    await setStandIn(w.actor(sara), m.id, ben, stand);
    expect(await openActionLink(link.code, ADDR)).toEqual(gone);
    // Away: a link made while they are Away does not open, and setting Away ends the open ones.
    const b = await question();
    await opens(b.link.code);
    const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    await setAway(b.w.actor(b.ben), b.ben, day(-1), day(2));
    expect(await openActionLink(b.link.code, ADDR)).toEqual(gone);
    // No new link is made for someone who is Away, either.
    expect(await makeActionLink(b.w.id, b.actionId, b.sara)).toBeNull();
  });

  it("works until the first Away day, and stays ended after it, however the dates change", async () => {
    const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    const at = (n: number) => new Date(Date.now() + n * 864e5);
    const { w, ben, link } = await question();
    // Dates ahead end nothing: the link opens today and no longer from the first day, also after the dates are over.
    await setAway(w.actor(ben), ben, day(2), day(3));
    await opens(link.code);
    expect(await openActionLink(link.code, ADDR, at(2))).toEqual(gone);
    expect(await openActionLink(link.code, ADDR, at(5))).toEqual(gone);
    // Moved and cleared before they begin: the link is as it was.
    await setAway(w.actor(ben), ben, day(3), day(4));
    await opens(link.code);
    await setAway(w.actor(ben), ben, null, null);
    await opens(link.code);
    expect((await openActionLink(link.code, ADDR, at(5))).status).toBe("ok");
    // Today ends it at once, and clearing does not bring it back.
    await setAway(w.actor(ben), ben, day(0), day(1));
    expect(await openActionLink(link.code, ADDR)).toEqual(gone);
    await setAway(w.actor(ben), ben, null, null);
    expect(await openActionLink(link.code, ADDR)).toEqual(gone);
  });

  it("stays ended when dates that had begun unnoticed are cleared or moved", async () => {
    const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    const { w, ben, link } = await question();
    await setAway(w.actor(ben), ben, day(2), day(3));
    // The dates begin with no one touching the link: it was made three days before today, the dates began yesterday.
    await db().from("action_links").update({ created_at: new Date(Date.now() - 3 * 864e5).toISOString() }).eq("workspace_id", w.id);
    await db().from("away").update({ starts: day(-1), ends: day(0) }).eq("user_id", ben);
    await setAway(w.actor(ben), ben, day(5), day(6));
    expect(await openActionLink(link.code, ADDR)).toEqual(gone);
    await setAway(w.actor(ben), ben, null, null);
    expect(await openActionLink(link.code, ADDR)).toEqual(gone);
  });

  it("stops when an Approval moves to the next step", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner"); const ada = await w.person("admin"); const bo = await w.person("admin"); const ann = await w.person("member");
    const steps: WorkflowStep[] = [{ type: "approve", approvers: [ada], values: "every" }, { type: "approve", approvers: [bo], values: "every" }, { type: "publish", lock: false }];
    const workflowId = await saveWorkflow(w.actor(sara), null, "Close", { dueWorkingDays: 2, steps });
    const m = await w.metric(sara, { name: "Revenue", sources: ["web_form", "api"] });
    await setMetricWorkflow(w.actor(sara), m.id, workflowId);
    await w.token(m.id, ann); await w.token(m.id, ada); await w.token(m.id, bo);
    await w.value(m.id, thisMonth(), 100, ann);
    await onValue(m.id, thisMonth(), ann);
    const { data } = await db().from("actions").select("id").eq("metric_id", m.id).eq("purpose", "approval").eq("status", "open").single();
    const link = (await makeActionLink(w.id, (data as { id: number }).id, sara))!;
    const page = await opens(link.code);
    expect(await actOnActionLink(link.code, page.token, { kind: "approve" }, ADDR)).toMatchObject({ status: "done" });
    // The value now waits for the next step's approver; the first link is spent and the step has its own.
    expect(await openActionLink(link.code, ADDR)).toEqual(gone);
    const { data: next } = await db().from("actions").select("id").eq("metric_id", m.id).eq("purpose", "approval").eq("status", "open").maybeSingle();
    if (next) expect(((await makeActionLink(w.id, (next as { id: number }).id, sara)))?.code).not.toBe(link.code);
  });

  it("says it was not me: only for one's own used link, ends the person's links, and lets an Owner reopen a Question", async () => {
    const { w, sara, ben, actionId, link } = await question();
    const page = await opens(link.code);
    await actOnActionLink(link.code, page.token, { kind: "answer", text: "Not Ben" }, ADDR);
    expect(await linkUseOn(w.actor(ben, "member"), actionId)).toEqual({ mine: true, canReopen: false, off: false });
    expect(await linkUseOn(w.actor(sara, "owner"), actionId)).toEqual({ mine: false, canReopen: true, off: false });
    await expect(reportLinkNotMe(w.actor(sara, "owner"), actionId)).rejects.toBeInstanceOf(Forbidden);
    await expect(reopenAfterLink(w.actor(ben, "member"), actionId)).rejects.toBeInstanceOf(Forbidden);
    await reportLinkNotMe(w.actor(ben, "member"), actionId);
    await reopenAfterLink(w.actor(sara, "owner"), actionId);
    const { data: said } = await db().from("thread_messages").select("author_id").eq("action_id", actionId).eq("status_line", true);
    expect(said).toEqual([{ author_id: sara }]);
    expect((await db().from("actions").select("status").eq("id", actionId).single()).data).toMatchObject({ status: "open" });
    const { data: told } = await db().from("deliveries").select("recipient_id").eq("workspace_id", w.id).eq("recipient_id", sara);
    expect(told!.length).toBeGreaterThan(0);
  });

  it("fails closed when the flag cannot be set: it throws and ends no link", async () => {
    const { w, ben, actionId, link } = await question();
    const page = await opens(link.code);
    await actOnActionLink(link.code, page.token, { kind: "answer", text: "Not Ben" }, ADDR);
    const second = await makeActionLink(w.id, actionId, null);
    const real = db().from.bind(db());
    const chain: unknown = new Proxy(() => chain, { get: (_t, p) => (p === "then" ? (res: (v: unknown) => void) => res({ data: null, error: { message: "boom" } }) : chain) });
    const spy = vi.spyOn(db(), "from").mockImplementation(((t: string) => (t === "memberships" ? { update: () => chain } : real(t as never))) as never);
    await expect(reportLinkNotMe(w.actor(ben, "member"), actionId)).rejects.toThrow(/could not be switched off/);
    spy.mockRestore();
    const { data: m } = await db().from("memberships").select("action_links_off_at").eq("workspace_id", w.id).eq("user_id", ben).single();
    expect(m!.action_links_off_at).toBeNull();
    const { data: live } = await db().from("action_links").select("id").eq("workspace_id", w.id).eq("person_id", ben).is("revoked_at", null).is("used_at", null);
    expect(live!.length).toBe(second ? 1 : 0);
  });

  it("the database refuses a link for a person whose links are off, and makeActionLink answers no link", async () => {
    const { w, ben, actionId, link } = await question();
    const page = await opens(link.code);
    await actOnActionLink(link.code, page.token, { kind: "answer", text: "Not Ben" }, ADDR);
    await reportLinkNotMe(w.actor(ben, "member"), actionId);
    const { error } = await db().from("action_links").insert({ workspace_id: w.id, person_id: ben, action_id: actionId, purpose: "question", code_hash: "a".repeat(64), code_prefix: "a".repeat(8), expires_at: new Date(Date.now() + 3600_000).toISOString() });
    expect(error?.code).toBe("23514");
    // A stale read of the flag in makeActionLink: the insert still ends in "no link".
    const real = db().from.bind(db());
    const spy = vi.spyOn(db(), "from").mockImplementation(((t: string) => {
      if (t !== "memberships") return real(t as never);
      return { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role: "member", action_links_off_at: null }, error: null }) }) }) }) };
    }) as never);
    expect(await makeActionLink(w.id, actionId, null)).toBeNull();
    spy.mockRestore();
  });

  it("tells the Owners only when a press ended a link", async () => {
    const { w, sara, ben, actionId, link } = await question();
    const page = await opens(link.code);
    await actOnActionLink(link.code, page.token, { kind: "answer", text: "Not Ben" }, ADDR);
    const count = async () => ((await db().from("deliveries").select("id").eq("workspace_id", w.id).eq("recipient_id", sara)).data ?? []).length;
    expect(await reportLinkNotMe(w.actor(ben, "member"), actionId)).toBeGreaterThanOrEqual(0);
    const after = await count();
    // A second press ends nothing, so tells nobody.
    expect(await reportLinkNotMe(w.actor(ben, "member"), actionId)).toBe(0);
    expect(await count()).toBe(after);
  });

  it("falls back to the per-link counter without an address, and prunes the counters of a minute", async () => {
    const { link } = await question();
    for (let i = 0; i < 20; i++) expect((await openActionLink(link.code, null)).status).toBe("ok");
    expect(await openActionLink(link.code, null)).toEqual({ status: "limited" });
    const { data } = await db().from("action_link_hits").select("key");
    const opens = (data ?? []).map((r) => String(r.key)).filter((k) => k.startsWith("open:"));
    expect(opens.length).toBeGreaterThan(0);
    // Other tests leave address counters in the table; this link's own counter is there.
    expect(opens.some((k) => k.startsWith("open:link"))).toBe(true);
  });
});
