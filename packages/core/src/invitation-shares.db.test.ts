// Invite and share in one step (ticket #2942), against the real database and Mailpit: the pending share of an invitation is made with it, applied in the
// same transaction as the membership when it is accepted, and never otherwise.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { acceptInvitation, inviteAndShare, revokeInvitation } from "./invitations";
import { dropExpiredPendingShares, pendingShares, withdrawPendingShare } from "./invitation-shares";
import { auditLog } from "./audit-log";
import { workspace } from "./test/db-fixtures";

// Stands in for the rule changing between the check before the accept and the re-check after it: each call takes the next answer, then the real rule.
const guestAnswers = vi.hoisted(() => [] as boolean[]);
vi.mock("./sharing", async (load) => {
  const real = await load<typeof import("./sharing")>();
  return { ...real, guestMayReceive: async (...a: Parameters<typeof real.guestMayReceive>) => guestAnswers.shift() ?? real.guestMayReceive(...a) };
});

const SETTINGS = { ZIFFR_SMTP_URL: process.env.TEST_SMTP_URL ?? "smtp://127.0.0.1:55425", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const saved: Record<string, string | undefined> = {};
beforeAll(() => { for (const [k, v] of Object.entries(SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; } });
afterAll(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { guestAnswers.length = 0; vi.restoreAllMocks(); for (const c of cleanups.splice(0)) await c(); });
async function ws(name?: string) { const w = await workspace(name); cleanups.push(w.cleanup); return w; }
const address = (who: string) => `${who}-${randomUUID().slice(0, 8)}@example.test`;
const forbidden = expect.any(Forbidden);
async function newcomer(w: Awaited<ReturnType<typeof ws>>) {
  const id = await w.person("guest");
  await db().from("memberships").delete().eq("workspace_id", w.id).eq("user_id", id);
  return id;
}
const shareOf = async (wsId: string, metric: number, person: string) => (await db().from("shares").select("role").eq("workspace_id", wsId).eq("object_type", "metric").eq("object_id", metric).eq("user_id", person).maybeSingle()).data?.role ?? null;
const roleOf = async (wsId: string, person: string) => (await db().from("memberships").select("role").eq("workspace_id", wsId).eq("user_id", person).maybeSingle()).data?.role ?? null;
describe("invite and share", () => {
  it("gives a new Member the share when they accept, in the same step as the membership", async () => {
    const w = await ws(); const sara = await w.person("owner"); const nia = await newcomer(w); const m = await w.metric(sara);
    const to = address("nia");
    const { token } = await inviteAndShare(w.actor(sara), { email: to, role: "member", type: "metric", id: m.id, access: "editor" });
    expect(await shareOf(w.id, m.id, nia)).toBeNull();
    await acceptInvitation({ personId: nia, verifiedEmail: to }, token);
    expect(await roleOf(w.id, nia)).toBe("member");
    expect(await shareOf(w.id, m.id, nia)).toBe("editor");
    expect(await pendingShares(w.actor(sara), "metric", m.id)).toEqual([]);
  });
  it("gives a Guest only a view, and refuses an Editor for a Guest", async () => {
    const w = await ws(); const sara = await w.person("owner"); const gus = await newcomer(w); const m = await w.metric(sara);
    await expect(inviteAndShare(w.actor(sara), { email: address("g"), role: "guest", type: "metric", id: m.id, access: "editor" })).rejects.toEqual(forbidden);
    const to = address("gus");
    const { token } = await inviteAndShare(w.actor(sara), { email: to, role: "guest", type: "metric", id: m.id, access: "viewer" });
    await acceptInvitation({ personId: gus, verifiedEmail: to }, token);
    expect(await roleOf(w.id, gus)).toBe("guest");
    expect(await shareOf(w.id, m.id, gus)).toBe("viewer");
  });
  it("does nothing after the invitation is revoked", async () => {
    const w = await ws(); const sara = await w.person("owner"); const nia = await newcomer(w); const m = await w.metric(sara);
    const to = address("nia");
    const { token } = await inviteAndShare(w.actor(sara), { email: to, role: "member", type: "metric", id: m.id, access: "viewer" });
    const { data: inv } = await db().from("invitations").select("id").eq("email", to).single();
    await revokeInvitation(w.actor(sara), inv!.id);
    expect((await db().from("invitation_shares").select("id").eq("invitation_id", inv!.id)).data).toEqual([]);
    await expect(acceptInvitation({ personId: nia, verifiedEmail: to }, token)).rejects.toThrow(/does not work any more/);
    expect(await shareOf(w.id, m.id, nia)).toBeNull();
  });
  it("joins the person but shares nothing when the sharer no longer owns the thing", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("admin"); const nia = await newcomer(w); const m = await w.metric(sara);
    const to = address("nia");
    const { token } = await inviteAndShare(w.actor(sara), { email: to, role: "member", type: "metric", id: m.id, access: "viewer" });
    await db().from("metrics").update({ owner_id: ben }).eq("id", m.id);
    await acceptInvitation({ personId: nia, verifiedEmail: to }, token);
    expect(await roleOf(w.id, nia)).toBe("member");
    expect(await shareOf(w.id, m.id, nia)).toBeNull();
  });
  it("is refused for a Member, for a thing the actor does not own, and across Workspaces", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const m = await w.metric(ben);
    await expect(inviteAndShare(w.actor(ben, "member"), { email: address("x"), role: "member", type: "metric", id: m.id, access: "viewer" })).rejects.toEqual(forbidden);
    await expect(inviteAndShare(w.actor(sara), { email: address("x"), role: "member", type: "metric", id: m.id, access: "viewer" })).rejects.toEqual(forbidden);
    const other = await ws("Other"); const zoe = await other.person("owner");
    await expect(inviteAndShare(other.actor(zoe), { email: address("x"), role: "member", type: "metric", id: m.id, access: "viewer" })).rejects.toBeDefined();
    await expect(inviteAndShare(w.actor(sara), { email: address("x"), role: "admin" as never, type: "metric", id: m.id, access: "viewer" })).rejects.toEqual(forbidden);
  });
  it("lists the pending share to the sharer and Admins only, and takes it back", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ad = await w.person("admin"); const ben = await w.person("member"); const m = await w.metric(sara);
    const to = address("nia");
    await inviteAndShare(w.actor(sara), { email: to, role: "member", type: "metric", id: m.id, access: "viewer" });
    expect(await pendingShares(w.actor(sara), "metric", m.id)).toMatchObject([{ email: to, role: "viewer", invitedAs: "member" }]);
    // An Admin sees the invited addresses of a thing only when the thing is visible to them: being Admin opens no Metric.
    await expect(pendingShares(w.actor(ad, "admin"), "metric", m.id)).rejects.toEqual(forbidden);
    await w.share(m.id, ad);
    expect((await pendingShares(w.actor(ad, "admin"), "metric", m.id)).length).toBe(1);
    await expect(pendingShares(w.actor(ben, "member"), "metric", m.id)).rejects.toEqual(forbidden);
    await w.share(m.id, ben);
    await expect(pendingShares(w.actor(ben, "member"), "metric", m.id)).resolves.toEqual([]);
    const [one] = await pendingShares(w.actor(sara), "metric", m.id);
    await expect(withdrawPendingShare(w.actor(ben, "member"), one.id)).rejects.toEqual(forbidden);
    // An Admin who does not see the Metric takes nothing back from it by id.
    const hidden = await w.person("admin");
    await expect(withdrawPendingShare(w.actor(hidden, "admin"), one.id)).rejects.toEqual(forbidden);
    expect((await pendingShares(w.actor(sara), "metric", m.id)).length).toBe(1);
    await withdrawPendingShare(w.actor(ad, "admin"), one.id);
    expect(await pendingShares(w.actor(sara), "metric", m.id)).toEqual([]);
    const { data: inv } = await db().from("invitations").select("id, revoked_at").eq("email", to).single();
    expect(inv!.revoked_at).toBeNull();
  });
  it("records an accepted share in the Audit Log with its name sealed, as every name in the log is", async () => {
    const w = await ws(); const sara = await w.person("owner"); const nia = await newcomer(w); const m = await w.metric(sara, { name: "Sealed sales" });
    const to = address("nia");
    const { token } = await inviteAndShare(w.actor(sara), { email: to, role: "member", type: "metric", id: m.id, access: "viewer" });
    await acceptInvitation({ personId: nia, verifiedEmail: to }, token);
    const { data: raw } = await db().from("audit_events").select("*").eq("workspace_id", w.id).eq("kind", "share.granted");
    expect(raw).toHaveLength(1);
    expect(JSON.stringify(raw)).not.toContain("Sealed sales");
    const [line] = (await auditLog(w.actor(sara))).events.filter((e) => e.kind === "share.granted");
    expect(line.objectName).toBe("Sealed sales");
  });
  it("names the shared thing in the mail to the invited address only", async () => {
    const w = await ws(); const sara = await w.person("owner"); const m = await w.metric(sara, { name: "Weekly sales" });
    const to = address("nia");
    const sent: { to: string; subject: string; text: string }[] = [];
    await inviteAndShare(w.actor(sara), { email: to, role: "member", type: "metric", id: m.id, access: "viewer" }, async (mail) => { sent.push(mail as never); return { messageId: "x" }; });
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain("shared “Weekly sales” with you");
    expect(sent[0].subject).not.toContain("Weekly sales");
    const { data: log } = await db().from("audit_events").select("*").eq("workspace_id", w.id);
    expect(JSON.stringify(log)).not.toContain("Weekly sales");
  });
  it("drops the pending shares of an invitation that has run out", async () => {
    const w = await ws(); const sara = await w.person("owner"); const m = await w.metric(sara);
    const to = address("old");
    await inviteAndShare(w.actor(sara), { email: to, role: "member", type: "metric", id: m.id, access: "viewer" });
    const { data: inv } = await db().from("invitations").select("id").eq("email", to).single();
    const count = async () => (await db().from("invitation_shares").select("id").eq("invitation_id", inv!.id)).data!.length;
    await dropExpiredPendingShares(w.id);
    expect(await count()).toBe(1);
    await db().from("invitations").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", inv!.id);
    await dropExpiredPendingShares(w.id);
    expect(await count()).toBe(0);
  });
  it("takes back a Guest's new Share that may no longer be received once it is made", async () => {
    const w = await ws(); const sara = await w.person("owner"); const gil = await newcomer(w); const m = await w.metric(sara);
    const to = address("gil");
    const { token } = await inviteAndShare(w.actor(sara), { email: to, role: "guest", type: "metric", id: m.id, access: "viewer" });
    guestAnswers.push(true, false);
    await acceptInvitation({ personId: gil, verifiedEmail: to }, token);
    expect(await roleOf(w.id, gil)).toBe("guest");
    expect(await shareOf(w.id, m.id, gil)).toBeNull();
  });
  it("leaves a Share the Guest already had, which the accept did not make", async () => {
    const w = await ws(); const sara = await w.person("owner"); const gil = await w.person("guest"); const m = await w.metric(sara);
    const to = address("gil");
    const { token } = await inviteAndShare(w.actor(sara), { email: to, role: "guest", type: "metric", id: m.id, access: "viewer" });
    await w.share(m.id, gil);
    guestAnswers.push(true, false);
    await acceptInvitation({ personId: gil, verifiedEmail: to }, token);
    expect(await shareOf(w.id, m.id, gil)).toBe("viewer");
  });
  // Another invitation accepted between the core's read of the membership and the joining step.
  const joinsMeanwhile = (wsId: string, person: string, role: "member" | "guest") => {
    const real = db().rpc.bind(db());
    vi.spyOn(db(), "rpc").mockImplementation(((name: string, args: object) => name !== "accept_email_invitation" ? real(name as never, args as never)
      : db().from("memberships").insert({ workspace_id: wsId, user_id: person, role }).then(() => real(name as never, args as never))) as never);
  };
  it("re-checks as a Guest a person who became one while a Member invitation was being accepted", async () => {
    const w = await ws(); const sara = await w.person("owner"); const nia = await newcomer(w); const m = await w.metric(sara);
    const to = address("nia");
    const { token } = await inviteAndShare(w.actor(sara), { email: to, role: "member", type: "metric", id: m.id, access: "editor" });
    joinsMeanwhile(w.id, nia, "guest");
    guestAnswers.push(false);
    await acceptInvitation({ personId: nia, verifiedEmail: to }, token);
    expect(await roleOf(w.id, nia)).toBe("guest");
    expect(await shareOf(w.id, m.id, nia)).toBeNull();
  });
  it("does not hold a person to the Guest rule who became a Member while a Guest invitation was being accepted", async () => {
    const w = await ws(); const sara = await w.person("owner"); const nia = await newcomer(w); const m = await w.metric(sara);
    const to = address("nia");
    const { token } = await inviteAndShare(w.actor(sara), { email: to, role: "guest", type: "metric", id: m.id, access: "viewer" });
    joinsMeanwhile(w.id, nia, "member");
    guestAnswers.push(true, false);
    await acceptInvitation({ personId: nia, verifiedEmail: to }, token);
    expect(await shareOf(w.id, m.id, nia)).toBe("viewer");
  });
  const grantedLines = async (wsId: string) => ((await db().from("audit_events").select("id").eq("workspace_id", wsId).eq("kind", "share.granted")).data ?? []).length;
  // The database step that makes a Guest's Shares fails (or the process dies right before it): the Guest is in, holds no Share, and opening the invitation again finishes it.
  const failsOnce = () => {
    const real = db().rpc.bind(db());
    let broken = true;
    vi.spyOn(db(), "rpc").mockImplementation(((name: string, args: object) => name === "apply_invitation_shares" && broken
      ? (broken = false, Promise.resolve({ data: null, error: { message: "boom" } })) : real(name as never, args as never)) as never);
  };
  it("leaves a Guest no Share when making it fails, and finishes it when the invitation is opened again", async () => {
    const w = await ws(); const sara = await w.person("owner"); const gil = await newcomer(w); const m = await w.metric(sara);
    const to = address("gil");
    const { token } = await inviteAndShare(w.actor(sara), { email: to, role: "guest", type: "metric", id: m.id, access: "viewer" });
    failsOnce();
    await expect(acceptInvitation({ personId: gil, verifiedEmail: to }, token)).rejects.toThrow("could not be set up");
    expect(await roleOf(w.id, gil)).toBe("guest");
    expect(await shareOf(w.id, m.id, gil)).toBeNull();
    expect(await grantedLines(w.id)).toBe(0);
    await acceptInvitation({ personId: gil, verifiedEmail: to }, token);
    expect(await shareOf(w.id, m.id, gil)).toBe("viewer");
  });
  it("makes no Share on the retry that a Guest may not have, and leaves earlier Shares alone", async () => {
    const w = await ws(); const sara = await w.person("owner"); const gil = await w.person("guest"); const old = await w.metric(sara); const m = await w.metric(sara);
    await w.share(old.id, gil);
    const to = address("gil");
    const { token } = await inviteAndShare(w.actor(sara), { email: to, role: "guest", type: "metric", id: m.id, access: "viewer" });
    failsOnce();
    await expect(acceptInvitation({ personId: gil, verifiedEmail: to }, token)).rejects.toThrow("could not be set up");
    guestAnswers.push(false);
    await acceptInvitation({ personId: gil, verifiedEmail: to }, token);
    expect(await shareOf(w.id, m.id, gil)).toBeNull();
    expect(await shareOf(w.id, old.id, gil)).toBe("viewer");
    // Opening it once more finds nothing waiting: it is used up.
    await expect(acceptInvitation({ personId: gil, verifiedEmail: to }, token)).rejects.toThrow("does not work any more");
    expect(await shareOf(w.id, m.id, gil)).toBeNull();
  });
  const linesOf = async (wsId: string, kind: string) => ((await db().from("audit_events").select("id").eq("workspace_id", wsId).eq("kind", kind)).data ?? []).length;
  it("writes invitation.accepted in the first attempt that failed in the Shares step, and only share.granted on the retry, once however often it is opened", async () => {
    const w = await ws(); const sara = await w.person("owner"); const gil = await newcomer(w); const m = await w.metric(sara);
    const to = address("gil");
    const { token } = await inviteAndShare(w.actor(sara), { email: to, role: "guest", type: "metric", id: m.id, access: "viewer" });
    failsOnce();
    await expect(acceptInvitation({ personId: gil, verifiedEmail: to }, token)).rejects.toThrow("could not be set up");
    expect(await linesOf(w.id, "share.granted")).toBe(0);
    expect(await linesOf(w.id, "invitation.accepted")).toBe(1);
    await acceptInvitation({ personId: gil, verifiedEmail: to }, token);
    expect(await shareOf(w.id, m.id, gil)).toBe("viewer");
    expect(await linesOf(w.id, "share.granted")).toBe(1);
    expect(await linesOf(w.id, "invitation.accepted")).toBe(1);
    await expect(acceptInvitation({ personId: gil, verifiedEmail: to }, token)).rejects.toThrow("does not work any more");
    expect(await linesOf(w.id, "invitation.accepted")).toBe(1);
  });
  it("makes no Share and writes no second acceptance on the retry of an invitation that has run out, however often it is opened", async () => {
    const w = await ws(); const sara = await w.person("owner"); const gil = await newcomer(w); const m = await w.metric(sara);
    const to = address("gil");
    const { token } = await inviteAndShare(w.actor(sara), { email: to, role: "guest", type: "metric", id: m.id, access: "viewer" });
    failsOnce();
    await expect(acceptInvitation({ personId: gil, verifiedEmail: to }, token)).rejects.toThrow("could not be set up");
    await db().from("invitations").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("workspace_id", w.id);
    for (let i = 0; i < 3; i++) await expect(acceptInvitation({ personId: gil, verifiedEmail: to }, token)).rejects.toThrow("does not work any more. Ask for a new one.");
    expect(await shareOf(w.id, m.id, gil)).toBeNull();
    // The joining happened, and its one line was written by the first attempt.
    expect(await linesOf(w.id, "invitation.accepted")).toBe(1);
    expect(await linesOf(w.id, "share.granted")).toBe(0);
  });
  it("still has its one acceptance line when the retry made no Share", async () => {
    const w = await ws(); const sara = await w.person("owner"); const gil = await newcomer(w); const m = await w.metric(sara);
    const to = address("gil");
    const { token } = await inviteAndShare(w.actor(sara), { email: to, role: "guest", type: "metric", id: m.id, access: "viewer" });
    failsOnce();
    await expect(acceptInvitation({ personId: gil, verifiedEmail: to }, token)).rejects.toThrow("could not be set up");
    guestAnswers.push(false);
    await acceptInvitation({ personId: gil, verifiedEmail: to }, token);
    expect(await shareOf(w.id, m.id, gil)).toBeNull();
    expect(await linesOf(w.id, "invitation.accepted")).toBe(1);
    expect(await linesOf(w.id, "share.granted")).toBe(0);
  });
  it("does not hide the Shares error when the acceptance line cannot be written", async () => {
    const w = await ws(); const sara = await w.person("owner"); const gil = await newcomer(w); const m = await w.metric(sara);
    const to = address("gil");
    const { token } = await inviteAndShare(w.actor(sara), { email: to, role: "guest", type: "metric", id: m.id, access: "viewer" });
    failsOnce();
    const real = db().from.bind(db());
    vi.spyOn(db(), "from").mockImplementation(((t: string) => { if (t === "audit_events") throw new Error("no audit"); return real(t as never); }) as never);
    await expect(acceptInvitation({ personId: gil, verifiedEmail: to }, token)).rejects.toThrow("could not be set up");
    vi.restoreAllMocks();
    expect(await linesOf(w.id, "invitation.accepted")).toBe(0);
  });
  it("logs a Member's viewer-to-editor raise with from_role viewer", async () => {
    const w = await ws(); const sara = await w.person("owner"); const nia = await newcomer(w); const m = await w.metric(sara);
    await w.share(m.id, nia);
    const to = address("nia");
    const { token } = await inviteAndShare(w.actor(sara), { email: to, role: "member", type: "metric", id: m.id, access: "editor" });
    await acceptInvitation({ personId: nia, verifiedEmail: to }, token);
    expect(await shareOf(w.id, m.id, nia)).toBe("editor");
    // The details are sealed in the table; the Audit Log opens them for an Owner.
    const lines = (await auditLog(w.actor(sara))).events.filter((e) => e.kind === "share.granted");
    expect(lines).toHaveLength(1);
    expect((lines[0].details as { from_role?: string | null }).from_role).toBe("viewer");
  });
  it("makes no Share on the retry of a Guest who is paused by an Organisation Block", async () => {
    const w = await ws(); const sara = await w.person("owner"); const gil = await newcomer(w); const m = await w.metric(sara);
    const to = address("gil");
    const { token } = await inviteAndShare(w.actor(sara), { email: to, role: "guest", type: "metric", id: m.id, access: "viewer" });
    failsOnce();
    await expect(acceptInvitation({ personId: gil, verifiedEmail: to }, token)).rejects.toThrow("could not be set up");
    const real = db().rpc.bind(db());
    vi.spyOn(db(), "rpc").mockImplementation(((name: string, args: object) => name === "person_blocked_in" ? Promise.resolve({ data: true, error: null }) : real(name as never, args as never)) as never);
    await expect(acceptInvitation({ personId: gil, verifiedEmail: to }, token)).rejects.toThrow("paused");
    expect(await shareOf(w.id, m.id, gil)).toBeNull();
    // A block that cannot be read stops it too (fail closed).
    vi.restoreAllMocks();
    vi.spyOn(db(), "rpc").mockImplementation(((name: string, args: object) => name === "person_blocked_in" ? Promise.resolve({ data: null, error: { message: "boom" } }) : real(name as never, args as never)) as never);
    await expect(acceptInvitation({ personId: gil, verifiedEmail: to }, token)).rejects.toThrow();
    expect(await shareOf(w.id, m.id, gil)).toBeNull();
  });
  it("makes no Share through the database function once the invitation is revoked or has run out, even if the core's check passed", async () => {
    for (const how of ["revoked", "expired"] as const) {
      vi.restoreAllMocks();
      const w = await ws(); const sara = await w.person("owner"); const gil = await newcomer(w); const m = await w.metric(sara);
      const to = address("gil");
      const { token } = await inviteAndShare(w.actor(sara), { email: to, role: "guest", type: "metric", id: m.id, access: "viewer" });
      failsOnce();
      await expect(acceptInvitation({ personId: gil, verifiedEmail: to }, token)).rejects.toThrow("could not be set up");
      const { data: pending } = await db().from("invitation_shares").select("id, invitation_id").eq("workspace_id", w.id).is("applied_at", null);
      expect(pending).toHaveLength(1);
      await db().from("invitations").update(how === "revoked" ? { revoked_at: new Date().toISOString() } : { expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", pending![0].invitation_id).throwOnError();
      const { data, error } = await db().rpc("apply_invitation_shares", { p_invitation: pending![0].invitation_id, p_person: gil, p_apply: [pending![0].id] });
      expect(error).toBeNull();
      expect(data).toEqual([]);
      expect(await shareOf(w.id, m.id, gil)).toBeNull();
    }
  });
  it("logs share.granted only for Shares that stand", async () => {
    const w = await ws(); const sara = await w.person("owner"); const gil = await newcomer(w); const nia = await newcomer(w); const m = await w.metric(sara);
    const toGil = address("gil"); const toNia = address("nia");
    const a = await inviteAndShare(w.actor(sara), { email: toGil, role: "guest", type: "metric", id: m.id, access: "viewer" });
    const b = await inviteAndShare(w.actor(sara), { email: toNia, role: "guest", type: "metric", id: m.id, access: "viewer" });
    guestAnswers.push(true, false);
    await acceptInvitation({ personId: gil, verifiedEmail: toGil }, a.token);
    expect(await grantedLines(w.id)).toBe(0);
    await acceptInvitation({ personId: nia, verifiedEmail: toNia }, b.token);
    expect(await grantedLines(w.id)).toBe(1);
    // A Share the person already had is not "granted" by the invitation either.
    const had = await w.person("guest"); await w.share(m.id, had);
    const toHad = address("had");
    const c = await inviteAndShare(w.actor(sara), { email: toHad, role: "guest", type: "metric", id: m.id, access: "viewer" });
    await acceptInvitation({ personId: had, verifiedEmail: toHad }, c.token);
    expect(await grantedLines(w.id)).toBe(1);
  });
  it("answers a friendly error, not a crash, when the accept returns nothing", async () => {
    const w = await ws(); const sara = await w.person("owner"); const nia = await newcomer(w); const m = await w.metric(sara);
    const to = address("nia");
    const { token } = await inviteAndShare(w.actor(sara), { email: to, role: "member", type: "metric", id: m.id, access: "viewer" });
    const real = db().rpc.bind(db());
    vi.spyOn(db(), "rpc").mockImplementation(((name: string, args: object) => name === "accept_email_invitation" ? Promise.resolve({ data: null, error: null }) : real(name as never, args as never)) as never);
    await expect(acceptInvitation({ personId: nia, verifiedEmail: to }, token)).rejects.toThrow("Joining did not work. Try again.");
  });
});
