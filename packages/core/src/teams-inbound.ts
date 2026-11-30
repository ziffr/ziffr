// Receiving from Microsoft Teams (spec 0076, ticket #1507; GLOSSARY: Connector). The Bot Connector signs every
// request with a token; it is checked as Microsoft documents it before anything of the request is read. Each activity
// is then claimed once, before anything else, so a repeated one changes nothing. Nothing is done with an activity
// yet: only a hash of its ids is kept, for 31 days. The token covers the sender, the bot and the service address,
// not the body, so what an activity says is only as trustworthy as the connection it came over.
import { createHash, createPublicKey, verify } from "node:crypto";
import { db } from "./db";
import { teamsAppNow, teamsSigningKey } from "./teams-api";

/** The largest request the bot takes. */
export const MAX_TEAMS_BYTES = 256 * 1024;

/** How far the clocks of Microsoft and this server may differ, in seconds. */
export const TEAMS_SKEW_SECONDS = 300;

/** Who signs the Bot Connector's tokens. */
export const TEAMS_ISSUER = "https://api.botframework.com";

/** How long a claimed activity is remembered. */
export const TEAMS_ACTIVITIES_KEPT_DAYS = 31;

/** A request the Bot Connector signed for this bot: the service address its token names. Only teamsRequestToken
 * makes one. */
export type TeamsRequest = { serviceUrl: string };

/** One part of a token as a JSON object, or null. */
function part(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(text, "base64url").toString("utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The request behind an Authorization header, when the header carries a token the Bot Connector signed for this bot
 * and the token is current; null for anything else, and while Teams is off. */
export async function teamsRequestToken(authorization: string | null, now = Date.now()): Promise<TeamsRequest | null> {
  const app = await teamsAppNow();
  if (!app || !authorization || authorization.length > 8_192) return null;
  const found = /^Bearer ([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(authorization);
  if (!found) return null;
  const [, head, body, signature] = found;
  const header = part(head);
  const claims = part(body);
  // The algorithm is named here, never taken from the token.
  if (!header || !claims || header.alg !== "RS256" || "crit" in header || typeof header.kid !== "string" || header.kid.length > 200) return null;
  const { iss, aud, exp, nbf, serviceurl } = claims;
  // The claims are looked at first, so a token for someone else never makes Ziffr read keys.
  if (iss !== TEAMS_ISSUER || typeof aud !== "string" || aud.toLowerCase() !== app.appId) return null;
  const seconds = now / 1000;
  if (typeof exp !== "number" || typeof nbf !== "number" || !(seconds < exp + TEAMS_SKEW_SECONDS) || !(seconds > nbf - TEAMS_SKEW_SECONDS)) return null;
  if (typeof serviceurl !== "string" || !serviceurl) return null;
  const key = await teamsSigningKey(header.kid, now);
  // Microsoft endorses each key for the channels it signs for; another channel's key does not speak for Teams.
  if (!key || !key.endorsements.includes("msteams")) return null;
  try {
    const publicKey = createPublicKey({ key: { kty: "RSA", n: key.n, e: key.e }, format: "jwk" });
    if (!verify("RSA-SHA256", Buffer.from(`${head}.${body}`), publicKey, Buffer.from(signature, "base64url"))) return null;
  } catch {
    return null;
  }
  return { serviceUrl: serviceurl };
}

/** What became of an activity: `refused` is not for this request's token, `invalid` has no ids to claim it by,
 * `duplicate` was received before, `ignored` was claimed and needs nothing done. */
export type TeamsOutcome = "refused" | "invalid" | "duplicate" | "ignored";

/** A property of a value from outside, when the value is an object. */
const of = (value: unknown, name: string): unknown => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>)[name] : undefined);

/** An id from outside: a short, non-empty string. */
const isId = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 500;

/** Takes one activity of a signed request. It must come from Teams and name the service address the token names; then
 * it is claimed by its ids. No event is acted on yet. */
export async function receiveTeamsActivity(request: TeamsRequest, activity: unknown): Promise<{ outcome: TeamsOutcome }> {
  if (of(activity, "channelId") !== "msteams" || of(activity, "serviceUrl") !== request.serviceUrl) return { outcome: "refused" };
  const id = of(activity, "id");
  const conversation = of(of(activity, "conversation"), "id");
  if (!isId(id) || !isId(conversation)) return { outcome: "invalid" };
  // An activity's id is only unique inside its conversation. The hash keeps no address of anyone.
  const key = createHash("sha256").update(JSON.stringify([conversation, id])).digest("hex");
  const { error } = await db().from("teams_activities").insert({ activity_key: key });
  if (error?.code === "23505") return { outcome: "duplicate" };
  // Any other error: an activity that could not be claimed is never acted on.
  if (error) throw new Error("The Teams activity could not be recorded.");
  return { outcome: "ignored" };
}

/** Deletes the claims older than 31 days, for the job. It runs whether Teams is on or off. */
export async function pruneTeamsActivities(now = Date.now()): Promise<void> {
  const old = new Date(now - TEAMS_ACTIVITIES_KEPT_DAYS * 86_400_000).toISOString();
  const { error } = await db().from("teams_activities").delete().lt("received_at", old);
  if (error) console.error(`Teams: old activity ids could not be deleted (${error.code ?? "error"})`);
}
