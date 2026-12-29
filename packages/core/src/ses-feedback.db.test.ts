// Mail Blocks against the database (ticket #2945): what a signed SNS call does, what is then not sent, what still is,
// who sees it and who lifts it.
import { execFileSync } from "node:child_process";
import { createSign, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mailDeletionCancelledByAdmin } from "./account-deletion-mail";
import { sendAuthEmail } from "./auth-email";
import { db } from "./db";
import { inviteByEmail } from "./invitations";
import { MAIL_NOT_ARRIVING, MailBlocked, mailBlocked, sendDelivery, sendMail, type OutgoingMail } from "./mail";
import { handleSesCall, liftMailBlock, peopleMailDoesNotReach } from "./ses-feedback";
import { sesTopic, snsSignedText, type SnsMessage } from "./sns-message";
import { installationAdmin, SIGNED_IN, workspace } from "./test/db-fixtures";

const topic = sesTopic("arn:aws:sns:eu-central-1:123456789012:ziffr-mail")!;
let dir = "";
let key = "";
let certificate = "";
const asked: string[] = [];
const fetcher = async (address: string) => { asked.push(address); return certificate; };
const cleanups: (() => Promise<unknown>)[] = [];
// A mail server "in effect", so that sendMail hands mail to the transport of the test; nothing connects anywhere.
const env = { ...process.env };

beforeAll(() => {
  Object.assign(process.env, { ZIFFR_SES_SNS_TOPIC_ARN: topic.arn, ZIFFR_SMTP_URL: "smtp://127.0.0.1:1", ZIFFR_MAIL_FROM: "z@example.test", ZIFFR_SITE_URL: "https://app.example.test" });
  dir = mkdtempSync(join(tmpdir(), "sns-"));
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=sns.amazonaws.com", "-keyout", join(dir, "k.pem"), "-out", join(dir, "c.pem")], { stdio: "ignore" });
  key = readFileSync(join(dir, "k.pem"), "utf8");
  certificate = readFileSync(join(dir, "c.pem"), "utf8");
});
afterAll(async () => {
  process.env = env;
  rmSync(dir, { recursive: true, force: true });
  await db().from("mail_blocks").delete().neq("address_hash", "");
  await db().from("mail_feedback_seen").delete().neq("message_id", "");
  for (const c of cleanups.reverse()) await c();
});

function call(fields: Partial<SnsMessage>): string {
  const m = { Type: "Notification", MessageId: randomUUID(), TopicArn: topic.arn, Message: "{}", Timestamp: new Date().toISOString(), SignatureVersion: "2", SigningCertURL: `https://${topic.host}/SimpleNotificationService-abc.pem`, Signature: "", ...fields } as SnsMessage;
  return JSON.stringify({ ...m, Signature: createSign("RSA-SHA256").update(snsSignedText(m), "utf8").sign(key, "base64") });
}
const bounce = (address: string, bounceType = "Permanent", sentId?: string) => call({ Message: JSON.stringify({ notificationType: "Bounce", ...(sentId ? { mail: { messageId: sentId } } : {}), bounce: { bounceType, bouncedRecipients: [{ emailAddress: address }] } }) });
const complaint = (address: string, sentId?: string) => call({ Message: JSON.stringify({ eventType: "Complaint", ...(sentId ? { mail: { messageId: sentId } } : {}), complaint: { complainedRecipients: [{ emailAddress: address }] } }) });
const address = () => `${randomUUID().slice(0, 8)}@blocks.test`;

const sent: string[] = [];
const transport = async (m: OutgoingMail) => { sent.push(m.to); return { messageId: "m" }; };
const mail = (to: string) => ({ to, subject: "s", text: "t" });

describe("a call of SNS", () => {
  it("blocks on a permanent bounce, not on a temporary one", async () => {
    const [gone, full] = [address(), address()];
    expect(await handleSesCall(bounce(gone), topic, { fetcher })).toBe("ok");
    expect(await handleSesCall(bounce(full, "Transient"), topic, { fetcher })).toBe("ok");
    expect(await mailBlocked(gone.toUpperCase())).toBe(true);
    expect(await mailBlocked(full)).toBe(false);
    // Another tag may well arrive after a bounce.
    expect(await mailBlocked(gone.replace("@", "+news@"))).toBe(false);
  });

  it("blocks every spelling of a mailbox that reported a mail as spam", async () => {
    const who = address();
    await handleSesCall(complaint(who), topic, { fetcher });
    expect(await mailBlocked(who.replace("@", "+other@"))).toBe(true);
    const { data } = await db().from("mail_blocks").select("*");
    expect(JSON.stringify(data)).not.toContain("blocks.test");
  });

  it("does nothing for another topic, a wrong signature, an old message or another certificate address", async () => {
    const who = address();
    const good = JSON.parse(bounce(who));
    const before = asked.length;
    const other = sesTopic("arn:aws:sns:eu-central-1:123456789012:other")!;
    expect(await handleSesCall(JSON.stringify(good), other, { fetcher })).toBe("refused");
    expect(await handleSesCall(JSON.stringify({ ...good, SigningCertURL: "https://evil.test/SimpleNotificationService-abc.pem" }), topic, { fetcher })).toBe("refused");
    expect(await handleSesCall(JSON.stringify(good), topic, { fetcher, now: Date.now() + 2 * 3_600_000 })).toBe("refused");
    expect(asked.length).toBe(before);
    expect(await handleSesCall(JSON.stringify({ ...good, Message: good.Message.replace(who, address()) }), topic, { fetcher })).toBe("refused");
    expect(await mailBlocked(who)).toBe(false);
  });

  it("acts once: the same message sent again does not undo a lift", async () => {
    const who = address();
    const body = bounce(who);
    await handleSesCall(body, topic, { fetcher });
    await db().from("mail_blocks").delete().neq("address_hash", "");
    expect(await handleSesCall(body, topic, { fetcher })).toBe("ok");
    expect(await mailBlocked(who)).toBe(false);
  });

  it("confirms a subscription of the topic at its own SNS host, never at the address it names", async () => {
    asked.length = 0;
    expect(await handleSesCall(call({ Type: "SubscriptionConfirmation", Token: "abc123", SubscribeURL: "https://evil.test/confirm" }), topic, { fetcher })).toBe("ok");
    expect(asked.at(-1)).toBe(`https://${topic.host}/?Action=ConfirmSubscription&TopicArn=${encodeURIComponent(topic.arn)}&Token=abc123`);
    expect(asked.some((a) => a.includes("evil"))).toBe(false);
  });
});

describe("a blocked address", () => {
  it("still gets the mails about its own account's deletion", async () => {
    const who = address();
    const w = await workspace("Blocked and leaving");
    cleanups.push(w.cleanup);
    const me = await w.person("owner");
    await db().from("profiles").update({ email: who }).eq("id", me).throwOnError();
    await handleSesCall(complaint(who), topic, { fetcher });
    sent.length = 0;
    expect(await mailDeletionCancelledByAdmin(me, transport)).toBe(true);
    expect(sent).toEqual([who]);
  });

  it("gets no mail, and still gets the sign-in email it asked for", async () => {
    const who = address();
    await handleSesCall(complaint(who), topic, { fetcher });
    sent.length = 0;
    // Mail of no Workspace is refused, never reported as sent.
    await expect(sendMail(mail(who), null, transport)).rejects.toBeInstanceOf(MailBlocked);
    expect(sent).toEqual([]);
    await sendAuthEmail({ user: { email: who }, email_data: { email_action_type: "magiclink", token_hash: "a".repeat(32), redirect_to: "https://app.example.test/auth/callback" } }, transport);
    expect(sent).toEqual([who]);
  });

  it("is named to the Workspace whose mail caused it, and to no other: theirs looks sent", async () => {
    const [mine, theirs] = [await workspace("Own"), await workspace("Foreign")];
    cleanups.push(mine.cleanup, theirs.cleanup);
    const [who, fine] = [address(), address()];
    const sentId = `0100${randomUUID()}-000000`;
    await sendMail(mail(who), mine.id, async () => ({ messageId: "m", providerId: sentId }));
    await handleSesCall(complaint(who, sentId), topic, { fetcher });
    const delivery = async (w: typeof mine, email: string) => {
      const person = await w.person("member", { email });
      const { data } = await db().from("deliveries").insert({ connector: "email", recipient_id: person, sender_id: null, kind: "notice", workspace_id: w.id, subject: "s", body: "t", mail_state: "queued" }).select("id").single().throwOnError();
      const result = await sendDelivery(data!.id as number, transport);
      const row = (await db().from("deliveries").select("mail_state, last_error, attempts").eq("id", data!.id).single().throwOnError()).data;
      return { result, ...row };
    };
    const invite = async (w: typeof mine) => {
      const actor = { personId: await w.person("owner"), workspaceId: w.id, role: "owner" as const };
      const { emailed } = await inviteByEmail(actor, { email: who, role: "member" }, transport);
      const row = (await db().from("invitations").select("email_error").eq("workspace_id", w.id).eq("email", who).single().throwOnError()).data!;
      return { emailed, ...row };
    };
    sent.length = 0;
    expect(await invite(mine)).toEqual({ emailed: false, email_error: MAIL_NOT_ARRIVING });
    expect(await invite(theirs)).toEqual({ emailed: true, email_error: null });
    expect(sent).toEqual([]);
    sent.length = 0;
    expect(await delivery(mine, who)).toMatchObject({ mail_state: "failed", last_error: MAIL_NOT_ARRIVING });
    await expect(sendMail(mail(who), mine.id, transport)).rejects.toBeInstanceOf(MailBlocked);
    expect(sent).toEqual([]);
    // The same address and one that is fine, from the other Workspace: no difference but what is handed over.
    expect(await delivery(theirs, who.replace("@", "+x@"))).toEqual(await delivery(theirs, fine));
    expect(await sendMail(mail(who), theirs.id, transport)).toEqual(expect.any(String));
    expect(sent).toEqual([fine]);
    expect(await peopleMailDoesNotReach({ personId: await theirs.person("owner"), workspaceId: theirs.id, role: "owner" })).toEqual([]);
  });

  it("is shown only to the Workspace whose mail caused it, and lifted by an Installation Admin only", async () => {
    const [mine, theirs] = [await workspace("Blocks"), await workspace("Other")];
    cleanups.push(mine.cleanup, theirs.cleanup);
    const who = address();
    const boss = await mine.person("owner");
    const reached = await mine.person("member", { email: who });
    const outsider = await mine.contact({ email: who });
    // The other Workspace types the same address in as a Contact, to probe it.
    const other = await theirs.person("owner");
    const probe = await theirs.contact({ email: who });
    const sentId = `0100${randomUUID()}-000000`;
    await sendMail(mail(who), mine.id, async () => ({ messageId: "m", providerId: sentId }));
    await handleSesCall(bounce(who, "Permanent", sentId), topic, { fetcher });
    const owner = { personId: boss, workspaceId: mine.id, role: "owner" as const };
    const otherOwner = { personId: other, workspaceId: theirs.id, role: "owner" as const };
    expect((await peopleMailDoesNotReach(owner)).sort()).toEqual([reached, outsider].sort());
    expect(await peopleMailDoesNotReach({ ...owner, role: "member" })).toEqual([]);
    expect(probe).toBeTruthy();
    expect(await peopleMailDoesNotReach(otherOwner)).toEqual([]);
    await expect(liftMailBlock({ personId: boss, ...SIGNED_IN }, who)).rejects.toThrow();
    expect(await mailBlocked(who)).toBe(true);
    const admin = await installationAdmin();
    cleanups.push(admin.cleanup);
    expect(await liftMailBlock(admin.actor, who.toUpperCase())).toBe(true);
    expect(await mailBlocked(who)).toBe(false);
    expect(await liftMailBlock(admin.actor, who)).toBe(false);
  });
});
