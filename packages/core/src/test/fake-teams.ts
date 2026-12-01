// A fake Microsoft for tests of the Teams bot (spec 0076, testing decisions): a real HTTP server on this machine with
// the organisation's token service, the Bot Connector's OpenID configuration and signing keys, and the Bot Connector
// itself. It signs requests with a test key made here and records every call. The core reaches it through
// ZIFFR_TEAMS_API_URL, as it would reach Microsoft; nothing inside the core is replaced.
import { createServer, type Server } from "node:http";
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign, type KeyObject } from "node:crypto";
import { db } from "../db";
import { forgetTeamsKeys, forgetTeamsToken } from "../teams-api";

/** One call the fake received: method, path, body as text and the Authorization header it came with. */
export type FakeTeamsCall = { method: string; path: string; body: string; authorization: string | null };

/** A signing key of the fake: its id, both halves and the channels it is endorsed for. */
export type FakeTeamsKey = { kid: string; privateKey: KeyObject; publicKey: KeyObject; endorsements: string[] };

/** The service address the fake's activities name, as Microsoft writes one. */
export const TEAMS_SERVICE_URL = "https://smba.trafficmanager.net/emea/";

/** A new RSA signing key. */
export function fakeTeamsKey(endorsements = ["msteams"]): FakeTeamsKey {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  return { kid: randomBytes(8).toString("hex"), privateKey, publicKey, endorsements };
}

/** A signed token with these claims; `header` overrides what the header says. */
export function teamsJwt(key: FakeTeamsKey, claims: Record<string, unknown>, header: Record<string, unknown> = {}): string {
  const text = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const signed = `${text({ alg: "RS256", typ: "JWT", kid: key.kid, ...header })}.${text(claims)}`;
  return `${signed}.${sign("RSA-SHA256", Buffer.from(signed), key.privateKey).toString("base64url")}`;
}

/** The claim an activity makes in the database, for tests that count it, age it or remove it. */
export function teamsClaimOf(activity: { id: string; conversation: { id: string } }) {
  const key = createHash("sha256").update(JSON.stringify([activity.conversation.id, activity.id])).digest("hex");
  const done = <T extends { error: unknown }>(res: T): T => { if (res.error) throw res.error; return res; };
  return {
    count: async () => done(await db().from("teams_activities").select("activity_key").eq("activity_key", key)).data!.length,
    age: async (days: number) => { done(await db().from("teams_activities").update({ received_at: new Date(Date.now() - days * 86_400_000).toISOString() }).eq("activity_key", key)); },
    remove: async () => { done(await db().from("teams_activities").delete().eq("activity_key", key)); },
  };
}

/** Starts the fake and sets the Teams settings, preview included; `stop` ends it and puts the settings back. */
export async function fakeTeams() {
  const appId = randomUUID();
  const tenantId = randomUUID();
  const secret = `test-secret-${randomBytes(12).toString("hex")}`;
  const published: FakeTeamsKey[] = [fakeTeamsKey()];
  const calls: FakeTeamsCall[] = [];
  const state = { tokenSeconds: 3600, issued: 0, keysDown: false, membersStatus: null as number | null, activityStatus: null as number | null };
  /** Who is in which conversation, as the Bot Connector would answer, by conversation id and Teams id. */
  const members = new Map<string, Record<string, unknown>>();
  const tokens = new Set<string>();
  let base = "";
  const server: Server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      const path = String(req.url);
      const authorization = req.headers.authorization ?? null;
      calls.push({ method: String(req.method), path, body, authorization });
      const send = (status: number, json: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(json)); };
      if (path === `/${tenantId}/oauth2/v2.0/token`) {
        const form = new URLSearchParams(body);
        if (form.get("client_id") !== appId || form.get("client_secret") !== secret || form.get("grant_type") !== "client_credentials" || form.get("scope") !== "https://api.botframework.com/.default") return send(401, { error: "invalid_client", error_description: `AADSTS7000215: wrong secret for app ${appId}` });
        const token = `fake-token-${++state.issued}`;
        tokens.add(token);
        return send(200, { token_type: "Bearer", expires_in: state.tokenSeconds, access_token: token });
      }
      if (state.keysDown && path.startsWith("/v1/")) return send(503, {});
      if (path === "/v1/.well-known/openidconfiguration") return send(200, { issuer: "https://api.botframework.com", jwks_uri: `${base}/v1/.well-known/keys`, id_token_signing_alg_values_supported: ["RS256"] });
      if (path === "/v1/.well-known/keys") return send(200, { keys: published.map((k) => ({ ...k.publicKey.export({ format: "jwk" }), kid: k.kid, use: "sig", endorsements: k.endorsements })) });
      if (/\/v3\/conversations\/[^/]+\/activities(\/[^/]+)?$/.test(path)) {
        if (!tokens.has(/^Bearer (.+)$/.exec(authorization ?? "")?.[1] ?? "")) return send(401, { error: { code: "Unauthorized" } });
        if (state.activityStatus) {
          res.writeHead(state.activityStatus, { "content-type": "application/json", "retry-after": "120" });
          return res.end("{}");
        }
        return send(201, { id: `${Date.now()}` });
      }
      const asked = /\/v3\/conversations\/([^/]+)\/members\/([^/]+)$/.exec(path);
      if (asked) {
        if (!tokens.has(/^Bearer (.+)$/.exec(authorization ?? "")?.[1] ?? "")) return send(401, { error: { code: "Unauthorized" } });
        if (state.membersStatus) return send(state.membersStatus, {});
        const member = members.get(`${decodeURIComponent(asked[1])}\n${decodeURIComponent(asked[2])}`);
        return member ? send(200, member) : send(404, { error: { code: "MemberNotFoundInConversation" } });
      }
      return send(404, { error: { code: "NotFound" } });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
  const settings: Record<string, string> = {
    ZIFFR_TEAMS_PREVIEW: "1", ZIFFR_TEAMS_APP_ID: appId, ZIFFR_TEAMS_APP_SECRET: secret, ZIFFR_TEAMS_TENANT_ID: tenantId,
    ZIFFR_TEAMS_API_URL: base, ZIFFR_SITE_URL: "https://ziffr.example.test",
  };
  const before = Object.fromEntries(Object.keys(settings).map((k) => [k, process.env[k]]));
  Object.assign(process.env, settings);
  forgetTeamsKeys();
  forgetTeamsToken();

  /** The claims the Bot Connector puts in a token for this bot, valid now; `change` overrides them. */
  const claims = (change: Record<string, unknown> = {}, now = Date.now()) => {
    const seconds = Math.floor(now / 1000);
    return { iss: "https://api.botframework.com", aud: appId, nbf: seconds - 5, exp: seconds + 3600, serviceurl: TEAMS_SERVICE_URL, ...change };
  };

  return {
    appId, tenantId, secret, base, calls, published, state, claims,
    /** Puts a person into a private conversation, so asking about them answers as Microsoft does. */
    member(who: { tenantId: string; email?: string; userPrincipalName?: string; name?: string; userId?: string; conversationId?: string }) {
      const userId = who.userId ?? `29:${randomBytes(18).toString("base64url")}`;
      const conversationId = who.conversationId ?? `a:${randomBytes(18).toString("base64url")}`;
      members.set(`${conversationId}\n${userId}`, { id: userId, tenantId: who.tenantId, name: who.name ?? "A Person", email: who.email, userPrincipalName: who.userPrincipalName });
      return { tenantId: who.tenantId, userId, conversationId, serviceUrl: TEAMS_SERVICE_URL };
    },
    /** Takes a person out of their conversation, as removing the app does: asking about them answers 404. */
    remove(who: { conversationId: string; userId: string }) {
      members.delete(`${who.conversationId}\n${who.userId}`);
    },
    /** An activity as Teams sends one, with a new id; `change` overrides its fields. */
    activity: (change: Record<string, unknown> = {}) => ({
      type: "message", id: `${Date.now()}${randomBytes(4).toString("hex")}`, channelId: "msteams", serviceUrl: TEAMS_SERVICE_URL,
      conversation: { id: `a:${randomBytes(12).toString("base64url")}`, tenantId }, from: { id: "29:someone" }, recipient: { id: `28:${appId}` }, text: "12", ...change,
    }),
    /** The Authorization header of a request signed by the published key (or `key`), with `change`d claims. */
    authorization: (change: Record<string, unknown> = {}, key: FakeTeamsKey = published[0]) => `Bearer ${teamsJwt(key, claims(change))}`,
    /** How often a path was asked for. */
    asked: (path: string) => calls.filter((c) => c.path === path).length,
    async stop() {
      for (const [k, v] of Object.entries(before)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
      forgetTeamsKeys();
      forgetTeamsToken();
      await new Promise<void>((resolve) => { server.close(() => resolve()); server.closeAllConnections(); });
    },
  };
}
