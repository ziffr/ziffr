// View Link and Invitation secrets are stored hashed (ticket #2088), against the real database: opening and accepting go
// by the hash, the plain column stays empty, and an insert that still carries a plain secret is turned into its hash.
import { createHash, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { createDashboard } from "./dashboards";
import { acceptInvitation, createInviteLink, invitationFor, inviteByEmail, resendInvitation } from "./invitations";
import type { MailTransport } from "./mail";
import { hashToken } from "./link-token";
import { createViewLink, listViewLinks, openViewLink } from "./view-links";
import { workspace } from "./test/db-fixtures";

const SETTINGS = { ZIFFR_SMTP_URL: "smtp://127.0.0.1:1", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const saved: Record<string, string | undefined> = {};
beforeAll(() => { for (const [k, v] of Object.entries(SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; } });
afterAll(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

describe("link secrets stored hashed", () => {
  it("hashes like the database does", () => {
    expect(hashToken("abc")).toBe(createHash("sha256").update("abc").digest("hex"));
  });

  it("a View Link opens by its hash, is stored without the secret and is listed without it", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner"); const owner = w.actor(sara);
    const dash = await createDashboard(owner, "Board");
    const token = await createViewLink(owner, "dashboard", dash, { label: "Board", expires: inDays(5), frozen: false });
    const { data: row } = await db().from("view_links").select("token, token_hash").eq("workspace_id", w.id).single();
    expect(row).toEqual({ token: null, token_hash: hashToken(token) });
    expect(await openViewLink(token)).not.toBeNull();
    expect(await openViewLink(hashToken(token))).toBeNull();
    expect(await openViewLink("x".repeat(43))).toBeNull();
    expect(JSON.stringify(await listViewLinks(owner, "dashboard", dash))).not.toContain(token);
  });

  it("a plain secret inserted by an older server is stored as its hash only", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const dash = await createDashboard(w.actor(sara), "Board");
    const plain = `legacy-${randomUUID()}`;
    const { error } = await db().from("view_links").insert({ workspace_id: w.id, token: plain, object_type: "dashboard", object_id: dash, created_by: sara, expires_at: inDays(3), frozen: null, label: "" });
    expect(error).toBeNull();
    const { data } = await db().from("view_links").select("token, token_hash").eq("workspace_id", w.id).single();
    expect(data).toEqual({ token: null, token_hash: hashToken(plain) });
    expect(await openViewLink(plain)).not.toBeNull();
  });

  it("an invitation is accepted by its hash; the plain column stays empty", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const joiner = await w.person("guest");
    await db().from("memberships").delete().eq("workspace_id", w.id).eq("user_id", joiner);
    const mail = (await inviteByEmail(w.actor(sara), { email: "hashed@example.test", role: "member" }, undefined, false)).token;
    const link = await createInviteLink(w.actor(sara), "member");
    const { data: rows } = await db().from("invitations").select("token, token_hash").eq("workspace_id", w.id);
    expect(rows!.map((r) => r.token)).toEqual([null, null]);
    expect(rows!.map((r) => r.token_hash).sort()).toEqual([hashToken(mail), hashToken(link)].sort());
    expect(await invitationFor(hashToken(link))).toBeNull();
    expect(await invitationFor(link)).toMatchObject({ usable: true });
    await expect(acceptInvitation({ personId: joiner, verifiedEmail: "hashed@example.test" }, hashToken(mail))).rejects.toThrow();
    await expect(acceptInvitation({ personId: joiner, verifiedEmail: "hashed@example.test" }, mail)).resolves.toBe(w.id);
  });

  it("an emailed invitation carries a working link, and a resend carries a new one that replaces it", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const sent: string[] = [];
    const transport: MailTransport = async (mail) => { sent.push(String(mail.text)); return { messageId: "m" }; };
    const first = await inviteByEmail(w.actor(sara), { email: "resent@example.test", role: "member" }, transport);
    expect(first.emailed).toBe(true);
    const linkIn = (text: string) => text.match(/\/invite\/([A-Za-z0-9_-]+)/)![1];
    expect(linkIn(sent[0])).toBe(first.token);
    const { data: inv } = await db().from("invitations").select("id").eq("workspace_id", w.id).single();
    await db().from("invitations").update({ email_sent_at: new Date(Date.now() - 120_000).toISOString() }).eq("id", inv!.id);
    await resendInvitation(w.actor(sara), inv!.id as number, transport);
    const again = linkIn(sent[1]);
    expect(again).not.toBe(first.token);
    expect(await invitationFor(first.token)).toBeNull();
    expect(await invitationFor(again)).toMatchObject({ usable: true, forEmail: "resent@example.test" });
  });
});
