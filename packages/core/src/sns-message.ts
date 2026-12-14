// Checking a message of Amazon SNS (ticket #2945; GLOSSARY: Mail Block). The address that takes these is open to anyone,
// so nothing in a message counts until its signature holds under a certificate from Amazon's own SNS host, it names the
// one configured topic, and it is recent. No address a message carries is ever fetched as it is: the certificate's host
// is derived from the configured topic, and the confirmation address is built here.
import { createVerify, X509Certificate } from "node:crypto";

/** The configured topic: its ARN and the one host of SNS in its region. */
export type SesTopic = { arn: string; host: string };

/** The topic a setting names, or null when it is not a topic ARN. */
export function sesTopic(arn: string | undefined): SesTopic | null {
  const found = /^arn:(aws|aws-cn|aws-us-gov):sns:([a-z]{2}(?:-[a-z]{1,20}){1,3}-\d{1,2}):\d{12}:[A-Za-z0-9_-]{1,256}$/.exec(String(arn ?? "").trim());
  return found ? { arn: found[0], host: `sns.${found[2]}.amazonaws.com${found[1] === "aws-cn" ? ".cn" : ""}` } : null;
}

/** A message as SNS posts it, every field a string of a sensible length. */
export type SnsMessage = {
  Type: "Notification" | "SubscriptionConfirmation" | "UnsubscribeConfirmation";
  MessageId: string; TopicArn: string; Message: string; Timestamp: string;
  Signature: string; SignatureVersion: "1" | "2"; SigningCertURL: string;
  Subject?: string; Token?: string; SubscribeURL?: string;
};

/** The message a request body holds, or null when it has not the shape of one. */
export function parseSnsMessage(body: string): SnsMessage | null {
  let raw: unknown;
  try { raw = JSON.parse(body); } catch { return null; }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const m = raw as Record<string, unknown>;
  const text = (name: string, max: number) => typeof m[name] === "string" && (m[name] as string).length <= max;
  if (!["Notification", "SubscriptionConfirmation", "UnsubscribeConfirmation"].includes(m.Type as string)) return null;
  if (!["1", "2"].includes(m.SignatureVersion as string)) return null;
  if (!text("MessageId", 200) || !m.MessageId || !text("TopicArn", 400) || !text("Message", 400_000) || !text("Timestamp", 40) || !text("Signature", 1000) || !text("SigningCertURL", 300)) return null;
  if (m.Subject !== undefined && m.Subject !== null && !text("Subject", 200)) return null;
  if (m.Type !== "Notification" && (!text("Token", 600) || !text("SubscribeURL", 1500))) return null;
  return m as unknown as SnsMessage;
}

/** Whether the certificate address is one of the topic's own SNS host, in the one shape SNS uses. */
export function certAddressAllowed(address: string, topic: SesTopic): boolean {
  // Compared as written, not as parsed: nothing a URL parser would forgive (ports, user names, "..", "%2f") passes.
  const prefix = `https://${topic.host}/SimpleNotificationService-`;
  return address.startsWith(prefix) && /^[A-Za-z0-9]{1,100}\.pem$/.test(address.slice(prefix.length));
}

/** The words SNS signs for this message. */
export function snsSignedText(m: SnsMessage): string {
  const names = m.Type === "Notification" ? ["Message", "MessageId", "Subject", "Timestamp", "TopicArn", "Type"] : ["Message", "MessageId", "SubscribeURL", "Timestamp", "Token", "TopicArn", "Type"];
  return names.map((name) => { const value = (m as Record<string, unknown>)[name]; return typeof value === "string" ? `${name}\n${value}\n` : ""; }).join("");
}

/** Whether the message's signature holds under this certificate (PEM). */
export function snsSignatureHolds(m: SnsMessage, certificate: string): boolean {
  try {
    const cert = new X509Certificate(certificate);
    const verify = createVerify(m.SignatureVersion === "2" ? "RSA-SHA256" : "RSA-SHA1");
    verify.update(snsSignedText(m), "utf8");
    return verify.verify(cert.publicKey, m.Signature, "base64");
  } catch {
    return false;
  }
}
