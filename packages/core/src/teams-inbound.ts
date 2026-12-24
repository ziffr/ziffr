// Receiving from Microsoft Teams (spec 0076, ticket #1507; GLOSSARY: Connection). The Bot Connection signs every
// request with a token; it is checked as Microsoft documents it before anything of the request is read. Each activity
// is then claimed once, before anything else, so a repeated one changes nothing; only a hash of its ids is kept for
// that, for 31 days. Acted on: installing and removing the app, `connect <code>`, `link <code>`, answers to a request
// (teams-replies.ts), values sent unasked with their buttons (teams-capture.ts), and a new install, greetings or
// messages from unknown accounts with an explanation (teams-explain.ts). The token covers the sender, the
// bot and the service address, not the body, so what an activity says is only as trustworthy as the connection it
// came over: no identity in it proves anything, and answers go only to the token's address.
import { createHash, createPublicKey, verify } from "node:crypto";
import { db } from "./db";
import { heldBack, wayClosed } from "./practice";
import { submissionEffects } from "./submissions";
import { of, teamsEventOf } from "./teams-activity";
import { sendTeamsActivity, teamsAppNow, teamsSigningKey, TeamsError } from "./teams-api";
import { pressedTeamsCapture } from "./teams-capture";
import { redeemTeamsCode } from "./teams-connection";
import { greetTeamsInstall } from "./teams-explain";
import { forgetTeamsInstall, keepTeamsInstall } from "./teams-installs";
import { linkTeamsByCode, linkTeamsConnector, TEAMS_LINK_REFUSED, teamsLinkWords, teamsSetWords } from "./teams-people";
import { takeTeamsCard, takeTeamsTyped } from "./teams-replies";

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
 * `duplicate` was received before, `handled` was claimed and acted on, `ignored` was claimed and needs nothing done. */
export type TeamsOutcome = "refused" | "invalid" | "duplicate" | "handled" | "ignored";

/** An id from outside: a short, non-empty string. */
const isId = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 500;

/** What the bot says to a code that connects nothing, whatever the reason: it tells nothing about any code. */
export const TEAMS_CODE_REFUSED = "That code did not work. A code works once, for ten minutes. An Owner or Admin makes a new one in Ziffr, under Connections.";

/** What the bot says once it connected. It names the Workspace, to whoever sent that Workspace's code. */
export const teamsConnectedWords = (workspaceName: string) =>
  `Connected. This Teams organisation is now connected to the Ziffr Workspace “${workspaceName.replace(/[\u0000-\u001f\u007f]+/g, " ").slice(0, 120)}”. One more step, for each person: in Ziffr open Connections, choose Microsoft Teams, then “Open Teams and send”. After that I know who you are.`;

/** Answers `connect <code>`: connects, links whoever made the code where the sending account carries their sign-in
 * address, and says what came of it. Nothing is answered where the Workspace the code was made in holds messages back. */
async function connect(request: TeamsRequest, { conversationId, tenantId, userId, code }: { conversationId: string; tenantId: string; userId: string | null; code: string }): Promise<void> {
  const result = await redeemTeamsCode(code, tenantId);
  // Asked before anything is sent about a Workspace: a Practice Workspace and the demo send nothing.
  if (result.workspaceId && (await heldBack(result.workspaceId, "teams", { recipientId: result.outcome === "connected" ? result.personId : undefined }))) return;
  if (result.outcome !== "connected") return say(request, conversationId, TEAMS_CODE_REFUSED);
  // Connected whatever comes of the link: the person can still link under Connections.
  const set = userId ? await linkTeamsConnector(result.workspaceId, result.personId, { serviceUrl: request.serviceUrl, tenantId, conversationId, userId })
    .catch((e: unknown) => { console.error(`Teams: who connected could not be linked (${e instanceof TeamsError ? e.code : "error"})`); return null; }) : null;
  await say(request, conversationId, set ? teamsSetWords(set) : teamsConnectedWords(result.workspaceName));
}

/** One line back to the conversation that wrote: to the token's service address, never one the body names; plain text,
 * so a name is never read as formatting. Nothing while Teams is off. */
async function say(request: TeamsRequest, conversationId: string, text: string): Promise<void> {
  const app = await teamsAppNow();
  if (app) await sendTeamsActivity(app, { serviceUrl: request.serviceUrl, conversationId }, { type: "message", textFormat: "plain", text });
}

/** Answers `link <code>`: links or asks a Contact to confirm, and says what came of it. Nothing is answered where the
 * Workspace the code was made in holds messages back. */
async function link(request: TeamsRequest, event: { tenantId: string; conversationId: string; userId: string; code: string }): Promise<void> {
  const result = await linkTeamsByCode({ serviceUrl: request.serviceUrl, tenantId: event.tenantId, conversationId: event.conversationId, userId: event.userId }, event.code);
  if (result.workspaceId && (await wayClosed(result.workspaceId, "teams", result.personId || undefined))) return;
  await say(request, event.conversationId, result.outcome === "refused" ? result.reason ?? TEAMS_LINK_REFUSED : teamsLinkWords(result));
}

/** What the HTTP answer to a card's button says: the same words for every one, so it tells nothing about any
 * Workspace, Delivery or account. What came of the button is sent as a message or shown on the card. */
export const TEAMS_INVOKE_ANSWER = { statusCode: 200, type: "application/vnd.microsoft.activity.message", value: "Received." } as const;

/** Whether an activity is a card's button, which Teams wants an answer with a body to. */
export const isTeamsCardAction = (activity: unknown): boolean => of(activity, "type") === "invoke" && of(activity, "name") === "adaptiveCard/action";

/** Takes one activity of a signed request. It must come from Teams and name the service address the token names; then
 * it is claimed by its ids, and only then acted on. The answer says nothing about any Workspace. */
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
  const event = teamsEventOf(activity);
  if (!event) return { outcome: "ignored" };
  if (event.kind === "card" || event.kind === "typed" || event.kind === "capture") {
    // The claim is kept whatever happens: part of an answer may have been recorded, so it is never taken twice.
    const taking = event.kind === "card" ? takeTeamsCard(request, event, key)
      : event.kind === "typed" ? takeTeamsTyped(request, event, key)
      : pressedTeamsCapture(request, event, key, submissionEffects);
    await taking.catch((e: unknown) => console.error(`Teams: a ${event.kind === "typed" ? "typed message" : "card answer"} could not be taken (${e instanceof TeamsError ? e.code : "error"})`));
    return { outcome: "handled" };
  }
  if (event.kind === "connect" || event.kind === "link") {
    // The code is used up whatever happens next, so a failure here is logged by its code and not asked for again.
    await (event.kind === "connect" ? connect(request, event) : link(request, event))
      .catch((e: unknown) => console.error(`Teams: a ${event.kind} message could not be answered (${e instanceof TeamsError ? e.code : "error"})`));
    return { outcome: "handled" };
  }
  let added = false;
  try {
    if (event.kind === "installed") added = await keepTeamsInstall({ ...event, serviceUrl: request.serviceUrl });
    else await forgetTeamsInstall(event);
  } catch (e) {
    // Nothing was done, so the claim is given up: Teams may send it again, and a removal must not be lost to that.
    await db().from("teams_activities").delete().eq("activity_key", key);
    throw e;
  }
  // Greeted only when the install is new: Teams tells of one install twice, and of every upgrade.
  if (added && event.kind === "installed") {
    await greetTeamsInstall(request, event, key).catch((e: unknown) => console.error(`Teams: a new install could not be greeted (${e instanceof TeamsError ? e.code : "error"})`));
  }
  return { outcome: "handled" };
}

/** Deletes the claims older than 31 days, for the job. It runs whether Teams is on or off. */
export async function pruneTeamsActivities(now = Date.now()): Promise<void> {
  const old = new Date(now - TEAMS_ACTIVITIES_KEPT_DAYS * 86_400_000).toISOString();
  const { error } = await db().from("teams_activities").delete().lt("received_at", old);
  if (error) console.error(`Teams: old activity ids could not be deleted (${error.code ?? "error"})`);
}
