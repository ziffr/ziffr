// Invite and share in one step (ticket #2942), against the real database and Mailpit: the pending share of an invitation is made with it, applied in the
// same transaction as the membership when it is accepted, and never otherwise.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { acceptInvitation, inviteAndShare, revokeInvitation } from "./invitations";
import { dropExpiredPendingShares, pendingShares, recheckGuestShares, withdrawPendingShare } from "./invitation-shares";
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
  it("still checks the other Shares when one cannot be removed, and says so", async () => {
    const w = await ws(); const sara = await w.person("owner"); const gil = await w.person("guest"); const one = await w.metric(sara); const two = await w.metric(sara);
    await w.share(one.id, gil); await w.share(two.id, gil);
    const real = db().from.bind(db());
    let broken = 1;
    vi.spyOn(db(), "from").mockImplementation(((t: string) => {
      if (t !== "shares" || broken-- <= 0) return real(t as never);
      const q = { eq: () => q, then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve({ error: { message: "boom" } }).then(ok, no) };
      return { delete: () => q };
    }) as never);
    guestAnswers.push(false, false);
    await expect(recheckGuestShares(w.id, gil, [{ type: "metric", id: one.id }, { type: "metric", id: two.id }])).rejects.toThrow("A share could not be taken back.");
    vi.restoreAllMocks();
    expect(await shareOf(w.id, one.id, gil)).toBe("viewer");
    expect(await shareOf(w.id, two.id, gil)).toBeNull();
  });
});
