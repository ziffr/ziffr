// Writing one object to S3-compatible storage (GLOSSARY: Scheduled Export; spec 0132, ticket #3518; ADR 0023): AWS
// Signature Version 4, path style, sent through the outbound request guard (ADR 0007).
// SECURITY: the login is only ever the one given here. No environment variable, instance role or credential chain is
// read. Nothing the storage answers is passed on or logged; a failure is one of the fixed problems below. Private
// addresses are refused unless the Installation names the exact host; redirects are never followed.
import { createHash, createHmac } from "node:crypto";
import { outboundRequest, UPLOAD_MAX_MS } from "./outbound-request";

/** Where and with what an object is written. */
export type S3Target = { endpoint: string; region: string; bucket: string; accessKeyId: string; secretKey: string };

/** Why an object did not arrive. */
export type S3Problem = "unreachable" | "refused" | "no_bucket" | "redirect" | "storage";

/** Each problem in words that say what to do and nothing about the server or its network. */
export const S3_PROBLEM_WORDS: Record<S3Problem, string> = {
  unreachable: "Ziffr could not reach the storage. Check the address and port, and that the storage is running.",
  refused: "The storage refused the login. Check the access key and the secret, and that they may write to the bucket.",
  no_bucket: "The storage did not find the bucket. Check its name.",
  redirect: "The storage pointed somewhere else, which Ziffr does not follow. Check the endpoint and the region.",
  storage: "The storage answered with an error. Check its settings, or try again later.",
};

const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
const hmac = (key: string | Buffer, text: string) => createHmac("sha256", key).update(text, "utf8").digest();
/** RFC 3986 encoding of one part of a path, as Signature Version 4 wants it. */
const encode = (part: string) => encodeURIComponent(part).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
/** A path with each part encoded; the slashes stay. */
export const s3Path = (path: string): string => path.split("/").map(encode).join("/");

/** The Authorization header of a request (Signature Version 4, service s3, no query). Every header given is signed, with
 * the host; `headers` must hold x-amz-date and x-amz-content-sha256. */
export function s3Authorization(req: { method: string; url: URL; headers: Record<string, string>; region: string; accessKeyId: string; secretKey: string }): string {
  const headers = Object.entries({ ...req.headers, host: req.url.host })
    .map(([name, value]) => [name.toLowerCase(), value.trim().replace(/\s+/g, " ")] as const)
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const signed = headers.map(([name]) => name).join(";");
  const at = headers.find(([name]) => name === "x-amz-date")![1];
  const payload = headers.find(([name]) => name === "x-amz-content-sha256")![1];
  const scope = `${at.slice(0, 8)}/${req.region}/s3/aws4_request`;
  const canonical = [req.method, req.url.pathname, "", ...headers.map(([name, value]) => `${name}:${value}`), "", signed, payload].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", at, scope, sha256(canonical)].join("\n");
  const key = [at.slice(0, 8), req.region, "s3", "aws4_request"].reduce<string | Buffer>((k, part) => hmac(k, part), `AWS4${req.secretKey}`);
  return `AWS4-HMAC-SHA256 Credential=${req.accessKeyId}/${scope},SignedHeaders=${signed},Signature=${hmac(key, toSign).toString("hex")}`;
}

/** Writes `body` to `key` in the bucket. Null when it arrived, else the problem; "time" when `until` (ms since 1970) ended
 * the upload, or left no time for it, which says nothing about the storage. */
export async function putS3Object(target: S3Target, key: string, body: string, privateHosts: readonly string[], until = Infinity): Promise<S3Problem | "time" | null> {
  const left = until - Date.now();
  if (left <= 0) return "time";
  try {
    const url = new URL(`${target.endpoint}/${s3Path(`${target.bucket}/${key}`)}`);
    const headers: Record<string, string> = { "x-amz-date": new Date().toISOString().replace(/[-:]|\.\d{3}/g, ""), "x-amz-content-sha256": sha256(body) };
    headers.authorization = s3Authorization({ method: "PUT", url, headers, region: target.region, accessKeyId: target.accessKeyId, secretKey: target.secretKey });
    // Ten seconds and a second for every 100 kB, so a slow line still gets a large file across.
    const answer = await outboundRequest(url, { method: "PUT", body, headers, privateHosts, maxBytes: 4096, uploadDeadlineMs: Math.min(10_000 + Buffer.byteLength(body) / 100, UPLOAD_MAX_MS, left) });
    if (answer.status >= 200 && answer.status < 300) return null;
    if (answer.status >= 300 && answer.status < 400) return "redirect";
    if (answer.status === 401 || answer.status === 403) return "refused";
    return answer.status === 404 ? "no_bucket" : "storage";
  } catch {
    // The timer may fire a few milliseconds early.
    return Date.now() >= until - 50 ? "time" : "unreachable";
  }
}
