// Checking a message of Amazon SNS (ticket #2945): the configured topic's host, and a signature under a certificate.
import { execFileSync } from "node:child_process";
import { createSign } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { certAddressAllowed, parseSnsMessage, sesTopic, snsSignatureHolds, snsSignedText, type SnsMessage } from "./sns-message";
import { blockedByNotification } from "./ses-feedback";

const topic = sesTopic("arn:aws:sns:eu-central-1:123456789012:ziffr-mail")!;
let dir = "";
let key = "";
let certificate = "";

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "sns-"));
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=sns.amazonaws.com", "-keyout", join(dir, "k.pem"), "-out", join(dir, "c.pem")], { stdio: "ignore" });
  key = readFileSync(join(dir, "k.pem"), "utf8");
  certificate = readFileSync(join(dir, "c.pem"), "utf8");
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const unsigned = { Type: "Notification", MessageId: "m1", TopicArn: topic.arn, Message: "{}", Timestamp: "2026-12-13T10:00:00.000Z", SignatureVersion: "2", SigningCertURL: `https://${topic.host}/SimpleNotificationService-abc.pem`, Signature: "" } as const;
const signed = (m: SnsMessage): SnsMessage => ({ ...m, Signature: createSign(m.SignatureVersion === "2" ? "RSA-SHA256" : "RSA-SHA1").update(snsSignedText(m), "utf8").sign(key, "base64") });

describe("the configured topic", () => {
  it("names the one SNS host of its region", () => {
    expect(topic.host).toBe("sns.eu-central-1.amazonaws.com");
    expect(sesTopic("arn:aws-cn:sns:cn-north-1:123456789012:t")?.host).toBe("sns.cn-north-1.amazonaws.com.cn");
    for (const bad of [undefined, "", "arn:aws:sqs:eu-central-1:123456789012:q", "arn:aws:sns:evil.test/:123456789012:t", "arn:aws:sns:eu-central-1:1:t"]) expect(sesTopic(bad)).toBeNull();
  });

  it("takes a certificate from that host only, in the one shape", () => {
    expect(certAddressAllowed(unsigned.SigningCertURL, topic)).toBe(true);
    for (const bad of [
      "http://sns.eu-central-1.amazonaws.com/SimpleNotificationService-abc.pem",
      "https://sns.us-east-1.amazonaws.com/SimpleNotificationService-abc.pem",
      "https://sns.eu-central-1.amazonaws.com.evil.test/SimpleNotificationService-abc.pem",
      "https://evil.test@sns.eu-central-1.amazonaws.com/SimpleNotificationService-abc.pem",
      "https://sns.eu-central-1.amazonaws.com:8443/SimpleNotificationService-abc.pem",
      "https://sns.eu-central-1.amazonaws.com/SimpleNotificationService-abc.pem?x=1",
      "https://sns.eu-central-1.amazonaws.com/SimpleNotificationService-/../x.pem",
      "https://s3.amazonaws.com/bucket/SimpleNotificationService-abc.pem",
    ]) expect(certAddressAllowed(bad, topic)).toBe(false);
  });
});

describe("the signature", () => {
  it("holds for both versions and no longer once anything changed", () => {
    for (const version of ["1", "2"] as const) {
      const m = signed({ ...unsigned, SignatureVersion: version, Subject: "s" });
      expect(snsSignatureHolds(m, certificate)).toBe(true);
      for (const changed of [{ Message: "{ }" }, { TopicArn: `${topic.arn}x` }, { Subject: "t" }, { Timestamp: "2026-12-13T11:00:00.000Z" }, { MessageId: "m2" }]) expect(snsSignatureHolds({ ...m, ...changed }, certificate)).toBe(false);
    }
    expect(snsSignatureHolds(signed(unsigned), "not a certificate")).toBe(false);
  });

  it("reads only a body shaped like a message", () => {
    expect(parseSnsMessage(JSON.stringify(signed(unsigned)))?.MessageId).toBe("m1");
    for (const bad of ["", "[]", "null", "{", JSON.stringify({ ...unsigned, Type: "Other" }), JSON.stringify({ ...unsigned, Message: 1 }), JSON.stringify({ ...unsigned, SignatureVersion: "3" }), JSON.stringify({ ...unsigned, Type: "SubscriptionConfirmation" })]) expect(parseSnsMessage(bad)).toBeNull();
  });
});

describe("what a notification blocks", () => {
  const recipients = [{ emailAddress: "Ann <ann@acme.test>" }, { emailAddress: "bob@acme.test" }, { emailAddress: "not an address" }, {}];
  it("permanent bounces and reports of spam, in both of SES's forms", () => {
    for (const name of ["notificationType", "eventType"]) {
      expect(blockedByNotification(JSON.stringify({ [name]: "Bounce", bounce: { bounceType: "Permanent", bouncedRecipients: recipients } }))).toEqual({ reason: "bounce", addresses: ["ann@acme.test", "bob@acme.test"], sentId: null });
      expect(blockedByNotification(JSON.stringify({ [name]: "Complaint", complaint: { complainedRecipients: recipients.slice(0, 1) } }))).toEqual({ reason: "complaint", addresses: ["ann@acme.test"], sentId: null });
    }
  });

  it("the id of the mail it speaks of, only in SES's shape", () => {
    const sentId = (messageId: unknown) => blockedByNotification(JSON.stringify({ notificationType: "Bounce", mail: { messageId }, bounce: { bounceType: "Permanent", bouncedRecipients: recipients } }))?.sentId;
    expect(sentId("0102018f2a3b4c5d-1a2b3c4d-000000")).toBe("0102018f2a3b4c5d-1a2b3c4d-000000");
    for (const bad of ["short", "x".repeat(101), "0102018f2a3b4c5d,other.eq.1", 12345678901234567890]) expect(sentId(bad)).toBeNull();
  });

  it("nothing for a temporary bounce, a report taken back, a delivery or nonsense", () => {
    for (const n of [
      { notificationType: "Bounce", bounce: { bounceType: "Transient", bouncedRecipients: recipients } },
      { notificationType: "Bounce", bounce: { bounceType: "Undetermined", bouncedRecipients: recipients } },
      { notificationType: "Complaint", complaint: { complaintFeedbackType: "not-spam", complainedRecipients: recipients } },
      { notificationType: "Delivery" }, { notificationType: "Bounce", bounce: { bounceType: "Permanent", bouncedRecipients: "x" } }, null,
    ]) expect(blockedByNotification(JSON.stringify(n))).toBeNull();
    expect(blockedByNotification("Successfully validated SNS topic.")).toBeNull();
  });
});
