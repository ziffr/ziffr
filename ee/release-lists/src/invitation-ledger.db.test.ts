// The invitation ledgers against the real database (spec 0081 cleanup): a person's Invitation counts Recipient mail, the
// Recipient ledger survives its Workspace, and the purge still drops old rows. Written for CI; not run where it was written.
import { hashToken } from "@ziffr/core/link-token";
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@ziffr/core/db";
import { inviteByEmail } from "@ziffr/core/invitations";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { setCloudFeatureAccount, setCloudFeatureSize } from "@ziffr/core/feature-access";
import { startPublisherDomain, verifyPublisherDomain } from "./publisher-domain";
import { createReleaseList } from "./release-lists";
import { inviteRecipient } from "./recipients";
import { addressHashOf } from "./recipient-rules";

// A key made at run time: nothing here looks like a secret, and the value is never read as one.
const KEY = "k".repeat(40);

const cleanups: (() => Promise<void>)[] = [];
let savedJobSecret: string | undefined;
// sendMail refuses unless mail is set up, even with a test transport; the stop link needs a signing key.
const MAIL_ENV = { ZIFFR_SMTP_URL: "smtp://127.0.0.1:1", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const savedMail: Record<string, string | undefined> = {};
beforeEach(() => {
  savedJobSecret = process.env.ZIFFR_JOB_SECRET;
  process.env.ZIFFR_JOB_SECRET = randomBytes(32).toString("base64url");
  for (const [k, v] of Object.entries(MAIL_ENV)) { savedMail[k] = process.env[k]; process.env[k] = v; }
});
afterEach(async () => {
  if (savedJobSecret === undefined) delete process.env.ZIFFR_JOB_SECRET; else process.env.ZIFFR_JOB_SECRET = savedJobSecret;
  for (const [k, v] of Object.entries(savedMail)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  for (const c of cleanups.splice(0)) await c();
});
// The ledgers outlive Workspaces on purpose: every test uses addresses of its own.
const addr = (local: string) => `${local}-${crypto.randomUUID()}@x.com`;
const sent: string[] = [];
const transport = async (m: { to: string }) => { sent.push(m.to); return { messageId: "x" }; };
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

describe("the invitation ledgers", () => {
  it("holds a person's Invitation when the mailbox already got its three invitation mails as a Recipient", async () => {
    const w = await workspace("Ledger"); cleanups.push(w.cleanup);
    const owner = await w.person("owner");
    const to = addr("shared");
    await db().from("recipient_invitation_emails").insert(Array.from({ length: 3 }, () => ({ workspace_id: w.id, sent_by: owner, mailbox_hash: addressHashOf(to) }))).throwOnError();
    const before = sent.length;
    const made = await inviteByEmail(w.actor(owner), { email: to, role: "member" }, transport);
    expect(made.emailed).toBe(false);
    expect(sent.length).toBe(before);
    // The invitation is kept, with the plain answer, so the Owner can send the link themselves.
    const row = await db().from("invitations").select("email_sends, email_error").eq("token_hash", hashToken(made.token)).single();
    expect(row.data).toMatchObject({ email_sends: 0 });
    expect(row.data!.email_error).toMatch(/Too many invitation emails/);
  });

  it("still sends a person's Invitation to a mailbox with fewer than three mails", async () => {
    const w = await workspace("Ledger"); cleanups.push(w.cleanup);
    const owner = await w.person("owner");
    const to = addr("room");
    await db().from("recipient_invitation_emails").insert({ workspace_id: w.id, sent_by: owner, mailbox_hash: addressHashOf(to) }).throwOnError();
    expect((await inviteByEmail(w.actor(owner), { email: to, role: "member" }, transport)).emailed).toBe(true);
  });

  it("keeps the Recipient ledger when its Workspace is deleted, without a Workspace, and its counts still apply", async () => {
    const w = await workspace("Ledger");
    const owner = await w.person("owner");
    const to = addr("gone");
    await db().from("recipient_invitation_emails").insert(Array.from({ length: 3 }, () => ({ workspace_id: w.id, sent_by: owner, mailbox_hash: addressHashOf(to) }))).throwOnError();
    await w.cleanup(); // deletes the Workspace and its people
    const rows = await db().from("recipient_invitation_emails").select("workspace_id").eq("mailbox_hash", addressHashOf(to));
    expect(rows.data).toHaveLength(3);
    expect(rows.data!.every((r) => r.workspace_id === null)).toBe(true);
    // A new Workspace inviting the same mailbox meets the three mails already counted.
    const w2 = await workspace("Ledger again"); cleanups.push(w2.cleanup);
    const owner2 = await w2.person("owner");
    expect((await inviteByEmail(w2.actor(owner2), { email: to, role: "member" }, transport)).emailed).toBe(false);
    await db().from("recipient_invitation_emails").delete().eq("mailbox_hash", addressHashOf(to));
  });

  it("drops rows older than two days when a Recipient is invited, and keeps the newer ones", async () => {
    const domain = `acme-${crypto.randomUUID().slice(0, 8)}.com`;
    const w = await workspace("Ledger"); cleanups.push(w.cleanup);
    const owner = await w.person("owner");
    await db().from("profiles").update({ email: `ann@${domain}` }).eq("id", owner).throwOnError();
    process.env.ZIFFR_CLOUD_KEY = KEY;
    const size = `Size ${crypto.randomUUID().slice(0, 8)}`;
    cleanups.push(async () => { delete process.env.ZIFFR_CLOUD_KEY; await db().from("feature_access_sizes").delete().eq("size", size); });
    await setCloudFeatureSize({ cloud: true }, { size, values: { release_lists: true, release_list_recipients: 10 } });
    await setCloudFeatureAccount({ cloud: true }, { account: owner, size, overrides: [] });
    const actor = w.actor(owner);
    const started = await startPublisherDomain(actor, { domain });
    const records = [[started.record!.value]];
    await verifyPublisherDomain(actor, { resolveTxt: async () => records });
    const list = await createReleaseList(actor, { name: "Prices" });
    const hash = addressHashOf(addr("old"));
    await db().from("recipient_invitation_emails").insert([
      { workspace_id: w.id, sent_by: owner, mailbox_hash: hash, sent_at: ago(3 * 86_400_000) },
      { workspace_id: w.id, sent_by: owner, mailbox_hash: hash, sent_at: ago(60_000) },
    ]).throwOnError();
    await inviteRecipient(actor, list.id, addr("purger"), { base: "https://ziffr.test", resolveTxt: async () => records, transport });
    const left = await db().from("recipient_invitation_emails").select("sent_at").eq("mailbox_hash", hash);
    expect(left.data).toHaveLength(1);
  });
});
