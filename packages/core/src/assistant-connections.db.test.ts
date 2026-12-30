// Assistants connected by OAuth (spec 0023, ticket #140), end to end against the database: registration, the
// consent, the code traded once with the right PKCE verifier, refresh tokens that rotate, revocation, and every
// refusal the spec names. A connection is an Access Key, so the rules of keys are proven to hold for it unchanged.
import { blockInOrganisationOf } from "./test/organisation-admin-fixtures";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { actorForSecret, listAccessKeys, revokeAccessKey } from "./access-keys";
import {
  actorForAssistantToken, assistantDoor, countAssistantRequest, countKeyRequest, REQUESTS_PER_CALL, resolveConnectionWorkspace, writableWorkspaces, addWorkspaceToConnection, approveConnection, disconnectEverywhere, MAX_CONNECTION_WORKSPACES, setConnectionDefault, setConnectionWorkspaceScopes, upgradeLegacyConnection, checkAuthorizationRequest, disconnectMine, listMyAssistantCards, listMyConnections, mcpResource, OAuthError, registerClient,
  REGISTRATIONS_PER_NETWORK, revokeToken, tokenRequest, type TokenAnswer,
} from "./assistant-connections";
import { removeMember } from "./handover";
import { admitCall, CONNECTION_CALL_FACTOR, REQUESTS_PER_MINUTE } from "./access-log";
import { DEMO_WORKSPACE_ID } from "./team";
import { workspace, opened } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const somewhere = () => `198.51.${randomInt(0, 255)}.${randomInt(1, 254)}`;
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";

/** A PKCE pair as a client makes one. */
function pkce() {
  const verifier = randomBytes(48).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

async function refused(p: Promise<unknown>, error: string) {
  const e = await p.then(() => null, (x) => x);
  expect(e, `expected ${error}`).toBeInstanceOf(OAuthError);
  expect((e as OAuthError).error).toBe(error);
  return e as OAuthError & { redirect?: boolean };
}

async function setup(role: "owner" | "member" | "guest" = "member") {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const ben = role === "owner" ? sara : await w.person(role);
  const client = await registerClient({ client_name: "Claude", redirect_uris: [REDIRECT, "http://localhost:33418/callback"] }, somewhere());
  const { verifier, challenge } = pkce();
  const params = { response_type: "code", client_id: client.id, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: "S256", state: "s-1", scope: "metrics:read values:submit offline_access", resource: mcpResource() };
  return { w, sara, ben, client, verifier, params, actor: w.actor(ben, role) };
}

/** Approves on the consent screen and returns the code from the redirect. */
async function consent(s: Awaited<ReturnType<typeof setup>>, scopes = ["metrics:read"], params: Record<string, string> = s.params) {
  const { redirect, keyId } = await approveConnection(s.actor, params, { scopes, endsOn: inDays(90) });
  const url = new URL(redirect);
  return { code: url.searchParams.get("code")!, url, keyId };
}

const exchange = (s: Awaited<ReturnType<typeof setup>>, code: string, over: Record<string, string> = {}) =>
  tokenRequest({ grant_type: "authorization_code", code, code_verifier: s.verifier, client_id: s.client.id, redirect_uri: REDIRECT, resource: mcpResource(), ...over });
const refresh = (s: Awaited<ReturnType<typeof setup>>, t: TokenAnswer) => tokenRequest({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: s.client.id });

describe("registration", () => {
  it("registers a public client with its name as untrusted text and its addresses as given", async () => {
    const c = await registerClient({ client_name: "  Claude\u0000‮ evil\n ", redirect_uris: [REDIRECT], token_endpoint_auth_method: "client_secret_basic" }, somewhere());
    expect(c.id).toMatch(/^zc_[A-Za-z0-9_-]{22}$/);
    expect(c.name).toBe("Claude evil");
    expect(c.redirectUris).toEqual([REDIRECT]);
    expect((await registerClient({ redirect_uris: [REDIRECT] }, null)).name).toBe("An unnamed assistant");
  });
  it("refuses addresses that are not https or this computer, and odd metadata", async () => {
    for (const uris of [[], ["http://example.com/cb"], ["javascript:alert(1)"], ["https://a.example/cb#x"], ["https://user:pw@a.example/cb"], ["cursor://cb"], ["x".repeat(501)], Array(6).fill(REDIRECT), "https://a.example"]) {
      await refused(registerClient({ client_name: "X", redirect_uris: uris }, somewhere()), "invalid_redirect_uri");
    }
    await refused(registerClient({ redirect_uris: [REDIRECT], grant_types: ["client_credentials"] }, somewhere()), "invalid_client_metadata");
    await refused(registerClient({ redirect_uris: [REDIRECT], response_types: ["token"] }, somewhere()), "invalid_client_metadata");
    await refused(registerClient([REDIRECT], somewhere()), "invalid_client_metadata");
    expect((await registerClient({ redirect_uris: ["http://127.0.0.1:9/cb", "http://[::1]/cb"] }, somewhere())).redirectUris).toHaveLength(2);
  });
  it("limits registrations per network address", async () => {
    const here = somewhere();
    for (let i = 0; i < REGISTRATIONS_PER_NETWORK; i++) await registerClient({ redirect_uris: [REDIRECT] }, here);
    const e = await refused(registerClient({ redirect_uris: [REDIRECT] }, here), "slow_down");
    expect(e.status).toBe(429);
    await registerClient({ redirect_uris: [REDIRECT] }, somewhere());
  });
  it("forgets registrations never used, but never one a connection refers to", async () => {
    const s = await setup();
    const { code } = await consent(s);
    const tokens = await exchange(s, code);
    const unused = await registerClient({ redirect_uris: [REDIRECT] }, somewhere());
    // Both look a day old and unused: only the one no key refers to may go, and tidying must not fail registration.
    const old = new Date(Date.now() - 2 * 86400000).toISOString();
    await db().from("oauth_clients").update({ created_at: old, used_at: null }).in("id", [s.client.id, unused.id]);
    await registerClient({ redirect_uris: [REDIRECT] }, somewhere());
    const { data } = await db().from("oauth_clients").select("id").in("id", [s.client.id, unused.id]);
    expect(data?.map((c) => c.id)).toEqual([s.client.id]);
    expect(await actorForAssistantToken(tokens.access_token)).not.toBeNull();
  });
});

describe("the authorization request", () => {
  it("is checked before the consent screen, and a wrong client or address is never sent back to", async () => {
    const s = await setup();
    const req = await checkAuthorizationRequest(s.params);
    expect(req).toMatchObject({ client: { id: s.client.id, name: "Claude" }, redirectUri: REDIRECT, state: "s-1", scopes: ["metrics:read", "values:submit"] });
    expect((await refused(checkAuthorizationRequest({ ...s.params, client_id: "zc_" + "a".repeat(22) }), "invalid_client")).redirect).toBe(false);
    expect((await refused(checkAuthorizationRequest({ ...s.params, redirect_uri: "https://claude.ai/other" }), "invalid_request")).redirect).toBe(false);
    expect((await refused(checkAuthorizationRequest({ ...s.params, redirect_uri: `${REDIRECT}?x=1` }), "invalid_request")).redirect).toBe(false);
    // On the person's own computer the port may differ (RFC 8252), nothing else.
    expect((await checkAuthorizationRequest({ ...s.params, redirect_uri: "http://localhost:51234/callback" })).redirectUri).toBe("http://localhost:51234/callback");
    await refused(checkAuthorizationRequest({ ...s.params, redirect_uri: "http://localhost:51234/other" }), "invalid_request");
    await refused(checkAuthorizationRequest({ ...s.params, redirect_uri: "http://127.0.0.1:51234/callback" }), "invalid_request");
    expect((await refused(checkAuthorizationRequest({ ...s.params, code_challenge_method: "plain" }), "invalid_request")).redirect).toBe(true);
    await refused(checkAuthorizationRequest({ ...s.params, code_challenge_method: undefined }), "invalid_request");
    await refused(checkAuthorizationRequest({ ...s.params, code_challenge: "short" }), "invalid_request");
    await refused(checkAuthorizationRequest({ ...s.params, response_type: "token" }), "unsupported_response_type");
    await refused(checkAuthorizationRequest({ ...s.params, resource: "https://other.example/mcp" }), "invalid_target");
    await refused(checkAuthorizationRequest({ ...s.params, state: "x".repeat(501) }), "invalid_request");
  });
  it("gives no more than a key of the person's could have, and never in the demo", async () => {
    const guest = await setup("guest");
    await expect(approveConnection(guest.actor, guest.params, { scopes: ["metrics:read"], endsOn: inDays(30) })).rejects.toThrow(/Guest creates nothing/);
    const s = await setup();
    await expect(approveConnection(s.actor, s.params, { scopes: ["everything"], endsOn: inDays(30) })).rejects.toThrow(/Pick what/);
    await expect(approveConnection(s.actor, s.params, { scopes: ["metrics:read"], endsOn: inDays(400) })).rejects.toThrow(/within a year/);
    await expect(approveConnection({ ...s.actor, workspaceId: DEMO_WORKSPACE_ID }, s.params, { scopes: ["metrics:read"], endsOn: inDays(30) })).rejects.toThrow(/demo/);
    await expect(approveConnection({ ...s.actor, key: { id: "1", scopes: [] } } as never, s.params, { scopes: ["metrics:read"], endsOn: inDays(30) })).rejects.toThrow();
  });
  it("makes an Access Key of the kind assistant, audited, whose own secret never works", async () => {
    const s = await setup();
    const { url, keyId } = await consent(s, ["metrics:read", "values:submit"]);
    expect(url.origin + url.pathname).toBe(REDIRECT);
    expect(url.searchParams.get("state")).toBe("s-1");
    expect(url.searchParams.get("iss")).toBe(mcpResource().replace(/\/mcp$/, ""));
    const { data: key } = await db().from("access_keys").select("kind, name, scopes, created_by, workspace_id, oauth_client_id").eq("id", keyId).single();
    expect(key).toEqual({ kind: "assistant", name: "Claude", scopes: ["metrics:read", "values:submit"], created_by: s.ben, workspace_id: s.w.id, oauth_client_id: s.client.id });
    const events = await opened("audit_events", s.w.id, (await db().from("audit_events").select("id, kind, object_id, details").eq("workspace_id", s.w.id)).data, { dropId: true });
    expect(events).toContainEqual({ kind: "assistant.connected", object_id: String(keyId), details: expect.objectContaining({ redirect_host: "claude.ai" }) });
    expect(JSON.stringify(events)).not.toContain(url.searchParams.get("code"));
    const { data: row } = await db().from("access_keys").select("prefix").eq("id", keyId).single();
    expect(await actorForSecret(`zk_${row!.prefix}_${"a".repeat(43)}`)).toBeNull();
  });
});

describe("the token endpoint", () => {
  it("trades the code once, with the right verifier, client and address, for tokens that act as the person", async () => {
    const s = await setup();
    const { code, keyId } = await consent(s, ["metrics:read", "values:submit"]);
    await refused(exchange(s, code, { code_verifier: pkce().verifier }), "invalid_grant");
    await refused(exchange(s, code, { client_id: (await registerClient({ redirect_uris: [REDIRECT] }, somewhere())).id }), "invalid_grant");
    await refused(exchange(s, code, { redirect_uri: "http://localhost:1/callback" }), "invalid_grant");
    await refused(exchange(s, code, { resource: "https://other.example/mcp" }), "invalid_target");
    await refused(exchange(s, "x".repeat(43)), "invalid_grant");
    await refused(exchange(s, code, { code_verifier: "short" }), "invalid_request");
    const t = await exchange(s, code);
    expect(t).toMatchObject({ token_type: "Bearer", expires_in: 3600, scope: "metrics:read values:submit" });
    expect(t.access_token).toMatch(/^zat_[A-Za-z0-9_-]{43}$/);
    expect(t.refresh_token).toMatch(/^zrt_[A-Za-z0-9_-]{43}$/);
    expect(await actorForAssistantToken(t.access_token)).toEqual({ personId: s.ben, workspaceId: s.w.id, role: "member", key: { id: String(keyId), scopes: ["metrics:read", "values:submit"] } });
    // Only hashes are kept.
    const { data: stored } = await db().from("assistant_tokens").select("token_hash").eq("access_key_id", keyId);
    expect(JSON.stringify(stored)).not.toContain(t.access_token.slice(4));
    expect(await actorForAssistantToken(t.refresh_token)).toBeNull();
    expect(await actorForSecret(t.access_token)).toBeNull();
  });
  it("ends the connection when a code is used twice", async () => {
    const s = await setup();
    const { code } = await consent(s);
    const t = await exchange(s, code);
    await refused(exchange(s, code), "invalid_grant");
    expect(await actorForAssistantToken(t.access_token)).toBeNull();
    await refused(refresh(s, t), "invalid_grant");
  });
  it("refuses an expired code", async () => {
    const s = await setup();
    const { code } = await consent(s);
    await db().from("oauth_codes").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("code_hash", createHash("sha256").update(code).digest("hex"));
    await refused(exchange(s, code), "invalid_grant");
  });
  it("rotates refresh tokens, and a refresh token used twice ends the connection", async () => {
    const s = await setup();
    const first = await exchange(s, (await consent(s)).code);
    const second = await refresh(s, first);
    expect(second.refresh_token).not.toBe(first.refresh_token);
    expect(await actorForAssistantToken(second.access_token)).not.toBeNull();
    // Another client cannot use it, and that does not use it up.
    await refused(tokenRequest({ grant_type: "refresh_token", refresh_token: second.refresh_token, client_id: (await registerClient({ redirect_uris: [REDIRECT] }, somewhere())).id }), "invalid_grant");
    const third = await refresh(s, second);
    // The first one again: someone else has it. Everything of the connection stops.
    await refused(refresh(s, first), "invalid_grant");
    expect(await actorForAssistantToken(third.access_token)).toBeNull();
    await refused(refresh(s, third), "invalid_grant");
    await refused(tokenRequest({ grant_type: "password", client_id: s.client.id }), "unsupported_grant_type");
    await refused(tokenRequest({ grant_type: "refresh_token" }), "invalid_client");
  });
  it("lets an access token expire after an hour", async () => {
    const s = await setup();
    const t = await exchange(s, (await consent(s)).code);
    await db().from("assistant_tokens").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("token_hash", createHash("sha256").update(t.access_token).digest("hex"));
    expect(await actorForAssistantToken(t.access_token)).toBeNull();
    expect(await actorForAssistantToken((await refresh(s, t)).access_token)).not.toBeNull();
  });
});

describe("tidying a connection's tokens (ticket #142)", () => {
  it("forgets expired access tokens and used refresh tokens after a week, keeping recent ones for replay detection", async () => {
    const s = await setup();
    const one = await exchange(s, (await consent(s)).code);
    const two = await refresh(s, one);
    const sha = (t: string) => createHash("sha256").update(t).digest("hex");
    await db().from("assistant_tokens").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("token_hash", sha(one.access_token));
    await db().from("assistant_tokens").update({ used_at: new Date(Date.now() - 8 * 86400000).toISOString() }).eq("token_hash", sha(one.refresh_token));
    const three = await refresh(s, two);
    const { data } = await db().from("assistant_tokens").select("token_hash").in("token_hash", [one.access_token, one.refresh_token, two.refresh_token, three.access_token].map(sha));
    // The expired access token and the old used refresh token are gone; the refresh token used just now stays.
    expect(new Set(data?.map((r) => r.token_hash))).toEqual(new Set([sha(two.refresh_token), sha(three.access_token)]));
    await refused(refresh(s, two), "invalid_grant");
    expect(await actorForAssistantToken(three.access_token)).toBeNull();
  });
});

describe("a connection is an Access Key", () => {
  it("ends with revocation, by either token, and ignores another client's request", async () => {
    const s = await setup();
    const t = await exchange(s, (await consent(s)).code);
    await revokeToken({ token: t.access_token, client_id: "zc_" + "b".repeat(22) });
    expect(await actorForAssistantToken(t.access_token)).not.toBeNull();
    await revokeToken({ token: "nonsense" });
    await revokeToken({ token: t.refresh_token, client_id: s.client.id });
    expect(await actorForAssistantToken(t.access_token)).toBeNull();
    await refused(refresh(s, t), "invalid_grant");
  });
  it("stops when an Owner revokes it or the person leaves, and refreshing does not bring it back", async () => {
    const s = await setup();
    const one = await exchange(s, (await consent(s)).code);
    const { data: key } = await db().from("access_keys").select("id").eq("workspace_id", s.w.id).eq("kind", "assistant").single();
    await revokeAccessKey(s.w.actor(s.sara, "owner"), key!.id);
    expect(await actorForAssistantToken(one.access_token)).toBeNull();
    await refused(refresh(s, one), "invalid_grant");

    const two = await exchange(s, (await consent(s)).code);
    await removeMember(s.w.actor(s.sara, "owner"), s.ben, s.sara);
    expect(await actorForAssistantToken(two.access_token)).toBeNull();
    await refused(refresh(s, two), "invalid_grant");
  });
  it("acts with the person's current role, within the key's own limit", async () => {
    const s = await setup();
    const t = await exchange(s, (await consent(s)).code);
    await s.w.setRole(s.ben, "admin");
    const actor = (await actorForAssistantToken(t.access_token))!;
    expect(actor.role).toBe("admin");
    expect((await admitCall(actor)).ok).toBe(true);
    await s.w.setRole(s.ben, "guest");
    expect(await actorForAssistantToken(t.access_token)).toBeNull();
  });
  it("is at most one working assistant in a Trial Workspace, ending with the trial", async () => {
    const s = await setup("owner");
    const ends = new Date(Date.now() + 5 * 86400000);
    await db().from("workspaces").update({ trial_ends_at: ends.toISOString() }).eq("id", s.w.id);
    const { keyId } = await consent(s);
    const { data } = await db().from("access_keys").select("expires_on").eq("id", keyId).single();
    expect(data!.expires_on).toBe(ends.toISOString().slice(0, 10));
    await expect(consent(s)).rejects.toThrow(/one assistant/);
  });
});

describe("Connected assistants (ticket #141)", () => {
  it("lists a person's own connections in each of their workspaces, and they disconnect them there", async () => {
    const s = await setup();
    const { keyId } = await consent(s, ["metrics:read", "values:submit"]);
    const t = await exchange(s, (await consent(s)).code);
    const other = await workspace("Elsewhere"); cleanups.push(other.cleanup);
    // Ben in another workspace too: his connections from both are his to see.
    const { data: m } = await db().from("memberships").insert({ workspace_id: other.id, user_id: s.ben, role: "member" }).select("user_id");
    expect(m).toHaveLength(1);
    const mine = await listMyConnections(other.actor(s.ben, "member"));
    expect(mine.map((c) => c.id).sort()).toEqual([keyId, (await actorForAssistantToken(t.access_token))!.key.id].map(Number).sort());
    expect(mine[0]).toMatchObject({ name: "Claude", workspaceId: s.w.id, workspaceName: "Test", lastUsedAt: expect.anything() });
    // Nobody else's: Sara, an Owner, sees none of them here (she has the Access Keys page).
    expect(await listMyConnections(s.w.actor(s.sara, "owner"))).toEqual([]);
    await expect(disconnectMine(s.w.actor(s.sara, "owner"), keyId)).rejects.toThrow();
    // Ben disconnects from his other workspace's settings: the key is revoked where it lives, audited there.
    await disconnectMine(other.actor(s.ben, "member"), keyId);
    expect((await listMyConnections(other.actor(s.ben, "member"))).map((c) => c.id)).not.toContain(keyId);
    const events = await opened("audit_events", s.w.id, (await db().from("audit_events").select("id, kind, object_id, actor_id").eq("workspace_id", s.w.id).eq("kind", "assistant.disconnected")).data, { dropId: true });
    expect(events).toEqual([{ kind: "assistant.disconnected", object_id: String(keyId), actor_id: s.ben }]);
  });
  it("shows connections to Owners and Admins next to keys; an Owner ends one, its tokens forgotten", async () => {
    const s = await setup();
    const admin = await s.w.person("admin");
    const t = await exchange(s, (await consent(s)).code);
    const keyId = Number((await actorForAssistantToken(t.access_token))!.key.id);
    const seen = await listAccessKeys(s.w.actor(admin, "admin"));
    expect(seen.find((k) => k.id === keyId)).toMatchObject({ kind: "assistant", name: "Claude", created_by: s.ben });
    await expect(revokeAccessKey(s.w.actor(admin, "admin"), keyId)).rejects.toThrow();
    await revokeAccessKey(s.w.actor(s.sara, "owner"), keyId);
    const { data: left } = await db().from("assistant_tokens").select("token_hash").eq("access_key_id", keyId);
    expect(left).toEqual([]);
    expect(await actorForAssistantToken(t.access_token)).toBeNull();
  });
});

// One connection for several Workspaces (spec 0089, ticket 1).
describe("one connection for several Workspaces", () => {
  /** The person of `setup()` also in a second Workspace, as `role`. */
  async function two(role: "owner" | "member" | "guest" = "owner") {
    const s = await setup("member");
    const w2 = await workspace(); cleanups.push(w2.cleanup);
    await db().from("memberships").insert({ workspace_id: w2.id, user_id: s.ben, role });
    return { s, w2 };
  }
  const both = (s: Awaited<ReturnType<typeof setup>>, w2: { id: string }, scopes2 = ["metrics:read", "values:submit"]) =>
    approveConnection(s.actor, s.params, { workspaces: [{ id: s.w.id, scopes: ["metrics:read"] }, { id: w2.id, scopes: scopes2 }], defaultId: s.w.id, endsOn: inDays(30) });

  it("adds no Workspace whose Organisation has blocked the person", async () => {
    const { s, w2 } = await two("owner");
    const made = await approveConnection(s.actor, s.params, { workspaces: [{ id: s.w.id, scopes: ["metrics:read"] }], defaultId: s.w.id, endsOn: inDays(30) });
    const undo = await blockInOrganisationOf(w2.id, s.ben);
    try {
      await expect(addWorkspaceToConnection(s.actor, { connectionId: made.connectionId }, w2.id, ["metrics:read"])).rejects.toThrow(/paused/);
    } finally { await undo(); }
  });

  it("makes one key per Workspace under one connection, with scopes checked per Workspace and audit lines in each", async () => {
    const { s, w2 } = await two("owner");
    const made = await both(s, w2);
    expect(Object.keys(made.keyIds).sort()).toEqual([s.w.id, w2.id].sort());
    const { data: keys } = await db().from("access_keys").select("workspace_id, scopes, connection_id, kind").in("id", Object.values(made.keyIds));
    expect(keys!.every((k) => k.connection_id === made.connectionId && k.kind === "assistant")).toBe(true);
    expect(keys!.find((k) => k.workspace_id === w2.id)!.scopes).toEqual(["metrics:read", "values:submit"]);
    for (const w of [s.w.id, w2.id]) {
      const { data: ev } = await db().from("audit_events").select("kind").eq("workspace_id", w).eq("kind", "assistant.connected");
      expect(ev).toHaveLength(1);
    }
  });
  it("refuses a Workspace the person is not in, a default outside the ticked, too many, and a scope the role there cannot hold", async () => {
    const { s, w2 } = await two("guest");
    const stranger = await workspace(); cleanups.push(stranger.cleanup);
    const base = { endsOn: inDays(30) };
    await expect(approveConnection(s.actor, s.params, { ...base, workspaces: [{ id: s.w.id, scopes: ["metrics:read"] }, { id: stranger.id, scopes: ["metrics:read"] }], defaultId: s.w.id })).rejects.toThrow(/your own/);
    await expect(approveConnection(s.actor, s.params, { ...base, workspaces: [{ id: s.w.id, scopes: ["metrics:read"] }], defaultId: w2.id })).rejects.toThrow(/default/);
    const many = Array.from({ length: MAX_CONNECTION_WORKSPACES + 1 }, () => ({ id: crypto.randomUUID(), scopes: ["metrics:read"] }));
    await expect(approveConnection(s.actor, s.params, { ...base, workspaces: many, defaultId: many[0].id })).rejects.toThrow();
    // A guest there may not create; a member in the first may submit.
    await expect(both(s, w2, ["metrics:read", "metrics:write"])).rejects.toThrow();
    expect((await db().from("assistant_connections").select("id").eq("person_id", s.ben)).data).toHaveLength(0);
  });
  it("answers the default Workspace's scopes, acts only there until the choice per call exists, and ends whole on a reused code", async () => {
    const { s, w2 } = await two("owner");
    const made = await both(s, w2);
    const code = new URL(made.redirect).searchParams.get("code")!;
    const t = await exchange(s, code);
    expect(t.scope).toContain("metrics:read");
    const actor = (await actorForAssistantToken(t.access_token))!;
    expect(actor.workspaceId).toBe(s.w.id);
    const r = await refresh(s, t);
    expect((await actorForAssistantToken(r.access_token))!.workspaceId).toBe(s.w.id);
    await refused(refresh(s, t), "invalid_grant");
    expect(await actorForAssistantToken(r.access_token)).toBeNull();
    const { data: keys } = await db().from("access_keys").select("revoked_at").eq("connection_id", made.connectionId);
    expect(keys!.every((k) => k.revoked_at)).toBe(true);
  });
  it("leaves the other Workspaces working when one key is revoked, and empties the default", async () => {
    const { s, w2 } = await two("owner");
    const made = await both(s, w2);
    const t = await exchange(s, new URL(made.redirect).searchParams.get("code")!);
    await setConnectionDefault(s.actor, made.connectionId, w2.id);
    expect(t.access_token).toBeTruthy();
    const ownerOfW2 = w2.actor(s.ben, "owner");
    await revokeAccessKey(ownerOfW2, made.keyIds[w2.id]);
    const { data: c } = await db().from("assistant_connections").select("default_workspace_id").eq("id", made.connectionId).single();
    expect(c!.default_workspace_id).toBeNull();
    // The other Workspace's key still works as a key.
    expect((await db().from("access_keys").select("revoked_at").eq("id", made.keyIds[s.w.id]).single()).data!.revoked_at).toBeNull();
  });
  it("keeps the connection and the other key working when one of two Workspaces is revoked", async () => {
    const { s, w2 } = await two("owner");
    const made = await both(s, w2);
    await revokeAccessKey(w2.actor(s.ben, "owner"), made.keyIds[w2.id]);
    expect((await db().from("assistant_connections").select("revoked_at").eq("id", made.connectionId).single()).data!.revoked_at).toBeNull();
    expect((await db().from("access_keys").select("revoked_at").eq("id", made.keyIds[s.w.id]).single()).data!.revoked_at).toBeNull();
  });
  it("passes the default to the one other Workspace when the default is removed, and refuses when several remain", async () => {
    const { s, w2 } = await two("owner");
    const made = await both(s, w2);
    await disconnectMine(s.actor, made.keyIds[s.w.id]);
    const def = async () => (await db().from("assistant_connections").select("default_workspace_id").eq("id", made.connectionId).single()).data!.default_workspace_id;
    expect(await def()).toBe(w2.id);
    const w3 = await workspace(); cleanups.push(w3.cleanup);
    await db().from("memberships").insert({ workspace_id: w3.id, user_id: s.ben, role: "owner" });
    await addWorkspaceToConnection(s.actor, { connectionId: made.connectionId }, w3.id, ["metrics:read"]);
    const w4 = await workspace(); cleanups.push(w4.cleanup);
    await db().from("memberships").insert({ workspace_id: w4.id, user_id: s.ben, role: "owner" });
    await addWorkspaceToConnection(s.actor, { connectionId: made.connectionId }, w4.id, ["metrics:read"]);
    await expect(disconnectMine(s.actor, made.keyIds[w2.id])).rejects.toThrow("Choose another default Workspace first.");
    expect(await def()).toBe(w2.id);
    expect((await db().from("access_keys").select("revoked_at").eq("id", made.keyIds[w2.id]).single()).data!.revoked_at).toBeNull();
  });
  it("ends the connection and forgets its tokens when its only key is disconnected, and refuses adding a Workspace", async () => {
    const { s, w2 } = await two("member");
    const first = await approveConnection(s.actor, s.params, { workspaces: [{ id: s.w.id, scopes: ["metrics:read"] }], defaultId: s.w.id, endsOn: inDays(30) });
    await exchange(s, new URL(first.redirect).searchParams.get("code")!);
    expect((await db().from("assistant_tokens").select("token_hash").eq("connection_id", first.connectionId)).data!.length).toBeGreaterThan(0);
    await disconnectMine(s.actor, first.keyIds[s.w.id]);
    expect((await db().from("assistant_connections").select("revoked_at").eq("id", first.connectionId).single()).data!.revoked_at).not.toBeNull();
    expect((await db().from("assistant_tokens").select("token_hash").eq("connection_id", first.connectionId)).data).toHaveLength(0);
    await expect(addWorkspaceToConnection(s.actor, { connectionId: first.connectionId }, w2.id, ["metrics:read"])).rejects.toThrow();
  });
  it("stops the default Workspace when the person leaves it", async () => {
    const { s, w2 } = await two("owner");
    const made = await both(s, w2);
    const t = await exchange(s, new URL(made.redirect).searchParams.get("code")!);
    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.ben);
    expect(await actorForAssistantToken(t.access_token)).toBeNull();
  });
  it("shows an Owner only that Workspace's key and never the connection id", async () => {
    const { s, w2 } = await two("owner");
    const made = await both(s, w2);
    const list = await listAccessKeys(w2.actor(s.ben, "owner"));
    expect(list.map((k) => k.id)).toContain(made.keyIds[w2.id]);
    expect(list.map((k) => k.id)).not.toContain(made.keyIds[s.w.id]);
    expect(JSON.stringify(list)).not.toContain(made.connectionId);
    expect(JSON.stringify(list)).not.toContain("connection_id");
  });
  it("adds a Workspace later, checks its scopes, audits only there, and refuses a key", async () => {
    const { s, w2 } = await two("member");
    const first = await approveConnection(s.actor, s.params, { workspaces: [{ id: s.w.id, scopes: ["metrics:read"] }], defaultId: s.w.id, endsOn: inDays(30) });
    await expect(addWorkspaceToConnection(s.actor, { connectionId: first.connectionId }, w2.id, ["metrics:read", "people:write"])).rejects.toThrow();
    const id = await addWorkspaceToConnection(s.actor, { connectionId: first.connectionId }, w2.id, ["metrics:read"]);
    expect(id).toBeGreaterThan(0);
    expect((await db().from("audit_events").select("kind").eq("workspace_id", w2.id).eq("kind", "assistant.connected")).data).toHaveLength(1);
    expect((await db().from("audit_events").select("kind").eq("workspace_id", s.w.id).eq("kind", "assistant.connected")).data).toHaveLength(1);
    await expect(addWorkspaceToConnection(s.actor, { connectionId: first.connectionId }, w2.id, ["metrics:read"])).rejects.toThrow(/already/);
    const asKey = { ...s.actor, key: { id: "1", scopes: ["metrics:read"] } } as never;
    await expect(addWorkspaceToConnection(asKey, { connectionId: first.connectionId }, w2.id, ["metrics:read"])).rejects.toThrow();
    await expect(setConnectionWorkspaceScopes(asKey, id, ["metrics:read"])).rejects.toThrow();
    await expect(setConnectionDefault(asKey, first.connectionId, w2.id)).rejects.toThrow();
    await expect(disconnectEverywhere(asKey, first.connectionId)).rejects.toThrow();
    await expect(upgradeLegacyConnection(asKey, id)).rejects.toThrow();
  });
  it("changes scopes and the default only for the person's own connection, and disconnects everywhere with a line in each Workspace", async () => {
    const { s, w2 } = await two("owner");
    const made = await both(s, w2);
    await setConnectionWorkspaceScopes(s.actor, made.keyIds[w2.id], ["metrics:read"]);
    expect((await db().from("audit_events").select("kind").eq("workspace_id", w2.id).eq("kind", "assistant.scopes_changed")).data).toHaveLength(1);
    await setConnectionDefault(s.actor, made.connectionId, w2.id);
    expect((await db().from("assistant_connections").select("default_workspace_id").eq("id", made.connectionId).single()).data!.default_workspace_id).toBe(w2.id);
    const other = await setup("member");
    await expect(disconnectEverywhere(other.actor, made.connectionId)).rejects.toThrow();
    await disconnectEverywhere(s.actor, made.connectionId);
    for (const w of [s.w.id, w2.id]) expect((await db().from("audit_events").select("kind").eq("workspace_id", w).eq("kind", "assistant.disconnected")).data).toHaveLength(1);
    expect((await db().from("access_keys").select("revoked_at").eq("connection_id", made.connectionId)).data!.every((k) => k.revoked_at)).toBe(true);
  });
  it("lists the person's assistants as cards: one row per Workspace, the default first, a legacy key as a one-row card, never another person's", async () => {
    const { s, w2 } = await two("owner");
    const made = await both(s, w2);
    // A key made before connections has no parent; this one is cut loose from its own (no tokens were issued).
    const legacy = await consent(s);
    await db().from("access_keys").update({ connection_id: null }).eq("id", legacy.keyId);
    const cards = await listMyAssistantCards(s.actor);
    const multi = cards.find((c) => c.connectionId === made.connectionId)!;
    expect(multi.rows.map((r) => r.workspaceId)).toEqual([s.w.id, w2.id].sort((a, b) => (a === s.w.id ? -1 : b === s.w.id ? 1 : 0)));
    expect(multi.rows[0].isDefault).toBe(true);
    expect(multi.rows.every((r) => r.ended === null)).toBe(true);
    const old = cards.find((c) => c.connectionId === null && c.rows[0].keyId === legacy.keyId);
    expect(old?.rows).toHaveLength(1);
    // Nothing of the person's is shown to someone else, and a key cannot ask.
    const other = await setup("member");
    expect((await listMyAssistantCards(other.actor)).some((c) => c.connectionId === made.connectionId)).toBe(false);
    await expect(listMyAssistantCards({ ...s.actor, key: { id: 1, scopes: ["metrics:read"] } } as never)).rejects.toThrow();
    // Removing one Workspace leaves the other; an ended connection says why.
    await disconnectMine(s.actor, made.keyIds[w2.id]);
    expect((await listMyAssistantCards(s.actor)).find((c) => c.connectionId === made.connectionId)!.rows.map((r) => r.workspaceId)).toEqual([s.w.id]);
    await db().from("access_keys").update({ expires_on: "2020-01-01" }).eq("id", made.keyIds[s.w.id]);
    expect((await listMyAssistantCards(s.actor)).find((c) => c.connectionId === made.connectionId)!.rows[0].ended).toMatch(/end date/);
  });
  it("wraps a key made before connections in one, keeping its tokens working", async () => {
    const s = await setup("owner");
    const { code, keyId } = await consent(s, ["metrics:read"]);
    const t = await exchange(s, code);
    const conn = await upgradeLegacyConnection(s.actor, keyId);
    expect(await upgradeLegacyConnection(s.actor, keyId)).toBe(conn);
    const { data: tokens } = await db().from("assistant_tokens").select("access_key_id, connection_id");
    expect(tokens!.filter((x) => x.connection_id === conn).length).toBeGreaterThan(0);
    expect((await actorForAssistantToken(t.access_token))!.workspaceId).toBe(s.w.id);
    const r = await refresh(s, t);
    expect((await actorForAssistantToken(r.access_token))!.workspaceId).toBe(s.w.id);
  });
  it("still lets the embed of memberships with their workspaces through", async () => {
    const { s } = await two("owner");
    const { data, error } = await db().from("memberships").select("role, workspaces!inner(name)").eq("user_id", s.ben);
    expect(error).toBeNull();
    expect(data!.length).toBe(2);
  });
});

// The door and the Actor of a call in a connection of several Workspaces (spec 0089, ticket 2).
describe("a connection's calls, per Workspace", () => {
  async function three(role: "owner" | "member" = "owner") {
    const s = await setup("member");
    const w2 = await workspace(); cleanups.push(w2.cleanup);
    const w3 = await workspace(); cleanups.push(w3.cleanup);
    for (const w of [w2, w3]) await db().from("memberships").insert({ workspace_id: w.id, user_id: s.ben, role });
    const made = await approveConnection(s.actor, s.params, { workspaces: [{ id: s.w.id, scopes: ["metrics:read"] }, { id: w2.id, scopes: ["metrics:read", "values:submit"] }, { id: w3.id, scopes: ["metrics:read"] }], defaultId: s.w.id, endsOn: inDays(30) });
    const t = await exchange(s, new URL(made.redirect).searchParams.get("code")!);
    return { s, w2, w3, made, t, choice: (workspaceId: string) => ({ connectionId: made.connectionId, workspaceId }) };
  }

  it("acts as the person in the Workspace a call names, checked now, and loses only the Workspace whose role is lost", async () => {
    const { s, w2, w3, t, choice } = await three("member");
    expect((await actorForAssistantToken(t.access_token, choice(w2.id)))!.workspaceId).toBe(w2.id);
    const gone = await db().from("memberships").delete().eq("workspace_id", w2.id).eq("user_id", s.ben);
    expect(gone.error).toBeNull();
    expect(await actorForAssistantToken(t.access_token, choice(w2.id))).toBeNull();
    expect((await actorForAssistantToken(t.access_token, choice(s.w.id)))!.workspaceId).toBe(s.w.id);
    expect((await actorForAssistantToken(t.access_token, choice(w3.id)))!.workspaceId).toBe(w3.id);
  });
  it("grants nothing for a Workspace the connection does not have or another connection's id", async () => {
    const { s, t, made, choice } = await three();
    const other = await workspace(); cleanups.push(other.cleanup);
    expect(await actorForAssistantToken(t.access_token, choice(other.id))).toBeNull();
    expect(await actorForAssistantToken(t.access_token, { connectionId: crypto.randomUUID(), workspaceId: s.w.id })).toBeNull();
    expect(made.connectionId).toBeTruthy();
  });
  it("passes the door while one key works, names the shape, and falls back from an ended default", async () => {
    const { s, w2, w3, made, t } = await three();
    await db().from("access_keys").update({ revoked_at: new Date().toISOString() }).eq("id", made.keyIds[s.w.id]);
    const door = (await assistantDoor(t.access_token))!;
    expect(door.view.multi).toBe(true);
    expect(door.actor.workspaceId).not.toBe(s.w.id);
    expect(door.view.workspaces.find((w) => w.id === s.w.id)!.working).toBe(false);
    // The default's refusal lists the Workspaces that work and is not a sign-in loop.
    const r = resolveConnectionWorkspace(door.view, undefined, false);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toContain(w2.id);
    // Every key ended: the connection is over.
    for (const id of [made.keyIds[w2.id], made.keyIds[w3.id]]) await db().from("access_keys").update({ revoked_at: new Date().toISOString() }).eq("id", id);
    expect(await assistantDoor(t.access_token)).toBeNull();
  });
  it("keeps the shape when only one key still works, and is not multi for one Workspace", async () => {
    const { s, w2, w3, made, t } = await three();
    for (const id of [made.keyIds[w2.id], made.keyIds[w3.id]]) await db().from("access_keys").update({ revoked_at: new Date().toISOString() }).eq("id", id);
    expect((await assistantDoor(t.access_token))!.view.multi).toBe(true);
    const one = await setup("member");
    const t1 = await exchange(one, (await consent(one)).code);
    const door = (await assistantDoor(t1.access_token))!;
    expect(door.view.multi).toBe(false);
    expect(door.view.workspaces).toEqual([]);
    expect(s.w.id).toBeTruthy();
  });
  it("refuses an unnamed or by-name write with the writable Workspaces, even when only one is writable", async () => {
    const { s, w2, t } = await three();
    const view = (await assistantDoor(t.access_token))!.view;
    expect(writableWorkspaces(view).map((w) => w.id)).toEqual([w2.id]);
    const unnamed = resolveConnectionWorkspace(view, undefined, true);
    expect(unnamed.ok).toBe(false);
    expect(!unnamed.ok && unnamed.message).toContain(w2.id);
    const byName = resolveConnectionWorkspace(view, view.workspaces.find((w) => w.id === w2.id)!.name, true);
    expect(byName.ok).toBe(false);
    expect(resolveConnectionWorkspace(view, w2.id, true)).toEqual({ ok: true, workspace: { id: w2.id, name: view.workspaces.find((w) => w.id === w2.id)!.name } });
    expect(s.w.id).toBeTruthy();
  });
  it("reads by name or id, uses the default for a read that names none, and refuses an unknown or ambiguous one", async () => {
    const { s, w2, t } = await three();
    const view = (await assistantDoor(t.access_token))!.view;
    expect(resolveConnectionWorkspace(view, undefined, false)).toMatchObject({ ok: true, workspace: { id: s.w.id } });
    expect(resolveConnectionWorkspace(view, w2.id.toUpperCase(), false)).toMatchObject({ ok: true, workspace: { id: w2.id } });
    expect(resolveConnectionWorkspace(view, crypto.randomUUID(), false).ok).toBe(false);
    expect(resolveConnectionWorkspace(view, "No such place", false).ok).toBe(false);
    expect(resolveConnectionWorkspace(view, 42, false).ok).toBe(false);
    const dup = { ...view, workspaces: view.workspaces.map((w) => ({ ...w, name: "Same" })) };
    const r = resolveConnectionWorkspace(dup, "same", false);
    expect(!r.ok && r.message).toContain("by id");
  });
  it("lets the connection's keys together make only twice one key's calls in a minute", async () => {
    const { s, w2, w3, made, t, choice } = await three();
    const rows = [made.keyIds[s.w.id], made.keyIds[w2.id], made.keyIds[w3.id]].flatMap((key_id) => Array.from({ length: 45 }, () => ({ key_id, method: "GET", route: "/x", status: 200 })));
    await db().from("access_log").insert(rows);
    const actor = (await actorForAssistantToken(t.access_token, choice(s.w.id)))!;
    expect((await admitCall(actor)).ok).toBe(false);
  });
});

describe("requests to the assistant address", () => {
  it("are counted per connection, across a refresh, and start again after a minute", async () => {
    const s = await setup();
    const first = await exchange(s, (await consent(s)).code);
    const other = await setup();
    const elsewhere = await exchange(other, (await consent(other)).code);
    const limit = REQUESTS_PER_MINUTE * CONNECTION_CALL_FACTOR * REQUESTS_PER_CALL;
    for (let i = 0; i < limit - 1; i++) expect(await countAssistantRequest(first.access_token)).toBe(0);
    const second = await refresh(s, first);
    expect(await countAssistantRequest(second.access_token)).toBe(0);
    const wait = await countAssistantRequest(second.access_token);
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(60);
    expect(await countAssistantRequest(elsewhere.access_token)).toBe(0);
    await db().from("assistant_request_counts").update({ window_started: new Date(Date.now() - 61_000).toISOString() }).gte("requests", limit);
    expect(await countAssistantRequest(second.access_token)).toBe(0);
  }, 60_000);

  it("are counted per Access Key, apart from its Access Log, and unused rows are deleted", async () => {
    const limit = REQUESTS_PER_MINUTE * CONNECTION_CALL_FACTOR * REQUESTS_PER_CALL;
    const id = Math.floor(Math.random() * 1e12) + 1e12;
    const actor = { key: { id } } as unknown as Parameters<typeof countKeyRequest>[0];
    const stale = `key:${id + 1}`;
    await db().from("assistant_request_counts").insert({ subject: stale, window_started: new Date(Date.now() - 2 * 86_400_000).toISOString() });
    expect(await countKeyRequest(actor)).toBe(0);
    expect((await db().from("assistant_request_counts").select("subject").eq("subject", stale)).data).toEqual([]);
    expect((await db().from("access_log").select("at").eq("key_id", id)).data).toEqual([]);
    await db().from("assistant_request_counts").update({ requests: limit }).eq("subject", `key:${id}`);
    expect(await countKeyRequest(actor)).toBeGreaterThan(0);
  });

  it("count nothing for a token that is not one", async () => {
    expect(await countAssistantRequest("zat_" + "a".repeat(43))).toBe(0);
    expect(await countAssistantRequest("zk_not_a_token")).toBe(0);
  });
});
